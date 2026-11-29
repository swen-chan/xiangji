export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const apiBaseUrl = (process.env.RICE_API_BASE_URL || "https://xjdao.net").replace(/\/$/, "");
  const checkoutOrigin = (process.env.RICE_CHECKOUT_ORIGIN || apiBaseUrl).replace(/\/$/, "");
  const publicOrigin = (process.env.PUBLIC_SITE_URL || "https://xiangjizhi.vercel.app").replace(/\/$/, "");
  const configured = Boolean(process.env.RICE_PAYMENT_KEY);
  const oauthConfigured = Boolean(
    (process.env.XJDAO_CLIENT_ID || "").trim() && (process.env.XJDAO_CLIENT_SECRET || "").trim()
  );
  res.status(200).json({
    configured,
    oauthConfigured,
    hasDefaultKey: configured,
    hasPointId: Boolean(process.env.RICE_POINT_ID),
    apiBaseUrl,
    checkoutOrigin,
    publicOrigin,
    environment: "xjdao.net-test",
  });
}
