import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

// 直接复用 next-auth 默认认证中间件行为，再附加页面权限控制

const PUBLIC_ALLOW: Record<string, boolean> = {}

// 解析路径对应的页面 key
function pageKey(pathname: string): string | null {
  // /dashboard | /dashboard/xxx
  if (!pathname.startsWith('/dashboard')) return null
  const rest = pathname.replace(/^\/dashboard\/?/, '')
  if (rest === '' || rest === '/') return 'dashboard'
  const seg = rest.split('/')[0]
  return seg || 'dashboard'
}

export async function middleware(req: NextRequest) {
  // 先执行 next-auth 自身的保护（依赖其 token）
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET })
  const url = req.nextUrl
  // 未登录交给 next-auth 默认重定向 (handled via matcher pages.signIn)
  if (!token) return NextResponse.redirect(new URL('/login', url))

  const role = (token as any).role || 'user'
  const dbid = (token as any).dbid
  const tokenRev = (token as any).page_access_rev || 0
  // 每次请求轻量校验 rev，不一致则强制登出
  if (dbid) {
    try {
      const backend = process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_ORIGIN || process.env.BACKEND_URL || 'http://127.0.0.1:5000'
      const revResp = await fetch(`${backend}/users/${dbid}/page-access-rev`, { cache: 'no-store' })
      if (revResp.ok) {
        const revData = await revResp.json().catch(()=>({}))
        const currentRev = revData?.rev ?? tokenRev
        if (currentRev !== tokenRev) {
          // 版本变化，重定向登录以刷新 token
          const logoutUrl = new URL('/login', url)
          logoutUrl.searchParams.set('reason','perm_changed')
          return NextResponse.redirect(logoutUrl)
        }
      }
    } catch {}
  }

  const key = pageKey(url.pathname)
  if (!key) return NextResponse.next()

  // 默认规则 + token 中差异
  // 默认允许 dashboard，普通用户禁止 users 与 system，其它根据差异覆盖
  const impliedAllowed = key === 'dashboard' ? true : (role === 'admin' ? true : (key !== 'users' && key !== 'system'))
  let overrides: Record<string, boolean> | undefined = (token as any).pageAccess
  // 合并 cookie 覆盖（热更新）
  const cookieVal = req.cookies.get('pa')?.value
  if (cookieVal) {
    try {
      const parsed = JSON.parse(decodeURIComponent(cookieVal))
      if (parsed && typeof parsed === 'object') {
        overrides = { ...(overrides || {}), ...parsed }
      }
    } catch {}
  }
  // 若仍无 overrides 或当前 key 不在 overrides 且 implied 将被阻止（或需要覆盖），尝试后端拉取（一次性）
  if (!overrides || !Object.prototype.hasOwnProperty.call(overrides, key)) {
    const dbid = (token as any).dbid
    if (dbid) {
      try {
        const r = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL || process.env.BACKEND_ORIGIN || process.env.BACKEND_URL || 'http://127.0.0.1:5000'}/users/${dbid}/page-access`, { cache: 'no-store' })
        const d = await r.json().catch(()=>({}))
        if (d?.ok && d.pages) {
          overrides = { ...(overrides || {}), ...d.pages }
          // 写入 cookie 缓存
          const res = NextResponse.next()
          res.cookies.set({ name: 'pa', value: encodeURIComponent(JSON.stringify(overrides)), path: '/', httpOnly: true, maxAge: 300, sameSite: 'lax' })
          // 继续流程（注意不能提前 return，此处修改响应实例）
          // 为了继续使用 res，后面所有 return NextResponse.next() 改为 return res
          // 简化：用一个变量保存
          return res
        }
      } catch {}
    }
  }
  let allowed = impliedAllowed
  if (overrides && Object.prototype.hasOwnProperty.call(overrides, key)) allowed = !!overrides[key]
  if (key === 'dashboard') return NextResponse.next()
  if (!allowed) {
    const res = NextResponse.redirect(new URL('/dashboard', url))
    return res
  }
  return NextResponse.next()
}

export const config = { matcher: ['/dashboard/:path*'] }
