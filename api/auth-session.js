import {
  ensureHydrated,
  findMerchantByOwner,
  getCurrentSessionIdentity,
  getOAuthConfig,
  getSemiOAuthConfig,
  readCookie,
  unsealOrderContext,
} from "./_store.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "POST" || req.method === "DELETE") {
    let body = {};
    try {
      body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    } catch {}
    const provider = String(req.query?.provider || body.provider || "all").trim();
    const cookies = [];
    if (provider === "all" || provider === "xjdao") {
      cookies.push("xiangji_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    }
    if (provider === "all" || provider === "semi") {
      cookies.push("xiangji_semi_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax");
    }
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    return res.status(200).json({ ok: true, cleared: provider });
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const oauth = getOAuthConfig();
  const semi = getSemiOAuthConfig();

  const xjSess = unsealOrderContext(readCookie(req, "xiangji_session"));
  const xjLoggedIn = Boolean(xjSess?.sub);
  const scopes = String(xjSess?.scope || "").split(/\s+/).filter(Boolean);
  const tokenExpiresInSec = Math.max(0, Math.floor((Number(xjSess?.tokenExp || 0) - Date.now()) / 1000));
  const tokenValid = Boolean(xjSess?.accessToken) && tokenExpiresInSec > 0;
  const hasPostScope = scopes.includes("posts:write");
  const canPost = xjLoggedIn && tokenValid && hasPostScope;

  const semiSess = unsealOrderContext(readCookie(req, "xiangji_semi_session"));
  const semiLoggedIn = Boolean(semiSess?.sub);

  // 查询当前已登录账号名下是否已入驻商户（普通买家为 null，入驻商户返回公开商户身份）
  let merchant = null;
  if (xjLoggedIn || semiLoggedIn) {
    await ensureHydrated();
    const identity = getCurrentSessionIdentity(req);
    const owned = findMerchantByOwner(identity.ownerSubs);
    if (owned) {
      merchant = {
        id: owned.id,
        name: owned.name,
        nodeId: owned.nodeId,
        node: owned.node,
        nodeShort: owned.nodeShort || owned.node,
        address: owned.address || "",
        lat: owned.lat,
        lng: owned.lng,
      };
    }
  }

  // 绝不向前端暴露任何 OAuth token 或 client_secret，仅返回安全显示信息
  return res.status(200).json({
    oauthConfigured: oauth.configured,
    hasOAuthClientId: oauth.hasClientId,
    hasOAuthClientSecret: oauth.hasClientSecret,
    semiConfigured: semi.configured,
    hasSemiClientId: semi.hasClientId,
    hasSemiClientSecret: semi.hasClientSecret,
    vercelEnv: process.env.VERCEL_ENV || "local",
    loggedIn: xjLoggedIn,
    user: xjLoggedIn
      ? {
          sub: xjSess.sub,
          handle: xjSess.handle || xjSess.sub,
          canPost,
          hasPostScope,
          tokenExpired: !tokenValid,
          tokenExpiresInSec,
        }
      : null,
    semiLoggedIn,
    semiUser: semiLoggedIn
      ? {
          sub: semiSess.sub,
          handle: semiSess.handle || "",
          email: semiSess.email || "",
          phone: semiSess.phone || "",
        }
      : null,
    merchant,
  });
}
