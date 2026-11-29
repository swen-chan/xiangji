import { getOAuthConfig, readCookie, unsealOrderContext } from "./_store.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "POST" || req.method === "DELETE") {
    res.setHeader("Set-Cookie", "xiangji_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    return res.status(200).json({ ok: true });
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const oauth = getOAuthConfig();

  const sess = unsealOrderContext(readCookie(req, "xiangji_session"));
  if (!sess?.sub) {
    return res.status(200).json({
      oauthConfigured: oauth.configured,
      hasOAuthClientId: oauth.hasClientId,
      hasOAuthClientSecret: oauth.hasClientSecret,
      vercelEnv: process.env.VERCEL_ENV || "local",
      loggedIn: false,
      user: null,
    });
  }

  const scopes = String(sess.scope || "").split(/\s+/);
  const tokenValid = Boolean(sess.accessToken) && Date.now() < Number(sess.tokenExp || 0);
  const canPost = tokenValid && scopes.includes("posts:write");

  // 绝不向前端暴露 accessToken，仅返回已验证的身份显示信息与发帖能力标记
  return res.status(200).json({
    oauthConfigured: oauth.configured,
    hasOAuthClientId: oauth.hasClientId,
    hasOAuthClientSecret: oauth.hasClientSecret,
    vercelEnv: process.env.VERCEL_ENV || "local",
    loggedIn: true,
    user: {
      sub: sess.sub,
      handle: sess.handle || sess.sub,
      canPost,
    },
  });
}
