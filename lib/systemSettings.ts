import "server-only";

let cache: { data: Record<string,string>; ts: number } | null = null;
const TTL = 10_000; // 10s simple cache

export async function fetchSystemSettings(): Promise<Record<string,string>> {
  const now = Date.now();
  if (cache && now - cache.ts < TTL) return cache.data;
  const backend = process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_ORIGIN || process.env.BACKEND_URL || 'http://127.0.0.1:5000';
  try {
    const r = await fetch(`${backend}/system/settings`, { cache: 'no-store' });
    const d = await r.json().catch(()=>({}));
    if (d?.ok && d.settings) {
      cache = { data: d.settings, ts: now };
      return d.settings;
    }
  } catch {}
  return {};
}
