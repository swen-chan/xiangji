import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { getEnv } from "./lib/env.js";
import { authRoutes } from "./routes/auth.js";
import { geocodeRoutes } from "./routes/geocode.js";
import { merchantRoutes } from "./routes/merchants.js";
import { shareRoutes } from "./routes/share.js";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const publicDir = join(__dirname, "..", "public");

const MIME_TYPES: Record<string, string> = {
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

export const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true }));

app.route("/", authRoutes);
app.route("/", merchantRoutes);
app.route("/", shareRoutes);
app.route("/", geocodeRoutes);

// 托管商户上传的持久化展示图与第三方店铺二维码
app.get("/uploads/:filename", async (c) => {
  const rawName = c.req.param("filename");
  if (!/^[A-Za-z0-9._-]+$/.test(rawName) || rawName.includes("..")) {
    return c.notFound();
  }
  const filePath = join(getEnv().uploadDir, rawName);
  try {
    const buf = await readFile(filePath);
    const mime = MIME_TYPES[extname(rawName).toLowerCase()] || "application/octet-stream";
    return c.body(new Uint8Array(buf), 200, {
      "Content-Type": mime,
      "Cache-Control": "public, max-age=31536000, immutable",
    });
  } catch {
    return c.notFound();
  }
});

// 托管 public/ 静态资源与 SPA 首页回退
app.get("*", async (c) => {
  const pathname = new URL(c.req.url).pathname;
  if (pathname.startsWith("/api/") || pathname.startsWith("/auth/")) {
    return c.json({ error: "Not Found" }, 404);
  }
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const safeRel = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, "");
  const fullPath = join(publicDir, safeRel);

  try {
    const buf = await readFile(fullPath);
    const ext = extname(fullPath).toLowerCase();
    return c.body(new Uint8Array(buf), 200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=3600",
    });
  } catch {
    const indexBuf = await readFile(join(publicDir, "index.html"));
    return c.body(new Uint8Array(indexBuf), 200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
    });
  }
});

if (process.env.XIANGJI_NO_LISTEN !== "1") {
  const env = getEnv();
  serve(
    {
      fetch: app.fetch,
      hostname: env.host,
      port: env.port,
    },
    (info) => {
      console.log(`《乡集》服务已启动: http://${info.address}:${info.port}`);
    }
  );
}
