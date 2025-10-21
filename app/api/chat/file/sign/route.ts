import { NextRequest, NextResponse } from 'next/server'
import { getOssClient } from '@/lib/oss'
import { fetchSystemSettings } from '@/lib/systemSettings'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  try {
    const data = await req.json().catch(()=> ({})) as { key?: string; expires?: number }
    const key = (data.key || '').trim()
    if(!key) return NextResponse.json({ ok:false, message:'缺少 key' }, { status:400 })
    const expires = Math.min(Math.max(data.expires || 600, 60), 3600) // 1min~1h
    let storageMode: 'oss' | 'local' = 'oss'
    try { const s = await fetchSystemSettings(); if (s['storage_mode'] === 'local') storageMode = 'local' } catch {}
    if (storageMode === 'local') {
      // 本地模式：返回未编码的 key，避免 next/image 再次编码导致 %252F
      const url = `/dashboard/files/api/view?key=${key}`
      return NextResponse.json({ ok:true, url, expires })
    } else {
      const client = getOssClient()
      const url = client.signatureUrl(key, { expires })
      return NextResponse.json({ ok:true, url, expires })
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : '签名失败'
    return NextResponse.json({ ok:false, message: msg }, { status:500 })
  }
}
