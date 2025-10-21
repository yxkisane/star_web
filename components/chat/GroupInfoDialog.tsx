"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Button } from '@/components/ui/button';
import { GroupAvatar } from './GroupAvatar';
import { Group, GroupMember, Friend } from './types';
import { Skeleton } from '@/components/ui/skeleton';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

export interface GroupInfoDialogProps {
  open: boolean;
  onOpenChange: (o: boolean)=>void;
  groupDetail: (Group & { members: GroupMember[] }) | null;
  loadingGroupId?: number | null;
  groupAvatarUrl: string | null;
  uid?: string;
  userId: number | null;
  friendByUid: Map<string, Friend>;
  memberDisplayName: (m: GroupMember)=>string;
  quickAddFriendBusy?: Record<number, boolean>;
  quickAddFriendByUid?: (uid: string, memberUserId: number)=>void;
}

export const GroupInfoDialog: React.FC<GroupInfoDialogProps> = ({ open, onOpenChange, groupDetail, loadingGroupId, groupAvatarUrl, uid, userId, friendByUid, memberDisplayName, quickAddFriendBusy, quickAddFriendByUid }) => {
  const loading = !!loadingGroupId && (!groupDetail || loadingGroupId === groupDetail.id);
  const ownerId = groupDetail?.owner_id;
  const selfIsOwner = React.useMemo(()=> {
    if(!groupDetail) return false;
    const ownerIdNum = typeof ownerId === 'string' ? Number(ownerId) : ownerId;
    if(userId !== null && ownerIdNum === userId) return true;
    if(uid && groupDetail.members.some(m => m.role === 'owner' && m.uid === uid)) return true;
    return false;
  }, [groupDetail, ownerId, userId, uid]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle>群信息</DialogTitle>
          <DialogDescription>查看群基本资料与成员列表。</DialogDescription>
        </DialogHeader>
        {loading && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Skeleton className="size-20 rounded-md" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-4 w-32" />
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              {Array.from({length:6}).map((_,i)=>(<Skeleton key={i} className="h-6 w-full" />))}
            </div>
          </div>
        )}
        {!loading && groupDetail && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-5">
              <div className={cn('size-20 rounded-md bg-muted flex items-center justify-center overflow-hidden border relative select-none', selfIsOwner? 'ring-amber-500/40':'')}>
                {groupDetail.avatar || groupAvatarUrl ? <GroupAvatar avatar={groupDetail.avatar || undefined} name={groupDetail.name} size={80} /> : <span className="text-xs text-muted-foreground">无头像</span>}
              </div>
              <div className="flex-1 space-y-1 min-w-0">
                <div className="font-semibold truncate text-base" title={groupDetail.name}>{groupDetail.name}</div>
                <div className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
                  <span>ID {groupDetail.id}</span>
                  {groupDetail.code && <span>识别码 {groupDetail.code}</span>}
                  <span>成员 {groupDetail.members.length}</span>
                  <span>身份：{selfIsOwner ? '群主' : '普通成员'}</span>
                </div>
              </div>
            </div>
            <Separator />
            <div className="space-y-2">
              <div className="font-medium">成员列表 <span className="text-muted-foreground text-xs">{groupDetail.members.length}</span></div>
              <ScrollArea className="max-h-[360px] rounded-md border">
                <ul className="divide-y">
                  {groupDetail.members.map(m => {
                    const isSelf = (uid && m.uid === uid) || (userId !== null && m.user_id === userId);
                    const isFriend = m.uid ? friendByUid.has(m.uid) : false;
                    return (
                      <li key={m.user_id} className="px-3 py-2 flex items-center gap-3 text-xs">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium truncate" title={memberDisplayName(m)}>{memberDisplayName(m)}</span>
                            {m.role === 'owner' && <span className="text-amber-600">群主</span>}
                            {isSelf && <span className="text-primary/70">(我)</span>}
                          </div>
                          <div className="text-muted-foreground truncate">
                            {m.uid || m.email || ('ID '+m.user_id)}{isFriend? ' · 已是好友':''}
                          </div>
                        </div>
                        {m.uid && !isSelf && !isFriend && quickAddFriendByUid && (
                          <div>
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px]" disabled={!!quickAddFriendBusy?.[m.user_id]} onClick={()=> quickAddFriendByUid(m.uid!, m.user_id)}>
                              {quickAddFriendBusy?.[m.user_id] ? '发送中...' : '加好友'}
                            </Button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                  {groupDetail.members.length === 0 && <li className="p-3 text-xs text-muted-foreground">无成员</li>}
                </ul>
              </ScrollArea>
            </div>
          </div>
        )}
        {!loading && !groupDetail && (
          <div className="text-xs text-muted-foreground">未加载群详情</div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={()=> onOpenChange(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default GroupInfoDialog;
