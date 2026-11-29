import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import configHandler from "./api/config.js";
import stateHandler from "./api/state.js";
import paymentCreateHandler from "./api/payment-create.js";
import riceReturnHandler from "./api/rice-return.js";
import hardwarePulseHandler from "./api/hardware-pulse.js";
import authLoginHandler from "./api/auth-login.js";
import authCallbackHandler from "./api/auth-callback.js";
import authSessionHandler from "./api/auth-session.js";
import semiLoginHandler from "./api/semi-login.js";
import semiCallbackHandler from "./api/semi-callback.js";
import geocodeHandler from "./api/geocode.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "public");
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const routes = {
  "/api/config": configHandler,
  "/api/state": stateHandler,
  "/api/payment-create": paymentCreateHandler,
  "/api/rice-return": riceReturnHandler,
  "/rice/return": riceReturnHandler,
  "/api/hardware-pulse": hardwarePulseHandler,
  "/api/auth-login": authLoginHandler,
  "/api/auth-callback": authCallbackHandler,
  "/api/auth-session": authSessionHandler,
  "/api/semi-login": semiLoginHandler,
  "/auth/semi/start": semiLoginHandler,
  "/api/semi-callback": semiCallbackHandler,
  "/auth/semi/callback": semiCallbackHandler,
  "/api/geocode": geocodeHandler,
};

function enhanceRes(res) {
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (data) => {
    if (!res.headersSent) {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
    }
    res.end(JSON.stringify(data));
    return res;
  };
  return res;
}

const HOST = process.env.HOST || "0.0.0.0";

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    req.query = Object.fromEntries(url.searchParams.entries());

    const apiHandler = routes[url.pathname];
    if (apiHandler) {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      if (raw) {
        try {
          req.body = JSON.parse(raw);
        } catch {
          req.body = raw;
        }
      } else {
        req.body = {};
      }
      return await apiHandler(req, enhanceRes(res));
    }

    const relPath = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
    const safePath = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, "");
    const fullPath = join(publicDir, safePath);

    try {
      const content = await readFile(fullPath);
      res.writeHead(200, {
        "Content-Type": MIME[extname(fullPath)] || "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(content);
    } catch {
      const indexContent = await readFile(join(publicDir, "index.html"));
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(indexContent);
    }
  } catch (err) {
    res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: err?.message || "Internal server error" }));
  }
}).listen(PORT, HOST, () => {
  console.log(`乡集 (xiangji) 本地开发服务已启动: http://127.0.0.1:${PORT} (listening on ${HOST})`);
});
