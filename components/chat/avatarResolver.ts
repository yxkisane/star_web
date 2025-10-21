// 统一头像解析：支持绝对 URL / QQ 号 / 相对存储 key
export function resolveAvatar(src?: string | null): string | null {
  if (!src) return null;
  if (src.startsWith('/dashboard/files/api/view?key=')) return src; // 已是文件视图 URL
  if (/^https?:\/\//i.test(src)) return src; // 绝对 URL
  if (/^\d{5,12}$/.test(src)) return `https://q1.qlogo.cn/g?b=qq&nk=${src}&s=100`; // QQ 号
  // 新策略：头像（group/user）存储无扩展，需要前端补 .jpg；站点 logo (logo/<name>) 保持无扩展访问
  const needsExt = /^(chat\/group_avatars\/|chat\/user_avatars\/)/.test(src) && !/\.(jpg|jpeg)$/i.test(src);
  const key = needsExt ? `${src}.jpg` : src;
  return `/dashboard/files/api/view?key=${key}`;
}

// 可选：若需要兼容旧群头像（按数字 id 存的），上层可在加载失败时再尝试 fallbackKeys。
export function buildAvatarFallbackKeys(src?: string | null): string[] {
  if (!src) return []
  if (/^chat\/group_avatars\/[A-Z0-9]{8}$/i.test(src)) {
    // 旧格式可能是数字 id；此处无法从 code 推出 id，需要后端提供映射；暂返回原 src 作为唯一 key
    return [src]
  }
  return [src]
}

// 可加入尺寸参数或裁剪策略扩展