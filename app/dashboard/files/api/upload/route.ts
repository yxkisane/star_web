import { NextResponse } from "next/server";
import { getOssClient, joinKey } from "@/lib/oss";
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveStorageMode } from '@/lib/storageMode';
import { getFileUser, enforceWithin } from "../_guard";

export const runtime = "nodejs"; // need Node APIs

export async function POST(req: Request) {
  try {
  const ctx = await getFileUser();
  const form = await req.formData();
    const prefix = (form.get("prefix") as string | null) || "";
    const file = form.get("file") as File | null;
    const name = (form.get("name") as string | null) || (file?.name ?? "");
    if (!file || !name) return NextResponse.json({ ok: false, message: "missing file/name" }, { status: 400 });
  const arrayBuffer = await file.arrayBuffer();
  const key = joinKey(prefix, name);
    if (!ctx.isAdmin) {
      if (!enforceWithin(key, ctx.userRoot)) {
        return NextResponse.json({ ok: false, message: 'forbidden' }, { status: 403 });
      }
    }
  const storageMode = await resolveStorageMode();
    if (storageMode === 'local') {
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded');
      const fullPath = path.join(root, key);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, Buffer.from(arrayBuffer));
      return NextResponse.json({ ok: true, key, storage: 'local' });
    } else {
      const client = getOssClient();
      const contentType = ("type" in file && typeof (file as File).type === "string" && (file as File).type) ? (file as File).type : undefined;
      if (contentType) {
        await client.put(key, Buffer.from(arrayBuffer), { headers: { "Content-Type": contentType } });
      } else {
        await client.put(key, Buffer.from(arrayBuffer));
      }
      return NextResponse.json({ ok: true, key, storage: 'oss' });
    }
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "upload failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
