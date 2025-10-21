"use client";

import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, type LoginInput } from "@/lib/validators/auth";
import { AnimatedSubscribeButton } from "@/components/magicui/animated-subscribe-button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
// Removed shadcn Card in favor of MagicCard
import { MagicCard } from "@/components/magicui/magic-card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { CheckIcon, ChevronRightIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const [message, setMessage] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const searchParams = useSearchParams();
  const router = useRouter();
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
    mode: "onSubmit",
  });

  // Prefill email from URL query (?email=...)
  useEffect(() => {
    const email = searchParams.get("email");
    if (email) {
      form.setValue("email", email, { shouldDirty: false, shouldValidate: false });
    }
  }, [searchParams, form]);

  const onSubmit = async (values: LoginInput) => {
    setMessage(null);
    setStatus("loading");
    const res = await signIn("credentials", {
      email: values.email,
      password: values.password,
      redirect: false,
    });
    if (res?.ok) {
      setStatus("success");
      setTimeout(() => router.push("/dashboard"), 700);
    } else {
      setStatus("error");
      const friendly = res?.error === "CredentialsSignin" ? "邮箱或密码错误" : (res?.error || "登录失败，请检查邮箱或密码");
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
              <h2 className="text-xl font-semibold">登录</h2>
              <p className="text-sm text-muted-foreground">使用邮箱和密码登录</p>
            </div>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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

                <AnimatedSubscribeButton
                  className="group w-full"
                  type="submit"
                  subscribeStatus={status === "success"}
                  disabled={form.formState.isSubmitting}
                >
                  <span className="inline-flex items-center">登录
                    <ChevronRightIcon className="ml-1 size-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </span>
                  <span className="inline-flex items-center">
                    <CheckIcon className="mr-2 size-4" /> 已登录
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
              还没有账号？ <Link href="/register" className="text-primary underline-offset-4 hover:underline">去注册</Link>
            </div>
          </div>
        </MagicCard>
      </div>
    </div>
  );
}
