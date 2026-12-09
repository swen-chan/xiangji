import { createHmac, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getEnv } from "./env.js";

export function isOssConfigured(): boolean {
  const env = getEnv();
  return Boolean(
    env.ossRegion &&
      env.ossBucket &&
      env.ossAccessKeyId &&
      env.ossAccessKeySecret
  );
}

function normalizeHost(raw: string): string {
  return raw.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

function normalizePrefix(raw: string): string {
  return raw.replace(/^\/+|\/+$/g, "");
}

function buildOssObjectKey(folder: string, ext: string): string {
  const env = getEnv();
  const prefix = normalizePrefix(env.ossPrefix || "xiangji");
  const cleanFolder = normalizePrefix(folder);
  const filename = `${Date.now()}-${randomUUID()}${ext}`;
  return [prefix, cleanFolder, filename].filter(Boolean).join("/");
}

/**
 * 阿里云 OSS REST API V1 签名直传（零第三方依赖，兼容 RAM AK/SK、STS Token 与内网 Endpoint）
 */
async function putToAliyunOss(params: {
  objectKey: string;
  buffer: Buffer;
  contentType: string;
}): Promise<string> {
  const env = getEnv();
  const endpointHost = normalizeHost(
    env.ossEndpoint || `${env.ossRegion}.aliyuncs.com`
  );
  const uploadHost = endpointHost.startsWith(`${env.ossBucket}.`)
    ? endpointHost
    : `${env.ossBucket}.${endpointHost}`;

  const date = new Date().toUTCString();
  const canonicalOssHeaders = env.ossStsToken
    ? `x-oss-security-token:${env.ossStsToken}\n`
    : "";
  const canonicalResource = `/${env.ossBucket}/${params.objectKey}`;
  const stringToSign = `PUT\n\n${params.contentType}\n${date}\n${canonicalOssHeaders}${canonicalResource}`;
  const signature = createHmac("sha1", env.ossAccessKeySecret)
    .update(stringToSign)
    .digest("base64");

  const headers: Record<string, string> = {
    Date: date,
    "Content-Type": params.contentType,
    Authorization: `OSS ${env.ossAccessKeyId}:${signature}`,
  };
  if (env.ossStsToken) {
    headers["x-oss-security-token"] = env.ossStsToken;
  }

  const uploadUrl = `https://${uploadHost}/${params.objectKey}`;
  const resp = await fetch(uploadUrl, {
    method: "PUT",
    headers,
    body: new Uint8Array(params.buffer),
    signal: AbortSignal.timeout(15000),
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => "");
    throw new Error(
      `阿里云 OSS 上传失败（HTTP ${resp.status}）：${errBody.slice(0, 180)}`
    );
  }

  const publicBase = env.ossPublicBaseUrl
    ? env.ossPublicBaseUrl.replace(/\/+$/, "")
    : `https://${env.ossBucket}.${env.ossRegion}.aliyuncs.com`;

  return `${publicBase}/${params.objectKey}`;
}

export async function uploadImageToStorage(params: {
  buffer: Buffer;
  contentType: string;
  ext: string;
  folder?: string;
}): Promise<string> {
  const env = getEnv();

  if (isOssConfigured()) {
    const objectKey = buildOssObjectKey(params.folder || "uploads", params.ext);
    return putToAliyunOss({
      objectKey,
      buffer: params.buffer,
      contentType: params.contentType,
    });
  }

  if (env.nodeEnv === "production") {
    throw new Error(
      "阿里云 OSS 未配置，请设置 OSS_REGION、OSS_BUCKET、OSS_ACCESS_KEY_ID、OSS_ACCESS_KEY_SECRET"
    );
  }

  // 本地开发模拟模式：未配置 OSS 凭证时写入本地 ./data/uploads 便于本地联调预览
  await mkdir(env.localUploadDir, { recursive: true });
  const filename = `${Date.now()}-${randomUUID()}${params.ext}`;
  await writeFile(join(env.localUploadDir, filename), params.buffer);
  return `/uploads/${filename}`;
}
