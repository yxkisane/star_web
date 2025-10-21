"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { Home, BarChart, Users, Settings, Folder, List, ChevronsUpDown, LogOut, MessageSquare, Wrench } from "lucide-react"
// 移除未使用的 useState, 直接使用 React.useEffect
import { useSession, signOut } from "next-auth/react"
import { cn } from "@/lib/utils"
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config'
import { resolveAvatar } from '@/components/chat/avatarResolver'
import { UserRow } from "@/components/layout/user-row"
import {
  Sidebar as UISidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const baseItems = [
  { href: "/dashboard", title: "概览", icon: Home },
  { href: "/dashboard/analytics", title: "分析", icon: BarChart },
  { href: "/dashboard/files", title: "文件", icon: Folder },
  { href: "/dashboard/records", title: "记录", icon: List },
  { href: "/dashboard/chat", title: "聊天", icon: MessageSquare, chat: true },
  { href: "/dashboard/settings", title: "设置", icon: Settings },
]

export function AppSidebar({ role: roleProp }: { role?: string }) {
  useSidebar()
  const pathname = usePathname()
  const { data: session } = useSession()
  const role = roleProp || ((session?.user as unknown as { role?: string })?.role || "user")
  const nameFromSession = session?.user?.name ?? session?.user?.email ?? "用户"
  const email = session?.user?.email ?? ""
  const uid = (session?.user && (session.user as unknown as { uid?: string }).uid) || undefined
  const [profile, setProfile] = React.useState<{ name?: string | null; avatar?: string | null; qq?: string | null } | null>(null)

  // 记录头像版本用于 cache bust
  const [avatarVersion, setAvatarVersion] = React.useState(0)

  React.useEffect(() => {
    let mounted = true
    async function load() {
      if (!email && !uid) return
      try {
        const qs = uid ? `uid=${encodeURIComponent(uid)}` : `email=${encodeURIComponent(email)}`
        const r = await fetch(`${BACKEND_URL}/profile?${qs}`)
        const d = await r.json()
        if (mounted && d?.ok) {
          const av: string | null = d.user?.avatar || null
          const qq: string | null = d.user?.qq || null
          setProfile({ name: d.user?.name, avatar: av, qq })
          setAvatarVersion(v => v + 1)
        }
      } catch {}
    }
    load()
    const onUpdated = () => load()
    window.addEventListener("profile-updated", onUpdated)
    return () => {
      mounted = false
      window.removeEventListener("profile-updated", onUpdated)
    }
  }, [email, uid])

  // 跨标签或其它源更新时，同步头像（监听 storage）
  React.useEffect(() => {
    async function refresh() {
      if (!email && !uid) return
      try {
        const qs = uid ? `uid=${encodeURIComponent(uid)}` : `email=${encodeURIComponent(email)}`
        const r = await fetch(`${BACKEND_URL}/profile?${qs}`)
        const d = await r.json()
        if (d?.ok) {
          const av: string | null = d.user?.avatar || null
          const qq: string | null = d.user?.qq || null
          setProfile({ name: d.user?.name, avatar: av, qq })
          setAvatarVersion(v => v + 1)
        }
      } catch {}
    }
    const onStorage = (e: StorageEvent) => {
      if (!e) return
      if (e.key === "profile-updated" || e.key === "profile") {
        void refresh()
      }
    }
    window.addEventListener("storage", onStorage)
    return () => window.removeEventListener("storage", onStorage)
  }, [email, uid])

  const name = profile?.name || nameFromSession
  const finalAvatar = React.useMemo(() => {
    const raw = profile?.avatar?.trim()
    if (!raw) return undefined
    const resolved = resolveAvatar(raw) || raw
    const sep = resolved.includes('?') ? '&' : '?'
    return `${resolved}${sep}v=${avatarVersion}`
  }, [profile?.avatar, avatarVersion])

  type NavItem = { href: string; title: string; icon: React.ComponentType<{ className?: string }>; chat?: boolean; key?: string }
  interface SessionUserWithAccess { pageAccess?: Record<string, boolean> }
  const sessionAccess = React.useMemo<Record<string, boolean>>(() => ((session?.user as unknown as SessionUserWithAccess | undefined)?.pageAccess) || {}, [session?.user])
  const [overrideAccess, setOverrideAccess] = React.useState<Record<string, boolean> | null>(null)

  // 热更新：如果 session 中没有差异或用户刚刷新，尝试调用 refresh 获取最新差异（不会影响 cookie httpOnly 读取）
  React.useEffect(() => {
    let cancelled = false
    if (Object.keys(sessionAccess).length === 0) {
      ;(async () => {
        try {
          const r = await fetch('/dashboard/api/page-access/refresh', { method: 'POST' })
          const d = await r.json().catch(()=>({}))
          if (!cancelled && d?.ok && d.pages) setOverrideAccess(d.pages)
        } catch {}
      })()
    } else {
      setOverrideAccess(null)
    }
    return () => { cancelled = true }
  }, [sessionAccess])

  const pageAccess = React.useMemo(() => ({ ...sessionAccess, ...(overrideAccess || {}) }), [sessionAccess, overrideAccess])

  const items: NavItem[] = React.useMemo(() => baseItems.map(it => ({ ...it, key: it.href.replace('/dashboard/','') || 'dashboard' })) as NavItem[], [])
  const allowed = (key?: string) => {
    const k = key || ''
    const implied = role === 'admin' ? true : (k !== 'users' && k !== 'system')
  if (Object.prototype.hasOwnProperty.call(pageAccess, k)) return !!pageAccess[k]
    return implied
  }

  // 系统设置缓存（简易全局 fetch，可后续抽离到 context/provider）
  const [sys, setSys] = React.useState<{ site_title?: string; site_logo?: string } | null>(null)
  React.useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/system/settings`)
        const d = await r.json().catch(()=>({}))
        if (mounted && d?.ok) setSys(d.settings || null)
      } catch {}
    })()
    return () => { mounted = false }
  }, [])

  const siteTitle = sys?.site_title || 'Star 管理后台'
  // 站点 logo 解析逻辑复用头像逻辑：支持绝对 URL / 已经是 view 接口 URL / 存储 key (logo/* chat/* 等)
  const rawLogo = sys?.site_logo?.trim() || ''
  const [siteLogoVersion, setSiteLogoVersion] = React.useState(0)
  // 当系统设置变化（例如设置页保存后可触发自定义事件）时刷新 logo 版本，避免缓存
  React.useEffect(() => {
    const handler = () => setSiteLogoVersion(v => v + 1)
    window.addEventListener('system-settings-updated', handler)
    return () => window.removeEventListener('system-settings-updated', handler)
  }, [])
  React.useEffect(() => { if (rawLogo) setSiteLogoVersion(v => v + 1) }, [rawLogo])
  const siteLogo = React.useMemo(() => {
    let base: string
    if (!rawLogo) {
      base = 'https://favicon.yandex.net/favicon/v2/https://www.google.com?size=32'
    } else if (/^logo\//.test(rawLogo)) {
      // 站点 logo：保持无扩展访问
      base = `/dashboard/files/api/view?key=${encodeURIComponent(rawLogo)}`
    } else {
      base = resolveAvatar(rawLogo) || rawLogo
    }
    const sep = base.includes('?') ? '&' : '?'
    return `${base}${sep}v=${siteLogoVersion}`
  }, [rawLogo, siteLogoVersion])
  const [siteLogoFailed, setSiteLogoFailed] = React.useState(false)
  const finalSiteLogo = siteLogoFailed ? '/favicon.ico' : siteLogo

  return (
    <UISidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className="data-[slot=sidebar-menu-button]:!p-2">
              <Link href={"/dashboard"} className="flex items-center gap-2">
                {/* 使用原生 img 避免 next/image 对动态 query key 优化产生 400 */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={finalSiteLogo} alt="Logo" width={20} height={20} className="rounded object-cover"
                  onError={() => { if (!siteLogoFailed) setSiteLogoFailed(true) }}
                />
                <span className="text-base font-semibold group-data-[collapsible=icon]:hidden">{siteTitle}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {[...items, ...(role === 'admin' ? [
                { href: "/dashboard/users", title: "用户", icon: Users, key: 'users' },
                { href: "/dashboard/system", title: "系统", icon: Wrench, key: 'system' }
              ] : [])]
                .filter(item => allowed(item.key))
                .map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive}>
                      <Link href={item.href} className={cn(isActive && "font-medium", 'relative flex items-center gap-2')}>                        
                        <Icon className="h-4 w-4" />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <Avatar className="h-8 w-8 rounded-lg" key={(finalAvatar || profile?.qq || "no-avatar") + avatarVersion}>
                    <AvatarImage
                      src={finalAvatar}
                      // 让组件自身根据 qq 生成 QQ 头像（当没有 src 时）
                      qq={!finalAvatar ? (profile?.qq || undefined) : undefined}
                      alt={name}
                      className="rounded-lg object-cover"
                      onError={(e) => {
                        // 若自定义头像加载失败且有 qq，回退到 qq 头像
                        if (profile?.qq) {
                          (e.currentTarget as HTMLImageElement).src = `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(profile.qq)}&s=100&v=${avatarVersion}`
                        }
                      }}
                    />
                    <AvatarFallback className="rounded-lg">{(name || "用").toString().slice(0,1).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-medium">{name}</span>
                    <span className="text-muted-foreground truncate text-xs">{email}</span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 group-data-[collapsible=icon]:hidden" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg" align="end" sideOffset={4}>
                <div className="p-2">
                  <UserRow name={name} email={email} avatar={profile?.avatar || null} qq={profile?.qq || null} compact />
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
                  <LogOut className="size-4" /> 退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </UISidebar>
  )
}
