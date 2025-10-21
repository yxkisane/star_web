"use client";

// 简单缓存 storage_mode，减少多次请求系统设置或签名
let __chatStorageMode: 'oss' | 'local' | null = null;
let __chatStorageModeFetchedAt = 0;
const MODE_TTL = 10_000;

async function ensureStorageMode(): Promise<'oss' | 'local'> {
  const now = Date.now();
  if (__chatStorageMode && now - __chatStorageModeFetchedAt < MODE_TTL) return __chatStorageMode;
  try {
    // 占位：如果未来提供轻量探测接口可在此替换；当前不执行请求避免未使用变量
  } catch {}
  // 为避免复杂，直接探测：尝试本地签名一个伪 key，如果返回的 url 含有 /dashboard/files/api/view 说明是 local
  try {
    const pr = await fetch('/api/chat/file/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'chat/_probe_' + Date.now() }) });
    const pj = await pr.json().catch(()=>null);
    if (pj?.ok && typeof pj.url === 'string' && pj.url.includes('/dashboard/files/api/view')) {
      __chatStorageMode = 'local';
      __chatStorageModeFetchedAt = now;
      return 'local';
    }
  } catch {}
  __chatStorageMode = 'oss';
  __chatStorageModeFetchedAt = now;
  return 'oss';
}

export async function getChatFileUrl(key: string): Promise<string> {
  if (/^https?:\/\//i.test(key)) return key;
  const mode = await ensureStorageMode();
  if (mode === 'local') {
  // 注意：本地模式不要再 encode，避免产生 chat%2F... 导致服务端找不到文件
  return `/dashboard/files/api/view?key=${key}`;
  } else {
    try {
      const r = await fetch('/api/chat/file/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
      const d = await r.json().catch(()=>null);
      if (d?.ok && d.url) return d.url;
    } catch {}
    return '';
  }
}

export async function signAndOpenFile(key: string){
  const url = await getChatFileUrl(key);
  if (url) { window.open(url, '_blank'); return true }
  return false;
}

export async function deleteFileByKey(key: string){
  try {
    const r = await fetch('/api/chat/file/delete', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key }) });
    return r.ok;
  } catch { return false }
}

// 判定是否可在浏览器内预览
export function isPreviewable(mime?: string, name?: string): boolean {
  const lower = (mime || '').toLowerCase();
  if (!lower && name) {
    const ext = name.split('.').pop()?.toLowerCase();
    if (ext && ['png','jpg','jpeg','gif','webp','bmp','svg','mp4','webm','ogg','mp3','wav','pdf','txt','log','json','md','markdown'].includes(ext)) return true;
  }
  if (!lower) return false;
  if (lower.startsWith('image/')) return true;
  if (lower.startsWith('video/')) return true;
  if (lower.startsWith('audio/')) return true;
  if (lower === 'application/pdf') return true;
  if (lower.startsWith('text/')) return true; // txt, md等
  if (lower === 'text/markdown') return true;
  return false;
}

// 根据 mime 或 key/url 推断合理后缀，确保文件名带后缀
export function ensureFileNameWithExt(name: string, mime?: string, keyOrUrl?: string): string {
  const hasDot = name.includes('.') && !name.endsWith('.');
  if (hasDot) return name; // 已有后缀则不处理
  const mm = (mime || '').toLowerCase();
  const byMime: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/bmp': 'bmp', 'image/svg+xml': 'svg',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogg',
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
    'application/pdf': 'pdf', 'text/plain': 'txt', 'application/zip': 'zip', 'application/x-zip-compressed': 'zip'
  };
  let ext = byMime[mm];
  if (!ext && keyOrUrl) {
    try {
      const u = new URL(keyOrUrl, typeof window!== 'undefined' ? window.location.origin : 'http://local');
      const pathname = u.pathname;
      const pExt = pathname.split('/').pop()?.split('.').pop();
      if (pExt && pExt.length <= 5) ext = pExt.toLowerCase();
    } catch { /* ignore */ }
  }
  if (!ext && name.includes('.')) {
    const nExt = name.split('.').pop();
    if (nExt) ext = nExt.toLowerCase();
  }
  if (!ext) return name; // 实在无法推断则保持原样
  return name.endsWith('.'+ext) ? name : `${name}.${ext}`;
}

// 触发浏览器下载（尽量使用 a[download]，跨域可能由浏览器决定行为）
export async function triggerDownload(url: string, filename?: string): Promise<void> {
  try {
    const a = document.createElement('a');
    a.href = url;
    if (filename) a.download = filename;
    a.rel = 'noopener';
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    // 兜底：打开新标签页
    try { window.open(url, '_blank'); } catch {}
  }
}