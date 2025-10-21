"use client";
import * as React from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Hash } from 'lucide-react';
import { GroupAvatar } from './GroupAvatar';
import { Group, GroupMember } from './types';

export interface GroupListProps {
  groups: Group[];
  activeGroup: Group | null;
  uid?: string;
  userId: number | null;
  groupDetail: (Group & { members: GroupMember[] }) | null;
  groupDetailLoadingId: number | null;
  ensureGroupDetail: (g: Group, opts?: { force?: boolean })=>Promise<void> | void;
  setActiveGroup: (g: Group | null)=>void;
  loadGroupMessages: (g: Group)=>void;
  setShowGroupInfo?: (v: boolean)=>void;
  setShowAddMemberDialog: (g: Group)=>void;
  setAddMemberInput: (v: string)=>void;
  setPendingKickMember: (p: { group: Group; member: GroupMember } | null)=>void;
  setPendingDissolveGroup: (g: Group | null)=>void;
  setPendingQuitGroup: (g: Group | null)=>void;
  memberDisplayName: (m: GroupMember)=>string;
  onRequestRename?: (g: Group)=>void;
  onRequestAvatar?: (g: Group)=>void;
  lastGroupMsgMap?: Record<number, { content: string; sender_uid?: string | null; sender_name?: string }>;
}

export const GroupList: React.FC<GroupListProps> = ({ groups, activeGroup, uid, userId, groupDetail, groupDetailLoadingId, ensureGroupDetail, setActiveGroup, loadGroupMessages, setShowGroupInfo, setShowAddMemberDialog, setAddMemberInput, setPendingKickMember, setPendingDissolveGroup, setPendingQuitGroup, memberDisplayName, onRequestRename, onRequestAvatar, lastGroupMsgMap }) => {
  function formatPreview(content?: string){
    if(!content) return '暂无消息';
    if(content.startsWith('[file:')) return '文件';
    if(content.startsWith('[uploading:')) return '文件(上传中)';
    const clean = content.replace(/\s+/g,' ').trim();
    return clean.length>26 ? clean.slice(0,26)+'…' : clean;
  }
  return (
    <ScrollArea className="h-full">
      <ul className="divide-y">
        {groups.map(g => {
          const isActive = activeGroup?.id===g.id
          const isOwner = (userId!==null && g.owner_id === userId) || (groupDetail?.id===g.id && !!uid && groupDetail.members.some(m=> m.role==='owner' && (m.uid===uid)))
          if(!isActive){
            return <li key={g.id} className={`px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-accent`}
              title="先左键选中再右键管理"
              onClick={() => { setActiveGroup(g); void loadGroupMessages(g); void ensureGroupDetail(g); }}>
              <div className="flex items-center justify-center rounded bg-muted size-8 text-xs font-medium overflow-hidden relative">
                {g.avatar ? <GroupAvatar avatar={g.avatar} name={g.name} size={32} /> : <Hash className="w-4 h-4"/>}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{g.name}</div>
                <div className="text-xs text-muted-foreground">
                  {(()=>{
                    const last = lastGroupMsgMap?.[g.id];
                    if(!last) return '暂无消息';
                    let sender = '';
                    if(last.sender_name){ sender = last.sender_name + ': '; }
                    else if(groupDetail && groupDetail.id===g.id && last.sender_uid){
                      const m = groupDetail.members.find(mm=> mm.uid===last.sender_uid);
                      if(m) sender = memberDisplayName(m)+': ';
                    }
                    return sender + formatPreview(last.content);
                  })()}
                </div>
              </div>
            </li>
          }
          return <ContextMenu key={g.id}>
            <ContextMenuTrigger asChild>
              <li className={`px-3 py-2 flex items-center gap-2 cursor-pointer hover:bg-accent bg-accent/70`}
                onClick={() => { if(!isActive){ setActiveGroup(g); void loadGroupMessages(g); } void ensureGroupDetail(g); }}>
                <div className="flex items-center justify-center rounded bg-muted size-8 text-xs font-medium overflow-hidden relative">
                  {g.avatar ? <GroupAvatar avatar={g.avatar} name={g.name} size={32} /> : <Hash className="w-4 h-4"/>}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{g.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {(()=>{
                      const last = lastGroupMsgMap?.[g.id];
                      if(!last) return '暂无消息';
                      let sender = '';
                      if(last.sender_name){ sender = last.sender_name + ': '; }
                      else if(groupDetail && groupDetail.id===g.id && last.sender_uid){
                        const m = groupDetail.members.find(mm=> mm.uid===last.sender_uid);
                        if(m) sender = memberDisplayName(m)+': ';
                      }
                      return sender + formatPreview(last.content);
                    })()}
                  </div>
                </div>
              </li>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem onClick={async ()=> { await ensureGroupDetail(g, { force: true }); setShowGroupInfo?.(true) }}>查看信息</ContextMenuItem>
              {isOwner && <ContextMenuItem onClick={()=> { onRequestRename?.(g) }}>重命名</ContextMenuItem>}
              {isOwner && <ContextMenuItem onClick={()=> { onRequestAvatar?.(g) }}>设置头像</ContextMenuItem>}
              <ContextMenuItem onClick={()=> { setShowAddMemberDialog(g); setAddMemberInput('') }}>拉人</ContextMenuItem>
              <ContextMenuItem onClick={()=> { window.dispatchEvent(new CustomEvent('open-nickname-select', { detail: { groupId: g.id } })) }}>设置昵称</ContextMenuItem>
              {isOwner && (
                <ContextMenuSub>
                  <ContextMenuSubTrigger>踢人</ContextMenuSubTrigger>
                  <ContextMenuSubContent>
                    {groupDetailLoadingId===g.id && groupDetail?.id!==g.id && (<ContextMenuItem disabled>加载中...</ContextMenuItem>)}
                    {groupDetail && groupDetail.id===g.id ? (
                      groupDetail.members.filter(m=> (m.user_id!==userId && m.role!=='owner')).length>0 ? (
                        groupDetail.members.filter(m=> (m.user_id!==userId && m.role!=='owner')).map(m => (
                          <ContextMenuItem key={m.user_id} onClick={()=> setPendingKickMember({ group: g, member: m })}>{memberDisplayName(m)}</ContextMenuItem>
                        ))
                      ) : (
                        <ContextMenuItem disabled>暂无可踢成员</ContextMenuItem>
                      )
                    ) : (
                      groupDetailLoadingId===g.id ? null : <ContextMenuItem disabled>右键已自动加载，稍后展开</ContextMenuItem>
                    )}
                  </ContextMenuSubContent>
                </ContextMenuSub>
              )}
              <ContextMenuSeparator />
              {isOwner ? (
                <ContextMenuItem onClick={()=> setPendingDissolveGroup(g)} className="text-destructive">解散群聊</ContextMenuItem>
              ) : (
                <ContextMenuItem onClick={()=> setPendingQuitGroup(g)} className="text-destructive">退出群聊</ContextMenuItem>
              )}
            </ContextMenuContent>
          </ContextMenu>
        })}
        {groups.length === 0 && <li className="p-4 text-xs text-muted-foreground">暂无群组，点击“建群”创建。</li>}
      </ul>
    </ScrollArea>
  );
};
