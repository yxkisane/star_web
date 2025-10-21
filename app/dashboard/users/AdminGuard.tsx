"use client";
import { useSession } from "next-auth/react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminGuard({ children }: { children: React.ReactElement }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "loading") return;
    const role = (session?.user as unknown as { role?: string })?.role || "user";
    if (role !== "admin") {
      router.replace("/dashboard");
    }
  }, [session, status, router]);
  if (status === "loading") return null;
  const role = (session?.user as unknown as { role?: string })?.role || "user";
  if (role !== "admin") return null;
  return children;
}
