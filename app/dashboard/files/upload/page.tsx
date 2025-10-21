"use client";
export const dynamic = "force-dynamic";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function UploadPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [prefix] = useState(params.get("prefix") || "");
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>上传文件</CardTitle></CardHeader>
      <CardContent>
        <div className="grid gap-4 max-w-md">
          <div>
            <label className="mb-1 block text-sm font-medium">路径前缀</label>
            <Input value={prefix} readOnly />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">选择文件</label>
            <Input ref={fileRef} type="file" />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">目标文件名（可选）</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="留空则使用原文件名" />
          </div>
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          <div className="flex gap-2">
            <Button disabled={saving} onClick={async () => {
              if (!fileRef.current?.files?.[0]) { setMsg("请选择文件"); return; }
              setSaving(true); setMsg(null);
              const fd = new FormData();
              fd.append("prefix", prefix);
              fd.append("file", fileRef.current.files[0]);
              if (name) fd.append("name", name);
              const r = await fetch("/dashboard/files/api/upload", { method: "POST", body: fd });
              const d = await r.json();
              if (r.ok && d?.ok) { setMsg("已上传"); setTimeout(() => router.push("/dashboard/files"), 600); } else { setMsg(d?.message || "上传失败"); }
              setSaving(false);
            }}>上传</Button>
            <Button variant="ghost" onClick={() => router.back()}>返回</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
