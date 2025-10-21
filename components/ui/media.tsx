/* eslint-disable @typescript-eslint/no-unused-expressions */
"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { playerControl, type PlayerControlEvent } from "@/lib/playerControl"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Pause, Play, Volume2, VolumeX, Rewind, FastForward, Repeat, Repeat1, ChevronDown } from "lucide-react"

export type VideoPlayerProps = React.ComponentPropsWithoutRef<"video"> & {
    src: string
    preload?: "none" | "metadata" | "auto"
}

export const VideoPlayer = React.forwardRef<HTMLVideoElement, VideoPlayerProps>(
    ({ className, controls = true, preload = "metadata", ...props }, ref) => {
        return (
            <video
                ref={ref}
                className={cn("rounded border bg-black", className)}
                controls={controls}
                preload={preload}
                {...props}
            />
        )
    }
)
VideoPlayer.displayName = "VideoPlayer"

export type AudioPlayerProps = React.ComponentPropsWithoutRef<"audio"> & {
    src: string
    preload?: "none" | "metadata" | "auto"
    // 可选：专辑封面图片地址
    coverSrc?: string
    // 可选：歌词文本（支持普通文本或LRC原文，未做时间同步）
    lyrics?: string
    // 可选：容器样式（audio 外层容器）
    containerClassName?: string
    // 可选：封面图 alt
    coverAlt?: string
    // 使用原生控件而非自定义UI
    useNativeControls?: boolean
    // 自动从音频文件中解析封面与歌词（ID3/MP4标签），当未显式传入 coverSrc/lyrics 时生效
    autoMetadata?: boolean
}

export const AudioPlayer = React.forwardRef<HTMLAudioElement, AudioPlayerProps>(
    (
        {
            className,
            controls = true,
            preload = "metadata",
            coverSrc,
            lyrics,
            containerClassName,
            coverAlt = "专辑封面",
            useNativeControls = false,
            autoMetadata = false,
            ...props
        },
        ref
    ) => {
        const innerRef = React.useRef<HTMLAudioElement | null>(null)
        const setAudioRef = React.useCallback(
            (node: HTMLAudioElement | null) => {
                innerRef.current = node
                if (typeof ref === "function") ref(node)
                else if (ref) (ref as React.MutableRefObject<HTMLAudioElement | null>).current = node
            },
            [ref]
        )

        const [playing, setPlaying] = React.useState(false)
        const [duration, setDuration] = React.useState(0)
        const [currentTime, setCurrentTime] = React.useState(0)
        const [volume, setVolumeState] = React.useState(1)
        const [muted, setMuted] = React.useState(false)
        const [seeking, setSeeking] = React.useState(false)
        const [seekTime, setSeekTime] = React.useState<number | null>(null)
        const [pendingSeek, setPendingSeek] = React.useState<number | null>(null)
        const [metaCoverUrl, setMetaCoverUrl] = React.useState<string | null>(null)
        const [metaLyrics, setMetaLyrics] = React.useState<string | null>(null)
        const [rate, setRate] = React.useState(1)
        const [loop, setLoop] = React.useState(false)
        const [bufferedEnd, setBufferedEnd] = React.useState(0) // seconds

        // format seconds -> mm:ss or hh:mm:ss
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

    // 工具函数
    const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

    // sync audio element events -> state
        React.useEffect(() => {
            const a = innerRef.current
            if (!a) return
                const computeBufferedEnd = () => {
                    try {
                        const len = a.buffered?.length ?? 0
                        if (len > 0) {
                            setBufferedEnd(a.buffered.end(len - 1))
                        } else {
                            setBufferedEnd(0)
                        }
                    } catch {
                        setBufferedEnd(0)
                    }
                }
                const onLoaded = () => {
                setDuration(Number.isFinite(a.duration) ? a.duration : 0)
                setCurrentTime(a.currentTime || 0)
                setMuted(a.muted)
                setVolumeState(a.volume)
                    setRate(a.playbackRate || 1)
                    setLoop(!!a.loop)
                    computeBufferedEnd()
            }
            const onDuration = () => {
                setDuration(Number.isFinite(a.duration) ? a.duration : 0)
            }
                const onTime = () => setCurrentTime(a.currentTime || 0)
            const onPlay = () => setPlaying(true)
            const onPause = () => setPlaying(false)
            const onEnd = () => setPlaying(false)
                const onVol = () => { setVolumeState(a.volume); setMuted(a.muted) }
                const onProgress = () => computeBufferedEnd()
            a.addEventListener("loadedmetadata", onLoaded)
            a.addEventListener("durationchange", onDuration)
            a.addEventListener("timeupdate", onTime)
            a.addEventListener("play", onPlay)
            a.addEventListener("pause", onPause)
            a.addEventListener("ended", onEnd)
            a.addEventListener("volumechange", onVol)
                a.addEventListener("progress", onProgress)
            // initialize if metadata already available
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
            }
        }, [props.src])

    // 供多处使用的操作封装
    const seekTo = React.useCallback((t: number) => {
                const a = innerRef.current
                if (!a || !Number.isFinite(t)) return
                const dur = Number.isFinite(a.duration) ? a.duration : 0
                if (dur <= 0) return // 元数据未就绪时忽略
                a.currentTime = clamp(t, 0, dur)
                setCurrentTime(a.currentTime)
            }, [])

    const setVolume = React.useCallback((v: number) => {
                const a = innerRef.current
                if (!a) return
                a.volume = clamp(v, 0, 1)
                if (a.volume > 0 && a.muted) a.muted = false
            }, [])

    const setPlaybackRate = React.useCallback((r: number) => {
                const a = innerRef.current
                if (!a) return
                a.playbackRate = r
                setRate(r)
            }, [])

    const toggleLoop = React.useCallback(() => {
                const a = innerRef.current
                if (!a) return
                a.loop = !a.loop
                setLoop(a.loop)
            }, [])

    const seekRelative = React.useCallback((delta: number) => {
                const base = seeking && seekTime !== null ? seekTime : currentTime
                const next = (base || 0) + delta
                if (duration > 0) seekTo(next)
                else setCurrentTime(Math.max(0, next))
            }, [currentTime, duration, seekTime, seeking, seekTo])

    // 如果提交拖动时还没有拿到 duration，等拿到后再应用跳转
    React.useEffect(() => {
                if (pendingSeek === null) return
                if (!Number.isFinite(duration) || duration <= 0) return
                seekTo(Math.min(Math.max(0, pendingSeek), duration))
                setPendingSeek(null)
            }, [duration, pendingSeek, seekTo])

            // 后端控制订阅（SSE）
                React.useEffect(() => {
                    const unsub = playerControl.subscribe((e: PlayerControlEvent) => {
                    const a = innerRef.current
                    if (!a) return
                    if (e.action === 'play') {
                        a.play().catch(() => {})
                    } else if (e.action === 'pause') {
                        a.pause()
                    } else if (e.action === 'seek') {
                        const t = typeof e.time === 'number' ? e.time : 0
                        if (duration > 0) seekTo(t)
                        else { setCurrentTime(t); setPendingSeek(t) }
                    } else if (e.action === 'rate') {
                        setPlaybackRate(typeof e.rate === 'number' ? e.rate : 1)
                    } else if (e.action === 'mute') {
                        if (!a.muted) { a.muted = true; setMuted(true) }
                    } else if (e.action === 'unmute') {
                        if (a.muted) { a.muted = false; setMuted(false) }
                    } else if (e.action === 'volume') {
                        setVolume(typeof e.value === 'number' ? e.value : 1)
                    } else if (e.action === 'loop') {
                            if (typeof (e as { value?: unknown }).value === 'boolean') {
                                const val = (e as { value?: boolean }).value ?? false
                            a.loop = val; setLoop(val)
                        } else {
                            toggleLoop()
                        }
                    } else if (e.action === 'toggleLoop') {
                        toggleLoop()
                    }
                })
                            return () => { if (typeof unsub === 'function') unsub() }
                        }, [duration, seekTo, setVolume, setPlaybackRate, toggleLoop])

            // 自动解析内联封面/歌词
        React.useEffect(() => {
            let cancelled = false
            let objectUrl: string | null = null
            async function run() {
                if (!autoMetadata) return
                if (coverSrc && lyrics) return // 外部已提供
                try {
                    const mm = await import("music-metadata-browser")
                    const metadata = await mm.fetchFromUrl(props.src ?? "")
                    if (cancelled) return
                    // 封面
                    if (!coverSrc) {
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
                            setMetaCoverUrl(objectUrl)
                        } else {
                            setMetaCoverUrl(null)
                        }
                    }
                    // 歌词
                    if (!lyrics) {
                        let text: string | null = null
                        const lrc = metadata.common.lyrics
                        if (Array.isArray(lrc) && lrc.length > 0) {
                            text = lrc.join("\n")
                        } else {
                            const natives = Object.values(metadata.native || {})
                            for (const frames of natives) {
                                if (!Array.isArray(frames)) continue
                                const frame = frames.find((f) => {
                                    const id = (f as { id?: unknown }).id
                                    return typeof id === "string" && (id === "USLT" || id === "USLT\u0000")
                                }) as { id?: unknown; value?: unknown } | undefined
                                if (frame && frame.value && typeof frame.value === "object") {
                                    const rec = frame.value as Record<string, unknown>
                                    const tVal = rec.text
                                    if (typeof tVal === "string") { text = tVal; break }
                                }
                            }
                        }
                        setMetaLyrics(text)
                    }
                } catch {
                    // ignore
                }
            }
            run()
            return () => {
                cancelled = true
                if (objectUrl) URL.revokeObjectURL(objectUrl)
            }
        }, [autoMetadata, props.src, coverSrc, lyrics])

        // fall back to native controls if requested
        if (useNativeControls) {
            return (
                <audio
                    ref={setAudioRef}
                    className={cn("w-full rounded border bg-card", className)}
                    controls={controls}
                    preload={preload}
                    {...props}
                />
            )
        }

            const togglePlay = () => {
            const a = innerRef.current
            if (!a) return
            if (a.paused) a.play().catch(() => { })
            else a.pause()
        }


        const toggleMute = () => {
            const a = innerRef.current
            if (!a) return
            a.muted = !a.muted
            setMuted(a.muted)
        }


    const uiDuration = Number.isFinite(duration) && duration > 0 ? duration : Math.max(currentTime + 60, 300)
    const displayTime = seeking && seekTime !== null ? seekTime : currentTime
    const bufferedPct = Number.isFinite(uiDuration) && uiDuration > 0 ? clamp(bufferedEnd / uiDuration, 0, 1) : 0

    return (
        <div
            className={cn("flex flex-col items-center gap-4", containerClassName)}
            tabIndex={0}
            onKeyDown={(e) => {
                        // 基础快捷键：Space 播放/暂停；←/→ 快退/快进 5s；Home/End 跳到开头/结尾；m 静音；l 循环
                        if (e.key === " " || e.code === "Space") { e.preventDefault(); togglePlay(); }
                        else if (e.key === "ArrowLeft") { e.preventDefault(); seekRelative(-5); }
                        else if (e.key === "ArrowRight") { e.preventDefault(); seekRelative(5); }
                        else if (e.key.toLowerCase() === "m") { e.preventDefault(); toggleMute(); }
                        else if (e.key.toLowerCase() === "l") { e.preventDefault(); toggleLoop(); }
                        else if (e.key === "Home") { e.preventDefault(); duration > 0 ? seekTo(0) : setCurrentTime(0); }
                        else if (e.key === "End") { e.preventDefault(); if (duration > 0) seekTo(duration); }
                    }}
            aria-label="音频播放器容器"
        >
            {coverSrc || metaCoverUrl ? (
                <div className="w-full flex justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={coverSrc ?? metaCoverUrl ?? ""}
                            alt={coverAlt}
                            className="h-48 w-48 md:h-56 md:w-56 rounded-lg border object-cover shadow-sm"
                        />
                </div>
            ) : null}
            <div className="min-w-0 w-full">
                    {/* 隐藏的音频元素，仅用于播放 */}
                    <audio
                        ref={setAudioRef}
                        className={cn("hidden", className)}
                        controls={false}
                        preload={preload}
                        {...props}
                    />

                        <div className="rounded border bg-card p-3">
                            <div className="flex items-center gap-2 sm:gap-3">
                                <Button size="icon" variant="secondary" onClick={togglePlay} aria-label={playing ? "暂停" : "播放"}>
                                    {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                                </Button>
                                <Button size="icon" variant="ghost" onClick={() => seekRelative(-10)} aria-label="快退10秒">
                                    <Rewind className="size-4" />
                                </Button>
                                <Button size="icon" variant="ghost" onClick={() => seekRelative(10)} aria-label="快进10秒">
                                    <FastForward className="size-4" />
                                </Button>
                                <div className="w-12 text-right text-xs tabular-nums text-muted-foreground">{fmt(displayTime)}</div>
                                <div className="relative flex-1">
                                    {/* 缓冲进度条（在 Slider 背后） */}
                                    <div
                                        className="absolute inset-y-1 left-0 rounded bg-muted"
                                        style={{ width: `${bufferedPct * 100}%` }}
                                        aria-hidden
                                    />
                                    <Slider
                                        className="relative"
                                        min={0}
                                        max={uiDuration}
                                        step={0.1}
                                        value={[Math.min(displayTime, uiDuration)]}
                                        onValueChange={(v) => {
                                            const val = v[0] ?? 0
                                            setSeeking(true)
                                            setSeekTime(clamp(val, 0, uiDuration))
                                        }}
                                        onValueCommit={(v) => {
                                            setSeeking(false)
                                            const val = v[0] ?? 0
                                            setSeekTime(null)
                                            const target = clamp(val, 0, uiDuration)
                                            if (duration > 0) {
                                                seekTo(target)
                                            } else {
                                                const a = innerRef.current
                                                if (a) {
                                                    try { a.currentTime = target } catch {}
                                                }
                                                // 乐观更新，避免视觉上回到开头
                                                setCurrentTime(target)
                                                setPendingSeek(target)
                                            }
                                        }}
                                        aria-label="进度"
                                    />
                                </div>
                                <div className="w-12 text-xs tabular-nums text-muted-foreground">{fmt(duration)}</div>
                                <Button size="icon" variant="ghost" onClick={toggleMute} aria-label={muted ? "取消静音" : "静音"}>
                                    {muted || volume === 0 ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                                </Button>
                                <div className="w-24">
                                    <Slider
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        value={[muted ? 0 : volume]}
                                        onValueChange={(v) => setVolume(v[0] ?? 0)}
                                        aria-label="音量"
                                    />
                                </div>
                                <Button size="icon" variant={loop ? "secondary" : "ghost"} onClick={toggleLoop} aria-label={loop ? "关闭循环" : "开启循环"}>
                                    {loop ? <Repeat1 className="size-4" /> : <Repeat className="size-4" />}
                                </Button>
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

                    {lyrics || metaLyrics ? (
                        <div className="mt-2 max-h-56 overflow-auto rounded border bg-muted/30 p-3 text-sm leading-relaxed text-muted-foreground whitespace-pre-wrap">
                                {lyrics ?? metaLyrics}
                        </div>
                    ) : null}
            </div>
        </div>
        )
    }
)
AudioPlayer.displayName = "AudioPlayer"
