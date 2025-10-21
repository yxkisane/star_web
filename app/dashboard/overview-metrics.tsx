"use client"

import * as React from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import type { ChartConfig } from "@/components/ui/chart"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

// 复用记录结构
type RecordItem = { id: number; date: string; person_id: number; person_name?: string; type: string; quantity: number; progress: number; notes?: string }
import { API_BASE_WITH_API as API_BASE } from '@/lib/config'

const typeLabel = { sku: "SKU", main: "主图", detail: "详情", other: "其它" } as const

// 去掉两周对比相关：不再需要周维度计算

export default function OverviewMetrics() {
  const [rows, setRows] = React.useState<RecordItem[]>([])

  React.useEffect(() => { void load() }, [])

  async function load() {
    try {
      const r = await fetch(`${API_BASE}/records`)
      if (!r.ok) throw new Error("加载失败")
      const data: RecordItem[] = await r.json()
      setRows(data)
    } catch {
      setRows([])
    }
  }

  // 解析备注得到精确张数，回退规则同分析页
  function parseCounts(rec: RecordItem) {
    const res = { sku: 0, main: 0, detail: 0, other: 0 }
    if (rec.notes) {
      const lines = rec.notes.split(/\r?\n/)
      for (const line of lines) {
        for (const [key, label] of Object.entries(typeLabel) as Array<[keyof typeof typeLabel, string]>) {
          if (line.includes(label)) {
            const m = line.match(/\d+/)
            if (m) res[key] += parseInt(m[0], 10) || 0
          }
        }
      }
    }
    const total = res.sku + res.main + res.detail + res.other
    if (total === 0) {
      const q = Number(rec.quantity || 0)
      const types = (rec.type || "").split(",").filter(Boolean)
      if (types.length === 1) {
        const t = types[0]
  if (t === 'sku' || t === 'main' || t === 'detail' || t === 'other') (res as Record<string, number>)[t] += q
        else res.other += q
      } else {
        res.other += q
      }
    }
    return res
  }

  const totals = rows.reduce((acc, r) => {
    const c = parseCounts(r)
    acc.total += c.sku + c.main + c.detail + c.other
    acc.main += c.main
    acc.sku += c.sku
    acc.detail += c.detail
    return acc
  }, { total: 0, main: 0, sku: 0, detail: 0 })

  // 去掉两周对比：不再计算每周合计与差值

  // 按人物汇总各类型与总数
  const personData = React.useMemo(() => {
    const map = new Map<string, { name: string; sku: number; main: number; detail: number; other: number; total: number }>()
    for (const r of rows) {
      const name = r.person_name || `ID ${r.person_id}`
      const item = map.get(name) || { name, sku: 0, main: 0, detail: 0, other: 0, total: 0 }
      const c = parseCounts(r)
      item.sku += c.sku
      item.main += c.main
      item.detail += c.detail
      item.other += c.other
      item.total += c.sku + c.main + c.detail + c.other
      map.set(name, item)
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total)
  }, [rows])

  const personChartConfig = {
    sku: { label: typeLabel.sku, color: "hsl(var(--chart-1))" },
    main: { label: typeLabel.main, color: "hsl(var(--chart-2))" },
    detail: { label: typeLabel.detail, color: "hsl(var(--chart-3))" },
    other: { label: typeLabel.other, color: "hsl(var(--chart-4))" },
  } satisfies ChartConfig

  // 人物图自定义 Tooltip：显示每类型 + 总作图数
  type PersonTooltipRow = { name: string; total: number; sku: number; main: number; detail: number; other: number }
  type TooltipPayload = { name: string; value: number; payload: PersonTooltipRow }
  const renderPersonTooltip = (props: { active?: boolean; payload?: TooltipPayload[] }) => {
    const { active, payload } = props || {}
    if (!active || !payload || payload.length === 0) return null
    const row = (payload[0] && payload[0].payload) || { name: "", total: 0, sku:0, main:0, detail:0, other:0 }
    return (
      <div className="rounded-md border bg-background p-2.5 shadow-sm min-w-[150px] max-w-[220px]">
        <div className="mb-1.5 text-[13px] font-semibold leading-tight truncate" title={row.name}>{row.name}</div>
        <div className="space-y-0.5 text-[11px]">
          {payload.map((p) => {
            const key = p.name as keyof typeof typeLabel
            const label = (typeLabel as Record<string,string>)[key] || String(key)
            const v = typeof p.value === 'number' ? p.value : Number(p.value)
            const txt = Number.isFinite(v) ? (Number.isInteger(v) ? `${v} 张` : `${v.toFixed(1)} 张`) : `${p.value} 张`
            return (
              <div key={String(key)} className="flex w-full items-center justify-between">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-mono tabular-nums">{txt}</span>
              </div>
            )
          })}
          <div className="mt-1 h-px bg-border" />
          <div className="flex w-full items-center justify-between font-medium text-[12px] pt-0.5">
            <span className="">总数</span>
            <span className="font-mono tabular-nums">{(row.total ?? 0)} 张</span>
          </div>
        </div>
      </div>
    )
  }

  // 使用 Recharts 默认自适应柱宽与间距，不做手动限制

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader><CardTitle>总作图数</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold">{Math.round(totals.total)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>总主图数</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold">{Math.round(totals.main)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>总 SKU 数</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold">{Math.round(totals.sku)}</div></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>总详情数</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold">{Math.round(totals.detail)}</div></CardContent>
        </Card>
      </div>

  { /* 已移除两周对比卡片 */ }

      <Card>
        <CardHeader>
          <CardTitle>每个人的作图数量（按类型）</CardTitle>
        </CardHeader>
        <CardContent>
          <ChartContainer config={personChartConfig} className="min-h-[220px] w-full">
            <BarChart data={personData} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="name" tickLine={false} axisLine={false} tickMargin={10} interval={0} angle={0} height={50}
                tickFormatter={(v: string) => (v?.length > 6 ? v.slice(0, 6) + '…' : v)}
              />
              <ChartTooltip content={(p) => renderPersonTooltip({ active: p?.active, payload: p?.payload as unknown as TooltipPayload[] })} />
              <Bar dataKey="sku" fill="var(--color-sku)" radius={4} />
              <Bar dataKey="main" fill="var(--color-main)" radius={4} />
              <Bar dataKey="detail" fill="var(--color-detail)" radius={4} />
              <Bar dataKey="other" fill="var(--color-other)" radius={4} />
            </BarChart>
          </ChartContainer>
          {personData.length === 0 && <div className="text-sm text-muted-foreground mt-2">暂无数据</div>}
        </CardContent>
      </Card>
    </div>
  )
}
