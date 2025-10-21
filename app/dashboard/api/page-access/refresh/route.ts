import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config'

export const dynamic = 'force-dynamic'

export async function POST() {
  const session = await getServerSession(authOptions)
  interface SessUser { dbid?: string | number; role?: string }
  const u = session?.user as unknown as SessUser | undefined
  const dbid = u?.dbid
  if (!session || !dbid) {
    return NextResponse.json({ ok: false, message: 'unauthenticated' }, { status: 401 })
  }
  // 管理员也支持差异（可自我限制）
  try {
    const r = await fetch(`${BACKEND_URL}/users/${dbid}/page-access`, { cache: 'no-store' })
    const d = await r.json().catch(() => ({}))
    const pages = (d?.ok && d.pages) ? d.pages : {}
    // 仅存储差异（后端已经只返回差异）
    const encoded = encodeURIComponent(JSON.stringify(pages))
    const res = NextResponse.json({ ok: true, pages })
    res.cookies.set({ name: 'pa', value: encoded, path: '/', httpOnly: true, maxAge: 300, sameSite: 'lax' })
    return res
  } catch {
    return NextResponse.json({ ok: false, message: 'fetch failed' }, { status: 500 })
  }
}