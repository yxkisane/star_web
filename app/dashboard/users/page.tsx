"use client";

import { useEffect, useMemo, useState } from "react";
import { useIsMobile } from '@/hooks/use-mobile';
import { ResponsivePageHeader } from '@/components/layout/responsive-page-header';
import { useSession } from 'next-auth/react';
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { UserRow } from "@/components/layout/user-row";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { MoreHorizontal, Plus, Pencil, Trash2, KeyRound, Settings2 } from "lucide-react";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { BACKEND_ORIGIN as BACKEND_URL } from '@/lib/config';
import { Toggle } from '@/components/ui/toggle';

type U = { id: number; uid?: string; name: string | null; email: string; role?: 'admin' | 'user' };
type UserEx = U & { avatar?: string | null; qq?: string | null };

export default function UsersPage() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<UserEx[]>([]);
  const [editing, setEditing] = useState<UserEx | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<UserEx | null>(null);
  const [changingPwd, setChangingPwd] = useState<UserEx | null>(null);
  const [accessEditing, setAccessEditing] = useState<UserEx | null>(null);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    fetch(`${BACKEND_URL}/users`)
      .then(async (r) => {
        if (!r.ok) throw new Error(`加载失败 (${r.status})`);
        return r.json();
      })
      .then((data) => {
        if (!mounted) return;
        setUsers(Array.isArray(data?.users) ? data.users : []);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!mounted) return;
        let msg = "加载失败";
        if (e && typeof e === "object" && "message" in e) {
          const m = (e as Record<string, unknown>).message;
          if (typeof m === "string") msg = m;
        }
        setError(msg);
      })
      .finally(() => mounted && setLoading(false));
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
  return users.filter((u) => (u.name || "").toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [query, users]);

  const isMobile = useIsMobile();
  return (
    <div className="space-y-4 md:space-y-6">
      <ResponsivePageHeader
        title="用户"
        actions={(
          <div className={isMobile ? 'flex w-full flex-col gap-2' : 'flex items-center gap-2'}>
            <div className={isMobile ? 'w-full' : ''}>
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索"
                className={isMobile ? 'w-full' : 'w-64'}
              />
            </div>
            <Button onClick={() => setCreating(true)} size={isMobile ? 'sm' : 'default'} className="whitespace-nowrap">
              <Plus className="mr-2 size-4" /> 新增
            </Button>
          </div>
        )}
      />

      <Card>
        <CardHeader>
          <CardTitle>用户列表</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">加载中...</div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-red-600">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">没有符合条件的用户</div>
          ) : (
            <ul className="divide-y">
              {filtered.map((u) => (
                <li key={u.id} className={"flex items-center py-3 gap-3 " + (isMobile ? 'justify-start' : 'justify-between')}>
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <UserRow name={u.name} email={u.email} avatar={u.avatar || null} qq={u.qq || null} className="max-w-full" />
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size={isMobile ? 'sm' : 'icon'} variant="ghost" aria-label="更多" className={isMobile ? 'h-8 px-2' : ''}>
                        <MoreHorizontal className="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                      <DropdownMenuItem onClick={() => setEditing(u)}>
                        <Pencil className="mr-2 size-4" /> 编辑
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setChangingPwd(u)}>
                        <KeyRound className="mr-2 size-4" /> 修改密码
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setAccessEditing(u)}>
                        <Settings2 className="mr-2 size-4" /> 页面权限
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setDeleting(u)} className="text-destructive focus:text-destructive">
                        <Trash2 className="mr-2 size-4" /> 删除
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Create Dialog (lightweight inline form) */}
      {creating && (
        <Card>
          <CardHeader>
            <CardTitle>新增用户</CardTitle>
          </CardHeader>
          <CardContent>
            <CreateUserForm
              onCancel={() => setCreating(false)}
              onCreated={(nu) => {
                setUsers((prev) => [nu, ...prev]);
                setCreating(false);
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Edit inline form */}
      {editing && (
        <Card>
          <CardHeader>
            <CardTitle>编辑用户</CardTitle>
          </CardHeader>
          <CardContent>
            <EditUserForm
              user={editing}
              onCancel={() => setEditing(null)}
              onSaved={(nu) => {
                setUsers((prev) => prev.map((x) => (x.id === nu.id ? { ...x, ...nu } : x)));
                setEditing(null);
              }}
            />
          </CardContent>
        </Card>
      )}

      {/* Delete confirm dialog */}
  <AlertDialog open={!!deleting} onOpenChange={(open: boolean) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>
              将删除用户 {deleting?.email}，此操作不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!deleting) return;
                const r = await fetch(`${BACKEND_URL}/users/${deleting.id}`, { method: "DELETE" });
                if (r.ok) {
                  setUsers((prev) => prev.filter((x) => x.id !== deleting.id));
                  setDeleting(null);
                }
              }}
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Change password dialog */}
      <ChangePasswordDialog
        user={changingPwd}
        onClose={() => setChangingPwd(null)}
        onSaved={() => setChangingPwd(null)}
      />

      <PageAccessEditor
        user={accessEditing}
        onClose={() => setAccessEditing(null)}
      />
    </div>
  );
}

const baseSchema = z.object({
  name: z.string().min(1, "请输入姓名").max(50, "姓名过长"),
  avatar: z.string().url("请输入有效头像 URL").or(z.literal("")).optional(),
  qq: z
    .string()
    .regex(/^\d{5,12}$/,{ message: "请输入有效 QQ 号" })
    .or(z.literal(""))
    .optional(),
});

const createSchema = baseSchema.extend({
  email: z.string().email("请输入有效邮箱"),
  password: z.string().min(6, "密码至少 6 位"),
  role: z.enum(["admin", "user"]).optional(),
});

function CreateUserForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (u: UserEx) => void }) {
  const form = useForm<z.infer<typeof createSchema>>({ resolver: zodResolver(createSchema), defaultValues: { name: "", email: "", password: "", avatar: "", qq: "", role: "user" } });
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nameVal = form.watch("name");
  const av = form.watch("avatar");
  const qqVal = form.watch("qq");
  return (
    <Form {...form}>
      <form
        className="grid gap-5 max-w-3xl"
        onSubmit={form.handleSubmit(async (values) => {
          setErr(null);
          setSubmitting(true);
          const r = await fetch(`${BACKEND_URL}/users`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values),
          });
          const data = await r.json();
          if (r.ok && data?.ok) {
            onCreated(data.user as UserEx);
          } else {
            setErr(data?.message === "email exists" ? "邮箱已存在" : data?.message || "创建失败");
          }
          setSubmitting(false);
        })}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>姓名</FormLabel>
              <FormControl>
                <Input placeholder="输入姓名" {...field} />
              </FormControl>
              <FormMessage />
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
                <Input placeholder="you@example.com" {...field} />
              </FormControl>
              <FormMessage />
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
                <Input type="password" placeholder="至少 6 位" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
          />
          <FormField
          control={form.control}
          name="role"
          render={({ field }) => (
            <FormItem>
              <FormLabel>权限等级</FormLabel>
              <FormControl>
                <Select value={(field.value as 'admin' | 'user') || 'user'} onValueChange={field.onChange}>
                  <SelectTrigger className="w-full h-9">
                    <SelectValue placeholder="选择权限" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">普通用户</SelectItem>
                    <SelectItem value="admin">管理员</SelectItem>
                  </SelectContent>
                </Select>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
          />
          <FormField
          control={form.control}
          name="avatar"
          render={({ field }) => (
            <FormItem>
              <FormLabel>头像 URL（可选）</FormLabel>
              <FormControl>
                <Input placeholder="https://..." {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
          />
          <FormField
          control={form.control}
          name="qq"
          render={({ field }) => (
            <FormItem>
              <FormLabel>QQ（可选）</FormLabel>
              <FormControl>
                <Input placeholder="5-12 位数字" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
          />
          <div className="sm:col-span-2">
            <div className="flex items-center gap-3">
              <Avatar className="size-10">
                <AvatarImage src={(av || undefined) as string | undefined} qq={(qqVal || undefined) as string | undefined} alt={`${(nameVal || '用户').toString()} 的头像`} />
                <AvatarFallback>{(nameVal || '用').toString().slice(0,1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <p className="text-xs text-muted-foreground">头像预览（填写头像 URL 或 QQ 后自动更新）</p>
            </div>
          </div>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
  <div className="flex gap-3 justify-start">
          <Button type="submit" disabled={submitting}>{submitting ? "创建中..." : "创建"}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>取消</Button>
        </div>
      </form>
    </Form>
  );
}

function EditUserForm({ user, onCancel, onSaved }: { user: UserEx; onCancel: () => void; onSaved: (u: UserEx) => void }) {
  const editSchema = baseSchema.extend({
    email: z.string().email().optional(),
    role: z.enum(["admin", "user"]).optional(),
  });
  const form = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: user.name || "", avatar: user.avatar || "", qq: user.qq || "", email: user.email, role: user.role || "user" },
  });
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nameVal = form.watch("name");
  const av = form.watch("avatar");
  const qqVal = form.watch("qq");
  return (
    <Form {...form}>
      <form
        className="grid gap-5 max-w-3xl"
        onSubmit={form.handleSubmit(async (values) => {
          setErr(null);
          setSubmitting(true);
          const r = await fetch(`${BACKEND_URL}/users/${user.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(values),
          });
          const data = await r.json().catch(() => ({}));
          if (r.ok && data?.ok !== false) {
            onSaved({ ...user, ...values });
          } else {
            setErr(data?.message || "保存失败");
          }
          setSubmitting(false);
        })}
      >
        <div className="grid gap-4 sm:grid-cols-6">
          {user.uid && (
            <div className="sm:col-span-6">
              <label className="block text-sm font-medium mb-1">用户 UID</label>
              <Input value={user.uid} readOnly className="bg-muted/40 cursor-default select-all" />
              <p className="mt-1 text-xs text-muted-foreground">系统唯一标识（只读，可复制）。</p>
            </div>
          )}
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem className="sm:col-span-3">
                <FormLabel>姓名</FormLabel>
                <FormControl>
                  <Input placeholder="输入姓名" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem className="sm:col-span-3">
                <FormLabel>邮箱</FormLabel>
                <FormControl>
                  <Input placeholder="you@example.com" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormLabel>权限等级</FormLabel>
                <FormControl>
                  <Select value={(field.value as 'admin' | 'user') || 'user'} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full h-9">
                      <SelectValue placeholder="选择权限" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">普通用户</SelectItem>
                      <SelectItem value="admin">管理员</SelectItem>
                    </SelectContent>
                  </Select>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="qq"
            render={({ field }) => (
              <FormItem className="sm:col-span-2">
                <FormLabel>QQ</FormLabel>
                <FormControl>
                  <Input placeholder="5-12 位数字" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="avatar"
            render={({ field }) => (
              <FormItem className="sm:col-span-3">
                <FormLabel>头像 URL</FormLabel>
                <FormControl>
                  <Input placeholder="https://..." {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="sm:col-span-3 flex items-center gap-3">
            <Avatar className="size-10">
              <AvatarImage src={(av || undefined) as string | undefined} qq={(qqVal || undefined) as string | undefined} alt={`${(nameVal || '用户').toString()} 的头像`} />
              <AvatarFallback>{(nameVal || '用').toString().slice(0,1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <p className="text-xs text-muted-foreground">头像预览</p>
          </div>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
  <div className="flex gap-3 justify-start">
          <Button type="submit" disabled={submitting}>{submitting ? "保存中..." : "保存"}</Button>
          <Button type="button" variant="ghost" onClick={onCancel}>取消</Button>
        </div>
      </form>
    </Form>
  );
}

const pwdSchema = z
  .object({
    password: z.string().min(6, "密码至少 6 位"),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ["confirm"], message: "两次输入不一致" });

function ChangePasswordDialog({ user, onClose, onSaved }: { user: UserEx | null; onClose: () => void; onSaved: () => void }) {
  const open = !!user;
  const form = useForm<z.infer<typeof pwdSchema>>({
    resolver: zodResolver(pwdSchema),
    defaultValues: { password: "", confirm: "" },
    mode: "onChange",
  });
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  // reset when opens
  useEffect(() => {
    form.reset({ password: "", confirm: "" });
    setErr(null);
    setSubmitting(false);
    setOk(null);
  }, [open, form]);
  return (
    <AlertDialog open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>修改密码</AlertDialogTitle>
          <AlertDialogDescription>为 {user?.email} 设置新密码。</AlertDialogDescription>
        </AlertDialogHeader>
        <Form {...form}>
          <form
            className="grid gap-3"
            onSubmit={form.handleSubmit(async (values) => {
              if (!user) return;
              setSubmitting(true);
              setErr(null);
              const r = await fetch(`${BACKEND_URL}/users/${user.id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ password: values.password }),
              });
              const data = await r.json().catch(() => ({}));
              if (r.ok && data?.ok !== false) {
                setOk("已修改");
                setTimeout(() => {
                  onSaved();
                }, 700);
              } else {
                setErr(data?.message || "修改失败");
              }
              setSubmitting(false);
            })}
          >
            {ok && <p className="text-sm text-emerald-600">{ok}</p>}
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>新密码</FormLabel>
                  <FormControl>
                    <Input type="password" placeholder="至少 6 位" disabled={!!ok} {...field} />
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
                    <Input type="password" placeholder="再次输入" disabled={!!ok} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {err && <p className="text-sm text-red-600">{err}</p>}
            <AlertDialogFooter className="mt-2">
              <AlertDialogCancel type="button">取消</AlertDialogCancel>
              <Button type="submit" disabled={submitting || !!ok || !form.formState.isValid}>
                {submitting ? "保存中..." : "保存"}
              </Button>
            </AlertDialogFooter>
          </form>
        </Form>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// --- Page Access Editor ---
const ALL_PAGES = [
  { key: 'chat', label: '聊天' },
  { key: 'files', label: '文件' },
  { key: 'music', label: '音乐' },
  { key: 'records', label: '工作记录' },
  { key: 'analytics', label: '分析' },
  { key: 'settings', label: '设置' },
  { key: 'users', label: '用户管理' },
  { key: 'system', label: '系统设置' },
];

function PageAccessEditor({ user, onClose }: { user: UserEx | null; onClose: () => void; }) {
  const open = !!user;
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pages, setPages] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<string | null>(null);

  // load existing
  useEffect(() => {
    if (!user) return;
    setLoading(true); setMsg(null);
    fetch(`${BACKEND_URL}/users/${user.id}/page-access`)
      .then(r => r.json())
      .then(d => {
        if (d?.ok && d.pages) setPages(d.pages);
        else setPages({});
      })
      .catch(() => setPages({}))
      .finally(() => setLoading(false));
  }, [user]);

  const toggle = (k: string) => {
    setPages(p => ({ ...p, [k]: !p[k] }));
  };

  const defaultsHint = user?.role === 'admin'
    ? '（管理员默认全开，未保存的关闭项将记录）'
    : '（普通用户默认除“用户管理”“系统设置”外都可访问；关闭后将限制）';

  return (
    <AlertDialog open={open} onOpenChange={(o:boolean) => { if (!o) onClose(); }}>
      <AlertDialogContent className="max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>页面权限 - {user?.email}</AlertDialogTitle>
          <AlertDialogDescription>为该用户单独配置页面访问权限 {defaultsHint}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-4 max-h-[50vh] overflow-auto pr-1">
          {loading ? <div className="text-sm text-muted-foreground">加载中...</div> : (
            <div className="grid gap-3">
              {/* 仪表盘固定允许，不提供开关 */}
              {ALL_PAGES.map(p => {
                // implied default
                const implied = user?.role === 'admin' ? true : (p.key !== 'users' && p.key !== 'system');
                const current = pages.hasOwnProperty(p.key) ? pages[p.key] : implied;
                return (
                  <div key={p.key} className="flex items-center justify-between gap-4 px-2 py-2 rounded-md border border-transparent hover:border-border transition-colors">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium">{p.label}</span>
                      <span className="text-xs text-muted-foreground">{p.key}</span>
                    </div>
                    <Toggle
                      pressed={current}
                      onPressedChange={() => toggle(p.key)}
                      aria-label={p.label}
                      className={`data-[state=on]:bg-emerald-600 data-[state=on]:text-white ${current ? '' : 'bg-muted'} h-8 px-3`}
                    >{current ? '允许' : '禁止'}</Toggle>
                  </div>
                );
              })}
            </div>
          )}
          {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
        </div>
        <AlertDialogFooter className="mt-2">
          <AlertDialogCancel type="button">取消</AlertDialogCancel>
          <Button
            disabled={saving || loading}
            onClick={async () => {
              if (!user) return;
              setSaving(true); setMsg(null);
              // only store differences from implied defaults to keep table small
              const payload: Record<string, boolean> = {};
              for (const p of ALL_PAGES) {
                const implied = user.role === 'admin' ? true : (p.key !== 'users' && p.key !== 'system');
                const current = pages.hasOwnProperty(p.key) ? pages[p.key] : implied;
                if (current !== implied) payload[p.key] = current;
              }
              const r = await fetch(`${BACKEND_URL}/users/${user.id}/page-access`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: payload }) });
              const d = await r.json().catch(() => ({}));
              if (r.ok && d?.ok) {
                setMsg('已保存');
                interface SessionUser { dbid?: number }
                const currentDbId = (session?.user as unknown as SessionUser | undefined)?.dbid;
                if (currentDbId && currentDbId === user.id) {
                  try { await fetch('/dashboard/api/page-access/refresh', { method: 'POST' }); } catch {}
                }
                setTimeout(() => { onClose(); if (currentDbId === user.id) window.location.reload(); }, 600);
              } else setMsg(d?.message || '保存失败');
              setSaving(false);
            }}
          >{saving ? '保存中...' : '保存'}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
