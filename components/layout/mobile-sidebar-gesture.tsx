"use client";
import * as React from 'react'
import { useSidebar } from '@/components/ui/sidebar'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'

// 移动端侧滑打开/关闭侧边栏：
// - 左缘 24px 内右滑 > 50 打开
// - 侧边栏已打开时任意位置左滑 > 50 关闭
// - 额外提供一个透明的左缘激活层，提高在有 padding 时的可用性
export function MobileSidebarGesture() {
  const { openMobile, setOpenMobile } = useSidebar()
  const isMobile = useIsMobile()
  const startX = React.useRef(0)
  const startY = React.useRef(0)
  const active = React.useRef(false)
  const openedAtDrag = React.useRef(false)

  React.useEffect(() => {
    if (!isMobile) return
    function begin(x: number, y: number) {
      startX.current = x
      startY.current = y
      openedAtDrag.current = openMobile
      // 未打开：要求左缘区
      if (!openMobile && x <= 24) {
        active.current = true
      } else if (openMobile) {
        active.current = true
      } else {
        active.current = false
      }
    }
    function move(x: number, y: number) {
      if (!active.current) return
      const dx = x - startX.current
      const dy = y - startY.current
      if (Math.abs(dy) > Math.abs(dx) * 1.2) {
        active.current = false; return
      }
      if (!openedAtDrag.current && startX.current <= 24 && dx > 50) {
        setOpenMobile(true); active.current = false
      } else if (openedAtDrag.current && dx < -50) {
        setOpenMobile(false); active.current = false
      }
    }
    function end() { active.current = false }

    function onPointerDown(e: PointerEvent) { if (e.pointerType === 'touch') begin(e.clientX, e.clientY) }
    function onPointerMove(e: PointerEvent) { if (e.pointerType === 'touch') move(e.clientX, e.clientY) }
    function onPointerUp() { end() }
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
    }
  }, [isMobile, openMobile, setOpenMobile])

  // 左缘透明触发层（点击亦可直接打开）
  return isMobile ? (
    <button
      aria-label="打开侧边栏"
      onClick={() => setOpenMobile(true)}
      className={cn(
        'fixed inset-y-0 left-0 z-40 w-4 touch-none bg-transparent active:bg-black/5 transition-colors md:hidden'
      )}
      style={{ WebkitTapHighlightColor: 'transparent' }}
    />
  ) : null
}
