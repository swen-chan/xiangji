export default function handler(req, res) {
  const configured = Boolean(process.env.RICE_PAYMENT_KEY && process.env.RICE_POINT_ID);
  res.status(200).json({
    configured,
    apiBaseUrl: process.env.RICE_API_BASE_URL || "https://xjdao.net",
  });
}
