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
import { Group, GroupMember, GroupMessage } from './types';

export interface GroupChatPanelProps {
  activeGroup: Group | null;
  groupDetail: (Group & { members: GroupMember[] }) | null;
  messages: GroupMessage[];
  uid?: string;
  userId: number | null;
  myAvatar: string | null;
  myQq: string | null;
  groupAvatars: Record<string, { avatar?: string | null; qq?: string | null }>;
  memberDisplayName: (m: GroupMember)=>string;
  uploadProgress: Record<number, number>;
  onRevoke: (m: GroupMessage) => Promise<void> | void;
  gmInput: string;
  setGmInput: (v: string) => void;
  onSend: () => void;
  onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onTriggerFile: () => void;
  onInsertEmoji: (emoji: string) => void;
  uploading: boolean;
  gmTextareaRef: React.RefObject<HTMLTextAreaElement>;
  gmEndRef: React.RefObject<HTMLDivElement>;
  autoResize: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  EMOJIS: string[];
  minimalMobile?: boolean;
}

export const GroupChatPanel: React.FC<GroupChatPanelProps> = ({
  activeGroup,
  groupDetail,
  messages,
  uid,
  userId,
  myAvatar,
  myQq,
  groupAvatars,
  memberDisplayName,
  uploadProgress,
  onRevoke,
  gmInput,
  setGmInput,
  onSend,
  onFileSelect,
  onTriggerFile,
  onInsertEmoji,
  uploading,
  gmTextareaRef,
  gmEndRef,
  autoResize,
  EMOJIS,
  minimalMobile = false
}) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { gmEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length, activeGroup]);
  // 预览弹窗状态
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [previewUrl, setPreviewUrl] = React.useState('')
  const [previewName, setPreviewName] = React.useState('')
  const [previewMime, setPreviewMime] = React.useState<string | undefined>(undefined)
  if (minimalMobile) {
    return (
      <div className="flex flex-col h-full w-full">
        <div className="flex-1 overflow-auto px-3 py-2 space-y-3 text-sm no-scrollbar">
          {messages.map(m => {
            const isMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId);
            const member = groupDetail?.members.find(mm => mm.user_id === m.sender_id);
            const displayName = isMe ? '我' : (member ? memberDisplayName(member) : `用户${m.sender_id}`);
            const senderUid = isMe ? uid : (m.sender_uid || member?.uid);
            const avatarInfo = senderUid ? groupAvatars[senderUid] : undefined;
            const showAvatarSrc = isMe ? (myAvatar || (myQq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(myQq)}&s=100` : undefined)) : (avatarInfo?.avatar || (avatarInfo?.qq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(avatarInfo.qq)}&s=100` : undefined));
            return (
              <div key={m.id} className="flex flex-col gap-1">
                <div className={isMe ? 'text-[10px] text-muted-foreground leading-none select-none text-right pr-1' : 'text-[10px] text-muted-foreground leading-none select-none pl-1'}>{displayName}</div>
                <MessageBubble
                  id={m.id}
                  isMe={isMe}
                  content={m.content}
                  avatarSrc={showAvatarSrc}
                  avatarFallback={displayName.slice(0,1)}
                  uploadingPercent={uploadProgress[m.id]}
                  onOpenFile={async (meta)=> {
                    if(!meta.key) return;
                    const url = await getChatFileUrl(meta.key)
                    if(!url) return
                    const filename = ensureFileNameWithExt(meta.name || '文件', meta.mime, url)
                    if(isPreviewable(meta.mime, meta.name)){
                      setPreviewUrl(url); setPreviewName(filename); setPreviewMime(meta.mime); setPreviewOpen(true)
                    } else {
                      await triggerDownload(url, filename)
                    }
                  }}
                  onRevoke={async ()=> { await onRevoke(m) }}
                />
              </div>
            )
          })}
          {activeGroup && messages.length === 0 && <div className="text-xs text-muted-foreground">暂无消息。</div>}
          <div ref={gmEndRef} />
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
            <input id="gm-file-input" type="file" className="hidden" onChange={onFileSelect} />
            <Button type="button" size="icon" variant="ghost" disabled={!activeGroup || uploading} onClick={onTriggerFile} title="发送文件">
              <FileUp className="w-4 h-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" disabled={!activeGroup} title="表情">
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
              value={gmInput}
              onChange={e => { autoResize(e); setGmInput(e.target.value) }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend() } }}
              disabled={!activeGroup}
              className="resize-none leading-relaxed text-xs max-h-[160px] overflow-y-hidden"
              rows={1}
              ref={gmTextareaRef}
            />
            <Button size="icon" onClick={onSend} disabled={!activeGroup || !gmInput.trim()}><Send className="w-4 h-4" /></Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <Card className="lg:col-span-8 h-[520px] flex flex-col">
      <CardHeader className="py-3 flex flex-row items-center justify-between">
        <CardTitle className="text-base">{activeGroup ? activeGroup.name : '选择一个群组'}</CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col p-0 min-h-0">
        <div className="flex-1 min-h-0 overflow-auto px-3 py-2 space-y-3 text-sm no-scrollbar">
          {messages.map(m => {
            const isMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId);
            const member = groupDetail?.members.find(mm => mm.user_id === m.sender_id);
            const displayName = isMe ? '我' : (member ? memberDisplayName(member) : `用户${m.sender_id}`);
            const senderUid = isMe ? uid : (m.sender_uid || member?.uid);
            const avatarInfo = senderUid ? groupAvatars[senderUid] : undefined;
            const showAvatarSrc = isMe ? (myAvatar || (myQq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(myQq)}&s=100` : undefined)) : (avatarInfo?.avatar || (avatarInfo?.qq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(avatarInfo.qq)}&s=100` : undefined));
            return (
              <div key={m.id} className="flex flex-col gap-1">
                <div className={isMe ? 'text-[10px] text-muted-foreground leading-none select-none text-right pr-1' : 'text-[10px] text-muted-foreground leading-none select-none pl-1'}>{displayName}</div>
                <MessageBubble
                  id={m.id}
                  isMe={isMe}
                  content={m.content}
                  avatarSrc={showAvatarSrc}
                  avatarFallback={displayName.slice(0,1)}
                  uploadingPercent={uploadProgress[m.id]}
                  onOpenFile={async (meta)=> {
                    if(!meta.key) return;
                    const url = await getChatFileUrl(meta.key)
                    if(!url) return
                    const filename = ensureFileNameWithExt(meta.name || '文件', meta.mime, url)
                    if(isPreviewable(meta.mime, meta.name)){
                      setPreviewUrl(url); setPreviewName(filename); setPreviewMime(meta.mime); setPreviewOpen(true)
                    } else {
                      await triggerDownload(url, filename)
                    }
                  }}
                  onRevoke={async ()=> { await onRevoke(m) }}
                />
              </div>
            )
          })}
          {activeGroup && messages.length === 0 && <div className="text-xs text-muted-foreground">暂无消息。</div>}
          <div ref={gmEndRef} />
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
            <input id="gm-file-input" type="file" className="hidden" onChange={onFileSelect} />
            <Button type="button" size="icon" variant="ghost" disabled={!activeGroup || uploading} onClick={onTriggerFile} title="发送文件">
              <FileUp className="w-4 h-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="icon" variant="ghost" disabled={!activeGroup} title="表情">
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
              placeholder="输入消息，Enter发送，Shift+Enter换行"
              value={gmInput}
              onChange={e => { autoResize(e); setGmInput(e.target.value) }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend() } }}
              disabled={!activeGroup}
              className="resize-none leading-relaxed text-xs md:text-sm max-h-[160px] overflow-y-hidden"
              rows={1}
              ref={gmTextareaRef}
            />
            <Button size="icon" onClick={onSend} disabled={!activeGroup || !gmInput.trim()}><Send className="w-4 h-4" /></Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
