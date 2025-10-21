"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Group, GroupMember } from './types';

export interface GroupNicknameDialogProps {
  open: boolean;
  onOpenChange: (v: boolean)=>void;
  group: Group | null;
  member: GroupMember | null;
  value: string;
  setValue: (v: string)=>void;
  onSave: ()=>Promise<void> | void;
  busy?: boolean;
}

export const GroupNicknameDialog: React.FC<GroupNicknameDialogProps> = ({ open, onOpenChange, group, member, value, setValue, onSave, busy }) => {
  return (
    <Dialog open={open} onOpenChange={v=> onOpenChange(v)}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>设置群昵称</DialogTitle>
          <DialogDescription>
            {group ? <>群: {group.name}</> : '未选择群'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2 py-2">
          <div className="text-xs text-muted-foreground">成员: {member ? (member.nickname || member.uid || member.email || ('ID '+member.user_id)) : '未选择'}</div>
          <Input value={value} maxLength={32} placeholder="输入新的昵称(可留空恢复)" onChange={e=> setValue(e.target.value)} disabled={busy} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={()=> onOpenChange(false)} disabled={busy}>取消</Button>
          <Button onClick={()=> onSave()} disabled={busy}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
};
