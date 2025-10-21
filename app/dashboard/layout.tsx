import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import DynamicDashTitle from "../../components/layout/dynamic-dash-title";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import ClientMusicMount from "@/app/dashboard/music-mount";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileSidebarGesture } from '@/components/layout/mobile-sidebar-gesture';

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);
  const role = ((session?.user as unknown as { role?: string })?.role) || "user";
  // NOTE: 页面级权限的服务端保护可在各具体 page 也加入，这里仅客户端侧边栏做隐藏；可扩展在中间件实现。
  return (
    <SidebarProvider>
  <AppSidebar role={role} />
  <MobileSidebarGesture />
      <SidebarInset>
        <div className="min-h-dvh flex flex-col">
          <ClientMusicMount />
          <main className="flex-1 p-6 md:p-8">
            <div className="mb-4">
              <div className="flex items-center gap-2">
                <SidebarTrigger />
                <span id="music-button-slot" className="inline-flex" />
                <Separator orientation="vertical" className="mx-1 h-5" />
                <Breadcrumbs />
                <DynamicDashTitle />
              </div>
            </div>
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
