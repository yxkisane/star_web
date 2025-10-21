import { NextResponse } from "next/server";
import { getOssClient, normalizePrefix } from "@/lib/oss";
import { getFileUser, enforceWithin } from "../_guard";
import { resolveStorageMode } from '@/lib/storageMode';
import { listPrefix } from '@/lib/localfs';

type OssListObject = { name: string; size?: number };

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const ctx = await getFileUser();
    let reqPrefix = normalizePrefix(searchParams.get("prefix") || undefined);
    // 非管理员强制在自己的 userRoot 下
    if (!ctx.isAdmin) {
      // 如果没有或越界，重写为 userRoot
      if (!reqPrefix || !enforceWithin(reqPrefix, ctx.userRoot)) {
        reqPrefix = ctx.userRoot;
      }
    }
    const prefix = reqPrefix;
  const storageMode = await resolveStorageMode();

    if (storageMode === 'local') {
      // ensure base dir exists lazily via listPrefix
      const res = await listPrefix(prefix);
      const items = [
        ...res.prefixes.map(p => ({ key: p, size: 0, isDir: true })),
        ...res.files.map(f => ({ key: f.key, size: f.size, isDir: false }))
      ];
      return NextResponse.json({ ok: true, items, prefix, storage: 'local' });
    }
    const client = getOssClient();
    // 自动创建用户根目录（放一个空对象标记）
    if (!ctx.isAdmin) {
      try {
        const test = await client.list({ prefix: ctx.userRoot, delimiter: '/', 'max-keys': 1 }, {}) as { prefixes?: string[]; objects?: OssListObject[] };
        const has = (test.prefixes && test.prefixes.length > 0) || (test.objects && test.objects.length > 0);
        if (!has) await client.put(ctx.userRoot, Buffer.from(''));
      } catch { /* ignore */ }
    }
  interface ListResp { prefixes?: string[]; objects?: OssListObject[]; }
  const res = await client.list({ prefix, delimiter: "/", "max-keys": 1000 }, {}) as ListResp;
  const files = (res.objects || []).filter((o) => !o.name.endsWith("/"));
    const items = [
  ...(res.prefixes || []).map((p) => ({ key: p, size: 0, isDir: true })),
  ...files.map((o) => ({ key: o.name, size: o.size || 0, isDir: false })),
    ];
  return NextResponse.json({ ok: true, items, prefix, storage: storageMode });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "list failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
