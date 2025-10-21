"use client";
import * as React from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { resolveAvatar } from './avatarResolver';
import { Progress } from '@/components/ui/progress';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui/context-menu';
import { cn } from '@/lib/utils';

export interface FileMeta { key: string; name: string; size: number; mime: string }
export interface BubbleProps {
  id: number;
  isMe: boolean;
  content: string;
  avatarSrc?: string|null;
  avatarFallback: string;
  uploadingPercent?: number;
  onRevoke?: () => Promise<void> | void;
  onOpenFile?: (meta: FileMeta) => void;
}

function parseFile(content: string): FileMeta | null {
  if(content.startsWith('[file:') && content.endsWith(']')){
    const inner = content.slice(6, -1);
    const parts = inner.split('|');
    if(parts.length>=4) return { key: parts[0], name: parts[1], size: Number(parts[2])||0, mime: parts[3] };
  }
  if(content.startsWith('[uploading:') && content.endsWith(']')){
    return { key: '', name: content.slice(11,-1), size: 0, mime: '' };
  }
  return null;
}


export const MessageBubble: React.FC<BubbleProps> = ({ id, isMe, content, avatarSrc, avatarFallback, uploadingPercent, onRevoke, onOpenFile }) => {
  const finalAvatar = React.useMemo(()=> resolveAvatar(avatarSrc), [avatarSrc]);
  const fileMeta = parseFile(content);
  const uploading = content.startsWith('[uploading:');
  const body = (
    <div className={cn('flex items-end gap-2', isMe ? 'justify-end' : 'justify-start')}>
      {!isMe && (
        <Avatar className="size-7">
          {finalAvatar && <AvatarImage src={finalAvatar} alt={avatarFallback} />}
          <AvatarFallback>{avatarFallback.slice(0,1)}</AvatarFallback>
        </Avatar>
      )}
  <div data-mid={id} className={cn('rounded-md px-2 py-1 max-w-[70%] whitespace-pre-wrap break-words text-xs leading-relaxed', isMe ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
        {fileMeta && fileMeta.key ? (
          <div className="space-y-1">
            <div className="font-medium flex items-center gap-2">
              <button onClick={()=> onOpenFile && onOpenFile(fileMeta)} className="underline underline-offset-2">{fileMeta.name}</button>
            </div>
            <div className="opacity-70 text-[10px] flex items-center gap-2">
              <span>{(fileMeta.size/1024).toFixed(1)} KB</span>
              <span>{fileMeta.mime}</span>
            </div>
          </div>
        ) : uploading ? (
          <div className="space-y-1">
            <div>{'文件上传中: '}{fileMeta?.name}</div>
            {isMe && uploadingPercent!==undefined && <Progress value={uploadingPercent} />}
          </div>
        ) : content}
      </div>
      {isMe && (
        <Avatar className="size-7 order-last">
          {finalAvatar && <AvatarImage src={finalAvatar} alt={avatarFallback} />}
          <AvatarFallback>{avatarFallback.slice(0,1)}</AvatarFallback>
        </Avatar>
      )}
    </div>
  );
  if(!isMe) return body;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{body}</ContextMenuTrigger>
      <ContextMenuContent>
        {onRevoke && <ContextMenuItem onClick={()=> onRevoke()}>撤回</ContextMenuItem>}
      </ContextMenuContent>
    </ContextMenu>
  );
};
