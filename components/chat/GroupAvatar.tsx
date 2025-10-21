"use client";
import * as React from 'react';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { resolveAvatar } from './avatarResolver';

export interface GroupAvatarProps {
  avatar?: string | null; // 原始存储 key 或 URL
  name: string;
  size?: number; // 像素，默认 32
  className?: string;
  cacheBustKey?: string | number; // 变化时强制刷新
}

/**
 * 群头像展示组件：逻辑与人物头像统一
 * - 使用 resolveAvatar 处理无扩展 key
 * - 支持缓存破坏参数 (cacheBustKey)
 * - 加载失败自动回退到首字母
 */
export const GroupAvatar: React.FC<GroupAvatarProps> = ({ avatar, name, size = 32, className = '', cacheBustKey }) => {
  const base = avatar ? resolveAvatar(avatar) : null;
  const url = React.useMemo(() => {
    if (!base) return null;
    const sep = base.includes('?') ? '&' : '?';
    return cacheBustKey ? `${base}${sep}v=${cacheBustKey}` : base;
  }, [base, cacheBustKey]);
  const letter = (name || '#').trim()[0]?.toUpperCase() || '#';
  return (
    // 默认方形：通过 rounded-md 覆盖 shadcn Avatar 的 rounded-full
    <Avatar className={`overflow-hidden rounded-md ${className}`.trim()} style={{ width: size, height: size }}>
      {url && (
        <AvatarImage
          src={url}
          alt={name + ' 的群头像'}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).style.display = 'none';
          }}
        />
      )}
      <AvatarFallback>{letter}</AvatarFallback>
    </Avatar>
  );
};

export default GroupAvatar;
