"use client";
import * as React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Pencil, Trash2 } from 'lucide-react';
import { Friend } from './types';
import { resolveAvatar } from './avatarResolver';

export interface FriendListProps {
  friends: Friend[];
  activeFriend: Friend | null;
  unreadMap: Record<string, number>;
  lastMessages: Record<string,string>;
  onSelect: (f: Friend)=>void;
  onRemark: (f: Friend)=>void;
  onRemove: (f: Friend)=>void;
  formatPreview: (msg?: string)=>string;
}

export const FriendList: React.FC<FriendListProps> = ({ friends, activeFriend, unreadMap, lastMessages, onSelect, onRemark, onRemove, formatPreview }) => {
  return (
    <ScrollArea className="h-full no-scrollbar">
      <ul className="divide-y">
        {friends.map(f => {
          // 统一解析：后端返回的 avatar 可能是存储 key（无域名/扩展），需转换为文件访问 URL；否则无法显示
          const showSrc = resolveAvatar(f.avatar || undefined) || (f.qq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(f.qq)}&s=100` : undefined)
          const unread = unreadMap[f.uid] || 0
          return (
            <ContextMenu key={f.uid}>
              <ContextMenuTrigger asChild>
                <li className={`px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-accent ${activeFriend?.uid === f.uid ? 'bg-accent/70' : ''}`}
                  onClick={() => onSelect(f)}>
                  <div className="relative">
                    <Avatar className="size-8">
                      <AvatarImage src={showSrc || undefined} qq={!f.avatar && f.qq ? f.qq : undefined} alt={f.name || f.email} />
                      <AvatarFallback>{(f.name || f.email)[0]?.toUpperCase()}</AvatarFallback>
                    </Avatar>
                    {unread > 0 && activeFriend?.uid !== f.uid && (
                      <span className="absolute -top-1 -right-1">
                        <span className="inline-flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-red-500 text-[10px] leading-none text-white font-medium">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      </span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{f.remark || f.name || f.email}</div>
                    <div className="text-xs text-muted-foreground truncate">{formatPreview(lastMessages[f.uid])}</div>
                  </div>
                </li>
              </ContextMenuTrigger>
              <ContextMenuContent>
                <ContextMenuItem onClick={() => onRemark(f)}><Pencil className="w-4 h-4" />备注</ContextMenuItem>
                <ContextMenuSeparator />
                <ContextMenuItem variant="destructive" onClick={() => onRemove(f)}><Trash2 className="w-4 h-4" />删除好友</ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
        {friends.length === 0 && <li className="p-4 text-xs text-muted-foreground">暂无好友，点击“加好友”开始。</li>}
      </ul>
    </ScrollArea>
  );
};
