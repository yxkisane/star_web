"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { PersistentMusicPlayer } from "@/components/layout/persistent-music-player"

export default function ClientMusicMount() {
  const [slot, setSlot] = React.useState<HTMLElement | null>(null)
  React.useEffect(() => {
    setSlot(document.getElementById("music-button-slot"))
  }, [])

  return (
    <>
      {/* 将按钮挂到侧边栏标题右侧 */}
      {slot ? createPortal(<PersistentMusicPlayer />, slot) : null}
      {/* Drawer 内容在组件内部以 Portal 渲染到 body，保持跨页面持久化 */}
    </>
  )
}
