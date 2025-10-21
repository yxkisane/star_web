import { NextResponse } from "next/server";
import { getOssClient } from "@/lib/oss";
import { fetchSystemSettings } from '@/lib/systemSettings';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rangeHeader = req.headers.get("range") || req.headers.get("Range") || "";
    let key = searchParams.get("key");
    if (!key) return NextResponse.json({ ok: false, message: "missing key" }, { status: 400 });
    // 处理可能的双层编码 chat%252F... => chat%2F... => chat/... 
    try {
      if (/%25/i.test(key)) { // 包含 "%25" 说明可能再次编码
        const once = decodeURIComponent(key);
        if (!once.includes('%')) key = once; // decode 后已无 % 视为完成
        else {
          const twice = decodeURIComponent(once);
          if (twice && twice.indexOf('%') === -1) key = twice;
        }
      }
    } catch {}
    // Disallow directory access
    if (key.endsWith("/")) return NextResponse.json({ ok: false, message: "cannot view a directory" }, { status: 400 });
    let storageMode: 'oss' | 'local' = 'oss';
    try {
      const settings = await fetchSystemSettings();
      if (settings['storage_mode'] === 'local') storageMode = 'local';
    } catch {}

  // 头像 key（允许可选 .jpg 后缀）及站点 logo key（logo/<name> 可无扩展）
  const isAvatarKey = /^(chat\/(group_avatars|user_avatars)\/[A-Za-z0-9_-]+)(\.jpg)?$/i.test(key)
  const isSiteLogoKey = /^logo\/[A-Za-z0-9_-]+(\.jpg)?$/i.test(key)
  const avatarBase = isAvatarKey ? key.replace(/^(chat\/(?:group_avatars|user_avatars)\/)/i,'').replace(/\.jpg$/i,'') : ''
  if (storageMode === 'local') {
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded');
      const fullPath = path.join(root, key);
      try {
        const stat = await fs.stat(fullPath);
        if (!stat.isFile()) return NextResponse.json({ ok: false, message: 'not a file' }, { status: 400 });
        const totalSize = stat.size;
        const ext = path.extname(fullPath).toLowerCase();
        // Basic audio / image / generic types
        const audioMap: Record<string, string> = {
          '.mp3': 'audio/mpeg',
          '.m4a': 'audio/mp4',
          '.aac': 'audio/aac',
          '.flac': 'audio/flac',
          '.wav': 'audio/wav',
          '.ogg': 'audio/ogg',
          '.oga': 'audio/ogg',
          '.opus': 'audio/ogg',
          '.webm': 'audio/webm'
        };
        const imageMap: Record<string, string> = {
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.jpeg': 'image/jpeg',
          '.gif': 'image/gif',
          '.webp': 'image/webp',
          '.bmp': 'image/bmp',
          '.svg': 'image/svg+xml',
          '.avif': 'image/avif',
          '.ico': 'image/x-icon'
        };
        const videoMap: Record<string, string> = {
          '.mp4': 'video/mp4',
          '.webm': 'video/webm',
          '.ogv': 'video/ogg'
        };
        const textMap: Record<string, string> = {
          '.txt': 'text/plain',
          '.log': 'text/plain',
          '.json': 'application/json',
          '.md': 'text/markdown',
          '.markdown': 'text/markdown',
          '.csv': 'text/csv',
          '.pdf': 'application/pdf'
        };
        let ct = imageMap[ext] || videoMap[ext] || audioMap[ext] || textMap[ext] || 'application/octet-stream';
        if ((isAvatarKey || isSiteLogoKey) && !ext) {
          ct = 'image/jpeg';
        }
        if (rangeHeader && /^bytes=/i.test(rangeHeader)) {
          // Parse Range header
          const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
          if (m) {
            let start = m[1] ? parseInt(m[1], 10) : NaN;
            let end = m[2] ? parseInt(m[2], 10) : NaN;
            if (Number.isNaN(start) && Number.isNaN(end)) { start = 0; end = totalSize - 1; }
            else if (Number.isNaN(start)) { // suffix
              const length = Math.min(end, totalSize);
              start = Math.max(0, totalSize - length);
              end = totalSize - 1;
            } else if (Number.isNaN(end)) { end = totalSize - 1; }
            start = Math.max(0, Math.min(start, totalSize - 1));
            end = Math.max(start, Math.min(end, totalSize - 1));
            const chunkLen = end - start + 1;
            const stream = fsSync.createReadStream(fullPath, { start, end });
            return new Response(stream as unknown as BodyInit, {
              status: 206,
              headers: {
                'Content-Type': ct,
                'Content-Length': String(chunkLen),
                'Content-Range': `bytes ${start}-${end}/${totalSize}`,
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'no-store'
              }
            });
          }
        }
        // Full file response
        const nodeBuf = await fs.readFile(fullPath);
        const buf = new Uint8Array(nodeBuf);
        const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return new Response(ab, {
          status: 200,
          headers: {
            'Content-Type': ct,
            'Content-Length': String(buf.byteLength),
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          }
        });
      } catch {
        // fallback 区域：处理各种旧/不一致命名：
        // 1. 旧群头像：chat/group_avatars/<timestamp>_<rand>_<code>.jpg （我们基于 code 查找 *_<code>.jpg）
        // 2. 旧文件仍保留扩展或数据库去掉扩展导致 ext / no-ext 不匹配
        // 3. 早期随机 16hex 直接存文件名（带 .jpg）或无下划线结构
        if (isAvatarKey) {
          const groupDir = path.join(root, 'chat/group_avatars');
          const userDir = path.join(root, 'chat/user_avatars');
          const isGroup = key.startsWith('chat/group_avatars/');
          const dir = isGroup ? groupDir : userDir;
          try {
            const entries = await fs.readdir(dir);
            let candidate: string | undefined;
            // 优先策略：
            // a) 精确匹配 avatarBase(.jpg) —— 数据库存无扩展，但磁盘存在 base.jpg
            candidate = entries.find(n => n === `${avatarBase}.jpg`) || entries.find(n => n === avatarBase);
            // b) 下划线 legacy *_<code>.jpg
            if (!candidate && isGroup) {
              candidate = entries.find(n => n.endsWith(`_${avatarBase}.jpg`));
            }
            // c) 其它：扩展剥离后相等
            if (!candidate) {
              candidate = entries.find(n => n.replace(/\.(jpg|jpeg|png)$/i,'') === avatarBase);
            }
            if (candidate) {
              const legacyFull = path.join(dir, candidate);
              // 若找到的是 *_<code>.jpg 类型且我们当前请求的是稳定 key，复制一份稳定副本（无扩展）
              if (isGroup && /.+_.+_.+\.jpg$/i.test(candidate) && avatarBase && candidate.endsWith(`_${avatarBase}.jpg`)) {
                const stableNoExt = path.join(dir, avatarBase);
                try { await fs.stat(stableNoExt); } catch { try { await fs.copyFile(legacyFull, stableNoExt); } catch {} }
              }
              const bufNode = await fs.readFile(legacyFull);
              const buf = new Uint8Array(bufNode);
              return new Response(buf, { status: 200, headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(buf.byteLength), 'Cache-Control': 'no-store', 'X-Legacy-Avatar': '1' } });
            }
          } catch {}
        }
        return NextResponse.json({ ok: false, message: 'not found' }, { status: 404 });
      }
    }
  const client = getOssClient();

  interface OssHeadResult { res?: { headers?: Record<string, string | undefined> } }
  // Get metadata (size, content-type)
  let head: OssHeadResult | null = null;
  let headersFromHead: Record<string,string|undefined> = {};
    let totalSize = NaN; let contentType = 'application/octet-stream';
    try {
  head = await client.head(key) as OssHeadResult;
  headersFromHead = head?.res?.headers || {};
      totalSize = Number(headersFromHead["content-length"] || headersFromHead["Content-Length"] || NaN);
      contentType = headersFromHead["content-type"] || headersFromHead["Content-Type"] || "application/octet-stream";
  } catch {
      // OSS fallback：与本地类似，尝试：精确 base(.jpg) / legacy *_<code>.jpg / 去扩展匹配
  if (isAvatarKey) {
        const isGroup = key.startsWith('chat/group_avatars/');
        const prefix = isGroup ? 'chat/group_avatars/' : 'chat/user_avatars/';
        const base = avatarBase;
        try {
          // 限制列表数量，避免过大；可多次扩展（此处一次 300）
          const listed = await client.list({ prefix, 'max-keys': 300 }, { timeout: 3000 });
          const objects = (listed?.objects || []) as Array<{ name: string }>;
          let legacyObjName: string | undefined;
          legacyObjName = objects.find(o => o.name === `${prefix}${base}.jpg`)?.name
            || objects.find(o => o.name === `${prefix}${base}`)?.name;
          if (!legacyObjName && isGroup) {
            legacyObjName = objects.find(o => o.name.endsWith(`_${base}.jpg`))?.name;
          }
          if (!legacyObjName) {
            legacyObjName = objects.find(o => o.name.replace(/\.(jpg|jpeg|png)$/i,'') === `${prefix}${base}`.replace(/\.(jpg|jpeg|png)$/i,''))?.name;
          }
          if (legacyObjName) {
            // 若找到 *_<code>.jpg 且当前 key 为稳定形式，复制
            if (isGroup && legacyObjName.endsWith(`_${base}.jpg`)) {
              (async () => { try { await client.copy(`${prefix}${base}`, legacyObjName); } catch {} })();
            }
            const legacyObj = await client.get(legacyObjName);
            const lbuf = new Uint8Array(legacyObj.content);
            return new Response(lbuf, { status: 200, headers: new Headers({ 'Content-Type':'image/jpeg','Content-Length': String(lbuf.byteLength),'Cache-Control':'no-store','X-Legacy-Avatar':'1' }) });
          }
        } catch {}
      }
      return NextResponse.json({ ok:false, message:'not found' }, { status:404 });
    }

    // If has Range header and we know size, serve partial content
    if (rangeHeader && Number.isFinite(totalSize) && totalSize > 0) {
      // Parse simple single range: bytes=start-end | bytes=start- | bytes=-suffix
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!m) {
        return new Response(null, {
          status: 416,
          headers: new Headers({
            "Content-Range": `bytes */${totalSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store",
          }),
        });
      }
      let start = m[1] ? parseInt(m[1], 10) : NaN;
      let end = m[2] ? parseInt(m[2], 10) : NaN;
      if (Number.isNaN(start) && Number.isNaN(end)) {
        start = 0; end = totalSize - 1;
      } else if (Number.isNaN(start)) {
        // suffix: last 'end' bytes
        const length = Math.min(end, totalSize);
        start = Math.max(0, totalSize - length);
        end = totalSize - 1;
      } else if (Number.isNaN(end)) {
        end = totalSize - 1;
      }
      start = Math.max(0, Math.min(start, totalSize - 1));
      end = Math.max(start, Math.min(end, totalSize - 1));
      const chunkLen = end - start + 1;

  // ali-oss 支持在第二参数传入 options，其中包含 headers
  interface OssGetResult { content: Buffer; res: { headers: Record<string, string | undefined> } }
  const ranged = (await client.get(key, { headers: { Range: `bytes=${start}-${end}` } })) as unknown as OssGetResult;
      const buf = new Uint8Array(ranged.content);
      // Fallback mime guess by extension if generic
      const extLower = path.extname(key).toLowerCase();
      if ((contentType === 'application/octet-stream' || !contentType) && extLower) {
        const audioMap: Record<string,string> = {
          '.mp3':'audio/mpeg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.wav':'audio/wav','.ogg':'audio/ogg','.oga':'audio/ogg','.opus':'audio/ogg','.webm':'audio/webm'
        };
        if (audioMap[extLower]) contentType = audioMap[extLower];
      }
      return new Response(buf, {
        status: 206,
        headers: new Headers({
          "Content-Type": contentType,
          "Content-Length": String(chunkLen),
          "Content-Range": `bytes ${start}-${end}/${totalSize}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "no-store",
        }),
      });
    }

    // Fallback to full content (include Content-Length and Accept-Ranges)
  interface OssGetResult { content: Buffer; res: { headers: Record<string, string | undefined> } }
  const full = (await client.get(key)) as unknown as OssGetResult;
    const fullBuf = new Uint8Array(full.content);
    const knownLen = Number.isFinite(totalSize) && totalSize > 0 ? totalSize : fullBuf.byteLength;
  let finalType = contentType || full.res.headers["content-type"] || "application/octet-stream";
  if (finalType === 'application/octet-stream') {
    const extLower = path.extname(key).toLowerCase();
  const audioMap: Record<string,string> = {
      '.mp3':'audio/mpeg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.wav':'audio/wav','.ogg':'audio/ogg','.oga':'audio/ogg','.opus':'audio/ogg','.webm':'audio/webm'
    };
    const imageMap: Record<string,string> = {
      '.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.bmp':'image/bmp','.svg':'image/svg+xml','.avif':'image/avif','.ico':'image/x-icon'
    };
  const videoMap: Record<string,string> = { '.mp4':'video/mp4','.webm':'video/webm','.ogv':'video/ogg' };
  const textMap: Record<string,string> = { '.txt':'text/plain','.log':'text/plain','.json':'application/json','.md':'text/markdown','.markdown':'text/markdown','.csv':'text/csv','.pdf':'application/pdf' };
    if (imageMap[extLower]) finalType = imageMap[extLower];
    else if (audioMap[extLower]) finalType = audioMap[extLower];
  else if (videoMap[extLower]) finalType = videoMap[extLower];
  else if (textMap[extLower]) finalType = textMap[extLower];
  }
  if (isAvatarKey || isSiteLogoKey) finalType = 'image/jpeg'
    return new Response(fullBuf, {
      status: 200,
      headers: new Headers({
        "Content-Type": finalType,
        "Content-Length": String(knownLen),
        "Accept-Ranges": "bytes",
        "Cache-Control": "no-store",
      }),
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "view failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
