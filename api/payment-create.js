import { ensureHydrated, findRawStall, saveOrder, sealOrderContext } from "./_store.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  await ensureHydrated();

  const apiBase = (process.env.RICE_API_BASE_URL || "https://xjdao.net").replace(/\/$/, "");
  const checkoutOrigin = (process.env.RICE_CHECKOUT_ORIGIN || apiBase).replace(/\/$/, "");

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const stallId = String(body.stallId || "stall-puhan").trim();
    const amount = String(body.amount || "1").trim();
    const actor = String(body.userName || "赶集伙伴").trim().slice(0, 24);
    const recipient = String(body.recipient || "").trim().slice(0, 32);
    const phone = String(body.phone || "").trim().slice(0, 24);
    const address = String(body.address || "").trim().slice(0, 140);
    const orderSummary = String(body.orderSummary || "").trim().slice(0, 80);
    const orderNote = String(body.orderNote || "").trim().slice(0, 80);

    if (!/^[1-9]\d{0,18}$/.test(amount)) {
      return res.status(400).json({ error: "amount 必须是规范的正整数字符串" });
    }

    const stall = findRawStall(stallId);
    // 核心：优先使用该摊主本人配置的收款密钥（直达摊主个人钱包），未填时才回退环境变量默认密钥
    const activePaymentKey = (stall?._paymentKey || process.env.RICE_PAYMENT_KEY || "").trim();
    const activePointId = (stall?._pointId || process.env.RICE_POINT_ID || "").trim();
    const walletMode = stall?._paymentKey ? "vendor_direct" : "env_fallback";

    if (!activePaymentKey) {
      return res.status(503).json({
        error: "PAYMENT_KEY_NOT_SET",
        message: "该摊位尚未绑定个人收款密钥，且未配置默认测试站密钥",
      });
    }

    const externalOrderId = `xj-${stallId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const upstream = await fetch(`${apiBase}/v1/payment-intents`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${activePaymentKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_order_id: externalOrderId,
        amount,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !payload?.data?.checkout_url) {
      return res.status(upstream.status || 502).json({
        error: payload?.error || "UPSTREAM_CREATE_FAILED",
        detail: payload,
      });
    }

    const payment = payload.data;
    const checkout = new URL(payment.checkout_url);
    if (
      checkout.origin !== checkoutOrigin ||
      !checkout.pathname.startsWith("/point-checkout/")
    ) {
      return res.status(502).json({ error: "Unexpected Rice checkout URL" });
    }

    if (activePointId && payment.point_id && payment.point_id !== activePointId) {
      return res.status(502).json({ error: "收银台返回积分资产与预期不一致" });
    }

    saveOrder(payment.id, {
      ricePaymentId: payment.id,
      stallId,
      externalOrderId,
      amount,
      actor,
      recipient,
      phone,
      address,
      orderSummary,
      orderNote,
      paymentKey: activePaymentKey,
      pointId: activePointId,
      walletMode,
      status: payment.status,
    });

    // 写入加密 HttpOnly Cookie 兜底，即使 Vercel Serverless 回跳时命中冷启动新实例也能精确核验
    const sealed = sealOrderContext({
      ricePaymentId: payment.id,
      stallId,
      externalOrderId,
      amount,
      actor,
      recipient,
      phone,
      address,
      orderSummary,
      orderNote,
      paymentKey: activePaymentKey,
      pointId: activePointId,
      walletMode,
      exp: Date.now() + 35 * 60 * 1000,
    });
    const secureFlag = checkout.protocol === "https:" ? "; Secure" : "";
    res.setHeader(
      "Set-Cookie",
      `xiangji_order_ctx=${sealed}; Path=/; Max-Age=2100; HttpOnly; SameSite=Lax${secureFlag}`
    );

    return res.status(200).json({
      orderId: payment.id,
      externalOrderId,
      checkoutUrl: checkout.href,
      stallId,
      walletMode,
    });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: err?.message || "Unknown error",
    });
  }
}
