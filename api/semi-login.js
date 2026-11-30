import { createHash, randomBytes } from "node:crypto";
import { getSemiOAuthConfig, sealOrderContext } from "./_store.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const semi = getSemiOAuthConfig();
  if (!semi.configured) {
    const missing = [];
    if (!semi.hasClientId) missing.push("client_id");
    if (!semi.hasClientSecret) missing.push("client_secret");
    res.writeHead(303, {
      Location: `/?semi_error=not_configured&missing=${encodeURIComponent(missing.join(","))}`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    return res.end();
  }

  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const derivedRedirect = host
    ? `${proto}://${host}/auth/semi/callback`
    : "https://xiangjizhi.vercel.app/auth/semi/callback";
  const redirectUri = semi.redirectUri || derivedRedirect;

  const state = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256").update(codeVerifier).digest("base64url");

  const sealedTx = sealOrderContext({
    state,
    codeVerifier,
    redirectUri,
    exp: Date.now() + 10 * 60 * 1000,
  });

  const secureFlag = redirectUri.startsWith("https://") ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `xiangji_semi_tx=${sealedTx}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax${secureFlag}`
  );

  const authorize = new URL("/oauth/authorize", semi.frontendUrl);
  authorize.search = new URLSearchParams({
    client_id: semi.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid profile",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();

  res.writeHead(303, {
    Location: authorize.href,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  return res.end();
}
