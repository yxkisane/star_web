"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { registerSchema, type RegisterInput } from "@/lib/validators/auth";
import { AnimatedSubscribeButton } from "@/components/magicui/animated-subscribe-button";
import { Input } from "@/components/ui/input";
// Removed shadcn Card in favor of MagicCard
import { MagicCard } from "@/components/magicui/magic-card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import Link from "next/link";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';

export default function RegisterPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const router = useRouter();
  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
  defaultValues: { name: "", email: "", password: "", confirmPassword: "" },
    mode: "onSubmit",
  });

  const onSubmit = async (values: RegisterInput) => {
    setMessage(null);
    setStatus("loading");
  const res = await fetch(`${BACKEND_URL}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
  const data = await res.json();
    if (res.ok) {
      setStatus("success");
      setMessage("注册成功");
      setTimeout(() => router.push(`/login?email=${encodeURIComponent(values.email)}`), 900);
    } else {
      setStatus("error");
      // Translate backend messages
      const raw = data?.errors?.formErrors?.join(" ") || data?.message || "register_failed";
      const friendly =
        raw === "missing fields" ? "请填写完整信息" :
        raw === "email exists" ? "该邮箱已被注册" :
        raw == "db busy" ? "服务器繁忙，请稍后再试" :
        "注册失败，请稍后再试";
      setMessage(friendly);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <MagicCard
          className="rounded-xl"
          gradientOpacity={0.05}
        >
          <div className="p-6 space-y-4">
            <div>
              <h2 className="text-xl font-semibold">注册</h2>
              <p className="text-sm text-muted-foreground">创建你的账户</p>
            </div>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>姓名</FormLabel>
                      <FormControl>
                        <Input placeholder="你的名字" {...field} />
                      </FormControl>
                      <FormMessage>{form.formState.errors.name?.message}</FormMessage>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>邮箱</FormLabel>
                      <FormControl>
                        <Input type="email" placeholder="you@example.com" {...field} />
                      </FormControl>
                      <FormMessage>{form.formState.errors.email?.message}</FormMessage>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>密码</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="******" {...field} />
                      </FormControl>
                      <FormMessage>{form.formState.errors.password?.message}</FormMessage>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="confirmPassword"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>确认密码</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="******" {...field} />
                      </FormControl>
                      <FormMessage>{form.formState.errors.confirmPassword?.message}</FormMessage>
                    </FormItem>
                  )}
                />

                {/** 权限等级选择移除，默认由后端赋值为普通用户 */}

                <AnimatedSubscribeButton
                  className="group w-full"
                  type="submit"
                  subscribeStatus={status === "success"}
                  disabled={form.formState.isSubmitting}
                >
                  <span className="inline-flex items-center">注册
                    <ChevronRightIcon className="ml-1 size-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </span>
                  <span className="inline-flex items-center">
                    <CheckIcon className="mr-2 size-4" /> 注册成功
                  </span>
                </AnimatedSubscribeButton>
              </form>
            </Form>

            {message && (
              <p className={cn("text-sm", status === "error" ? "text-red-600" : "text-green-600")} role="status">
                {message}
              </p>
            )}
            <div className="text-sm">
              已有账号？ <Link href="/login" className="text-primary underline-offset-4 hover:underline">去登录</Link>
            </div>
          </div>
        </MagicCard>
      </div>
    </div>
  );
}
