"use client";
export const dynamic = "force-dynamic";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function DeletePage() {
  const router = useRouter();
  const params = useSearchParams();
  const keys = useMemo(() => params.getAll("keys"), [params]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card>
      <CardHeader><CardTitle>删除确认</CardTitle></CardHeader>
      <CardContent>
        <div className="space-y-3">
          <p className="text-sm">将删除以下对象：</p>
          <ul className="list-disc pl-6 text-sm">
            {keys.map((k) => (<li key={k}>{k}</li>))}
          </ul>
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          <div className="flex gap-2">
            <Button variant="destructive" disabled={saving} onClick={async () => {
              setSaving(true); setMsg(null);
              const r = await fetch("/dashboard/files/api/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
              const d = await r.json();
              if (r.ok && d?.ok) { setMsg("已删除"); setTimeout(() => router.push("/dashboard/files"), 600); } else { setMsg(d?.message || "删除失败"); }
              setSaving(false);
            }}>删除</Button>
            <Button variant="ghost" onClick={() => router.back()}>返回</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
