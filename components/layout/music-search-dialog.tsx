"use client"
import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Loader2, Download, Play } from 'lucide-react'
import { API_BASE } from '@/lib/config'

interface Item { title: string; page_url?: string; choose?: number; word?: string; source?: string; page?: number; page_index?: number; page_size?: number }
interface ResolveResult { ok: boolean; download_url?: string; cover_url?: string; title?: string }

interface MusicSearchDialogProps {
  open: boolean
  onOpenChange: (o: boolean) => void
  onAdded: () => void // 已不再用于本地下载模式，保留以兼容调用方
  userUid?: string
}

export const MusicSearchDialog: React.FC<MusicSearchDialogProps> = ({ open, onOpenChange, onAdded, userUid }) => {
  const [q, setQ] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [items, setItems] = React.useState<Item[]>([])
  const [source, setSource] = React.useState<'local'|'netease'>('netease')
  const [resolving, setResolving] = React.useState<string | null>(null)
  // adding state 现在表示正在执行本地下载（显示加载状态）
  const [adding, setAdding] = React.useState<string | null>(null)
  // NetEase pagination & quality
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(10)
  const [quality, setQuality] = React.useState<number | undefined>(undefined)

  const sanitize = React.useCallback((name: string) => {
    let n = name.replace(/[\n\r]+/g, ' ').trim()
    n = n.replace(/[\\/:*?"<>|]+/g, '_')
    n = n.replace(/\s+/g, ' ').trim()
    return n || 'track'
  }, [])

  async function doSearch() {
    const kw = q.trim()
    if (!kw) { setItems([]); return }
    setLoading(true)
    try {
      if (source === 'local') {
        const r = await fetch(`${API_BASE}/music/search?q=${encodeURIComponent(kw)}`)
        const d = await r.json().catch(()=>null)
        if (d?.ok) setItems(d.items || [])
      } else {
        const params = new URLSearchParams({ q: kw, page: String(page), num: String(pageSize) })
        const r = await fetch(`${API_BASE}/music/netease/search?${params.toString()}`)
        const d = await r.json().catch(()=>null)
        if (d?.ok) setItems(d.items || [])
      }
    } finally { setLoading(false) }
  }

  async function persistToUserPlaylist(title: string, url: string, cover?: string | null) {
    if(!userUid) return
    try {
  await fetch(`${API_BASE}/music/user/add`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ title, url, cover_url: cover, uid: userUid }) })
    } catch {}
  }

  async function resolveAndAdd(it: Item, justPreview=false) {
    const resolvingKey = it.page_url || `${it.source||''}:${it.choose}`
    setResolving(resolvingKey)
    try {
      let d: ResolveResult | null = null
      if (source === 'local') {
        const r = await fetch(`${API_BASE}/music/resolve`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ page_url: it.page_url, title: it.title }) })
        d = await r.json().catch(()=>null) as ResolveResult | null
      } else {
        const r = await fetch(`${API_BASE}/music/netease/resolve`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ word: it.word, choose: it.choose, quality }) })
        d = await r.json().catch(()=>null) as ResolveResult | null
      }
      if (!d?.ok || !d.download_url) return
      if (justPreview) {
        // 直接通过自定义事件让全局播放器（PreviewMusicBridge）临时加入并播放，不保存到库
        try {
      const ev = new CustomEvent('music-preview', { detail: { name: it.title, url: d.download_url, cover: d.cover_url } })
          window.dispatchEvent(ev)
        } catch {}
        // 写入歌单（试听也加入）
  await persistToUserPlaylist(it.title, d.download_url, d.cover_url)
        return
      }
      // 本地下载：不再上传到服务器，直接触发浏览器下载
      setAdding(resolvingKey)
      try {
        const url = d.download_url
        // 尽量推断文件名
        const uLast = (() => { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || '') } catch { return '' } })()
        let baseName = sanitize(it.title || uLast || 'track')
        let ext = ''
        const mExt = /\.([A-Za-z0-9]{1,6})(?:$|[?#])/i.exec(uLast)
        if (mExt) {
          ext = '.' + mExt[1]
        } else if (/\.([A-Za-z0-9]{1,6})(?:$|[?#])/i.test(url)) {
          // already has ext at end of URL
          const m2 = /\.([A-Za-z0-9]{1,6})(?:$|[?#])/i.exec(url)
          if (m2) ext = '.' + m2[1]
        } else {
          ext = '.mp3'
        }
        if (!baseName.toLowerCase().endsWith(ext.toLowerCase())) baseName += ext
        const a = document.createElement('a')
        a.href = url
        a.download = baseName
        a.rel = 'noopener'
        a.style.display = 'none'
        document.body.appendChild(a)
        a.click()
        setTimeout(()=> { try { document.body.removeChild(a) } catch {} }, 0)
        // 写入歌单（下载也加入）
  await persistToUserPlaylist(it.title, d.download_url, d.cover_url)
      } finally {
        onAdded() // 仍触发刷新，虽然服务器不再新增，可用于后续扩展
      }
    } finally { setResolving(null); setAdding(null) }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>搜索歌曲</DialogTitle>
        </DialogHeader>
        <div className="flex gap-2">
          <Input placeholder="输入关键词" value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=> { if(e.key==='Enter') doSearch() }} />
          <Button onClick={doSearch} disabled={loading}>{loading ? <Loader2 className="size-4 animate-spin" /> : '搜索'}</Button>
        </div>
  <ScrollArea className="max-h-[360px] mt-2 pr-2">
          <ul className="space-y-2">
            {items.map(it => {
              const key = it.page_url || `${it.source||''}:${it.choose}`
              const busy = resolving===key || adding===key
              return (
                <li key={key} className="p-2 rounded border flex flex-col gap-1">
                  <div className="text-sm font-medium truncate" title={it.title}>{it.title}</div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" disabled={busy} onClick={()=> resolveAndAdd(it,true)} title="直接试听，写入歌单">{busy? <Loader2 className="size-3 animate-spin" /> : <Play className="size-3" />}试听</Button>
                    <Button size="sm" disabled={busy} onClick={()=> resolveAndAdd(it,false)} title="解析后直接保存到本机并写入歌单">{busy? <Loader2 className="size-3 animate-spin" /> : <Download className="size-3" />}本机下载</Button>
                  </div>
                </li>)
            })}
            {(!loading && items.length===0 && q.trim()) && <li className="text-xs text-muted-foreground">无结果</li>}
          </ul>
        </ScrollArea>
        {source==='netease' && (
          <div className="flex flex-col gap-2 mt-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>分页:</span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" disabled={page<=1 || loading} onClick={()=> { if(page>1){ setPage(p=>p-1); void doSearch() } }}>上一页</Button>
                <span>第 {page} 页</span>
                <Button variant="ghost" size="sm" disabled={loading || items.length < pageSize} onClick={()=> { setPage(p=>p+1); void doSearch() }}>下一页</Button>
              </div>
              <span>每页</span>
              <select className="border rounded px-1 py-0.5 bg-background" value={pageSize} onChange={e=> { setPageSize(Number(e.target.value)||10); setPage(1); }}>
                {[5,10,15,20,30,40,50].map(n=> <option key={n} value={n}>{n}</option> )}
              </select>
              <Button variant="outline" size="sm" disabled={loading} onClick={()=> { setPage(1); void doSearch() }}>刷新</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span>音质:</span>
              <select className="border rounded px-1 py-0.5 bg-background" value={quality === undefined ? '' : quality} onChange={e=> { const v = e.target.value; setQuality(v===''? undefined : Number(v)); }}>
                <option value="">默认(最高)</option>
                <option value={2}>低</option>
                <option value={5}>中</option>
                <option value={7}>高</option>
                <option value={9}>极高</option>
              </select>
            </div>
          </div>
        )}
  <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-2 flex-wrap">
          <span>数据源:</span>
          <button className={source==='local'? 'underline font-medium':''} onClick={()=> { setSource('local'); setItems([]) }}>站内解析</button>
          <span>/</span>
          <button className={source==='netease'? 'underline font-medium':''} onClick={()=> { setSource('netease'); setItems([]) }}>网易云(代理)</button>
        </div>
  {source==='local' && <p className="text-[10px] text-amber-600">提示：站内解析获得的直链为临时地址，可能较快过期，请及时试听或下载。</p>}
  <p className="text-[10px] text-muted-foreground">试听或下载都会自动加入你的歌单（带 * 标记）。</p>
      </DialogContent>
    </Dialog>
  )
}
