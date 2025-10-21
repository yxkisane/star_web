// Simple client for backend-driven audio control via SSE
// API: subscribe(onEvent), send(action, payload)
import { BACKEND_ORIGIN } from '@/lib/config'

export type PlayerControlEvent =
  | { type: 'player'; action: 'play' | 'pause' }
  | { type: 'player'; action: 'seek'; time: number }
  | { type: 'player'; action: 'rate'; rate: number }
  | { type: 'player'; action: 'mute' | 'unmute' }
  | { type: 'player'; action: 'volume'; value: number }
  | { type: 'player'; action: 'loop' | 'toggleLoop'; value?: boolean }

let es: EventSource | null = null
const listeners = new Set<(e: PlayerControlEvent) => void>()

export const playerControl = {
  subscribe(onEvent: (e: PlayerControlEvent) => void) {
    if (typeof window === 'undefined') return () => {}
    listeners.add(onEvent)
    if (!es) {
      es = new EventSource(`${BACKEND_ORIGIN}/player/stream`, { withCredentials: false })
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data)
          if (data && data.type === 'player') {
            for (const l of listeners) l(data)
          }
        } catch {}
      }
      es.onerror = () => {
        // Drop and retry later on next subscribe
        try { es?.close() } catch {}
        es = null
      }
    }
    return () => {
      listeners.delete(onEvent)
      if (listeners.size === 0 && es) {
        try { es.close() } catch {}
        es = null
      }
    }
  },
  async send(payload: PlayerControlEvent | { action: string; [k: string]: unknown }) {
    try {
  const r = await fetch(`${BACKEND_ORIGIN}/player/control`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      return r.ok
    } catch {
      return false
    }
  }
}
