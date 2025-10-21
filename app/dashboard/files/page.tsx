"use client";
export const dynamic = "force-dynamic";

// removed unused next/link
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useIsMobile } from '@/hooks/use-mobile';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Folder, File, UploadCloud, Plus, Trash2, MoveRight, Download, Pencil, FolderOpen, Image as ImageIcon, Video, Music, FileArchive, FileCode, FileText } from "lucide-react";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, ContextMenuSeparator } from "@/components/ui/context-menu";
import { AlertDialog, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VideoPlayer, AudioPlayer } from "@/components/ui/media";

export default function FilesPage() {
  const router = useRouter();
  const params = useSearchParams();
  const { data: session } = useSession();
  const isMobileView = useIsMobile();
  interface SessionUser { uid?: string; role?: string }
  const sessUser: SessionUser | undefined = session?.user as unknown as SessionUser | undefined;
  const uid = sessUser?.uid;
  const role = sessUser?.role || 'user';
  const isAdmin = ['admin','super','root'].includes(role);
  const userRoot = uid ? `user/${uid}/` : '';
  const [prefix, setPrefix] = useState(() => params.get("prefix") || "");
  const [items, setItems] = useState<Array<{ key: string; size: number; isDir: boolean }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<{ key: string; isDir: boolean } | null>(null);
  const [newName, setNewName] = useState("");
  // move modal state
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveKeys, setMoveKeys] = useState<string[]>([]);
  const [moveDirs, setMoveDirs] = useState<string[] | null>(null);
  const [toPrefix, setToPrefix] = useState("");
  const [moveSaving, setMoveSaving] = useState(false);
  const [moveMsg, setMoveMsg] = useState<string | null>(null);
  // new folder modal
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderSaving, setFolderSaving] = useState(false);
  const [folderMsg, setFolderMsg] = useState<string | null>(null);
  const [folderDirs, setFolderDirs] = useState<string[] | null>(null);
  const [folderToPrefix, setFolderToPrefix] = useState("");
  // upload modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const uploadFileRef = useRef<HTMLInputElement>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadSaving, setUploadSaving] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadDirs, setUploadDirs] = useState<string[] | null>(null);
  const [uploadToPrefix, setUploadToPrefix] = useState("");
  // delete modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteKeys, setDeleteKeys] = useState<string[]>([]);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [deleteMsg, setDeleteMsg] = useState<string | null>(null);

  // preview dialog state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [previewName, setPreviewName] = useState<string>("");
  const [previewType, setPreviewType] = useState<"image" | "video" | "audio">("image");
  // cannot preview alert
  const [noPreviewOpen, setNoPreviewOpen] = useState(false);
  const [noPreviewKey, setNoPreviewKey] = useState<string>("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/dashboard/files/api/list?prefix=${encodeURIComponent(prefix)}`);
      const d = await r.json();
      if (!r.ok || d?.ok === false) throw new Error(d?.message || "加载失败");
      setItems(d.items || []);
      if (!isAdmin && d.prefix && d.prefix !== prefix) {
        // 后端纠正前缀，前端同步
        setPrefix(d.prefix as string);
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "加载失败";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [prefix, isAdmin]);

  // 非管理员：确保前缀始终在自己的根目录下
  useEffect(() => {
    if (!uid) return; // 等待 session
    if (!isAdmin) {
      if (!prefix || !prefix.startsWith(userRoot)) {
        setPrefix(userRoot);
      }
    }
  }, [uid, isAdmin, userRoot, prefix]);

  // sync URL when prefix changes
  useEffect(() => {
    const current = params.get("prefix") || "";
    if (current !== prefix) {
      const qs = prefix ? `?prefix=${encodeURIComponent(prefix)}` : "";
      router.replace(`/dashboard/files${qs}`);
    }
  }, [prefix, params, router]);

  // load items whenever prefix changes, and clear selection
  useEffect(() => { refresh(); setSelected({}); }, [refresh]);

  // esc to close rename input
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setRenaming(null); };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, []);

  const segments = useMemo(() => {
    const cleaned = prefix.replace(/^\/+|\/+$/g, "");
    if (!cleaned) return [] as string[];
    if (!isAdmin && userRoot) {
      const baseNoSlash = userRoot.replace(/\/+$/,'');
      if (cleaned === baseNoSlash) return [];
      if (cleaned.startsWith(baseNoSlash + '/')) {
        const rel = cleaned.slice(baseNoSlash.length + 1).replace(/^\/+|\/+$/g, '');
        if (!rel) return [];
        return rel.split('/');
      }
    }
    return cleaned.split('/');
  }, [prefix, isAdmin, userRoot]);

  const checked = useMemo(() => Object.keys(selected).filter((k) => selected[k]), [selected]);

  // render a file icon by extension
  const renderFileIcon = useCallback((filename: string) => {
    const ext = (filename.split(".").pop() || "").toLowerCase();
    // images
  if (["png","jpg","jpeg","gif","webp","svg","bmp","ico","tif","tiff","avif","heic"].includes(ext)) return <ImageIcon className="size-4" />;
    // video
    if (["mp4","mov","avi","mkv","webm","m4v","flv"].includes(ext)) return <Video className="size-4" />;
    // audio
    if (["mp3","wav","flac","m4a","aac","ogg","oga"].includes(ext)) return <Music className="size-4" />;
    // archives
    if (["zip","rar","7z","tar","gz","bz2","xz"].includes(ext)) return <FileArchive className="size-4" />;
    // code & config
    if ([
      "js","ts","jsx","tsx","mjs","cjs","json","jsonc","md","mdx","html","htm","css","scss","sass","less",
      "py","java","c","cpp","h","hpp","cs","rs","go","php","rb","sh","bat","ps1","yml","yaml","toml","ini"
    ].includes(ext)) return <FileCode className="size-4" />;
    // documents/spreadsheets/slides/pdf/txt
    if (["txt","log","pdf","doc","docx","xls","xlsx","csv","ppt","pptx","rtf"].includes(ext)) return <FileText className="size-4" />;
    // default
    return <File className="size-4" />;
  }, []);

  // format file size to human readable string
  const formatSize = useCallback((bytes: number) => {
    if (!Number.isFinite(bytes) || bytes < 0) return "-";
    if (bytes < 1024) return `${bytes} B`;
    const units = ["KB", "MB", "GB", "TB", "PB"] as const;
    let value = bytes / 1024;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
      value /= 1024;
      unitIndex++;
    }
    return `${value.toFixed(1)} ${units[unitIndex]}`;
  }, []);

  // when open move modal, fetch dirs
  useEffect(() => {
    if (!moveOpen) return;
    let cancelled = false;
    setMoveDirs(null);
    setMoveMsg(null);
  // 管理员根目录为 ""，普通用户根目录为 userRoot
  setToPrefix(isAdmin ? "" : userRoot);
    (async () => {
      try {
        const r = await fetch(`/dashboard/files/api/dirs`, { cache: "no-store" });
        const d = await r.json();
        if (!cancelled) {
          let dirs: string[] = r.ok && d?.ok ? (d.dirs as string[]) : [];
          if (!isAdmin) dirs = dirs.filter((p) => p.startsWith(userRoot));
          setMoveDirs(dirs);
        }
      } catch {
        if (!cancelled) setMoveDirs([]);
      }
    })();
    return () => { cancelled = true; };
  }, [moveOpen, isAdmin, userRoot]);

  // load dirs when folder modal opens
  useEffect(() => {
    if (!folderOpen) return;
    let cancelled = false;
    setFolderDirs(null);
    // 管理员：默认当前浏览目录；普通用户：限制在自己根内
    if (isAdmin) {
      setFolderToPrefix(prefix);
    } else {
      setFolderToPrefix(prefix.startsWith(userRoot) ? prefix : userRoot);
    }
    (async () => {
      try {
        const r = await fetch(`/dashboard/files/api/dirs`, { cache: "no-store" });
        const d = await r.json();
        if (!cancelled) {
          let dirs: string[] = r.ok && d?.ok ? (d.dirs as string[]) : [];
          if (!isAdmin) dirs = dirs.filter((p) => p.startsWith(userRoot));
          setFolderDirs(dirs);
        }
      } catch {
        if (!cancelled) setFolderDirs([]);
      }
    })();
    return () => { cancelled = true };
  }, [folderOpen, prefix, isAdmin, userRoot]);

  // load dirs when upload modal opens
  useEffect(() => {
    if (!uploadOpen) return;
    let cancelled = false;
    setUploadDirs(null);
    // 管理员：默认当前浏览目录；普通用户：限制在自己根内
    if (isAdmin) {
      setUploadToPrefix(prefix);
    } else {
      setUploadToPrefix(prefix.startsWith(userRoot) ? prefix : userRoot);
    }
    (async () => {
      try {
        const r = await fetch(`/dashboard/files/api/dirs`, { cache: "no-store" });
        const d = await r.json();
        if (!cancelled) {
          let dirs: string[] = r.ok && d?.ok ? (d.dirs as string[]) : [];
          if (!isAdmin) dirs = dirs.filter((p) => p.startsWith(userRoot));
          setUploadDirs(dirs);
        }
      } catch {
        if (!cancelled) setUploadDirs([]);
      }
    })();
    return () => { cancelled = true };
  }, [uploadOpen, prefix, isAdmin, userRoot]);

  return (
    <>
    <div className="space-y-4">
      <div className={"flex gap-3 " + (isMobileView ? 'flex-col items-stretch' : 'items-center justify-between')}>
        <div className={isMobileView ? 'flex items-center justify-between' : 'flex items-center gap-2'}>
          <h1 className="text-2xl font-semibold">文件</h1>
        </div>
        <div className={isMobileView ? 'flex flex-wrap gap-2 pt-1' : 'flex items-center gap-2'}>
          {/* 管理员显示真实前缀；普通用户显示相对自己根目录的前缀（同步显示逻辑） */}
          <Input
            className={isMobileView ? 'w-full order-last' : 'w-64'}
            placeholder={isAdmin ? "路径前缀，如 foo/bar/" : "相对路径，如 docs/ (留空=我的文件根)"}
            value={isAdmin ? prefix : (prefix.startsWith(userRoot) ? prefix.slice(userRoot.length) : "")}
            onChange={(e) => {
              const raw = e.target.value;
              if (isAdmin) {
                setPrefix(raw);
              } else {
                // 仅允许相对路径，去掉开头 / 与 .. 片段，防止越界
                let rel = raw.replace(/^\/+/, "").replace(/\.\.(?:\\|\/|$)/g, "");
                rel = rel.replace(/\.{2,}/g, ""); // 再次保险去掉连续点
                // 规范化: 确保目录以 / 结尾或为空
                if (rel && !rel.endsWith('/')) rel += '/';
                const full = rel ? userRoot + rel : userRoot;
                if (!full.startsWith(userRoot)) return; // 防逃逸
                setPrefix(full);
              }
            }}
            disabled={!isAdmin && !uid}
          />
          <Button size={isMobileView ? 'sm' : 'default'} variant="secondary" onClick={() => { setFolderName(""); setFolderMsg(null); setFolderOpen(true); }}><Plus className="mr-1 size-4" /> 新建</Button>
          <Button size={isMobileView ? 'sm' : 'default'} variant="secondary" onClick={() => { setUploadName(""); setUploadMsg(null); setUploadOpen(true); }}><UploadCloud className="mr-1 size-4" /> 上传</Button>
          {checked.length > 0 && (
            <>
              <Button size={isMobileView ? 'sm' : 'default'} variant="secondary" onClick={() => { setMoveKeys(checked); setMoveOpen(true); }}><MoveRight className="mr-1 size-4" /> 移动</Button>
              <Button size={isMobileView ? 'sm' : 'default'} variant="destructive" onClick={() => { setDeleteKeys(checked); setDeleteMsg(null); setDeleteOpen(true); }}><Trash2 className="mr-1 size-4" /> 删除</Button>
            </>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>对象列表</CardTitle>
        </CardHeader>
        <CardContent>
      <div className="mb-3 -mt-1 overflow-x-auto scrollbar-none">
            <Breadcrumb>
        <BreadcrumbList className="flex-nowrap min-w-max text-xs text-muted-foreground whitespace-nowrap">
                <BreadcrumbItem>
                  {segments.length === 0 ? (
                    <BreadcrumbPage className="font-medium text-foreground">{isAdmin ? '根目录' : '我的文件'}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink
                      className="hover:text-foreground transition-colors"
                      href="/dashboard/files"
                      onClick={(e) => { e.preventDefault(); setPrefix(isAdmin ? "" : userRoot); }}
                    >{isAdmin ? '根目录' : '我的文件'}</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                {segments.map((seg, idx) => {
                  const to = segments.slice(0, idx + 1).join("/") + "/";
                  const isLast = idx === segments.length - 1;
                  const fullPrefix = isAdmin ? to : (userRoot + to);
                  return (
                    <span key={`crumb-${idx}`} className="inline-flex items-center">
                      <BreadcrumbSeparator />
                      <BreadcrumbItem>
                        {isLast ? (
                          <BreadcrumbPage className="text-foreground font-medium">{seg}</BreadcrumbPage>
                        ) : (
                          <BreadcrumbLink
                            className="hover:text-foreground transition-colors"
                            href={`?prefix=${encodeURIComponent(fullPrefix)}`}
                            onClick={(e) => { e.preventDefault(); setPrefix(fullPrefix); }}
                          >{seg}</BreadcrumbLink>
                        )}
                      </BreadcrumbItem>
                    </span>
                  );
                })}
              </BreadcrumbList>
            </Breadcrumb>
          </div>
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">加载中...</div>
          ) : error ? (
            <div className="py-10 text-center text-sm text-red-600">{error}</div>
          ) : items.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">暂无对象</div>
          ) : (
            <ul className="divide-y">
              {items.map((it) => {
                const name = it.key.replace(/^\/+|\/+$/g, "").split("/").pop() || it.key;
                return (
                  <ContextMenu key={it.key}>
                    <ContextMenuTrigger asChild>
                      <li
                        className={"flex items-center gap-2 py-3 hover:bg-accent/30 rounded-md px-2 " + (isMobileView ? 'text-sm' : '')}
                        onDoubleClick={() => {
                          if (it.isDir) {
                            setPrefix(it.key);
                            return;
                          }
                          const ext = (name.split(".").pop() || "").toLowerCase();
                          const imageExts = ["png","jpg","jpeg","gif","webp","svg","bmp","ico","tif","tiff","avif","heic"];
                          const videoExts = ["mp4","mov","avi","mkv","webm","m4v","flv"]; 
                          const audioExts = ["mp3","wav","flac","m4a","aac","ogg","oga"]; 
                          const viewUrl = `/dashboard/files/api/view?key=${encodeURIComponent(it.key)}&ts=${Date.now()}`;
                          if (imageExts.includes(ext)) {
                            setPreviewType("image");
                            setPreviewUrl(viewUrl);
                            setPreviewName(name);
                            setPreviewOpen(true);
                          } else if (videoExts.includes(ext)) {
                            setPreviewType("video");
                            setPreviewUrl(viewUrl);
                            setPreviewName(name);
                            setPreviewOpen(true);
                          } else if (audioExts.includes(ext)) {
                            setPreviewType("audio");
                            setPreviewUrl(viewUrl);
                            setPreviewName(name);
                            setPreviewOpen(true);
                          } else {
                            setNoPreviewKey(it.key);
                            setNoPreviewOpen(true);
                          }
                        }}
                      >
                        <Checkbox
                          className="size-5"
                          checked={!!selected[it.key]}
                          onCheckedChange={(v) => setSelected((s) => ({ ...s, [it.key]: !!v }))}
                          onDoubleClick={(e) => e.stopPropagation()}
                        />
                        <span
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setRenaming({ key: it.key, isDir: it.isDir });
                            setNewName(name);
                          }}
                          className="inline-flex items-center justify-center"
                        >
                          {it.isDir ? <Folder className="size-4" /> : renderFileIcon(name)}
                        </span>
                        <div className="flex-1 min-w-0">
                          {renaming?.key === it.key ? (
                            <div className="flex items-center gap-2">
                              <Input
                                autoFocus
                                value={newName}
                                onFocus={(e) => e.currentTarget.select()}
                                onChange={(e) => setNewName(e.target.value)}
                                className="h-8"
                                onKeyDown={async (e) => {
                                if (e.key === "Enter") {
                                  const r = await fetch(`/dashboard/files/api/rename`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: it.key, newName }) });
                                  const d = await r.json().catch(() => ({}));
                                  if (r.ok && d?.ok) { setRenaming(null); setNewName(""); refresh(); }
                                }
                                  if (e.key === "Escape") {
                                    e.stopPropagation();
                                    setRenaming(null);
                                    setNewName("");
                                  }
                                }}
                              />
                              <Button size="sm" onClick={async () => {
                                const r = await fetch(`/dashboard/files/api/rename`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: it.key, newName }) });
                                const d = await r.json().catch(() => ({}));
                                if (r.ok && d?.ok) { setRenaming(null); setNewName(""); refresh(); }
                              }}>确定</Button>
                              <Button size="sm" variant="ghost" onClick={() => { setRenaming(null); setNewName(""); }}>取消</Button>
                            </div>
                          ) : (
                            <div className="font-medium min-w-0 truncate">
                              <span
                                className="cursor-text inline-block max-w-full truncate align-middle"
                                title="双击名称重命名"
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setRenaming({ key: it.key, isDir: it.isDir });
                                  setNewName(name);
                                }}
                              >
                                {name}{it.isDir ? "/" : ""}
                              </span>
                            </div>
                          )}
                        </div>
                        {!it.isDir ? (
                          <div className={"ml-2 w-24 text-right text-xs text-muted-foreground tabular-nums " + (isMobileView ? 'hidden xs:block' : '')}>
                            {formatSize(it.size)}
                          </div>
                        ) : null}
                      </li>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuItem onClick={() => { setRenaming({ key: it.key, isDir: it.isDir }); setNewName(name); }}><Pencil className="mr-2 size-4" /> 重命名</ContextMenuItem>
                      <ContextMenuSeparator />
            {it.isDir ? (
                        <>
              <ContextMenuItem onClick={() => setPrefix(it.key)}><FolderOpen className="mr-2 size-4" /> 打开</ContextMenuItem>
              <ContextMenuItem onClick={() => { setMoveKeys([it.key]); setMoveOpen(true); }}><MoveRight className="mr-2 size-4" /> 移动</ContextMenuItem>
              <ContextMenuItem className="text-destructive" onClick={() => { setDeleteKeys([it.key]); setDeleteMsg(null); setDeleteOpen(true); }}><Trash2 className="mr-2 size-4" /> 删除</ContextMenuItem>
                        </>
                      ) : (
                        <>
              <ContextMenuItem onClick={() => window.open(`/dashboard/files/api/download?key=${encodeURIComponent(it.key)}`, "_blank")}><Download className="mr-2 size-4" /> 下载</ContextMenuItem>
              <ContextMenuItem onClick={() => { setMoveKeys([it.key]); setMoveOpen(true); }}><MoveRight className="mr-2 size-4" /> 移动</ContextMenuItem>
              <ContextMenuItem className="text-destructive" onClick={() => { setDeleteKeys([it.key]); setDeleteMsg(null); setDeleteOpen(true); }}><Trash2 className="mr-2 size-4" /> 删除</ContextMenuItem>
                        </>
                      )}
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>

      {/* Move Modal */}
  <AlertDialog open={moveOpen} onOpenChange={setMoveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>移动对象</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="grid gap-3">
            <div>
              <Label className="mb-1">目标目录</Label>
              {moveDirs === null ? (
                <div className="text-sm text-muted-foreground">加载目录中…</div>
              ) : (
                <Select
                  value={(isAdmin ? toPrefix === "" : toPrefix === userRoot) ? "__ROOT__" : toPrefix}
                  onValueChange={(v) => setToPrefix(v === "__ROOT__" ? (isAdmin ? "" : userRoot) : v)}
                >
                  <SelectTrigger className="w-full h-9" id="move-target">
                    <SelectValue placeholder="选择目标目录" />
                  </SelectTrigger>
                  <SelectContent>
                    {/* 根目录 */}
                    <SelectItem value="__ROOT__">{isAdmin ? '/ (根目录)' : '我的文件'}</SelectItem>
                    {(moveDirs || []).filter((d) => d !== "" ).map((d) => {
                      // 非管理员显示相对路径（去掉 userRoot 前缀）
                      let display = d;
                      if (!isAdmin) {
                        if (d === userRoot) return null; // 已有根目录选项
                        if (d.startsWith(userRoot)) display = d.slice(userRoot.length);
                      }
                      const displayLabel = (isAdmin ? '/' + d : '/' + display);
                      const folderKeys = moveKeys.filter((k) => k.endsWith("/"));
                      const invalid = folderKeys.some((fk) => {
                        const parent = (fk.split("/").slice(0, -2).join("/") + "/").replace(/^\/+/, "");
                        return d === fk || d.startsWith(fk) || d === (parent === "/" ? "" : parent);
                      });
                      return (
                        <SelectItem key={d} value={d} disabled={invalid}>
                          {displayLabel}{invalid ? "  (不可选)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              <p className="mt-1 text-xs text-muted-foreground">可选择移动到根目录或任意已存在的目录</p>
            </div>
            <div className="text-xs text-muted-foreground">将移动 {moveKeys.length} 个对象</div>
            {moveMsg && <p className="text-sm text-muted-foreground">{moveMsg}</p>}
          </div>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setMoveOpen(false)}>取消</Button>
            <Button
              disabled={moveSaving || moveDirs === null}
              onClick={async () => {
                setMoveSaving(true);
                setMoveMsg(null);
                try {
                  const r = await fetch(`/dashboard/files/api/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: moveKeys, toPrefix }) });
                  const d = await r.json();
                  if (r.ok && d?.ok) {
                    setMoveMsg("已移动");
                    setMoveOpen(false);
                    setSelected({});
                    refresh();
                  } else {
                    setMoveMsg(d?.message || "移动失败");
                  }
                } catch {
                  setMoveMsg("移动失败");
                }
                setMoveSaving(false);
              }}
            >
              确认移动
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* New Folder Modal */}
      <AlertDialog open={folderOpen} onOpenChange={setFolderOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>新建文件夹</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="grid gap-3">
            <div>
              <Label className="mb-1">目标目录</Label>
              {folderDirs === null ? (
                <div className="text-sm text-muted-foreground">加载目录中…</div>
              ) : (
                <Select
                  value={(isAdmin ? folderToPrefix === "" : folderToPrefix === userRoot) ? "__ROOT__" : folderToPrefix}
                  onValueChange={(v) => setFolderToPrefix(v === "__ROOT__" ? (isAdmin ? "" : userRoot) : v)}
                >
                  <SelectTrigger className="w-full h-9" id="folder-target">
                    <SelectValue placeholder="选择目标目录" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ROOT__">{isAdmin ? '/ (根目录)' : '我的文件'}</SelectItem>
                    {(folderDirs || []).filter((d) => d !== "").map((d) => {
                      let display = d;
                      if (!isAdmin) {
                        if (d === userRoot) return null;
                        if (d.startsWith(userRoot)) display = d.slice(userRoot.length);
                      }
                      const displayLabel = (isAdmin ? '/' + d : '/' + display);
                      return (
                        <SelectItem key={d} value={d}>{displayLabel}</SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              <p className="mt-1 text-xs text-muted-foreground">可选择创建在根目录或任意已存在目录下</p>
            </div>
            <div>
              <Label className="mb-1" htmlFor="folder-name">文件夹名</Label>
              <Input id="folder-name" value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="如 docs/" />
            </div>
            {folderMsg && <p className="text-sm text-muted-foreground">{folderMsg}</p>}
          </div>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setFolderOpen(false)}>取消</Button>
      <Button disabled={folderSaving} onClick={async () => {
              if (!folderName.trim()) { setFolderMsg("请输入文件夹名"); return; }
              setFolderSaving(true); setFolderMsg(null);
              try {
        const r = await fetch("/dashboard/files/api/mkdir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix: folderToPrefix, name: folderName }) });
                const d = await r.json();
                if (r.ok && d?.ok) { setFolderOpen(false); setFolderName(""); refresh(); }
                else setFolderMsg(d?.message || "创建失败");
              } catch { setFolderMsg("创建失败"); }
              setFolderSaving(false);
            }}>创建</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Upload Modal */}
      <AlertDialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>上传文件</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="grid gap-3">
            <div>
              <Label className="mb-1">目标目录</Label>
              {uploadDirs === null ? (
                <div className="text-sm text-muted-foreground">加载目录中…</div>
              ) : (
                <Select
                  value={(isAdmin ? uploadToPrefix === "" : uploadToPrefix === userRoot) ? "__ROOT__" : uploadToPrefix}
                  onValueChange={(v) => setUploadToPrefix(v === "__ROOT__" ? (isAdmin ? "" : userRoot) : v)}
                >
                  <SelectTrigger className="w-full h-9" id="upload-target">
                    <SelectValue placeholder="选择目标目录" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ROOT__">{isAdmin ? '/ (根目录)' : '我的文件'}</SelectItem>
                    {(uploadDirs || []).filter((d) => d !== "").map((d) => {
                      let display = d;
                      if (!isAdmin) {
                        if (d === userRoot) return null;
                        if (d.startsWith(userRoot)) display = d.slice(userRoot.length);
                      }
                      const displayLabel = (isAdmin ? '/' + d : '/' + display);
                      return (
                        <SelectItem key={d} value={d}>{displayLabel}</SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              )}
              <p className="mt-1 text-xs text-muted-foreground">可上传到根目录或任意已存在目录</p>
            </div>
            <div>
              <Label className="mb-1" htmlFor="upload-file">选择文件</Label>
              <Input id="upload-file" ref={uploadFileRef} type="file" />
            </div>
            <div>
              <Label className="mb-1" htmlFor="upload-name">目标文件名（可选）</Label>
              <Input id="upload-name" value={uploadName} onChange={(e) => setUploadName(e.target.value)} placeholder="留空则使用原文件名" />
            </div>
            {uploadSaving && (
              <div>
                <Label className="mb-1">上传进度</Label>
                <div className="flex items-center gap-2">
                  <Progress value={uploadProgress} className="h-2 flex-1" />
                  <span className="w-12 text-right text-xs tabular-nums text-muted-foreground">{uploadProgress}%</span>
                </div>
              </div>
            )}
            {uploadMsg && <p className="text-sm text-muted-foreground">{uploadMsg}</p>}
          </div>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setUploadOpen(false)}>取消</Button>
            <Button disabled={uploadSaving} onClick={async () => {
              const f = uploadFileRef.current?.files?.[0];
              if (!f) { setUploadMsg("请选择文件"); return; }
              setUploadSaving(true); setUploadMsg(null); setUploadProgress(0);
              try {
                const fd = new FormData();
                fd.append("prefix", uploadToPrefix);
                fd.append("file", f);
                if (uploadName) fd.append("name", uploadName);
                await new Promise<void>((resolve) => {
                  const xhr = new XMLHttpRequest();
                  xhr.open("POST", "/dashboard/files/api/upload", true);
                  xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) {
                      const pct = Math.min(100, Math.max(0, Math.round((e.loaded / e.total) * 100)));
                      setUploadProgress(pct);
                    }
                  };
                  xhr.onerror = () => {
                    setUploadMsg("上传失败");
                    resolve();
                  };
                  xhr.onload = () => {
                    try {
                      const d = JSON.parse(xhr.responseText || "{}");
                      if (xhr.status >= 200 && xhr.status < 300 && d?.ok) {
                        setUploadOpen(false);
                        setUploadName("");
                        if (uploadFileRef.current) uploadFileRef.current.value = "";
                        refresh();
                      } else {
                        setUploadMsg(d?.message || "上传失败");
                      }
                    } catch {
                      setUploadMsg("上传失败");
                    }
                    resolve();
                  };
                  xhr.send(fd);
                });
              } catch { setUploadMsg("上传失败"); }
              setUploadSaving(false); setUploadProgress(0);
            }}>上传</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Modal */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除确认</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="space-y-3">
            <p className="text-sm">将删除以下对象：</p>
            <ul className="max-h-60 overflow-auto list-disc pl-6 text-sm">
              {deleteKeys.map((k) => {
                let display = k;
                if (!isAdmin && k.startsWith(userRoot)) {
                  const rel = k.slice(userRoot.length);
                  display = rel || '我的文件 (根)';
                }
                return (<li key={k}>{display}</li>);
              })}
            </ul>
            {deleteMsg && <p className="text-sm text-muted-foreground">{deleteMsg}</p>}
          </div>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>取消</Button>
            <Button
              variant="destructive"
              disabled={deleteSaving}
              onClick={async () => {
                setDeleteSaving(true); setDeleteMsg(null);
                try {
                  const r = await fetch("/dashboard/files/api/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys: deleteKeys }) });
                  const d = await r.json();
                  if (r.ok && d?.ok) { setDeleteOpen(false); setSelected({}); refresh(); }
                  else setDeleteMsg(d?.message || "删除失败");
                } catch { setDeleteMsg("删除失败"); }
                setDeleteSaving(false);
              }}
            >
              删除
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Media Preview Dialog */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>预览：{previewName}</DialogTitle>
            <DialogDescription>Esc 关闭。图片可双击在新标签打开。</DialogDescription>
          </DialogHeader>
          {previewType === "image" && (
            <div className="max-h-[80vh] max-w-full overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt={previewName || "预览图片"}
                className="mx-auto max-h-[75vh] w-auto max-w-[90vw] object-contain rounded border"
                onDoubleClick={() => window.open(previewUrl, "_blank")}
              />
            </div>
          )}
          {previewType === "video" && (
            <div className="max-h-[80vh] max-w-full">
              <VideoPlayer src={previewUrl} className="mx-auto max-h-[75vh] w-auto max-w-[90vw]" />
            </div>
          )}
          {previewType === "audio" && (
            <div className="max-w-full">
              {/* 如后端返回了音频元信息，可在此注入 cover 与 lyrics；未提供时将仅显示播放器 */}
              <AudioPlayer
                src={previewUrl}
                className="w-full"
                preload="auto"
                autoMetadata
                // coverSrc={audioCoverUrl}
                // lyrics={audioLyricsText}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Cannot preview alert */}
      <AlertDialog open={noPreviewOpen} onOpenChange={setNoPreviewOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>无法预览</AlertDialogTitle>
          </AlertDialogHeader>
          <div className="text-sm text-muted-foreground">该文件类型不支持在线预览。</div>
          <AlertDialogFooter>
            <Button variant="ghost" onClick={() => setNoPreviewOpen(false)}>关闭</Button>
            <Button onClick={() => window.open(`/dashboard/files/api/download?key=${encodeURIComponent(noPreviewKey)}`, "_blank")}>下载</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
  </>
  );
}
