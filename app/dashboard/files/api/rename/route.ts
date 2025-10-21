import { NextResponse } from "next/server";
import { getOssClient, joinKey } from "@/lib/oss";
import { getFileUser, enforceWithin } from "../_guard";
import { resolveStorageMode } from '@/lib/storageMode';
import { renameKey, copyRecursive, deleteKey } from '@/lib/localfs';

export async function POST(req: Request) {
  try {
  const ctx = await getFileUser();
  const rawBody: unknown = await req.json();
  interface RenameBody { key?: string; newName?: string }
  const { key, newName } = (rawBody as RenameBody) || {};
    if (!key || !newName) return NextResponse.json({ ok: false, message: "missing key/newName" }, { status: 400 });
  if (key === "avatar/" || key === "avatar") return NextResponse.json({ ok: false, message: "avatar 目录为受保护资源，禁止重命名" }, { status: 403 });
  const storageMode = await resolveStorageMode();
  const client = storageMode === 'oss' ? getOssClient() : null;

    if (!ctx.isAdmin) {
      if (!enforceWithin(key, ctx.userRoot)) return NextResponse.json({ ok: false, message: 'forbidden' }, { status: 403 });
    }
  if (key.endsWith("/")) {
      // rename folder: copy all objects from old prefix to new prefix, then delete old
      const parent = key.split("/").slice(0, -2).join("/");
      const newPrefix = joinKey(parent, newName.replace(/\/+$/g, "") + "/");

      // if target equals source, skip
      if (newPrefix === key) return NextResponse.json({ ok: true });

      if (storageMode === 'local') {
        await copyRecursive(key, newPrefix);
        await deleteKey(key);
        return NextResponse.json({ ok: true });
      }
      let marker: string | undefined = undefined;
  if (client) await client.copy(newPrefix, key).catch(() => {});

      while (true) {
        if (!client) return;
        const res = await client.list({ prefix: key, marker, "max-keys": 1000 }, {}) as { objects?: Array<{ name: string }>; nextMarker?: string; isTruncated?: boolean };
        for (const o of (res.objects || [])) {
          const rest = o.name.slice(key.length);
          const toKey = newPrefix + rest;
          await client.copy(toKey, o.name);
        }
        if (!res.isTruncated || !res.nextMarker) break;
        marker = res.nextMarker;
      }
      // delete old prefix (including marker and files)
      const toDelete: string[] = [key];
      marker = undefined;
      while (true) {
        if (!client) break;
        const res = await client.list({ prefix: key, marker, "max-keys": 1000 }, {}) as { objects?: Array<{ name: string }>; nextMarker?: string; isTruncated?: boolean };
        for (const o of (res.objects || [])) toDelete.push(o.name);
        if (!res.isTruncated || !res.nextMarker) break;
        marker = res.nextMarker;
      }
      if (toDelete.length > 0 && client) await client.deleteMulti(toDelete, { quiet: true });
      return NextResponse.json({ ok: true });
    } else {
      // rename file: copy to same folder with new name, then delete old
      const parent = key.split("/").slice(0, -1).join("/");
  const toKey = joinKey(parent, newName);
  if (!ctx.isAdmin && !enforceWithin(toKey, ctx.userRoot)) return NextResponse.json({ ok: false, message: 'forbidden' }, { status: 403 });
      if (toKey === key) return NextResponse.json({ ok: true });
      if (storageMode === 'local') {
        await renameKey(key, toKey);
      } else if (client) {
        await client.copy(toKey, key);
        await client.delete(key);
      }
      return NextResponse.json({ ok: true, key: toKey });
    }
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "rename failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
