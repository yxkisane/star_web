import "server-only";
import fs from 'node:fs/promises';
import path from 'node:path';

export function localRoot() {
  return process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded');
}

export function sanitizeKey(key: string) {
  return key.replace(/^\/+/, '');
}

export function fullPathFor(key: string) {
  const root = localRoot();
  const safe = sanitizeKey(key);
  const full = path.join(root, safe);
  const rel = path.relative(root, full);
  if (rel.startsWith('..')) throw new Error('path escape');
  return full;
}

export async function ensureDir(dirKey: string) {
  const full = fullPathFor(dirKey);
  await fs.mkdir(full, { recursive: true });
}

export async function listPrefix(prefix: string) {
  const root = localRoot();
  const safePrefix = sanitizeKey(prefix);
  const baseDir = path.join(root, safePrefix);
  const rel = path.relative(root, baseDir);
  if (rel.startsWith('..')) throw new Error('path escape');
  let entries: string[] = [];
  try {
    entries = await fs.readdir(baseDir, { withFileTypes: true }).then(ds => ds.map(d => d.name));
  } catch {
    return { prefixes: [], files: [] as Array<{ key: string; size: number }> };
  }
  const prefixes: string[] = [];
  const files: Array<{ key: string; size: number }> = [];
  for (const name of entries) {
    const full = path.join(baseDir, name);
    try {
      const st = await fs.stat(full);
      if (st.isDirectory()) {
        const k = (safePrefix ? safePrefix.replace(/\/+$/,'') + '/' : '') + name + '/';
        prefixes.push(k);
      } else if (st.isFile()) {
        const k = (safePrefix ? safePrefix.replace(/\/+$/,'') + '/' : '') + name;
        files.push({ key: k, size: st.size });
      }
    } catch {}
  }
  return { prefixes, files };
}

export async function renameKey(oldKey: string, newKey: string) {
  const oldPath = fullPathFor(oldKey);
  const newPath = fullPathFor(newKey);
  await fs.mkdir(path.dirname(newPath), { recursive: true });
  await fs.rename(oldPath, newPath);
}

export async function deleteKey(targetKey: string) {
  const full = fullPathFor(targetKey);
  try {
    const st = await fs.stat(full);
    if (st.isDirectory()) {
      await fs.rm(full, { recursive: true, force: true });
    } else {
      await fs.unlink(full);
    }
  } catch {}
}

export async function copyRecursive(srcKey: string, destKey: string) {
  const srcPath = fullPathFor(srcKey);
  const destPath = fullPathFor(destKey);
  const st = await fs.stat(srcPath);
  if (st.isDirectory()) {
    await fs.mkdir(destPath, { recursive: true });
    const entries = await fs.readdir(srcPath, { withFileTypes: true });
    for (const e of entries) {
      const childSrc = srcKey.replace(/\/+$/, '') + '/' + e.name + (e.isDirectory() ? '/' : '');
      const childDest = destKey.replace(/\/+$/, '') + '/' + e.name + (e.isDirectory() ? '/' : '');
      await copyRecursive(childSrc, childDest);
    }
  } else {
    await fs.mkdir(path.dirname(destPath), { recursive: true });
    await fs.copyFile(srcPath, destPath);
  }
}
