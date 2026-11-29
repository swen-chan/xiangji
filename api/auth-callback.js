import { readCookie, sealOrderContext, unsealOrderContext } from "./_store.js";

function redirectWithClear(res, location, clearCookies) {
  res.setHeader("Set-Cookie", clearCookies);
  res.writeHead(303, { Location: location, "Cache-Control": "no-store" });
  return res.end();
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const clearTx = "xiangji_oauth_tx=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax";
  const errCode = req.query?.error;
  if (errCode) {
    return redirectWithClear(res, `/?auth_error=${encodeURIComponent(String(errCode))}`, [clearTx]);
  }

  const code = String(req.query?.code || "").trim();
  const returnedState = String(req.query?.state || "").trim();
  const tx = unsealOrderContext(readCookie(req, "xiangji_oauth_tx"));

  if (!tx || !code || !returnedState || tx.state !== returnedState) {
    return redirectWithClear(res, "/?auth_error=invalid_state", [clearTx]);
  }

  const clientId = (process.env.XJDAO_CLIENT_ID || "").trim();
  const clientSecret = (process.env.XJDAO_CLIENT_SECRET || "").trim();
  if (!clientId || !clientSecret) {
    return redirectWithClear(res, "/?auth_error=not_configured", [clearTx]);
  }

  const apiOrigin = (
    process.env.XJDAO_API_ORIGIN ||
    process.env.RICE_API_BASE_URL ||
    "https://xjdao.net"
  ).replace(/\/$/, "");

  try {
    const tokenResp = await fetch(`${apiOrigin}/api/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: tx.redirectUri,
        code_verifier: tx.codeVerifier,
      }).toString(),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    const tokenData = await tokenResp.json().catch(() => ({}));
    if (!tokenResp.ok || !tokenData?.access_token) {
      return redirectWithClear(res, "/?auth_error=token_exchange_failed", [clearTx]);
    }

    const userResp = await fetch(`${apiOrigin}/api/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    const userInfo = await userResp.json().catch(() => ({}));
    if (!userResp.ok || !userInfo?.sub) {
      return redirectWithClear(res, "/?auth_error=userinfo_failed", [clearTx]);
    }

    const sealedSession = sealOrderContext({
      sub: String(userInfo.sub),
      handle: String(userInfo.handle || userInfo.sub),
      accessToken: String(tokenData.access_token),
      scope: String(tokenData.scope || ""),
      tokenExp: Date.now() + (Number(tokenData.expires_in) || 900) * 1000,
      exp: Date.now() + 24 * 3600 * 1000,
    });

    const secureFlag = String(tx.redirectUri || "").startsWith("https://") ? "; Secure" : "";
    const sessionCookie = `xiangji_session=${sealedSession}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secureFlag}`;

    return redirectWithClear(res, "/?auth_status=ok", [clearTx, sessionCookie]);
  } catch {
    return redirectWithClear(res, "/?auth_error=oauth_network_error", [clearTx]);
  }
}
