"use client";

import * as React from "react";

import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { resolveAvatar } from '@/components/chat/avatarResolver';

export function UserRow({
	name,
	email,
	avatar,
	qq,
	className,
	compact = false,
	onlyAvatar = false,
	cacheBustKey,
}: {
	name?: string | null;
	email?: string | null;
	avatar?: string | null;
	qq?: string | null;
	className?: string;
	compact?: boolean;
	onlyAvatar?: boolean;
	cacheBustKey?: string | number;
}) {
	const [version, setVersion] = React.useState(0);
	// 当 avatar prop 改变时增加版本以触发刷新
	React.useEffect(() => { setVersion(v => v + 1); }, [avatar]);
	const baseResolved = React.useMemo(() => {
		const raw = avatar?.trim();
		if (!raw) return null;
		return resolveAvatar(raw) || raw;
	}, [avatar]);
	const finalAvatar = React.useMemo(() => {
		if (!baseResolved) return undefined;
		const sep = baseResolved.includes('?') ? '&' : '?';
		const ver = cacheBustKey ?? version;
		return `${baseResolved}${sep}v=${ver}`;
	}, [baseResolved, cacheBustKey, version]);
	return (
    <div className={cn("flex items-center gap-3", className)}>
			<Avatar className={compact ? "size-6" : "size-8"}>
				<AvatarImage
					src={finalAvatar}
					qq={!finalAvatar ? (qq || undefined) : undefined}
					alt={(name || email || "用户") + " 的头像"}
					onError={(e) => {
						// 若自定义头像失败且有 qq，回退到 qq 头像
						if (qq) {
							(e.currentTarget as HTMLImageElement).src = `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(qq)}&s=100&v=${version}`
						}
					}}
				/>
				<AvatarFallback>
					{(name || email || "用").toString().slice(0, 1).toUpperCase()}
				</AvatarFallback>
			</Avatar>
		{!onlyAvatar && (
			<div className="min-w-0 leading-tight text-left">
				<div className={cn("truncate text-left", compact ? "text-sm font-medium" : "text-sm font-semibold")}>{name || "用户"}</div>
				<div className="truncate text-xs text-muted-foreground text-left">{email}</div>
			</div>
		)}
	</div>
	);
}
