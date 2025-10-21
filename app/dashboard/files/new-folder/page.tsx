"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export default function NewFolderPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [prefix] = useState(params.get("prefix") || "");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>新建文件夹</CardTitle></CardHeader>
      <CardContent>
        <div className="grid gap-4 max-w-md">
          <div>
            <label className="mb-1 block text-sm font-medium">上级前缀</label>
            <Input value={prefix} readOnly />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">文件夹名</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="如 docs/" />
          </div>
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          <div className="flex gap-2">
            <Button disabled={saving} onClick={async () => {
              setSaving(true); setMsg(null);
              const r = await fetch("/dashboard/files/api/mkdir", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefix, name }) });
              const d = await r.json();
              if (r.ok && d?.ok) { setMsg("已创建"); setTimeout(() => router.push("/dashboard/files"), 600); } else { setMsg(d?.message || "创建失败"); }
              setSaving(false);
            }}>创建</Button>
            <Button variant="ghost" onClick={() => router.back()}>返回</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
