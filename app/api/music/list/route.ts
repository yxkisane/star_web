import { NextResponse } from "next/server"
import { getOssClient } from "@/lib/oss"
import { fetchSystemSettings } from '@/lib/systemSettings';
import fs from 'node:fs/promises';
import path from 'node:path';

const exts = new Set(["mp3","m4a","aac","flac","wav","ogg","oga","webm"]) as Set<string>

export async function GET() {
  try {
    let storageMode: 'oss' | 'local' = 'oss';
    try { const s = await fetchSystemSettings(); if (s['storage_mode'] === 'local') storageMode = 'local'; } catch {}
    const prefix = 'music/'
    let tracks: Array<{ name: string; url: string }> = []
    if (storageMode === 'local') {
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded');
      const musicDir = path.join(root, prefix);
      let entries: string[] = []
      try { entries = await fs.readdir(musicDir); } catch { entries = []; }
      for (const f of entries) {
        const full = path.join(musicDir, f);
        try {
          const st = await fs.stat(full);
          if (st.isFile()) {
            const ext = f.split('.').pop()?.toLowerCase() || '';
            if (ext && exts.has(ext)) {
              const key = prefix + f;
              tracks.push({ name: f, url: `/dashboard/files/api/view?key=${encodeURIComponent(key)}` });
            }
          }
        } catch {}
      }
    } else {
      const client = getOssClient();
      const res = (await client.list({ prefix, delimiter: '/', 'max-keys': 1000 }, {})) as unknown as { objects?: Array<{ name: string }> };
      const objects = (res.objects || []).filter(o => o.name && !o.name.endsWith('/'));
      tracks = objects
        .filter(o => exts.has((o.name.split('.').pop() || '').toLowerCase()))
        .map(o => {
          const parts = o.name.replace(/^\/+/, '').split('/');
          const file = parts[parts.length - 1] || o.name;
          return { name: file, url: `/dashboard/files/api/view?key=${encodeURIComponent(o.name)}` };
        });
    }
    return NextResponse.json({ ok: true, tracks })
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "list failed"
    return NextResponse.json({ ok: false, message }, { status: 500 })
  }
}
