import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  value: string
  setValue: (v: string) => void
  busy: boolean
  onSubmit: () => void
}

export function CreateGroupDialog({ open, onOpenChange, value, setValue, busy, onSubmit }: Props){
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>创建群组</DialogTitle>
          <DialogDescription>输入群组名称。</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Input placeholder="群组名称" value={value} onChange={e => setValue(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button>
          <Button onClick={onSubmit} disabled={busy}>{busy ? '创建中...' : '创建'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
