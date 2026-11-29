import { getSemiOAuthConfig, readCookie, sealOrderContext, unsealOrderContext } from "./_store.js";

function redirectWithClear(res, location, cookies) {
  res.setHeader("Set-Cookie", cookies);
  res.writeHead(303, {
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  return res.end();
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const clearTx = "xiangji_semi_tx=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax";
  const errCode = req.query?.error;
  if (errCode) {
    return redirectWithClear(res, `/?semi_error=${encodeURIComponent(String(errCode))}`, [clearTx]);
  }

  const code = String(req.query?.code || "").trim();
  const returnedState = String(req.query?.state || "").trim();
  const tx = unsealOrderContext(readCookie(req, "xiangji_semi_tx"));

  if (!tx || !code || !returnedState || tx.state !== returnedState) {
    return redirectWithClear(res, "/?semi_error=invalid_state", [clearTx]);
  }

  const semi = getSemiOAuthConfig();
  if (!semi.configured) {
    return redirectWithClear(res, "/?semi_error=not_configured", [clearTx]);
  }

  try {
    const tokenResp = await fetch(new URL("/oauth/token", semi.issuer), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: semi.clientId,
        client_secret: semi.clientSecret,
        code,
        redirect_uri: tx.redirectUri,
        code_verifier: tx.codeVerifier,
      }).toString(),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    const tokenData = await tokenResp.json().catch(() => ({}));
    if (
      !tokenResp.ok ||
      tokenData?.token_type !== "Bearer" ||
      typeof tokenData?.access_token !== "string" ||
      !tokenData.access_token
    ) {
      return redirectWithClear(res, "/?semi_error=token_exchange_failed", [clearTx]);
    }

    const userResp = await fetch(new URL("/oauth/userinfo", semi.issuer), {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });

    const userInfo = await userResp.json().catch(() => ({}));
    const rawSub = userInfo?.sub;
    const sub =
      typeof rawSub === "string"
        ? rawSub.trim()
        : Number.isSafeInteger(rawSub)
        ? String(rawSub)
        : "";
    if (!userResp.ok || !sub) {
      return redirectWithClear(res, "/?semi_error=userinfo_failed", [clearTx]);
    }

    // 仅建立本地应用会话，不向客户端暴露或长期保留 Semi token
    const sealedSession = sealOrderContext({
      provider: "semi",
      issuer: semi.issuer,
      sub,
      handle: typeof userInfo.handle === "string" ? userInfo.handle.trim() : "",
      email: typeof userInfo.email === "string" ? userInfo.email.trim() : "",
      phone: typeof userInfo.phone === "string" ? userInfo.phone.trim() : "",
      exp: Date.now() + 24 * 3600 * 1000,
    });

    const secureFlag = String(tx.redirectUri || "").startsWith("https://") ? "; Secure" : "";
    const sessionCookie = `xiangji_semi_session=${sealedSession}; Path=/; Max-Age=86400; HttpOnly; SameSite=Lax${secureFlag}`;

    return redirectWithClear(res, "/?semi_status=ok", [clearTx, sessionCookie]);
  } catch {
    return redirectWithClear(res, "/?semi_error=oauth_network_error", [clearTx]);
  }
}
