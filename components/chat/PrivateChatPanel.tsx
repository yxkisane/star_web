"use client";
import * as React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { FileUp, Smile, Send } from 'lucide-react';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { FilePreviewDialog } from '@/components/chat/FilePreviewDialog';
import { ensureFileNameWithExt, getChatFileUrl, isPreviewable, triggerDownload } from '@/components/chat/fileHelpers';
import { Friend, PrivateMessage } from './types';

export interface PrivateChatPanelProps {
  activeFriend: Friend | null;
  messages: PrivateMessage[];
  uid?: string;
  userId: number | null;
  myAvatar: string | null;
  myQq: string | null;
  resolveFriendAvatar: (f: Friend | null) => string | undefined;
  uploadProgress: Record<number, number>;
  lastSeenPmIdRef: React.MutableRefObject<Record<string, number>>;
  notifiedRef: React.MutableRefObject<Set<number>>;
  markFriendRead: (friendUid: string, maxId: number) => void;
  onRevoke: (m: PrivateMessage) => Promise<void> | void;
  pmInput: string;
  setPmInput: (v: string) => void;
  onSend: () => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onTriggerFile: () => void;
  onInsertEmoji: (emoji: string) => void;
  uploading: boolean;
  pmTextareaRef: React.RefObject<HTMLTextAreaElement>;
  pmEndRef: React.RefObject<HTMLDivElement>;
  autoResize: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  EMOJIS: string[];
  minimalMobile?: boolean;
}

export const PrivateChatPanel: React.FC<PrivateChatPanelProps> = ({
  activeFriend,
  messages,
  uid,
  userId,
  myAvatar,
  myQq,
  resolveFriendAvatar,
  uploadProgress,
  lastSeenPmIdRef,
  notifiedRef,
  markFriendRead,
  onRevoke,
  pmInput,
  setPmInput,
  onSend,
  onFileSelect,
  onTriggerFile,
  onInsertEmoji,
  uploading,
  pmTextareaRef,
  pmEndRef,
  autoResize,
  EMOJIS,
  minimalMobile = false
}) => {
  // 预览弹窗状态
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [previewUrl, setPreviewUrl] = React.useState('')
  const [previewName, setPreviewName] = React.useState('')
  const [previewMime, setPreviewMime] = React.useState<string | undefined>(undefined)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { pmEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length, activeFriend]);
  const myAvatarFinal = myAvatar || (myQq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(myQq)}&s=100` : undefined);
  const friendAvatar = resolveFriendAvatar(activeFriend);

  // 将原先在渲染期间执行的未读标记与事件派发移到 effect，避免 setState in render 警告
  React.useEffect(() => {
    if(!activeFriend) return;
    const maxSeenPrev = lastSeenPmIdRef.current[activeFriend.uid] || 0;
    let highest = maxSeenPrev;
    const newMsgs: PrivateMessage[] = [];
    for(const m of messages){
      const isMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId);
      if(isMe) continue;
      if(m.id > maxSeenPrev && !notifiedRef.current.has(m.id)){
        notifiedRef.current.add(m.id);
        newMsgs.push(m);
        if(m.id > highest) highest = m.id;
      }
    }
    if(newMsgs.length){
      for(const m of newMsgs){
        try {
          const detail = { id: m.id, from: activeFriend.uid, content: m.content };
          window.dispatchEvent(new CustomEvent('pm-new-in-active', { detail }));
        } catch {}
      }
    }
    if(highest > maxSeenPrev){
      try { markFriendRead(activeFriend.uid, highest); } catch {}
    }
  }, [messages, activeFriend, uid, userId, notifiedRef, lastSeenPmIdRef, markFriendRead]);

  if (minimalMobile) {
    return (
      <div className="flex flex-col h-full w-full">
        <div className="flex-1 overflow-auto px-3 py-2 space-y-3 text-sm no-scrollbar">
          {messages.map(m => {
            const isMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId);
            return (
              <MessageBubble
                key={m.id}
                id={m.id}
                isMe={isMe}
                content={m.content}
                avatarSrc={isMe ? myAvatarFinal : friendAvatar}
                avatarFallback={isMe ? '我' : (activeFriend?.name || activeFriend?.email || '?')[0]}
                uploadingPercent={uploadProgress[m.id]}
                onOpenFile={async (meta) => {
                  if (!meta.key) return;
                  const url = await getChatFileUrl(meta.key)
                  if (!url) return
                  const filename = ensureFileNameWithExt(meta.name || '文件', meta.mime, url)
                  if (isPreviewable(meta.mime, meta.name)) {
                    setPreviewUrl(url); setPreviewName(filename); setPreviewMime(meta.mime); setPreviewOpen(true)
                  } else {
                    await triggerDownload(url, filename)
                  }
                }}
                onRevoke={async ()=> { await onRevoke(m) }}
              />
            )
          })}
          {activeFriend && messages.length === 0 && <div className="text-xs text-muted-foreground">暂无消息，发送第一条吧。</div>}
          <div ref={pmEndRef} />
        </div>
        <FilePreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          url={previewUrl}
          name={previewName}
          mime={previewMime}
          onDownload={async ()=> { await triggerDownload(previewUrl, previewName); setPreviewOpen(false) }}
        />
        <div className="p-2 pb-safe flex flex-col gap-1 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="flex items-center gap-2 px-1">
            <input id="pm-file-input" type="file" className="hidden" onChange={onFileSelect} />
            <Button type="button" size="icon" variant="ghost" disabled={!activeFriend || uploading} onClick={onTriggerFile} title="发送文件">
              <FileUp className="w-4 h-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" disabled={!activeFriend} title="表情">
                  <Smile className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="p-1 w-56 max-h-60 overflow-y-auto grid grid-cols-8 gap-1">
                {EMOJIS.map(e => (
                  <DropdownMenuItem key={e} className="p-0 justify-center text-base leading-none" onClick={() => onInsertEmoji(e)}>
                    {e}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {uploading && <span className="text-[10px] text-muted-foreground">上传中...</span>}
          </div>
          <div className="flex items-end gap-2">
            <Textarea
              placeholder="输入消息"
              value={pmInput}
              onChange={e => { autoResize(e); setPmInput(e.target.value) }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend() } }}
              disabled={!activeFriend}
              className="resize-none leading-relaxed text-xs max-h-[160px] overflow-y-hidden"
              rows={1}
              ref={pmTextareaRef}
            />
            <Button size="icon" onClick={onSend} disabled={!activeFriend || !pmInput.trim()}><Send className="w-4 h-4" /></Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Card className="lg:col-span-8 h-[520px] flex flex-col">
      <CardHeader className="py-3 flex flex-row items-center justify-between">
        <CardTitle className="text-base">{activeFriend ? (activeFriend.remark || activeFriend.name || activeFriend.email) : '选择一个好友'}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col p-0 min-h-0">
        <div className="flex-1 min-h-0 overflow-auto px-3 py-2 space-y-3 text-sm no-scrollbar">
          {messages.map(m => {
            const isMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId);
            return (
              <MessageBubble
                key={m.id}
                id={m.id}
                isMe={isMe}
                content={m.content}
                avatarSrc={isMe ? myAvatarFinal : friendAvatar}
                avatarFallback={isMe ? '我' : (activeFriend?.name || activeFriend?.email || '?')[0]}
                uploadingPercent={uploadProgress[m.id]}
                onOpenFile={async (meta) => {
                  if (!meta.key) return;
                  const url = await getChatFileUrl(meta.key)
                  if (!url) return
                  const filename = ensureFileNameWithExt(meta.name || '文件', meta.mime, url)
                  if (isPreviewable(meta.mime, meta.name)) {
                    setPreviewUrl(url); setPreviewName(filename); setPreviewMime(meta.mime); setPreviewOpen(true)
                  } else {
                    await triggerDownload(url, filename)
                  }
                }}
                onRevoke={async ()=> { await onRevoke(m) }}
              />
            )
          })}
          {activeFriend && messages.length === 0 && <div className="text-xs text-muted-foreground">暂无消息，发送第一条吧。</div>}
          <div ref={pmEndRef} />
        </div>
        <FilePreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          url={previewUrl}
          name={previewName}
          mime={previewMime}
          onDownload={async ()=> { await triggerDownload(previewUrl, previewName); setPreviewOpen(false) }}
        />
        <Separator />
        <div className="p-2 flex flex-col gap-1 border-t bg-background/50">
          <div className="flex items-center gap-2 px-1">
            <input id="pm-file-input" type="file" className="hidden" onChange={onFileSelect} />
            <Button type="button" size="icon" variant="ghost" disabled={!activeFriend || uploading} onClick={onTriggerFile} title="发送文件">
              <FileUp className="w-4 h-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" disabled={!activeFriend} title="表情">
                  <Smile className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="p-1 w-56 max-h-60 overflow-y-auto grid grid-cols-8 gap-1">
                {EMOJIS.map(e => (
                  <DropdownMenuItem key={e} className="p-0 justify-center text-base leading-none" onClick={() => onInsertEmoji(e)}>
                    {e}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {uploading && <span className="text-[10px] text-muted-foreground">上传中...</span>}
          </div>
          <div className="flex items-center gap-4">
            <Textarea
              placeholder="输入消息，Enter发送，Shift+Enter换行"
              value={pmInput}
              onChange={e => { autoResize(e); setPmInput(e.target.value) }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend() } }}
              disabled={!activeFriend}
              className="resize-none leading-relaxed text-xs md:text-sm max-h-[160px] overflow-y-hidden"
              rows={1}
              ref={pmTextareaRef}
            />
            <Button size="icon" onClick={onSend} disabled={!activeFriend || !pmInput.trim()}><Send className="w-4 h-4" /></Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
