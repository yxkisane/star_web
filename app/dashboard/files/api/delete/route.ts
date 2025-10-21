import { NextResponse } from "next/server";
import { getOssClient } from "@/lib/oss";
import { getFileUser, enforceWithin } from "../_guard";
import { resolveStorageMode } from '@/lib/storageMode';
import { deleteKey } from '@/lib/localfs';

export async function POST(req: Request) {
  try {
  const ctx = await getFileUser();
  const rawBody: unknown = await req.json();
  interface DeleteBody { keys?: string[] }
  const { keys = [] } = (rawBody as DeleteBody) || {};
    if (!Array.isArray(keys) || keys.length === 0) return NextResponse.json({ ok: false, message: "missing keys" }, { status: 400 });
  // protect avatar folder from deletion (allow deleting individual files if needed)
  const hasProtected = keys.some((k) => k === "avatar/" || k === "avatar");
    if (hasProtected) {
      return NextResponse.json(
        { ok: false, message: "avatar 目录为受保护资源，禁止删除" },
        { status: 403 }
      );
    }
  const storageMode = await resolveStorageMode();
  const client = storageMode === 'oss' ? getOssClient() : null;

    // Expand folder keys (ending with '/') to all contained objects
    const toDelete = new Set<string>();
  const expandPrefix = async (prefix: string) => {
      let nextMarker: string | undefined = undefined;
      // include the folder marker itself if exists
      toDelete.add(prefix);
      // list all objects under prefix recursively (no delimiter)
      // ali-oss list supports marker pagination
      while (true) {
    if (!client) break;
  const res = await client.list({ prefix, marker: nextMarker, "max-keys": 1000 }, {} as Record<string, unknown>);
  const objects = (res?.objects as Array<{ name: string }> | undefined) || [];
    for (const o of objects) toDelete.add(o.name);
  const isTruncated = (res as { isTruncated?: boolean })?.isTruncated;
  const nm = (res as { nextMarker?: string })?.nextMarker;
    if (!isTruncated || !nm) break;
    nextMarker = nm;
      }
    };

    for (const k of keys) {
      if (!ctx.isAdmin && !enforceWithin(k, ctx.userRoot)) return NextResponse.json({ ok: false, message: 'forbidden' }, { status: 403 });
      if (storageMode === 'local') {
        await deleteKey(k);
      } else {
        if (k.endsWith("/")) {
          await expandPrefix(k);
        } else {
          toDelete.add(k);
        }
      }
    }

    // delete in chunks of 1000
    const all = Array.from(toDelete);
    const chunks: string[][] = [];
    for (let i = 0; i < all.length; i += 1000) chunks.push(all.slice(i, i + 1000));

    if (storageMode === 'local') {
      return NextResponse.json({ ok: true, deleted: keys.length, errors: 0 });
    } else {
      type MultiDeleteResult = { deleted?: Array<{ Key: string }>; errors?: Array<{ Key: string; Code: string; Message?: string }> };
      const results: MultiDeleteResult[] = [];
      for (const chunk of chunks) {
        if (!client) continue;
        const r = await client.deleteMulti(chunk, { quiet: true }) as MultiDeleteResult;
        results.push(r);
      }
      const deletedCount = results.reduce((acc, r) => acc + (r.deleted?.length || 0), 0);
      const errorCount = results.reduce((acc, r) => acc + (r.errors?.length || 0), 0);
      return NextResponse.json({ ok: true, deleted: deletedCount, errors: errorCount });
    }
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "delete failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
