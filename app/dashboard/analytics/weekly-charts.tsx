"use client"

import * as React from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ChartContainer, ChartTooltip } from "@/components/ui/chart"
import type { ChartConfig } from "@/components/ui/chart"
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts"

// 与 records 页一致的类型
type RecordItem = { id: number; date: string; person_id: number; person_name?: string; type: string; quantity: number; progress: number; notes?: string }
import { API_BASE_WITH_API as API_BASE } from '@/lib/config'

const workTypeMap = {
  sku: "SKU",
  main: "主图",
  detail: "详情",
  other: "其它",
} as const

type WeekBucket = {
  week: string // e.g. 2025-W33
  sku: number
  main: number
  detail: number
  other: number
}

function formatWeek(dateStr: string) {
  const d = new Date(dateStr)
  // ISO week number
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = tmp.getUTCDay() || 7
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2,'0')}`
}

export default function WeeklyWorkCharts() {
  const [rows, setRows] = React.useState<RecordItem[]>([])
  const [weeks, setWeeks] = React.useState<WeekBucket[]>([])
  const [range, setRange] = React.useState<number>(8) // 最近 N 周
  const [loading, setLoading] = React.useState(false)

  React.useEffect(() => {
    void load()
  }, [])

  React.useEffect(() => {
    const buckets = aggregate(rows)
    // 仅保留最近 range 周
    const latest = buckets.slice(-range)
    setWeeks(latest)
  }, [rows, range])

  async function load() {
    setLoading(true)
    try {
      const r = await fetch(`${API_BASE}/records`)
      if (!r.ok) throw new Error("加载记录失败")
      const data: RecordItem[] = await r.json()
      setRows(data)
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }

  function aggregate(data: RecordItem[]): WeekBucket[] {
    const map = new Map<string, WeekBucket>()
    for (const rec of data) {
      const w = formatWeek(rec.date)
      const bucket = map.get(w) || { week: w, sku: 0, main: 0, detail: 0, other: 0 }
      const q = Number(rec.quantity || 0)
      const types = (rec.type || "").split(",").filter(Boolean)

      // 1) 优先从备注中解析各类型张数（与记录页解析逻辑一致）
  const parsed = { sku: 0, main: 0, detail: 0, other: 0 }
      if (rec.notes) {
        const lines = rec.notes.split(/\r?\n/)
        for (const line of lines) {
          for (const [key, label] of Object.entries(workTypeMap) as Array<[keyof typeof workTypeMap, string]>) {
            if (line.includes(label)) {
              const m = line.match(/\d+/)
              if (m) {
                const n = parseInt(m[0], 10) || 0
                parsed[key] += n
              }
            }
          }
        }
      }
      const parsedTotal = parsed.sku + parsed.main + parsed.detail + parsed.other

      if (parsedTotal > 0) {
        bucket.sku += parsed.sku
        bucket.main += parsed.main
        bucket.detail += parsed.detail
        bucket.other += parsed.other
      } else {
        // 2) 无法从备注解析：
        //    - 若仅有单一类型，则全部数量记到该类型
        //    - 若多类型或无类型，视为未区分，记入其它（避免按占比分配）
        if (types.length === 1) {
          const t = types[0] as keyof WeekBucket
          if (t === 'sku' || t === 'main' || t === 'detail' || t === 'other') {
            bucket[t] += q
          } else {
            bucket.other += q
          }
        } else {
          bucket.other += q
        }
      }

      map.set(w, bucket)
    }
    return Array.from(map.values()).sort((a,b) => a.week.localeCompare(b.week))
  }

  const chartConfig = {
    sku: { label: workTypeMap.sku, color: "hsl(var(--chart-1))" },
    main: { label: workTypeMap.main, color: "hsl(var(--chart-2))" },
    detail: { label: workTypeMap.detail, color: "hsl(var(--chart-3))" },
    other: { label: workTypeMap.other, color: "hsl(var(--chart-4))" },
  } satisfies ChartConfig

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">每周作图数量（按类型）</CardTitle>
        <div className="flex items-center gap-2">
          <Button size="sm" variant={range === 4 ? "secondary" : "outline"} onClick={() => setRange(4)}>近 4 周</Button>
          <Button size="sm" variant={range === 8 ? "secondary" : "outline"} onClick={() => setRange(8)}>近 8 周</Button>
          <Button size="sm" variant={range === 12 ? "secondary" : "outline"} onClick={() => setRange(12)}>近 12 周</Button>
        </div>
      </CardHeader>
      <CardContent>
        <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
          <BarChart data={weeks} accessibilityLayer barCategoryGap={20} barGap={4}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="week"
              tickLine={false}
              tickMargin={10}
              axisLine={false}
              tickFormatter={(value: string) => (typeof value === 'string' ? value.replace(/^\d{4}-W/, 'W') : value)}
            />
            <ChartTooltip
              content={({ active, payload }) => {
                if (!active || !payload || payload.length === 0) return null
                const week = (payload[0].payload as { week?: string }).week || ''
                // 计算总数
                let total = 0
                payload.forEach(p => { const v = typeof p.value === 'number' ? p.value : Number(p.value); if (Number.isFinite(v)) total += v })
                return (
                  <div className="rounded-md border bg-background p-2.5 shadow-sm min-w-[150px] max-w-[220px]">
                    <div className="mb-1.5 text-[13px] font-semibold leading-tight truncate" title={week}>{week}</div>
                    <div className="space-y-0.5 text-[11px]">
                      {payload.map(p => {
                        const key = p.name as keyof typeof workTypeMap
                        const label = (workTypeMap as Record<string,string>)[key] || String(key)
                        const vNum = typeof p.value === 'number' ? p.value : Number(p.value)
                        const txt = Number.isFinite(vNum) ? (Number.isInteger(vNum) ? `${vNum} 张` : `${vNum.toFixed(1)} 张`) : `${p.value} 张`
                        return (
                          <div key={p.name} className="flex w-full items-center justify-between">
                            <span className="text-muted-foreground">{label}</span>
                            <span className="font-mono tabular-nums">{txt}</span>
                          </div>
                        )
                      })}
                      <div className="mt-1 h-px bg-border" />
                      <div className="flex w-full items-center justify-between font-medium text-[12px] pt-0.5">
                        <span>总数</span>
                        <span className="font-mono tabular-nums">{total} 张</span>
                      </div>
                    </div>
                  </div>
                )
              }}
            />
            <Bar dataKey="sku" fill="var(--color-sku)" radius={4} />
            <Bar dataKey="main" fill="var(--color-main)" radius={4} />
            <Bar dataKey="detail" fill="var(--color-detail)" radius={4} />
            <Bar dataKey="other" fill="var(--color-other)" radius={4} />
          </BarChart>
        </ChartContainer>
        {loading && <div className="text-sm text-muted-foreground mt-2">加载中…</div>}
        {!loading && weeks.length === 0 && <div className="text-sm text-muted-foreground mt-2">暂无数据</div>}
      </CardContent>
    </Card>
  )
}
