import { saveOrder } from "./_store.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiBase = (process.env.RICE_API_BASE_URL || "https://xjdao.net").replace(/\/$/, "");
  const checkoutOrigin = (process.env.RICE_CHECKOUT_ORIGIN || apiBase).replace(/\/$/, "");
  const paymentKey = process.env.RICE_PAYMENT_KEY;

  if (!paymentKey) {
    return res.status(503).json({
      error: "RICE_PAYMENT_KEY_NOT_SET",
      message: "尚未在 Vercel 环境变量中配置 RICE_PAYMENT_KEY",
    });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const stallId = String(body.stallId || "stall-1").trim();
    const amount = String(body.amount || "1").trim();

    if (!/^[1-9]\d*$/.test(amount)) {
      return res.status(400).json({ error: "amount 必须是正整数字符串" });
    }

    const externalOrderId = `xjz-${stallId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const upstream = await fetch(`${apiBase}/v1/payment-intents`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paymentKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        external_order_id: externalOrderId,
        amount,
      }),
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !payload?.data?.checkout_url) {
      return res.status(upstream.status || 502).json({
        error: "UPSTREAM_CREATE_FAILED",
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

    saveOrder(payment.id, {
      stallId,
      externalOrderId,
      amount,
      status: payment.status,
    });

    return res.status(200).json({
      orderId: payment.id,
      externalOrderId,
      checkoutUrl: checkout.href,
      stallId,
    });
  } catch (err) {
    return res.status(500).json({
      error: "INTERNAL_ERROR",
      message: err?.message || "Unknown error",
    });
  }
}
