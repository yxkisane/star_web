"use client"

import * as React from "react"
import { Music2, Pause, Play, SkipBack, SkipForward, Rewind, FastForward, Volume2, VolumeX, ChevronDown, ListMusic, Repeat, Repeat1, Shuffle, ListOrdered, AudioLines, Search, X } from "lucide-react"
import { MusicSearchDialog } from './music-search-dialog'
import { API_BASE } from '@/lib/config'
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { ScrollVelocityContainer, ScrollVelocityRow } from "@/components/magicui/scroll-based-velocity"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

type TrackSource = 'shared' | 'user'
type Track = { name: string; url: string; source: TrackSource; pid?: number; fileName?: string; cover?: string }
interface SharedTrackApi { name: string; url: string }
interface UserPlaylistApi { id: number; title: string; url: string; cover_url?: string | null }

export function PersistentMusicPlayer() {
  const [open, setOpen] = React.useState(false)
  const [tracks, setTracks] = React.useState<Track[]>([])
  const [current, setCurrent] = React.useState<number>(0)
  const [isPlaying, setIsPlaying] = React.useState(false)
  const audioRef = React.useRef<HTMLAudioElement | null>(null)
  // 下一首自动播放标记：用于在切歌后由 src 更新时触发播放，避免 setTimeout 竞态
  const autoPlayNextRef = React.useRef(false)
  const [coverUrl, setCoverUrl] = React.useState<string | null>(null)
  const [explicitCover, setExplicitCover] = React.useState<string | null>(null) // 解析获得的封面
  const [duration, setDuration] = React.useState(0)
  const [currentTime, setCurrentTime] = React.useState(0)
  const [volume, setVolumeState] = React.useState(1)
  const [muted, setMuted] = React.useState(false)
  const [rate, setRate] = React.useState(1)
  const [bufferedEnd, setBufferedEnd] = React.useState(0)
  const [seeking, setSeeking] = React.useState(false)
  const [seekTime, setSeekTime] = React.useState<number | null>(null)
  const [pendingSeek, setPendingSeek] = React.useState<number | null>(null)
  const [loopMode, setLoopMode] = React.useState<"order" | "shuffle" | "one" | "all">("order")
  const [searchOpen, setSearchOpen] = React.useState(false)
  // userUid 与 removeTrack 在后方统一定义（避免重复声明）

  // 简单从 localStorage 读取 uid（根据实际项目可替换为 session/cookie）
  const [userUid, setUserUid] = React.useState<string | undefined>(undefined)
  React.useEffect(()=> { try { const u = localStorage.getItem('uid') || undefined; setUserUid(u||undefined) } catch {} }, [])
  // 监听其它标签页/localStorage 变化（例如登录后 providers.tsx 写入 uid）
  React.useEffect(()=> {
    const onStorage = (e: StorageEvent) => {
      if (e.key === 'uid') {
        try { const v = localStorage.getItem('uid') || undefined; setUserUid(v||undefined) } catch {}
      }
    }
    window.addEventListener('storage', onStorage)
    return ()=> window.removeEventListener('storage', onStorage)
  }, [])
  // 若尚无 uid（未登录场景）生成一个匿名 uid 以允许本地歌单持久化
  React.useEffect(()=> {
    if (!userUid) {
      try {
        let cur = localStorage.getItem('uid')
        if (!cur) {
          // 优先使用 crypto.randomUUID；老环境降级为随机字符串
          const c = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto
          const gen = c && typeof c.randomUUID === 'function' ? c.randomUUID() : 'anon-' + Math.random().toString(36).slice(2,12)
          localStorage.setItem('uid', gen)
          cur = gen
        }
        if (cur !== userUid) setUserUid(cur || undefined)
      } catch {}
    }
  }, [userUid])

  React.useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const sharedRes = await fetch("/api/music/list", { cache: "no-store" }).then(r=>r.json()).catch(()=>null)
        let shared: Track[] = []
        if (sharedRes?.ok && Array.isArray(sharedRes.tracks)) {
          shared = sharedRes.tracks.map((t: SharedTrackApi) => ({ name: t.name, url: t.url, source: 'shared' as TrackSource, fileName: t.name }))
        }
        let userItems: Track[] = []
        if (userUid) {
          const upRes = await fetch(`${API_BASE}/music/user/playlist?uid=${encodeURIComponent(userUid)}`).then(r=>r.json()).catch(()=>null)
          if (upRes?.ok && Array.isArray(upRes.tracks)) {
            userItems = upRes.tracks.map((t: UserPlaylistApi) => ({ name: t.title, url: t.url, source: 'user' as TrackSource, pid: t.id, cover: t.cover_url || undefined }))
          }
        }
        if (mounted) {
          const seen = new Set<string>()
          const merged: Track[] = []
          for (const list of [userItems, shared]) {
            for (const tr of list) { if (seen.has(tr.url)) continue; seen.add(tr.url); merged.push(tr) }
          }
          setTracks(merged)
        }
      } catch {}
    })()
    return () => { mounted = false }
  }, [userUid])

  const currentTrack = tracks[current]

  // 显示名：去除常见音频扩展名（不修改原始数据）
  const stripExt = React.useCallback((name?: string, url?: string) => {
    const source = (name && name.trim()) || (url ? url.split('/').pop() : '') || ''
    const audioExts = ['mp3','wav','flac','m4a','aac','ogg','oga','opus','mp4','webm']
    const m = /\.([A-Za-z0-9]+)$/.exec(source)
    if (m && audioExts.includes(m[1].toLowerCase())) {
      return source.slice(0, -m[0].length)
    }
    return source
  }, [])

  // 工具函数
  const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
  const fmt = (sec: number) => {
    if (!Number.isFinite(sec)) return "00:00"
    const s = Math.max(0, Math.floor(sec))
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const r = s % 60
    const mm = m.toString().padStart(2, "0")
    const ss = r.toString().padStart(2, "0")
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
  }

  // 当切换曲目时，更新 audio 元素的 src；若之前在播放或标记了自动播放，则继续播放
  React.useEffect(() => {
    const el = audioRef.current
    if (!el) return
  if (currentTrack?.url) {
      const target = new URL(currentTrack.url, window.location.href).toString()
      if (el.src !== target) {
        el.src = currentTrack.url
      }
      if (autoPlayNextRef.current || isPlaying) {
        const playAttempt = el.play()
        if (playAttempt && typeof (playAttempt as Promise<void>).catch === 'function') {
          ;(playAttempt as Promise<void>).catch(() => {
            // 移动端可能需要等 canplay
            const onCanPlay = () => { el.removeEventListener('canplay', onCanPlay); void el.play().catch(()=>{}) }
            el.addEventListener('canplay', onCanPlay, { once: true })
          })
        }
        autoPlayNextRef.current = false
      }
    } else {
      el.pause()
      el.removeAttribute('src')
      el.load()
      setIsPlaying(false)
    }
  }, [currentTrack?.url, isPlaying])

  // 根据循环模式设置单曲循环属性
  React.useEffect(() => {
    const a = audioRef.current
    if (a) a.loop = loopMode === "one"
  }, [loopMode])

  // 同步 audio 事件到状态
  React.useEffect(() => {
    const a = audioRef.current
    if (!a) return
    const computeBufferedEnd = () => {
      try {
        const len = a.buffered?.length ?? 0
        if (len > 0) setBufferedEnd(a.buffered.end(len - 1))
        else setBufferedEnd(0)
      } catch { setBufferedEnd(0) }
    }
    const onLoaded = () => {
      setDuration(Number.isFinite(a.duration) ? a.duration : 0)
      setCurrentTime(a.currentTime || 0)
      setMuted(a.muted)
      setVolumeState(a.volume)
      setRate(a.playbackRate || 1)
      computeBufferedEnd()
    }
    const onDuration = () => setDuration(Number.isFinite(a.duration) ? a.duration : 0)
    const onTime = () => setCurrentTime(a.currentTime || 0)
    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
  const onEnd = () => {
      // 单曲循环交由 audio.loop 处理
      if (loopMode === "one") return
      setCurrent((idx) => {
        const n = tracks.length
        if (n === 0) return idx
        const atLast = idx >= n - 1
        if (loopMode === "shuffle") {
          if (n === 1) { setIsPlaying(false); return idx }
          let nextIdx = Math.floor(Math.random() * n)
          if (nextIdx === idx) nextIdx = (idx + 1) % n
      autoPlayNextRef.current = true
          return nextIdx
        }
        if (loopMode === "all") {
          const nextIdx = atLast ? 0 : idx + 1
      autoPlayNextRef.current = true
          return nextIdx
        }
        // order（顺序，播到最后停止）
        if (!atLast) {
          const nextIdx = idx + 1
      autoPlayNextRef.current = true
          return nextIdx
        }
        setIsPlaying(false)
        return idx
      })
    }
    const onVol = () => { setVolumeState(a.volume); setMuted(a.muted) }
    const onProgress = () => computeBufferedEnd()
    a.addEventListener("loadedmetadata", onLoaded)
    a.addEventListener("durationchange", onDuration)
    a.addEventListener("timeupdate", onTime)
    a.addEventListener("play", onPlay)
    a.addEventListener("pause", onPause)
    a.addEventListener("ended", onEnd)
    // 一些安卓 webview 偶尔不派发 ended，增加时间轮询兜底（较轻量）
    let endedGuard = 0
    const guard = () => {
      if (!a.src || a.paused) { endedGuard = window.setTimeout(guard, 400); return }
      if (Number.isFinite(a.duration) && a.duration > 0 && a.currentTime >= a.duration - 0.25) {
        // 近似结束但没有触发 ended
        onEnd()
      }
      endedGuard = window.setTimeout(guard, 1500)
    }
    endedGuard = window.setTimeout(guard, 1500)
    a.addEventListener("volumechange", onVol)
    a.addEventListener("progress", onProgress)
    onLoaded()
    return () => {
      a.removeEventListener("loadedmetadata", onLoaded)
      a.removeEventListener("durationchange", onDuration)
      a.removeEventListener("timeupdate", onTime)
      a.removeEventListener("play", onPlay)
      a.removeEventListener("pause", onPause)
      a.removeEventListener("ended", onEnd)
      a.removeEventListener("volumechange", onVol)
      a.removeEventListener("progress", onProgress)
      if (endedGuard) window.clearTimeout(endedGuard)
    }
  }, [currentTrack?.url, loopMode, tracks.length])

  const seekTo = React.useCallback((t: number) => {
    const a = audioRef.current
    if (!a || !Number.isFinite(t)) return
    const dur = Number.isFinite(a.duration) ? a.duration : 0
    if (dur <= 0) return
    a.currentTime = clamp(t, 0, dur)
    setCurrentTime(a.currentTime)
  }, [])

  const setVolume = React.useCallback((v: number) => {
    const a = audioRef.current
    if (!a) return
    a.volume = clamp(v, 0, 1)
    if (a.volume > 0 && a.muted) a.muted = false
  }, [])

  const setPlaybackRate = React.useCallback((r: number) => {
    const a = audioRef.current
    if (!a) return
    a.playbackRate = r
    setRate(r)
  }, [])

  const seekRelative = React.useCallback((delta: number) => {
    const base = seeking && seekTime !== null ? seekTime : currentTime
    const next = (base || 0) + delta
    if (duration > 0) seekTo(next)
    else setCurrentTime(Math.max(0, next))
  }, [currentTime, duration, seekTime, seeking, seekTo])

  // 提交拖动时若没有 duration，等拿到后再应用跳转
  React.useEffect(() => {
    if (pendingSeek === null) return
    if (!Number.isFinite(duration) || duration <= 0) return
    seekTo(Math.min(Math.max(0, pendingSeek), duration))
    setPendingSeek(null)
  }, [duration, pendingSeek, seekTo])

  // 解析音频内联专辑封面（跨域且无 CORS 时跳过）
  React.useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null
    ;(async () => {
      try {
        // 如果 track 自身已有解析封面，直接使用
        if (currentTrack?.cover) {
          setExplicitCover(currentTrack.cover)
        } else {
          setExplicitCover(null)
        }
        setCoverUrl(null)
        if (!currentTrack?.url) return
        try {
          const u = new URL(currentTrack.url, window.location.href)
          if (u.origin !== window.location.origin) {
            return // 跨域且可能无 CORS，跳过封面解析
          }
        } catch {}
        if (currentTrack?.cover) return // 已有外部封面就不再解析内嵌
        const mm = await import("music-metadata-browser")
        const metadata = await mm.fetchFromUrl(currentTrack.url)
        if (cancelled) return
        const pic = metadata.common.picture?.[0]
        if (pic?.data) {
          let bytes: Uint8Array
          const dataUnknown = pic.data as unknown
          if (dataUnknown instanceof Uint8Array) {
            bytes = dataUnknown
          } else if (
            typeof dataUnknown === "object" &&
            dataUnknown !== null &&
            "buffer" in (dataUnknown as Record<string, unknown>) &&
            (dataUnknown as Record<string, unknown>)["buffer"] instanceof ArrayBuffer &&
            typeof (dataUnknown as Record<string, unknown>)["byteLength"] === "number"
          ) {
            const buf = dataUnknown as unknown as { buffer: ArrayBuffer; byteOffset?: number; byteLength: number }
            const offset = buf.byteOffset ?? 0
            bytes = new Uint8Array(buf.buffer, offset, buf.byteLength)
          } else {
            try {
              bytes = new Uint8Array(dataUnknown as ArrayBufferLike)
            } catch {
              bytes = new Uint8Array()
            }
          }
          const out = new Uint8Array(bytes.byteLength)
          out.set(bytes)
          const blob = new Blob([out.buffer], { type: pic.format || "image/jpeg" })
          objectUrl = URL.createObjectURL(blob)
          setCoverUrl(objectUrl)
        } else {
          setCoverUrl(null)
        }
      } catch {
        // 忽略解析错误
      }
    })()
    return () => {
      cancelled = true
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [currentTrack?.url, currentTrack?.cover])

  // 播放/暂停状态同步（独立于 onEnded 逻辑）
  React.useEffect(() => {
    const el = audioRef.current
    if (!el) return
    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
    el.addEventListener("play", onPlay)
    el.addEventListener("pause", onPause)
    return () => {
      el.removeEventListener("play", onPlay)
      el.removeEventListener("pause", onPause)
    }
  }, [])

  const removeTrack = useRemoveTrack(tracks, setTracks, userUid)

  // 辅助函数已内联在按钮 onClick 中，删除旧的未用封装以避免告警

  return (
    <>
  {/* 全局隐藏的音频元素：始终挂载，Sheet 关闭时也继续播放 */}
  <audio ref={audioRef} preload="auto" playsInline className="hidden" />

      {/* 主播放器：底部 Sheet */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="ml-2" title="音乐">
            <Music2 className="size-4" />
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby="music-player-desc"
          className="!left-auto md:!left-64 md:!w-[calc(100vw-16rem)] !right-0 !bottom-0 !top-auto !h-auto max-h-[70dvh] md:!max-h-[8rem] overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
        >
          <SheetTitle className="sr-only">音乐播放器</SheetTitle>
          <p id="music-player-desc" className="sr-only">全局音乐播放控制</p>
          <div className="p-3">
            <div className="grid grid-cols-1 md:grid-cols-[96px_1fr_auto] gap-3 items-center">
              {/* 左：专辑封面（内联封面优先） */}
              <div className="flex items-center justify-center">
                <div className="w-[4.5rem] h-[4.5rem] md:w-[5rem] md:h-[5rem] rounded border bg-muted/30 flex items-center justify-center overflow-hidden">
                  {(explicitCover || coverUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={explicitCover || coverUrl || ''} alt="专辑封面" className="size-full object-cover" />
                  ) : (
                    <Music2 className="size-6 md:size-7 text-muted-foreground" />
                  )}
                </div>
              </div>

              {/* 中：标题 + 进度 + 控件 */}
              <div className="flex flex-col gap-2 min-w-0">
                {currentTrack ? (
                  <div className="text-sm font-medium min-w-0" title={currentTrack?.name}>
                    <div className="w-full overflow-hidden">
                      <ScrollVelocityContainer>
                        <ScrollVelocityRow className="py-0">
                          <span className="inline-block pr-8">{stripExt(currentTrack?.name, currentTrack?.url)}</span>
                        </ScrollVelocityRow>
                      </ScrollVelocityContainer>
                    </div>
                  </div>
                ) : (
                  <div className="text-sm font-medium text-muted-foreground">未选择</div>
                )}
                {/* 进度条 */}
                <div className="flex items-center gap-2">
                  <div className="w-12 text-right text-xs tabular-nums text-muted-foreground">{fmt(seeking && seekTime !== null ? seekTime : currentTime)}</div>
                  <div className="relative flex-1">
                    <div className="absolute inset-y-1 left-0 rounded bg-muted" style={{ width: `${(Number.isFinite(duration) && duration > 0 ? clamp(bufferedEnd / duration, 0, 1) : 0) * 100}%` }} aria-hidden />
                    <Slider
                      className="relative"
                      min={0}
                      max={Number.isFinite(duration) && duration > 0 ? duration : Math.max(currentTime + 60, 300)}
                      step={0.1}
                      value={[Math.min(seeking && seekTime !== null ? seekTime : currentTime, Number.isFinite(duration) && duration > 0 ? duration : Math.max(currentTime + 60, 300))]}
                      onValueChange={(v) => {
                        const uiDur = Number.isFinite(duration) && duration > 0 ? duration : Math.max(currentTime + 60, 300)
                        const val = v[0] ?? 0
                        setSeeking(true)
                        setSeekTime(clamp(val, 0, uiDur))
                      }}
                      onValueCommit={(v) => {
                        setSeeking(false)
                        const uiDur = Number.isFinite(duration) && duration > 0 ? duration : Math.max(currentTime + 60, 300)
                        const val = clamp(v[0] ?? 0, 0, uiDur)
                        setSeekTime(null)
                        if (duration > 0) seekTo(val)
                        else { try { if (audioRef.current) audioRef.current.currentTime = val } catch {} setCurrentTime(val); setPendingSeek(val) }
                      }}
                      aria-label="进度"
                    />
                  </div>
                  <div className="w-12 text-xs tabular-nums text-muted-foreground">{fmt(duration)}</div>
                </div>
                {/* 控件行 */}
                <div className="flex items-center gap-2 sm:gap-3">
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setCurrent((i) => {
                      const n = tracks.length
                      if (n === 0) return i
                      if (loopMode === "shuffle") {
                        if (n === 1) return i
                        let nextIdx = Math.floor(Math.random() * n)
                        if (nextIdx === i) nextIdx = (i + n - 1) % n
                        if (isPlaying) autoPlayNextRef.current = true
                        return nextIdx
                      }
                      // order/all：上一首，all 下从 0 往前则跳到末尾
                      if (i > 0) { if (isPlaying) autoPlayNextRef.current = true; return i - 1 }
                      if (loopMode === "all") { if (isPlaying) autoPlayNextRef.current = true; return n > 0 ? n - 1 : 0 }
                      return i
                    })}
                    disabled={loopMode !== "all" && current <= 0}
                    title="上一首"
                  >
                    <SkipBack className="size-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => seekRelative(-10)} title="快退10秒">
                    <Rewind className="size-4" />
                  </Button>
                  {isPlaying ? (
                    <Button size="icon" onClick={() => audioRef.current?.pause()} title="暂停">
                      <Pause className="size-4" />
                    </Button>
                  ) : (
                    <Button size="icon" onClick={() => { const el = audioRef.current; if (!el) return; if (!el.src && currentTrack?.url) el.src = currentTrack.url; void el.play().catch(() => {}) }} title="播放">
                      <Play className="size-4" />
                    </Button>
                  )}
                  <Button size="icon" variant="ghost" onClick={() => seekRelative(10)} title="快进10秒">
                    <FastForward className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => setCurrent((i) => {
                      const n = tracks.length
                      if (n === 0) return i
                      if (loopMode === "shuffle") {
                        if (n === 1) return i
                        let nextIdx = Math.floor(Math.random() * n)
                        if (nextIdx === i) nextIdx = (i + 1) % n
                        if (isPlaying) autoPlayNextRef.current = true
                        return nextIdx
                      }
                      const atLast = i >= n - 1
                      if (!atLast) { if (isPlaying) autoPlayNextRef.current = true; return i + 1 }
                      if (loopMode === "all") { if (isPlaying) autoPlayNextRef.current = true; return 0 }
                      return i
                    })}
                    disabled={loopMode !== "all" && current >= tracks.length - 1}
                    title="下一首"
                  >
                    <SkipForward className="size-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => { const a = audioRef.current; if (!a) return; a.muted = !a.muted; setMuted(a.muted) }} aria-label={muted ? "取消静音" : "静音"}>
                    {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                  </Button>
                  <div className="w-24">
                    <Slider min={0} max={1} step={0.01} value={[muted ? 0 : volume]} onValueChange={(v) => setVolume(v[0] ?? 0)} aria-label="音量" />
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm" aria-label="播放速度">
                        {rate === 1 ? "1x" : `${rate}x`} <ChevronDown className="ml-1 size-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>播放速度</DropdownMenuLabel>
                      {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => (
                        <DropdownMenuItem key={r} onClick={() => setPlaybackRate(r)} aria-label={`设置为${r}倍速`}>
                          {r === rate ? "✓ " : ""}{r}x
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {/* 右：播放列表下拉菜单 + 循环模式 */}
              <div className="flex items-center justify-end gap-1.5">
                <Button size="icon" variant="ghost" title="搜索歌曲" onClick={()=> setSearchOpen(true)}>
                  <Search className="size-4" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant="ghost" title="播放列表">
                      <ListMusic className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top" className="w-64 max-h-80 overflow-auto">
                    {tracks.length === 0 ? (
                      <DropdownMenuItem disabled>暂无音频</DropdownMenuItem>
                    ) : (
                      tracks.map((t, i) => (
                        <DropdownMenuItem
                          key={t.url}
                          onClick={() => {
                            if (isPlaying) autoPlayNextRef.current = true
                            setCurrent(i)
                          }}
                          className={i === current ? "font-medium" : undefined}
                          title={t.name}
                        >
                          <div className="flex items-center gap-1 w-full min-w-0">
                            <div aria-hidden className="shrink-0 w-4 flex items-center justify-center">
                              {i === current && isPlaying ? <AudioLines className="size-3 text-primary" /> : null}
                            </div>
                            <div className="flex-1 min-w-0 overflow-hidden">
                              <ScrollVelocityContainer>
                                <ScrollVelocityRow className="py-0">
                                  <span className="inline-block pr-8">{stripExt(t.name, t.url)}{t.source==='user' ? ' *' : ''}</span>
                                </ScrollVelocityRow>
                              </ScrollVelocityContainer>
                            </div>
                            <button
                              onClick={(e)=> { e.stopPropagation(); removeTrack(i) }}
                              title={t.source==='user' ? '移除歌单曲目' : '移除共享曲目'}
                              className="ml-1 inline-flex items-center justify-center text-muted-foreground hover:text-destructive focus:outline-none"
                            >
                              <X className="size-3" />
                            </button>
                          </div>
                        </DropdownMenuItem>
                      ))
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="icon" variant={loopMode !== "order" ? "secondary" : "ghost"} title="播放模式">
                      {loopMode === "one" ? <Repeat1 className="size-4" /> : loopMode === "all" ? <Repeat className="size-4" /> : loopMode === "shuffle" ? <Shuffle className="size-4" /> : <ListOrdered className="size-4" />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" side="top">
                    <DropdownMenuLabel>播放模式</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setLoopMode("order")}>
                      <div className="flex items-center gap-2 w-full">
                        <ListOrdered className="size-4" />
                        <span className="flex-1">顺序播放</span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLoopMode("shuffle")}>
                      <div className="flex items-center gap-2 w-full">
                        <Shuffle className="size-4" />
                        <span className="flex-1">随机播放</span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLoopMode("one")}>
                      <div className="flex items-center gap-2 w-full">
                        <Repeat1 className="size-4" />
                        <span className="flex-1">单曲循环</span>
                      </div>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLoopMode("all")}>
                      <div className="flex items-center gap-2 w-full">
                        <Repeat className="size-4" />
                        <span className="flex-1">列表循环</span>
                      </div>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
        </div>
        </SheetContent>
      </Sheet>
  <MusicSearchDialog open={searchOpen} userUid={userUid} onOpenChange={setSearchOpen} onAdded={()=> {
    // 重新加载（不依赖触发 effect）
    (async ()=> {
      try {
        const sharedRes = await fetch('/api/music/list', { cache: 'no-store' }).then(r=>r.json()).catch(()=>null)
        let shared: Track[] = []
        if (sharedRes?.ok && Array.isArray(sharedRes.tracks)) shared = sharedRes.tracks.map((t: SharedTrackApi)=> ({ name: t.name, url: t.url, source: 'shared', fileName: t.name }))
        let userItems: Track[] = []
        if (userUid) {
          const upRes = await fetch(`${API_BASE}/music/user/playlist?uid=${encodeURIComponent(userUid)}`).then(r=>r.json()).catch(()=>null)
          if (upRes?.ok && Array.isArray(upRes.tracks)) userItems = upRes.tracks.map((t: UserPlaylistApi)=> ({ name: t.title, url: t.url, source: 'user', pid: t.id, cover: t.cover_url || undefined }))
        }
        const seen = new Set<string>()
        const merged: Track[] = []
        for (const list of [userItems, shared]) {
          for (const tr of list) { if (seen.has(tr.url)) continue; seen.add(tr.url); merged.push(tr) }
        }
        setTracks(merged)
      } catch {}
    })()
  }} />
      {/* 监听试听事件 */}
      <PreviewMusicBridge setTracks={setTracks} setCurrent={setCurrent} autoPlayNextRef={autoPlayNextRef} userUid={userUid} />
    </>
  )
}

// 分离成子组件以便 hooks 使用（试听：将歌曲临时加入列表并立即播放，同时写入用户歌单）
const PreviewMusicBridge: React.FC<{ setTracks: React.Dispatch<React.SetStateAction<Track[]>>; setCurrent: React.Dispatch<React.SetStateAction<number>>; autoPlayNextRef: React.MutableRefObject<boolean>; userUid?: string }> = ({ setTracks, setCurrent, autoPlayNextRef, userUid }) => {
  React.useEffect(()=> {
  interface MusicPreviewDetail { name: string; url: string; cover?: string | null }
    const onPreview = (e: Event) => {
      const detail = (e as CustomEvent<MusicPreviewDetail>).detail
      if(!detail || !detail.url) return
      setTracks(list => {
        const existIdx = list.findIndex(t=> t.url === detail.url)
        if(existIdx !== -1) {
          const exist = list[existIdx]
            // 如果已有条目缺少封面而本次事件带来了封面，更新该条目
          if (!exist.cover && detail.cover) {
            const updated = [...list]
            updated[existIdx] = { ...exist, cover: detail.cover }
            autoPlayNextRef.current = true
            setCurrent(existIdx)
            return updated
          }
          autoPlayNextRef.current = true
          setCurrent(existIdx)
          return list
        }
        const next = [...list, { name: detail.name, url: detail.url, source: 'user' as TrackSource, cover: detail.cover || undefined }]
        autoPlayNextRef.current = true
        setCurrent(next.length - 1)
        return next
      })
      // 持久化到用户歌单
      if (userUid) {
        fetch(`${API_BASE}/music/user/add`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ title: detail.name, url: detail.url, cover_url: detail.cover, uid: userUid }) }).catch(()=>{})
      }
    }
    window.addEventListener('music-preview', onPreview)
    return ()=> window.removeEventListener('music-preview', onPreview)
  }, [setTracks, setCurrent, autoPlayNextRef, userUid])
  return null
}

// 移除曲目（根据来源调用后端）
function useRemoveTrack(tracks: Track[], setTracks: React.Dispatch<React.SetStateAction<Track[]>>, userUid?: string) {
  return React.useCallback((index: number) => {
    const t = tracks[index]; if(!t) return
    (async ()=> {
      try {
        if (t.source === 'user') {
          await fetch(`${API_BASE}/music/user/remove`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ id: t.pid, url: t.url, uid: userUid }) })
        } else if (t.source === 'shared' && t.fileName) {
          await fetch('/api/music/delete', { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify({ name: t.fileName }) })
        }
      } catch {}
      setTracks(list => list.filter((_,i)=> i!== index))
    })()
  }, [tracks, setTracks, userUid])
}

// 在组件末尾注入 removeTrack（通过闭包）
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const _removeTrackHint = ''

