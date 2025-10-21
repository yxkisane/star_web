import { NextResponse } from "next/server";
import { getOssClient, joinKey } from "@/lib/oss";
import { getFileUser, enforceWithin } from "../_guard";
import { resolveStorageMode } from '@/lib/storageMode';
import { ensureDir } from '@/lib/localfs';

export async function POST(req: Request) {
  try {
  const ctx = await getFileUser();
  const body = await req.json();
    const { prefix = "", name } = body || {};
    if (!name) return NextResponse.json({ ok: false, message: "missing name" }, { status: 400 });
  const key = joinKey(prefix, name.replace(/\/+$/g, "") + "/");
  if (!ctx.isAdmin && !enforceWithin(key, ctx.userRoot)) return NextResponse.json({ ok: false, message: 'forbidden' }, { status: 403 });
  const storageMode = await resolveStorageMode();
    if (storageMode === 'local') {
      await ensureDir(key);
    } else {
      const client = getOssClient();
      await client.put(key, Buffer.from(""));
    }
    return NextResponse.json({ ok: true, key });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "mkdir failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
