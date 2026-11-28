import { getOrder, triggerHardwarePulse } from "./_store.js";

export default async function handler(req, res) {
  const riceOrderId = req.query?.rice_order_id;
  if (!riceOrderId) {
    res.writeHead(302, { Location: "/?rice_status=missing_order_id" });
    return res.end();
  }

  const apiBase = (process.env.RICE_API_BASE_URL || "https://xjdao.net").replace(/\/$/, "");
  const paymentKey = process.env.RICE_PAYMENT_KEY;
  const expectedPointId = process.env.RICE_POINT_ID;

  if (!paymentKey) {
    res.writeHead(302, { Location: "/?rice_status=not_configured" });
    return res.end();
  }

  try {
    const upstream = await fetch(
      `${apiBase}/v1/payment-intents/${encodeURIComponent(String(riceOrderId))}`,
      {
        headers: {
          Authorization: `Bearer ${paymentKey}`,
        },
      }
    );

    const payload = await upstream.json().catch(() => ({}));
    const payment = payload?.data;

    if (!upstream.ok || !payment) {
      res.writeHead(302, { Location: "/?rice_status=query_failed" });
      return res.end();
    }

    const pointOk = !expectedPointId || payment.point_id === expectedPointId;
    const succeeded = payment.status === "succeeded" && pointOk;

    // 从 external_order_id 解析 stallId（格式：xjz-<stallId>-<ts>-<rand>）
    const cached = getOrder(String(riceOrderId));
    let stallId = cached?.stallId || "";
    if (!stallId && typeof payment.external_order_id === "string") {
      const match = payment.external_order_id.match(/^xjz-(.+)-\d{13}-[a-z0-9]+$/);
      if (match) stallId = match[1];
    }

    if (succeeded && stallId) {
      triggerHardwarePulse(stallId);
    }

    const params = new URLSearchParams({
      rice_status: succeeded ? "succeeded" : payment.status || "pending",
      rice_order_id: String(riceOrderId),
      lit_stall: stallId,
      amount: String(payment.amount || "1"),
    });

    res.writeHead(302, { Location: `/?${params.toString()}` });
    return res.end();
  } catch (err) {
    res.writeHead(302, { Location: "/?rice_status=error" });
    return res.end();
  }
}
