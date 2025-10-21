import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Group } from './types'

interface Props {
  target: Group | null
  onOpenChange: (g: Group | null) => void
  value: string
  setValue: (v: string) => void
  busy: boolean
  onSubmit: () => void
}

export function QuickRenameGroupDialog({ target, onOpenChange, value, setValue, busy, onSubmit }: Props){
  const open = !!target
  return (
    <Dialog open={open} onOpenChange={(o)=> { if(!o){ onOpenChange(null); setValue('') } }}>
      <DialogContent className="sm:max-w-[400px]">
        <DialogHeader>
          <DialogTitle>重命名群组</DialogTitle>
          <DialogDescription>当前：{target?.name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Input autoFocus value={value} onChange={e=> setValue(e.target.value)} placeholder="新的群名称" maxLength={60} />
          <div className="text-[10px] text-muted-foreground">不超过 60 字符</div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={()=> { onOpenChange(null); setValue('') }}>取消</Button>
          <Button disabled={!value.trim() || busy} onClick={onSubmit}>{busy? '保存中...' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
