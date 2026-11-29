import {
  addOrderRecord,
  ensureHydrated,
  findRawStall,
  getOrder,
  supportStallRecord,
  persistStore,
  readCookie,
  unsealOrderContext,
} from "./_store.js";

export default async function handler(req, res) {
  const riceOrderId = req.query?.rice_order_id;
  if (!riceOrderId) {
    res.writeHead(303, { Location: "/?rice_status=missing_order_id", "Cache-Control": "no-store" });
    return res.end();
  }

  await ensureHydrated();

  const apiBase = (process.env.RICE_API_BASE_URL || "https://xjdao.net").replace(/\/$/, "");
  const expectedPayee = process.env.RICE_PAYEE_ACCOUNT_ID || "";

  // 1. 查找本地订单或解密回跳上下文（防冷启动）
  const cached = getOrder(String(riceOrderId));
  const cookieCtx = unsealOrderContext(
    readCookie(req, "xiangji_order_ctx") || readCookie(req, "xjz_order_ctx")
  );
  const matchedCtx =
    cached || (cookieCtx?.ricePaymentId === String(riceOrderId) ? cookieCtx : null);

  let stallId = matchedCtx?.stallId || "";
  const stall = stallId ? findRawStall(stallId) : null;
  const paymentKey = (
    matchedCtx?.paymentKey ||
    stall?._paymentKey ||
    process.env.RICE_PAYMENT_KEY ||
    ""
  ).trim();
  const expectedPointId = (
    matchedCtx?.pointId ||
    stall?._pointId ||
    process.env.RICE_POINT_ID ||
    ""
  ).trim();

  if (!paymentKey) {
    res.writeHead(303, { Location: "/?rice_status=not_configured", "Cache-Control": "no-store" });
    return res.end();
  }

  try {
    const upstream = await fetch(
      `${apiBase}/v1/payment-intents/${encodeURIComponent(String(riceOrderId))}`,
      {
        headers: {
          Authorization: `Bearer ${paymentKey}`,
        },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }
    );

    const payload = await upstream.json().catch(() => ({}));
    const payment = payload?.data;

    if (!upstream.ok || !payment) {
      res.writeHead(303, { Location: "/?rice_status=query_failed", "Cache-Control": "no-store" });
      return res.end();
    }

    if (!stallId && typeof payment.external_order_id === "string") {
      const match = payment.external_order_id.match(/^(?:xj|xjz)-(.+)-\d{13}-[a-z0-9]+$/);
      if (match) stallId = match[1];
    }

    // 严格按官方 point-payments.md 第 4 节核验字段与 transaction_id
    const idOk = payment.id === String(riceOrderId);
    const attemptOk =
      !matchedCtx?.externalOrderId || payment.external_order_id === matchedCtx.externalOrderId;
    const amountOk = !matchedCtx?.amount || payment.amount === matchedCtx.amount;
    const pointOk = !expectedPointId || payment.point_id === expectedPointId;
    const payeeOk =
      !expectedPayee || !payment.payee_account_id || payment.payee_account_id === expectedPayee;
    const txOk = typeof payment.transaction_id === "string" && payment.transaction_id.length > 0;

    const verified =
      idOk && attemptOk && amountOk && pointOk && payeeOk && payment.status === "succeeded" && txOk;

    let createdOrder = null;
    if (verified && stallId) {
      supportStallRecord(
        stallId,
        Number(payment.amount) || 1,
        matchedCtx?.actor || "xjdao 赶集伙伴",
        payment.transaction_id,
        {
          orderSummary: matchedCtx?.orderSummary || "",
          orderNote: matchedCtx?.orderNote || "",
        }
      );
      createdOrder = addOrderRecord({
        stallId,
        stallName: stall?.name || stallId,
        boothId: stall?.boothId || "",
        orderSummary: matchedCtx?.orderSummary || `${stall?.name || "风物"} 支持订单`,
        totalRice: Number(payment.amount) || 1,
        recipient: matchedCtx?.recipient || "",
        phone: matchedCtx?.phone || "",
        address: matchedCtx?.address || "",
        note: matchedCtx?.orderNote || "",
        actor: matchedCtx?.actor || "xjdao 赶集伙伴",
        txId: payment.transaction_id,
        status: "paid",
        walletMode: matchedCtx?.walletMode || (stall?._paymentKey ? "vendor_direct" : "env_fallback"),
      });
      await persistStore();
    }

    const params = new URLSearchParams({
      rice_status: verified
        ? "succeeded"
        : payment.status === "succeeded"
        ? "verification_failed"
        : payment.status || "pending",
      rice_order_id: String(riceOrderId),
      supported_stall: stallId,
      amount: String(payment.amount || "1"),
      wallet_mode: matchedCtx?.walletMode || (stall?._paymentKey ? "vendor_direct" : "env_fallback"),
    });
    if (createdOrder?.id) {
      params.set("order_id", createdOrder.id);
    }
    if (matchedCtx?.orderSummary) {
      params.set("order_summary", matchedCtx.orderSummary);
    }
    if (payment.transaction_id) {
      params.set("tx_id", String(payment.transaction_id));
    }

    res.setHeader("Set-Cookie", "xiangji_order_ctx=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    res.writeHead(303, { Location: `/?${params.toString()}`, "Cache-Control": "no-store" });
    return res.end();
  } catch {
    res.writeHead(303, { Location: "/?rice_status=error", "Cache-Control": "no-store" });
    return res.end();
  }
}
