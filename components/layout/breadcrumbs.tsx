"use client";

import { Fragment } from "react";
import { usePathname } from "next/navigation";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";

function toTitle(segment: string) {
  if (!segment) return "";
  const map: Record<string, string> = {
    dashboard: "仪表盘",
    analytics: "分析",
    files: "文件",
    records: "记录",
    users: "用户",
    settings: "设置",
    login: "登录",
    register: "注册",
    chat: "聊天",
  system: "系统",
  };
  return map[segment] ?? decodeURIComponent(segment).replace(/\b\w/g, (m) => m.toUpperCase());
}

export function Breadcrumbs() {
  const pathname = usePathname();
  const parts = pathname.split("/").filter(Boolean);
  // 只在 /dashboard 布局中渲染，因此将根固定为 仪表盘，并对后续段生成
  const tail = parts[0] === "dashboard" ? parts.slice(1) : parts;
  const items = tail.map((seg, idx) => {
    const href = "/dashboard" + (idx >= 0 ? "/" + tail.slice(0, idx + 1).join("/") : "");
    const title = toTitle(seg);
    const isLast = idx === tail.length - 1;
    return { href, title, isLast };
  });

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink href="/dashboard">仪表盘</BreadcrumbLink>
        </BreadcrumbItem>
        {items.length > 0 && <BreadcrumbSeparator />}
        {items.map((it) => (
          <Fragment key={it.href}>
            <BreadcrumbItem>
              {it.isLast ? (
                <BreadcrumbPage>{it.title}</BreadcrumbPage>
              ) : (
                <BreadcrumbLink href={it.href}>{it.title}</BreadcrumbLink>
              )}
            </BreadcrumbItem>
            {!it.isLast && <BreadcrumbSeparator />}
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
