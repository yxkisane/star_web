"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { VideoPlayer, AudioPlayer } from '@/components/ui/media'
import Image from 'next/image'

export interface FilePreviewDialogProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  url: string;
  name: string;
  mime?: string;
  onDownload?: () => void;
}

export const FilePreviewDialog: React.FC<FilePreviewDialogProps> = ({ open, onOpenChange, url, name, mime, onDownload }) => {
  const lower = (mime || '').toLowerCase();
  const canImage = lower.startsWith('image/');
  const canVideo = lower.startsWith('video/');
  const canAudio = lower.startsWith('audio/');
  const isPdf = lower === 'application/pdf';
  const isText = lower.startsWith('text/') || lower === 'text/markdown' || /\.(txt|log|json|md|markdown)$/i.test(name);
  const isOffice = false;

  // 在 HTTPS 页面下，若资源是 http://，尝试自动切换为 https:// 以避免混合内容告警
  const safeUrl = React.useMemo(() => {
    try {
      if (typeof window !== 'undefined' && window.location.protocol === 'https:' && /^http:\/\//i.test(url)) {
        const u = new URL(url);
        u.protocol = 'https:';
        return u.toString();
      }
    } catch { /* ignore */ }
    return url;
  }, [url]);
  // 轻度防缓存：对同源或相对路径资源追加 ts 参数
  const previewSrc = React.useMemo(() => {
    try {
      if (/^\//.test(safeUrl)) {
        const u = new URL(safeUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
        u.searchParams.set('ts', String(Date.now()));
        return u.pathname + (u.search ? u.search : '') + (u.hash || '');
      }
      const u = new URL(safeUrl);
      if (typeof window !== 'undefined' && u.origin === window.location.origin) {
        u.searchParams.set('ts', String(Date.now()));
        return u.toString();
      }
    } catch { /* ignore */ }
    return safeUrl;
  }, [safeUrl]);

  // Office 需要可被其服务访问的绝对地址；相对路径需要补全为当前站点绝对 URL，并在 HTTPS 页强制 https 协议
  // Office 预览已禁用

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="truncate">{name}</DialogTitle>
          <DialogDescription className="sr-only">文件预览窗口</DialogDescription>
        </DialogHeader>
        <div className="min-h-[280px] max-h-[80vh] overflow-auto p-2">
          {canImage && (
            <div className="relative w-full h-[60vh]" onDoubleClick={() => window.open(previewSrc, '_blank')}>
              <Image src={previewSrc} alt={name} fill sizes="100vw" style={{ objectFit: 'contain' }} unoptimized />
            </div>
          )}
          {canVideo && (
            <div className="max-h-[80vh] max-w-full">
              <VideoPlayer src={previewSrc} className="mx-auto max-h-[75vh] w-auto max-w-[90vw]" />
            </div>
          )}
          {canAudio && (
            <div className="max-w-full">
              <AudioPlayer src={previewSrc} className="w-full" preload="auto" autoMetadata />
            </div>
          )}
          {isPdf && !canImage && !canVideo && !canAudio && (
            <iframe src={previewSrc} title={name} className="w-full h-[60vh] bg-white" />
          )}
          {isText && !canImage && !canVideo && !canAudio && !isPdf && !isOffice && (
            <iframe src={previewSrc} title={name} className="w-full h-[60vh] bg-white" />
          )}
          {(!canImage && !canVideo && !canAudio && !isPdf && !isText) && (
            <div className="text-xs text-muted-foreground">该文件类型暂不支持预览，可直接下载。</div>
          )}
        </div>
        <DialogFooter className="gap-2">
          {onDownload && <Button size="sm" onClick={onDownload}>下载</Button>}
          <Button size="sm" variant="outline" onClick={()=> onOpenChange(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
