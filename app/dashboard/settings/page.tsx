"use client";

import { signOut, useSession } from "next-auth/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { resolveAvatar } from '@/components/chat/avatarResolver';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEffect, useRef, useState } from "react";
import { useIsMobile } from '@/hooks/use-mobile';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { UploadCloud } from "lucide-react";

import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';

export default function SettingsPage() {
  const { data: session } = useSession();
  const [name, setName] = useState<string>(session?.user?.name ?? session?.user?.email ?? "用户");
  const [email, setEmail] = useState<string>(session?.user?.email ?? "");
  const uid = (session?.user && (session.user as unknown as { uid?: string }).uid) || undefined;
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // rawAvatar: 后端存储的原始值（可能是相对 key 或完整 URL）
  const [rawAvatar, setRawAvatar] = useState<string>("");
  const previewAvatar = resolveAvatar(rawAvatar) ? `${resolveAvatar(rawAvatar)}${resolveAvatar(rawAvatar)!.includes('?') ? '&' : '?'}ts=${Date.now()}` : ''
  const [qq, setQq] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const isMobile = useIsMobile();

  useEffect(() => {
    let mounted = true;
  if (!email && !uid) return;
  const idQuery = uid ? `uid=${encodeURIComponent(uid)}` : `email=${encodeURIComponent(email)}`;
  fetch(`${BACKEND_URL}/profile?${idQuery}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!mounted || !d?.ok) return;
  // 仅在后端返回有值时更新，避免覆盖正在编辑中的本地输入
  setName((prev) => (d.user?.name != null ? d.user.name : prev));
  const av = d.user?.avatar || "";
  setRawAvatar(av);
        setEmail((prev) => (d.user?.email != null ? d.user.email : prev));
        setQq(d.user?.qq || "");
      })
      .catch(() => {})
    return () => { mounted = false };
  }, [email, uid]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">设置</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>个人资料</CardTitle>
          <CardDescription>你的账户基本信息</CardDescription>
        </CardHeader>
        <CardContent>
          <div className={"flex gap-4 " + (isMobile ? 'flex-col items-start' : 'items-center')}>
            <Avatar className="size-12">
              <AvatarImage src={previewAvatar || undefined} qq={qq || undefined} alt={(name || email || "用户") + " 的头像"} />
              <AvatarFallback>{(name || email || "用").toString().slice(0,1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className={"min-w-0 flex-1 w-full " + (isMobile ? '' : '')}>
              <div className={"grid gap-3 max-w-xl " + (isMobile ? 'grid-cols-1' : 'sm:grid-cols-2')}>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-sm font-medium">姓名</label>
                  <Input value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">QQ（可选）</label>
                  <Input value={qq} onChange={(e) => setQq(e.target.value)} placeholder="5-12 位数字" />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">头像</label>
                  <div className="relative">
                    <button
                      type="button"
                      className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground disabled:opacity-50"
                      aria-label="上传/更换头像"
                      onClick={() => fileRef.current?.click()}
                      disabled={(!email && !uid) || uploading}
                    >
                      <UploadCloud className="size-4" />
                    </button>
                    <Input
                      value={rawAvatar}
                      onChange={(e) => setRawAvatar(e.target.value)}
                      placeholder="chat/user_avatars/uid 或 https://..."
                      className="pl-8"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium">邮箱</label>
                  <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                </div>
              </div>
              <div className="mt-2 text-sm text-muted-foreground truncate">UID：{uid || "-"}</div>
            </div>
          </div>
          {/* 隐藏的头像文件选择器，保持逻辑不变 */}
      <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file || (!email && !uid)) return;
              setUploading(true);
              try {
        const form = new FormData();
        form.append('file', file);
        const userCode = (uid || email || '').replace(/[^a-zA-Z0-9_-]/g,'_');
        form.append('user_avatar_for', userCode);
        const r = await fetch('/api/chat/upload', { method: 'POST', body: form });
        const data = await r.json();
        if (!r.ok || !data?.ok) throw new Error(data?.message || '上传失败');
        const key: string = data.key; // chat/user_avatars/<uid>
        setRawAvatar(key);
        await fetch(`${BACKEND_URL}/profile`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(uid ? { uid, avatar: key } : { email, avatar: key }) }).catch(()=>{});
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new Event("profile-updated"));
                }
              } catch (err) {
                console.error(err);
              } finally {
                setUploading(false);
                if (e.currentTarget) e.currentTarget.value = "";
              }
            }}
          />
          {/* 底部居左的保存按钮 */}
      <div className={"mt-4 " + (isMobile ? 'flex w-full' : '')}>
            <Button
        className={isMobile ? 'flex-1' : ''}
              disabled={saving || (!email && !uid)}
              onClick={async () => {
                setMsg(null);
                setSaving(true);
                try {
                  const r = await fetch(`${BACKEND_URL}/profile`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(uid ? { uid, name, avatar: rawAvatar, qq, newEmail: email } : { email, name, avatar: rawAvatar, qq, newEmail: email }),
                  });
                  const data = await r.json();
                  if (r.ok && data?.ok) {
                    setMsg("已保存");
                    // 通知侧边栏刷新头像/资料
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(new Event("profile-updated"));
                    }
                  } else {
                    setMsg(data?.message === "db busy" ? "服务器繁忙，请重试" : (data?.message || "保存失败"));
                  }
                } catch {
                  setMsg("保存失败");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "保存中..." : "保存"}
            </Button>
          </div>
          {msg && <p className="mt-2 text-sm text-muted-foreground">{msg}</p>}
        </CardContent>
      </Card>

      <ChangeOwnPassword email={email} />
    </div>
  );
}

const pwdSchema = z
  .object({
    password: z.string().min(6, "密码至少 6 位"),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "两次输入不一致" });

function ChangeOwnPassword({ email }: { email: string }) {
  const form = useForm<z.infer<typeof pwdSchema>>({
    resolver: zodResolver(pwdSchema),
    defaultValues: { password: "", confirm: "" },
    mode: "onChange",
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>修改密码</CardTitle>
        <CardDescription>为当前账户设置新密码</CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form
            className="grid gap-4 max-w-lg"
            onSubmit={form.handleSubmit(async (values) => {
              setMsg(null);
              setSaving(true);
              try {
                const r = await fetch(`${BACKEND_URL}/profile`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ email, password: values.password }),
                });
                const data = await r.json().catch(() => ({}));
                const ok = r.ok && data?.ok !== false;
                setMsg(ok ? "已修改" : data?.message || "修改失败");
                if (ok) {
                  form.reset({ password: "", confirm: "" });
                  // 修改成功后自动退出登录
                  setTimeout(() => {
                    signOut({ callbackUrl: "/login" });
                  }, 500);
                }
              } catch {
                setMsg("修改失败");
              } finally {
                setSaving(false);
              }
            })}
          >
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>新密码</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="至少 6 位" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="confirm"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>确认新密码</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="再次输入" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
            <div className="flex gap-3">
              <Button className="flex-1 sm:flex-none" type="submit" disabled={saving || !form.formState.isValid}>{saving ? "保存中..." : "保存"}</Button>
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
