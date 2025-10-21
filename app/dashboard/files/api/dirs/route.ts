import { NextResponse } from "next/server";
import { getOssClient, normalizePrefix } from "@/lib/oss";
import { resolveStorageMode } from '@/lib/storageMode';
import { getFileUser } from "../_guard";
import type { Dirent } from 'node:fs';

// 列出从根开始的所有目录前缀（以 "/" 结尾），包含各层级子目录。
// 返回示例：{"ok":true, "dirs":["", "a/", "a/b/", "c/"]}
export async function GET(req: Request) {
  try {
  const { searchParams } = new URL(req.url);
  const ctx = await getFileUser();
    const maxTotal = Math.min(parseInt(searchParams.get("max") || "5000", 10) || 5000, 20000);

    const storageMode = await resolveStorageMode();
    if (storageMode === 'local') {
      // Local: build directory list by walking filesystem (simplified: reuse listPrefix recursively)
      // For performance, we'll manually BFS using node fs APIs.
      const fs = await import('node:fs/promises');
      const path = await import('node:path');
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded');
      const start = normalizePrefix(ctx.isAdmin ? '' : ctx.userRoot);
      const dirs: string[] = [start];
      const queue: string[] = [start];
      while (queue.length) {
        const cur = queue.shift() as string;
        const full = path.join(root, cur);
  let entries: Dirent[] = [];
        try { entries = await fs.readdir(full, { withFileTypes: true }); } catch { continue; }
        for (const e of entries) {
          if (e.isDirectory()) {
            const child = (cur ? cur : '') + e.name + '/';
            dirs.push(child);
            queue.push(child);
          }
        }
        if (dirs.length > 5000) break; // safety cap
      }
      const filtered = ctx.isAdmin ? dirs : dirs.filter(d => d === ctx.userRoot || d.startsWith(ctx.userRoot));
      return NextResponse.json({ ok: true, dirs: Array.from(new Set(filtered)) });
    }
    const client = getOssClient();
    const allDirs: string[] = []; // 不含根目录，根目录用空字符串表示

    // BFS 队列，使用空字符串表示根
  const queue: string[] = [ctx.isAdmin ? "" : ctx.userRoot];
    while (queue.length > 0 && allDirs.length < maxTotal) {
      const current = queue.shift() as string; // 当前前缀（可能为 ""）
      const prefix = normalizePrefix(current);

      // 分页列出当前前缀的直接子目录
      let marker: string | undefined = undefined;
      do {
        const res = (await client.list({ prefix, delimiter: "/", marker, "max-keys": 1000 }, {})) as unknown as {
          prefixes?: string[];
          nextMarker?: string;
          isTruncated?: boolean;
        };
        const children = (res.prefixes || []) as string[];
        for (const p of children) {
          if (!allDirs.includes(p)) {
            allDirs.push(p);
            // p 已经是带斜杠结尾的全路径前缀
            if (allDirs.length < maxTotal) {
              queue.push(p);
            }
          }
        }
        marker = res.isTruncated ? res.nextMarker : undefined;
      } while (marker && allDirs.length < maxTotal);
    }

    // 结果包含根目录（用空字符串表示），其余目录按照字典序排序
    let sorted = Array.from(new Set(allDirs)).sort((a, b) => a.localeCompare(b));
    if (!ctx.isAdmin) {
      // 仅暴露用户根以及其下子目录
      sorted = sorted.filter(d => d === ctx.userRoot || d.startsWith(ctx.userRoot));
    }
    const dirs = ctx.isAdmin ? ["", ...sorted] : [ctx.userRoot, ...sorted.filter(d => d !== ctx.userRoot)];
    return NextResponse.json({ ok: true, dirs });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "dirs failed";
    return NextResponse.json({ ok: false, message }, { status: 500 });
  }
}
