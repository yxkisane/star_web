import { NextResponse } from "next/server";
import { getOssClient, joinKey } from "@/lib/oss";
import { getFileUser, enforceWithin } from "../_guard";
import { resolveStorageMode } from '@/lib/storageMode';
import { copyRecursive, deleteKey } from '@/lib/localfs';

export async function POST(req: Request) {
  try {
  const ctx = await getFileUser();
  const rawBody: unknown = await req.json();
  interface MoveBody { keys?: string[]; toPrefix?: string }
  const { keys = [], toPrefix = "" } = (rawBody as MoveBody) || {};
    if (!Array.isArray(keys) || keys.length === 0) return NextResponse.json({ ok: false, message: "missing keys" }, { status: 400 });
    // protect avatar folder from being moved
    if (keys.some((k) => k === "avatar/" || k === "avatar")) {
      return NextResponse.json({ ok: false, message: "avatar 目录为受保护资源，禁止移动" }, { status: 403 });
    }
  const storageMode = await resolveStorageMode();
  const client = storageMode === 'oss' ? getOssClient() : null;

    // helper: move a single file key to new prefix
    const moveFile = async (fileKey: string, destPrefix: string) => {
      if (!ctx.isAdmin && (!enforceWithin(fileKey, ctx.userRoot) || !enforceWithin(destPrefix, ctx.userRoot))) {
        throw new Error('forbidden');
      }
      const name = fileKey.split("/").pop() || fileKey;
      const toKey = joinKey(destPrefix, name);
      if (storageMode === 'local') {
        await copyRecursive(fileKey, toKey); // copy file
        await deleteKey(fileKey);
      } else if (client) {
        await client.copy(toKey, fileKey);
        await client.delete(fileKey);
      }
    };

    // helper: move a folder (prefix ending with '/') to destPrefix/newName/
    const moveFolder = async (folderKey: string, destPrefix: string) => {
      if (!ctx.isAdmin && (!enforceWithin(folderKey, ctx.userRoot) || !enforceWithin(destPrefix, ctx.userRoot))) {
        throw new Error('forbidden');
      }
      const trimmed = folderKey.replace(/\/+$/g, "");
      const baseName = trimmed.split("/").pop() || trimmed;
      const newPrefix = joinKey(destPrefix, baseName + "/");
      if (storageMode === 'local') {
        await copyRecursive(folderKey, newPrefix);
        await deleteKey(folderKey);
        return;
      }

  if (client) await client.copy(newPrefix, folderKey).catch(() => {});

      // copy all objects under old prefix to new prefix
      let marker: string | undefined = undefined;
      while (true) {
        if (!client) return;
        const res = await client.list({ prefix: folderKey, marker, "max-keys": 1000 }, {}) as { objects?: Array<{ name: string }>; nextMarker?: string; isTruncated?: boolean };
        for (const o of (res.objects || [])) {
          const rest = o.name.slice(folderKey.length);
          const toKey = newPrefix + rest;
          await client.copy(toKey, o.name);
        }
        if (!res.isTruncated || !res.nextMarker) break;
        marker = res.nextMarker;
      }

      // delete old prefix contents (including marker)
      const toDelete: string[] = [folderKey];
      marker = undefined;
      while (true) {
      if (!client) return;
      const res = await client.list({ prefix: folderKey, marker, "max-keys": 1000 }, {}) as { objects?: Array<{ name: string }>; nextMarker?: string; isTruncated?: boolean };
        for (const o of (res.objects || [])) toDelete.push(o.name);
        if (!res.isTruncated || !res.nextMarker) break;
        marker = res.nextMarker;
      }
      if (toDelete.length && client) await client.deleteMulti(toDelete, { quiet: true });
    };

    for (const key of keys) {
      if (key.endsWith("/")) {
        await moveFolder(key, toPrefix);
      } else {
        await moveFile(key, toPrefix);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "move failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
