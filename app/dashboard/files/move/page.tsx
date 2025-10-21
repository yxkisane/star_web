"use client";
export const dynamic = "force-dynamic";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";

export default function MovePage() {
  const router = useRouter();
  const params = useSearchParams();
  const keys = useMemo(() => params.getAll("keys"), [params]);
  const [toPrefix, setToPrefix] = useState("");
  const [dirs, setDirs] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/dashboard/files/api/dirs", { cache: "no-store" });
        const d = await r.json();
        if (!cancelled && r.ok && d?.ok) {
          setDirs(d.dirs as string[]);
        } else if (!cancelled) {
          setDirs([]);
        }
      } catch {
        if (!cancelled) setDirs([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);
  return (
    <Card>
      <CardHeader><CardTitle>移动对象</CardTitle></CardHeader>
      <CardContent>
        <div className="grid gap-4 max-w-md">
          <div>
            <Label className="mb-1" htmlFor="move-target">目标目录</Label>
            {dirs === null ? (
              <div className="text-sm text-muted-foreground">加载目录中…</div>
            ) : (
              <Select
                value={toPrefix === "" ? "__ROOT__" : toPrefix}
                onValueChange={(v) => setToPrefix(v === "__ROOT__" ? "" : v)}
              >
                <SelectTrigger className="w-full h-9" id="move-target">
                  <SelectValue placeholder="选择目标目录" />
                </SelectTrigger>
                <SelectContent>
                  {dirs.length > 0 && dirs[0] === "" ? (
                    <SelectItem value="__ROOT__">/ (根目录)</SelectItem>
                  ) : null}
                  {(dirs || []).filter((d) => d !== "").map((d) => {
                    // 禁止把文件夹移动到其自身、其子目录或其父目录（父目录会导致新旧前缀一致）
                    const folderKeys = keys.filter((k) => k.endsWith("/"));
                    const invalid = folderKeys.some((fk) => {
                      const parent = (fk.split("/").slice(0, -2).join("/") + "/").replace(/^\/+/, "");
                      return d === fk || d.startsWith(fk) || d === (parent === "/" ? "" : parent);
                    });
                    return (
                      <SelectItem key={d} value={d} disabled={invalid}>
                        {"/" + d}{invalid ? "  (不可选)" : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            )}
            <p className="mt-1 text-xs text-muted-foreground">可选择移动到根目录或任意已存在的目录</p>
          </div>
          <div className="text-xs text-muted-foreground">将移动 {keys.length} 个对象</div>
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          <div className="flex gap-2">
            <Button disabled={saving} onClick={async () => {
              setSaving(true); setMsg(null);
              const r = await fetch("/dashboard/files/api/move", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys, toPrefix }) });
              const d = await r.json();
              if (r.ok && d?.ok) { setMsg("已移动"); setTimeout(() => router.push("/dashboard/files"), 600); } else { setMsg(d?.message || "移动失败"); }
              setSaving(false);
            }}>移动</Button>
            <Button variant="ghost" onClick={() => router.back()}>返回</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
