import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

interface Invite { id: number; group_id: number; group_name: string; from_user_id: number; from_uid: string; from_name: string | null; from_email: string; created_at: string }

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  invites: Invite[]
  accept: (id: number) => Promise<void>
  reject: (id: number) => Promise<void>
}

export function GroupInvitesDialog({ open, onOpenChange, invites, accept, reject }: Props){
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>群邀请</DialogTitle>
          <DialogDescription>同意后将加入对应群组。</DialogDescription>
        </DialogHeader>
        <div className="space-y-2 max-h-72 overflow-auto pr-1">
          {invites.length===0 && <div className="text-xs text-muted-foreground">暂无群邀请</div>}
          {invites.map(inv => (
            <div key={inv.id} className="flex items-center justify-between gap-2 text-xs bg-muted/40 rounded px-2 py-1">
              <div className="min-w-0 flex-1">
                <div className="font-medium truncate">{inv.group_name}</div>
                <div className="text-muted-foreground truncate">邀请人：{inv.from_name || inv.from_uid || inv.from_email}</div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button size="sm" variant="secondary" onClick={()=> accept(inv.id)}>同意</Button>
                <Button size="sm" variant="ghost" onClick={()=> reject(inv.id)}>拒绝</Button>
              </div>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={()=> onOpenChange(false)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
