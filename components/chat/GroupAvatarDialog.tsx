"use client";
import * as React from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Group } from './types';
import { GroupAvatar } from './GroupAvatar';

interface Props {
	open: boolean;
	onOpenChange: (o: boolean)=>void;
	group: Group | null;
	avatarUrl: string | null;
	uploading: boolean;
	triggerSelect: ()=>void;
	reset: ()=>void;
}

export const GroupAvatarDialog: React.FC<Props> = ({ open, onOpenChange, group, avatarUrl, uploading, triggerSelect, reset }) => {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-[420px]">
				<DialogHeader>
					<DialogTitle>群头像</DialogTitle>
					<DialogDescription>为群 “{group?.name || '-'}” 设置或更换头像。</DialogDescription>
				</DialogHeader>
				<div className="flex items-center gap-4 py-2">
					<div className="size-20 rounded-md bg-muted flex items-center justify-center overflow-hidden border relative">
						{(group?.avatar || avatarUrl) ? (
							<GroupAvatar avatar={group?.avatar} name={group?.name || ''} size={80} />
						) : <span className="text-xs text-muted-foreground">暂无头像</span>}
					</div>
					<div className="flex flex-col gap-2 text-xs text-muted-foreground">
						<div>建议正方形图片，最大 2MB。</div>
						{uploading && <div className="text-[10px]">上传中...</div>}
					</div>
				</div>
				<DialogFooter className="justify-start gap-2">
					<Button size="sm" onClick={triggerSelect} disabled={uploading}>{avatarUrl? '更换' : '上传'}</Button>
					{avatarUrl && <Button size="sm" variant="outline" disabled={uploading} onClick={reset}>清除</Button>}
					<Button size="sm" variant="ghost" onClick={()=> onOpenChange(false)}>关闭</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}

export default GroupAvatarDialog;
