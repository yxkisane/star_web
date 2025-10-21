import type { NextConfig } from "next";

// 动态收集 remotePatterns，避免重复代码
const remotePatterns: NonNullable<NextConfig['images']>['remotePatterns'] = [
  { protocol: 'https', hostname: 'q1.qlogo.cn' },
  { protocol: 'https', hostname: 'q.qlogo.cn' },
  { protocol: 'https', hostname: 'starweboss.oss-cn-shenzhen.aliyuncs.com' },
  { protocol: 'http', hostname: 'starweboss.oss-cn-shenzhen.aliyuncs.com' },
  // 本地后端 (5000) - 头像/文件直链
  { protocol: 'http', hostname: '127.0.0.1', port: '5000' },
  { protocol: 'http', hostname: 'localhost', port: '5000' },
  // 默认外网 favicon 服务
  { protocol: 'https', hostname: 'favicon.yandex.net' }
];

// 如果定义了后端环境变量，自动加入其 host (防止未来改端口/域名忘记同步)
const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
if (backend) {
  try {
    const u = new URL(backend);
    // 仅在未已存在时添加
    if (!remotePatterns.some(r => r.hostname === u.hostname && (r.port || '') === (u.port || '') && r.protocol === u.protocol.replace(':',''))) {
      remotePatterns.push({
        protocol: u.protocol.replace(':','') as 'http' | 'https',
        hostname: u.hostname,
        port: u.port || undefined
      });
    }
  } catch {
    // 忽略解析错误
  }
}

const nextConfig: NextConfig = {
  devIndicators: false,
  images: {
    remotePatterns
  }
};

export default nextConfig;
