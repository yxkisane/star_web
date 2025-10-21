import * as React from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Friend, Group, GroupMember } from './types'

interface Props {
  openGroup: Group | null
  onOpenChange: (g: Group | null) => void
  friends: Friend[]
  groupDetail: (Group & { members: GroupMember[] }) | null
  addMemberInput: string
  setAddMemberInput: (v: string) => void
  addSelectedUids: Set<string>
  toggleAddSelect: (uid: string) => void
  clearAddSelect: () => void
  busy: boolean
  addMember: (g: Group) => void
  addSelectedMembers: (g: Group) => void
}

export function AddMemberDialog(props: Props){
  const { openGroup, onOpenChange, friends, groupDetail, addMemberInput, setAddMemberInput, addSelectedUids, toggleAddSelect, clearAddSelect, busy, addMember, addSelectedMembers } = props
  const open = !!openGroup
  return (
    <Dialog open={open} onOpenChange={(o)=> { if(!o){ onOpenChange(null); setAddMemberInput(''); clearAddSelect() } }}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>拉人进群</DialogTitle>
          <DialogDescription>输入单个 UID 或勾选好友批量添加。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input placeholder="单个成员 UID（可选）" value={addMemberInput} onChange={e=> setAddMemberInput(e.target.value)} />
          <ScrollArea className="border rounded-md h-52">
            <div className="divide-y">
              {friends.filter(f => !(groupDetail && groupDetail.members.some(m=> m.uid===f.uid))).length===0 && <div className="p-2 text-xs text-muted-foreground">暂无可添加好友</div>}
              {friends.filter(f => !(groupDetail && groupDetail.members.some(m=> m.uid===f.uid))).map(f => {
                const sel = addSelectedUids.has(f.uid)
                return (
                  <label key={f.uid} className="flex items-center gap-2 px-2 py-1 text-xs cursor-pointer hover:bg-accent/60">
                    <input type="checkbox" className="size-3" checked={sel} onChange={()=> toggleAddSelect(f.uid)} />
                    <span className="truncate flex-1 font-medium">{f.remark || f.name || f.email}</span>
                    <span className="text-muted-foreground text-[10px]">{f.uid}</span>
                  </label>
                )
              })}
            </div>
          </ScrollArea>
          {addSelectedUids.size>0 && <div className="text-[10px] text-muted-foreground">已选 {addSelectedUids.size} 人</div>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={()=> { onOpenChange(null); setAddMemberInput(''); clearAddSelect() }}>取消</Button>
          <Button onClick={()=> openGroup && (addSelectedUids.size>0 ? addSelectedMembers(openGroup) : addMember(openGroup))} disabled={busy || (!addMemberInput.trim() && addSelectedUids.size===0)}>{busy? '处理中...' : '添加'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
