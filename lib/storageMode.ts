import "server-only";
import { fetchSystemSettings } from '@/lib/systemSettings';

/**
 * Decide current storage mode.
 * Priority:
 * 1. system settings storage_mode=local forces local.
 * 2. If storage_mode not local but required OSS env vars missing -> fallback to local.
 * 3. Otherwise oss.
 */
export async function resolveStorageMode(): Promise<'oss' | 'local'> {
  let mode: 'oss' | 'local' = 'oss';
  try {
    const s = await fetchSystemSettings();
    if (s['storage_mode'] === 'local') mode = 'local';
  } catch {}
  if (mode === 'oss') {
    const id = process.env.NEXT_PRIVATE_OSS_ACCESS_KEY_ID || process.env.OSS_ACCESS_KEY_ID;
    const secret = process.env.NEXT_PRIVATE_OSS_ACCESS_KEY_SECRET || process.env.OSS_ACCESS_KEY_SECRET;
    const region = process.env.NEXT_PRIVATE_OSS_REGION || process.env.OSS_REGION;
    const bucket = process.env.NEXT_PRIVATE_OSS_BUCKET || process.env.OSS_BUCKET;
    if (!(id && secret && region && bucket)) {
      mode = 'local';
    }
  }
  return mode;
}
