// Server-only Aliyun OSS client factory using env vars
import "server-only";
import OSS from "ali-oss";

// Read from environment (server only). Use NEXT_PRIVATE_* to avoid client exposure.
const OSS_ACCESS_KEY_ID = process.env.NEXT_PRIVATE_OSS_ACCESS_KEY_ID || process.env.OSS_ACCESS_KEY_ID || "";
const OSS_ACCESS_KEY_SECRET = process.env.NEXT_PRIVATE_OSS_ACCESS_KEY_SECRET || process.env.OSS_ACCESS_KEY_SECRET || "";
const OSS_REGION = process.env.NEXT_PRIVATE_OSS_REGION || process.env.OSS_REGION || "";
const OSS_BUCKET = process.env.NEXT_PRIVATE_OSS_BUCKET || process.env.OSS_BUCKET || "";

export function getOssClient() {
  if (!OSS_ACCESS_KEY_ID || !OSS_ACCESS_KEY_SECRET || !OSS_REGION || !OSS_BUCKET) {
    throw new Error("缺少 OSS 配置：请在环境变量中设置 OSS_ACCESS_KEY_ID/OSS_ACCESS_KEY_SECRET/OSS_REGION/OSS_BUCKET（或使用 NEXT_PRIVATE_* 对应变量）");
  }
  return new OSS({
    region: OSS_REGION,
    accessKeyId: OSS_ACCESS_KEY_ID,
    accessKeySecret: OSS_ACCESS_KEY_SECRET,
    bucket: OSS_BUCKET,
    timeout: 60000,
  });
}

export function normalizePrefix(prefix?: string) {
  if (!prefix) return "";
  const p = prefix.replace(/^\/+|\/+$/g, "");
  return p ? p + "/" : "";
}

export function joinKey(prefix: string, name: string) {
  const p = normalizePrefix(prefix);
  const n = name.replace(/^\/+/, "");
  return p + n;
}
