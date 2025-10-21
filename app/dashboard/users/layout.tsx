export const metadata = { title: "用户" };
import type { ReactNode, ReactElement } from "react";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function UsersLayout({ children }: { children: ReactNode }) {
  const session = await getServerSession(authOptions);
  const role = ((session?.user as unknown as { role?: string })?.role) || 'user';
  if (role !== 'admin') {
    redirect('/dashboard');
  }
  return children as ReactElement;
}
