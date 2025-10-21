"use client";
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';

// 根据路径段映射中文名称
function mapSeg(seg: string): string {
  const m: Record<string,string> = {
    dashboard: '仪表盘',
    analytics: '分析',
    files: '文件',
    records: '记录',
    users: '用户',
    settings: '设置',
    chat: '聊天',
    system: '系统',
    music: '音乐'
  };
  return m[seg] || seg;
}

const DynamicDashTitle = () => {
  const pathname = usePathname();
  const [siteTitle, setSiteTitle] = useState<string>('Star Web');
  const [tabSuffix, setTabSuffix] = useState<string>('· Star Web');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/system/settings`);
        const d = await r.json().catch(()=>({}));
        if (mounted && d?.ok && d.settings) {
          setSiteTitle(d.settings.site_title || 'Star Web');
          setTabSuffix(d.settings.tab_suffix || '· Star Web');
        }
      } catch {}
    })();
    return () => { mounted = false };
  }, []);

  useEffect(() => {
    if (!pathname) return;
    // 取 dashboard 后第一段作为当前页面标题，空则仪表盘
    let seg = pathname.replace(/^\/+/, '').split('/')
      .filter(Boolean);
    if (seg[0] === 'dashboard') seg = seg.slice(1);
    const current = seg.length === 0 ? 'dashboard' : seg[0];
    const cn = mapSeg(current);
    const base = siteTitle || 'Star Web';
    const suffix = tabSuffix || '· Star Web';
    // 组合：页面中文 + 空格 + suffix（suffix 内若已含站点名可直接使用）
    // 示例：系统 · Star Web
    const full = cn === '仪表盘' ? `${base}` : `${cn} ${suffix}`;
    document.title = full;
  }, [pathname, siteTitle, tabSuffix]);

  return null;
}

export default DynamicDashTitle;
