"use client";
import { useEffect, useState } from 'react';
import { useIsMobile } from '@/hooks/use-mobile';
import { ResponsivePageHeader } from '@/components/layout/responsive-page-header';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';
import { useSession } from 'next-auth/react';
import { Toggle } from '@/components/ui/toggle';

interface SysSettings { site_title: string; site_logo: string; storage_mode: 'oss' | 'local'; tab_suffix: string; }

export default function SystemSettingsPage() {
  const { data: session } = useSession();
  interface SessionUser { role?: string }
  const role = (session?.user as unknown as SessionUser | undefined)?.role || 'user';
  const isAdmin = role === 'admin';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [data, setData] = useState<SysSettings>({ site_title: '', site_logo: '', storage_mode: 'oss', tab_suffix: '· Star Web' });
  const [logoFile, setLogoFile] = useState<File | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const r = await fetch(`${BACKEND_URL}/system/settings`);
        const d = await r.json();
        if (mounted && d?.ok) {
          const s = d.settings || {};
          setData({
            site_title: s.site_title || 'Star Web',
            site_logo: s.site_logo || '',
            storage_mode: (s.storage_mode === 'local' ? 'local' : 'oss'),
            tab_suffix: s.tab_suffix || '· Star Web'
          });
          setErr(null);
        } else if (mounted) setErr(d?.message || '加载失败');
  } catch { if (mounted) setErr('加载失败'); }
      finally { if (mounted) setLoading(false); }
    })();
    return () => { mounted = false; };
  }, []);

  async function uploadLogoIfNeeded(): Promise<string | null> {
    if (!logoFile) return null;
    try {
      const fd = new FormData();
      fd.append('file', logoFile);
  // 固定使用 site 作为稳定 key（无扩展）：logo/site
      fd.append('site_logo_for', 'site');
      const r = await fetch('/api/chat/upload', { method: 'POST', body: fd });
      const d = await r.json().catch(()=>({}));
      if (r.ok && d?.ok && d.key) {
        return d.key as string; // 存储纯 key（logo/site.jpg）
      }
    } catch {}
    return null;
  }

  const disabled = !isAdmin || loading || saving;

  const isMobile = useIsMobile();
  return (
    <div className="space-y-4 md:space-y-6">
      <ResponsivePageHeader title="系统设置" />
      <Card>
        <CardHeader>
          <CardTitle>基础配置</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {loading ? <div className="text-sm text-muted-foreground">加载中...</div> : (
            <>
              {!isAdmin && <p className="text-sm text-red-600">仅管理员可查看/修改。</p>}
              <div className="grid gap-5 max-w-2xl">
                <div>
                  <label className="block text-sm font-medium mb-1">网站标题</label>
                  <Input disabled={disabled} value={data.site_title} onChange={(e) => setData(d => ({ ...d, site_title: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">标签页后缀</label>
                  <Input disabled={disabled} value={data.tab_suffix} onChange={(e) => setData(d => ({ ...d, tab_suffix: e.target.value }))} placeholder="如 · Star Web" />
                </div>
                <div className="space-y-2">
                  <label className="block text-sm font-medium">网站 Logo</label>
                  <Input disabled={disabled} value={data.site_logo} onChange={(e) => setData(d => ({ ...d, site_logo: e.target.value }))} placeholder="可填写图片 URL 或存储 key，如 logo/site" />
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                    <Input disabled={disabled} type="file" accept="image/*" onChange={(e) => setLogoFile(e.target.files?.[0] || null)} />
                    <Button type="button" variant="secondary" disabled={disabled || !logoFile} onClick={async () => {
                      const key = await uploadLogoIfNeeded();
                      if (key) setData(d => ({ ...d, site_logo: key }));
                    }}>上传/覆盖</Button>
                  </div>
                  {data.site_logo && (
                    <div className="mt-2 flex items-center gap-3">
                      {/* 解析预览：若是 key 则通过 view 接口 */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={/^https?:\/\//.test(data.site_logo) || data.site_logo.startsWith('/dashboard/files/api/view') ? data.site_logo : `/dashboard/files/api/view?key=${encodeURIComponent(data.site_logo)}`}
                           alt="logo" className="h-12 w-auto border rounded bg-white object-contain p-1" />
                      <Button variant="ghost" size="sm" disabled={disabled} onClick={() => setData(d => ({ ...d, site_logo: '' }))}>清除</Button>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">文件存储方式</label>
                  <div className="flex gap-3 flex-wrap">
                    <Toggle pressed={data.storage_mode === 'oss'} onPressedChange={() => !disabled && setData(d => ({ ...d, storage_mode: 'oss' }))} disabled={disabled}>OSS</Toggle>
                    <Toggle pressed={data.storage_mode === 'local'} onPressedChange={() => !disabled && setData(d => ({ ...d, storage_mode: 'local' }))} disabled={disabled}>本地</Toggle>
                  </div>
                </div>
              </div>
              {err && <p className="text-sm text-red-600">{err}</p>}
              {ok && <p className="text-sm text-emerald-600">{ok}</p>}
              <div className={"pt-2 " + (isMobile ? 'flex' : '')}>
                <Button className={isMobile ? 'flex-1' : ''} disabled={disabled} onClick={async () => {
                  setSaving(true); setErr(null); setOk(null);
                  const payload = { ...data, role: role };
                  try {
                    const r = await fetch(`${BACKEND_URL}/system/settings`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
                    const jd = await r.json().catch(() => ({}));
                    if (r.ok && jd?.ok) {
                      setOk('已保存');
                      try { window.dispatchEvent(new Event('system-settings-updated')) } catch {}
                    } else setErr(jd?.message || '保存失败');
                  } catch { setErr('保存失败'); }
                  setSaving(false);
                }}>保存</Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
