"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Group, GroupMember, Friend } from './types';
import { UploadCloud } from 'lucide-react';
import { resolveAvatar } from './avatarResolver'; // 仍用于输入预览
import { GroupAvatar } from './GroupAvatar';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface GroupSettingsDialogProps {
  open: boolean;
  onOpenChange: (v: boolean)=>void;
  groupDetail: (Group & { members: GroupMember[] }) | null;
  userId: number | null;
  uid?: string;
  loadingGroupId?: number | null;
  renameValue: string;
  setRenameValue: (v: string)=>void;
  busy: boolean;
  onRename: ()=>void;
  uploadingAvatar: boolean;
  groupAvatarUrl: string | null;
  triggerSelect: ()=>void;
  resetAvatar: ()=>void;
  avatarInput: string;
  setAvatarInput: (v: string)=>void;
  saveAvatarInput: ()=>void;
  savingAvatar: boolean;
  editingNicknameUserId: number | null;
  setEditingNicknameUserId: (id: number | null)=>void;
  nicknameValue: string;
  setNicknameValue: (v: string)=>void;
  saveMemberNickname: (m: GroupMember, value: string)=>void;
  friendByUid: Map<string, Friend>;
  memberDisplayName: (m: GroupMember)=>string;
  quickAddFriendBusy: Record<number, boolean>;
  quickAddFriendByUid: (uid: string, memberUserId: number)=>void;
  markClose: ()=>void;
}

export const GroupSettingsDialog: React.FC<GroupSettingsDialogProps> = ({
  open,
  onOpenChange,
  groupDetail,
  userId,
  uid,
  renameValue,
  setRenameValue,
  busy,
  onRename,
  uploadingAvatar,
  groupAvatarUrl,
  triggerSelect,
  resetAvatar,
  avatarInput,
  setAvatarInput,
  saveAvatarInput,
  savingAvatar,
  editingNicknameUserId,
  setEditingNicknameUserId,
  nicknameValue,
  setNicknameValue,
  saveMemberNickname,
  friendByUid,
  memberDisplayName,
  quickAddFriendBusy,
  quickAddFriendByUid,
  loadingGroupId,
  markClose
}) => {
  const loading = (!!loadingGroupId && (!groupDetail || loadingGroupId === groupDetail.id))
  return (
    <Dialog open={open} onOpenChange={(v)=> { onOpenChange(v); if(!v) markClose() }}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>群组设置</DialogTitle>
          <DialogDescription>基础功能（后续扩展）。</DialogDescription>
        </DialogHeader>
        {loading && (
          <div className="space-y-4">
            <div className="space-y-1">
              <div className="font-medium">群名称</div>
              <Skeleton className="h-8 w-64" />
            </div>
            <div className="space-y-1">
              <div className="font-medium">群头像</div>
              <Skeleton className="h-14 w-14 rounded-md" />
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="font-medium">成员</div>
              <div className="space-y-1">
                {Array.from({length:4}).map((_,i)=>(<Skeleton key={i} className="h-6 w-full" />))}
              </div>
            </div>
          </div>
        )}
        {!loading && groupDetail ? (
          <div className="space-y-4 text-sm">
            <div className="space-y-1">
              <div className="font-medium">群名称</div>
              <div className="flex gap-2">
                <Input value={renameValue} onChange={e => setRenameValue(e.target.value)} disabled={busy || groupDetail.owner_id != userId} />
                {groupDetail.owner_id == userId && <Button size="sm" onClick={onRename} disabled={busy || !renameValue.trim()}>保存</Button>}
              </div>
            </div>
            <div className="space-y-1">
              <div className="font-medium flex items-center gap-2">群头像 {uploadingAvatar && <span className="text-[10px] text-muted-foreground">上传中...</span>}</div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={()=> groupDetail.owner_id==userId && triggerSelect()}
                  onDoubleClick={()=> groupDetail.owner_id==userId && triggerSelect()}
                  disabled={groupDetail.owner_id!=userId || uploadingAvatar}
                  className={cn("size-14 rounded-md bg-muted overflow-hidden flex items-center justify-center text-xs border select-none", groupDetail.owner_id==userId? 'hover:ring-2 hover:ring-primary/50 transition' : 'cursor-default')}
                  title={groupDetail.owner_id==userId ? '点击或双击更换群头像' : ''}
                >
                  {groupDetail.avatar || groupAvatarUrl ? <GroupAvatar avatar={groupDetail.avatar || undefined} name={groupDetail.name} size={56} /> : <span className="text-muted-foreground">{groupDetail.owner_id==userId? '点此设置' : '无'}</span>}
                </button>
                {groupDetail.owner_id==userId && (
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="secondary" disabled={uploadingAvatar} onClick={triggerSelect}>{groupAvatarUrl? '更换' : '上传'}</Button>
                    {groupAvatarUrl && <Button size="sm" variant="ghost" disabled={uploadingAvatar} onClick={resetAvatar}>清除</Button>}
                  </div>
                )}
              </div>
              {groupDetail.owner_id==userId && <div className="text-[10px] text-muted-foreground">提示：点击头像或使用旁边按钮上传/更换。</div>}
              {groupDetail.code && <div className="text-[10px] text-muted-foreground">识别码：{groupDetail.code}</div>}
              {groupDetail.owner_id==userId && (
                <div className="mt-2 space-y-1">
                  <div className="text-xs font-medium">直接设置（与个人设置一致，可粘贴 key 或 URL）</div>
                  <div className="relative max-w-sm">
                    <button
                      type="button"
                      className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:opacity-50"
                      aria-label="上传/更换群头像"
                      onClick={()=> triggerSelect()}
                      disabled={uploadingAvatar}
                    >
                      <UploadCloud className="size-4" />
                    </button>
                    <Input
                      value={avatarInput}
                      onChange={e=> setAvatarInput(e.target.value)}
                      placeholder="chat/group_avatars/CODE 或 https://..."
                      className="pl-8 pr-24"
                    />
                    <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-1">
                      <Button type="button" size="sm" variant="secondary" disabled={savingAvatar || uploadingAvatar} onClick={saveAvatarInput}>{savingAvatar? '保存中':'保存'}</Button>
                      {avatarInput && <Button type="button" size="sm" variant="ghost" disabled={savingAvatar || uploadingAvatar} onClick={()=> setAvatarInput('')}>清空</Button>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    <span>预览:</span>
                    <div className="size-8 rounded overflow-hidden bg-muted relative">
                      {avatarInput ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={resolveAvatar(avatarInput) || undefined} alt="preview" className="object-cover w-full h-full" />
                      ) : <span className="flex items-center justify-center w-full h-full text-[10px] text-muted-foreground/70">无</span>}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="font-medium flex items-center gap-2">成员 <span className="text-xs text-muted-foreground">{groupDetail.members.length}</span></div>
              <div className="max-h-48 overflow-auto border rounded-md divide-y">
                {groupDetail.members.map(m => {
                  const editing = editingNicknameUserId === m.user_id;
                  // 群主可改所有成员，成员只能改自己的
                  const canEditNickname = (groupDetail.owner_id==userId) || (uid && m.uid===uid);
                  const showAddFriend = !!m.uid && uid !== m.uid && !friendByUid.has(m.uid);
                  return (
                    <div key={m.user_id} className="flex items-center gap-2 px-2 py-1 text-xs">
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate flex items-center gap-1">
                          <span>{memberDisplayName(m)}</span>
                          <span className="text-muted-foreground" >(ID {m.user_id})</span>
                          {m.role === 'owner' ? (
                            <span className="text-amber-600">群主</span>
                          ) : (
                            <span className="text-muted-foreground/70">群员</span>
                          )}
                        </div>
                        {m.nickname && <div className="text-muted-foreground truncate">原标识：{m.uid || m.email || ('ID '+m.user_id)}</div>}
                      </div>
                      {canEditNickname && (
                        editing ? (
                          <>
                            <Input className="h-7 w-32" value={nicknameValue} onChange={e => setNicknameValue(e.target.value)} />
                            <Button size="sm" variant="secondary" onClick={() => saveMemberNickname(m, nicknameValue)}>保存</Button>
                            <Button size="sm" variant="ghost" onClick={() => { setEditingNicknameUserId(null); setNicknameValue('') }}>取消</Button>
                          </>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => { setEditingNicknameUserId(m.user_id); setNicknameValue(m.nickname || '') }} disabled={busy}>改昵称</Button>
                        )
                      )}
                      {showAddFriend && (
                        <Button size="sm" variant="ghost" disabled={quickAddFriendBusy[m.user_id]} onClick={()=> m.uid && quickAddFriendByUid(m.uid, m.user_id)}>
                          {quickAddFriendBusy[m.user_id]? '发送中...' : '加好友'}
                        </Button>
                      )}
                    </div>
                  )
                })}
                {groupDetail.members.length === 0 && <div className="p-2 text-xs text-muted-foreground">无成员</div>}
              </div>
            </div>
            {groupDetail.owner_id == userId && (
              <div className="space-y-2 text-xs text-muted-foreground">右键群组或使用“拉人”弹窗批量添加好友。</div>
            )}
          </div>
  ) : !loading ? (
          <div className="text-xs text-muted-foreground">未加载群详情</div>
  ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
