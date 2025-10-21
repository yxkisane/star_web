"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface FriendRequestItem { id:number; from_user_id:number; from_uid:string; from_name:string|null; from_email:string; created_at:string }

export interface AddFriendDialogProps {
  open: boolean;
  onOpenChange: (v:boolean)=>void;
  value: string;
  setValue: (v:string)=>void;
  busy: boolean;
  message: { text:string; type:'success'|'error'|null };
  onSubmit: ()=>void;
  friendRequests: FriendRequestItem[];
  accept: (id:number)=>void;
  reject: (id:number)=>void;
}

export const AddFriendDialog: React.FC<AddFriendDialogProps> = ({ open, onOpenChange, value, setValue, busy, message, onSubmit, friendRequests, accept, reject }) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>添加好友</DialogTitle>
          <DialogDescription>输入对方 UID 或邮箱。</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Input placeholder="UID 或邮箱" value={value} onChange={e => setValue(e.target.value)} />
          {message.type && <p className={cn('text-xs', message.type === 'success' ? 'text-green-600 dark:text-green-500' : 'text-red-600 dark:text-red-500')}>{message.text}</p>}
          {friendRequests.length > 0 && (
            <div className="pt-2 border-t mt-2">
              <div className="text-xs font-medium mb-1">好友申请</div>
              <ul className="space-y-2 max-h-40 overflow-auto pr-1">
                {friendRequests.map(fr => (
                  <li key={fr.id} className="flex items-center justify-between gap-2 text-xs bg-muted/40 rounded px-2 py-1">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium truncate">{fr.from_name || fr.from_uid || '用户'}</div>
                      <div className="text-muted-foreground truncate">{fr.from_email}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="secondary" onClick={()=> accept(fr.id)}>同意</Button>
                      <Button size="sm" variant="ghost" onClick={()=> reject(fr.id)}>拒绝</Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={onSubmit} disabled={!value.trim() || busy}>{busy ? '处理中...' : '添加'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
