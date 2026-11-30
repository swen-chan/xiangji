import { createHash, randomBytes } from "node:crypto";
import { getOAuthConfig, sealOrderContext } from "./_store.js";

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const oauth = getOAuthConfig();
  if (!oauth.configured) {
    const missing = [];
    if (!oauth.hasClientId) missing.push("client_id");
    if (!oauth.hasClientSecret) missing.push("client_secret");
    res.writeHead(303, {
      Location: `/?auth_error=not_configured&missing=${encodeURIComponent(missing.join(","))}`,
      "Cache-Control": "no-store",
    });
    return res.end();
  }

  const frontendOrigin = oauth.frontendOrigin;

  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() || "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const derivedRedirect = host
    ? `${proto}://${host}/api/auth-callback`
    : "https://xiangjizhi.vercel.app/api/auth-callback";
  const redirectUri = oauth.redirectUri || derivedRedirect;

  const state = randomBytes(24).toString("base64url");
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
    `xiangji_oauth_tx=${sealedTx}; Path=/; Max-Age=600; HttpOnly; SameSite=Lax${secureFlag}`
  );

  const authParams = new URLSearchParams({
    client_id: oauth.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "identity profile posts:write",
    state,
    code_challenge_method: "S256",
    code_challenge: codeChallenge,
  });

  res.writeHead(302, {
    Location: `${frontendOrigin}/oauth/authorize?${authParams.toString()}`,
    "Cache-Control": "no-store",
  });
  return res.end();
}
