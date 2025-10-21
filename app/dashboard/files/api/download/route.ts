import { NextResponse } from "next/server";
import { getOssClient } from "@/lib/oss";
import { fetchSystemSettings } from '@/lib/systemSettings';
import { fullPathFor } from '@/lib/localfs';
import fs from 'node:fs/promises';
import path from 'node:path';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get("key");
    if (!key) return NextResponse.json({ ok: false, message: "missing key" }, { status: 400 });
    let storageMode: 'oss' | 'local' = 'oss';
    try { const s = await fetchSystemSettings(); if (s['storage_mode'] === 'local') storageMode = 'local'; } catch {}
    if (storageMode === 'local') {
      try {
        const fp = fullPathFor(key);
        const nodeBuf = await fs.readFile(fp);
        const buf = new Uint8Array(nodeBuf);
        const ext = path.extname(fp).toLowerCase();
        const ct = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.gif' ? 'image/gif' : 'application/octet-stream';
        return new Response(buf, {
          status: 200,
          headers: new Headers({
            'Content-Type': ct,
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(key.split("/").pop() || 'file')}`,
          })
        });
      } catch {
        return NextResponse.json({ ok: false, message: 'not found' }, { status: 404 });
      }
    } else {
      const client = getOssClient();
      const res = (await client.get(key)) as unknown as {
        content: Buffer;
        res: { headers: Record<string, string | undefined> };
      };
      const buf = new Uint8Array(res.content);
      return new Response(buf, {
        status: 200,
        headers: new Headers({
          "Content-Type": res.res.headers["content-type"] || "application/octet-stream",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(key.split("/").pop() || "file")}`,
        }),
      });
    }
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "download failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
