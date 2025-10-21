"use client";
import { useEffect, useRef, useCallback } from 'react';
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';
import { resolveAvatar } from '@/components/chat/avatarResolver';

// 动态同步 favicon 与系统设置的 site_logo（支持 logo/ 前缀 key 或 URL）
export function DynamicFavicon() {
  const verRef = useRef(0);
  const applyingRef = useRef(false);
  function apply(src: string) {
    if (applyingRef.current) return; // 简单节流
    applyingRef.current = true;
    try {
      const head = document.head;
      // 移除旧 link
      head.querySelectorAll('link[rel="icon"],link[rel="shortcut icon"]').forEach(el => el.parentElement?.removeChild(el));
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/png';
      link.referrerPolicy = 'no-referrer';
      link.href = src;
      head.appendChild(link);
    } finally {
      applyingRef.current = false;
    }
  }
  const loadAndApply = useCallback(async () => {
    try {
      const r = await fetch(`${BACKEND_URL}/system/settings`);
      const d = await r.json().catch(()=>({}));
      if (d?.ok) {
        const raw: string = (d.settings?.site_logo || '').trim();
        let base: string;
        if (!raw) {
          base = '/favicon.ico';
        } else if (/^logo\//.test(raw)) {
          base = `/dashboard/files/api/view?key=${encodeURIComponent(raw)}`;
        } else {
          base = resolveAvatar(raw) || raw;
        }
        const sep = base.includes('?') ? '&' : '?';
        verRef.current += 1;
        apply(`${base}${sep}fv=${verRef.current}`);
      }
    } catch {}
  }, []);
  useEffect(() => {
    loadAndApply();
    const handler = () => loadAndApply();
    window.addEventListener('system-settings-updated', handler);
    return () => window.removeEventListener('system-settings-updated', handler);
  }, [loadAndApply]);
  return null;
}
