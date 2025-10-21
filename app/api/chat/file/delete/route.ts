import { NextRequest, NextResponse } from 'next/server'
import { getOssClient } from '@/lib/oss'
import { fetchSystemSettings } from '@/lib/systemSettings'
import fs from 'node:fs/promises'
import path from 'node:path'

export const runtime = 'nodejs'

// 删除 OSS 对象（仅凭 key）
export async function POST(req: NextRequest) {
  try {
    const data = await req.json().catch(()=> ({})) as { key?: string }
    const key = (data.key || '').trim()
    if(!key) return NextResponse.json({ ok:false, message:'缺少 key' }, { status:400 })
    // 仅允许 chat/ 前缀，避免误删
    if(!key.startsWith('chat/')) return NextResponse.json({ ok:false, message:'非法 key' }, { status:400 })
    let storageMode: 'oss' | 'local' = 'oss'
    try { const s = await fetchSystemSettings(); if (s['storage_mode'] === 'local') storageMode = 'local' } catch {}
    if (storageMode === 'local') {
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded')
      const full = path.join(root, key)
      try { await fs.unlink(full) } catch { /* ignore */ }
      return NextResponse.json({ ok:true, storage: 'local' })
    } else {
      const client = getOssClient()
      await client.delete(key)
      return NextResponse.json({ ok:true, storage: 'oss' })
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : '删除失败'
    return NextResponse.json({ ok:false, message: msg }, { status:500 })
  }
}
