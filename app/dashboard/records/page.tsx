"use client"

import * as React from "react"
import { Button } from "@/components/ui/button"
import { ResponsivePageHeader } from '@/components/layout/responsive-page-header';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Progress } from "@/components/ui/progress"
import { Separator } from "@/components/ui/separator"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Calendar } from "@/components/ui/calendar"
import { Plus, Users, Eye, Edit, Trash2, Download, Image as ImageIcon, List, CheckCircle, Calendar as CalendarIcon } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import NextImage from "next/image"
import html2canvas from "html2canvas"

// Types
 type Person = { id: number; name: string }
 type RecordItem = { id: number; date: string; person_id: number; person_name?: string; type: string; quantity: number; progress: number; notes?: string }

import { API_BASE_WITH_API as API_BASE } from '@/lib/config'

export default function RecordsPage() {
  // loading
  const [busy, setBusy] = React.useState(false)

  // data
  const [people, setPeople] = React.useState<Person[]>([])
  const [records, setRecords] = React.useState<RecordItem[]>([])

  // form (add/edit dialog)
  const [date, setDate] = React.useState<string>(() => new Date().toISOString().split("T")[0])
  const [personId, setPersonId] = React.useState<string>("")
  const [selectedTypes, setSelectedTypes] = React.useState<string[]>([])
  const [typeQuantities, setTypeQuantities] = React.useState<Record<string, number>>({ sku: 1, main: 1, detail: 1, other: 1 })
  const [progress, setProgress] = React.useState<number>(100)
  const [notes, setNotes] = React.useState("")
  const [editing, setEditing] = React.useState<{ id: number; person_id: number } | null>(null)
  const [recordDialogOpen, setRecordDialogOpen] = React.useState(false)
  const [peopleDialogOpen, setPeopleDialogOpen] = React.useState(false)

  const workTypes = React.useMemo(() => [
    { value: "sku", text: "SKU" },
    { value: "main", text: "主图" },
    { value: "detail", text: "详情" },
    { value: "other", text: "其它" },
  ], [])

  // filter + pagination
  const [filterStart, setFilterStart] = React.useState("")
  const [filterEnd, setFilterEnd] = React.useState("")
  const [filterPerson, setFilterPerson] = React.useState<string>("all")
  const [filterType, setFilterType] = React.useState<string>("all")
  const [page, setPage] = React.useState(1)
  const pageSize = 8
  const [detailRec, setDetailRec] = React.useState<RecordItem | null>(null)
  // deletion confirmation states
  const [deletingRec, setDeletingRec] = React.useState<RecordItem | null>(null)
  const [deletingPerson, setDeletingPerson] = React.useState<Person | null>(null)

  const refreshAll = React.useCallback(async () => {
    setBusy(true)
    try {
      await Promise.all([loadPeople(), loadRecords()])
    } catch {
      // no prompt
    } finally {
      setBusy(false)
    }
  }, [])

  React.useEffect(() => {
    void refreshAll()
  }, [refreshAll])

  async function loadPeople() {
    const r = await fetch(`${API_BASE}/people`)
    if (!r.ok) throw new Error("加载人物失败")
    setPeople(await r.json())
  }
  async function loadRecords() {
    const r = await fetch(`${API_BASE}/records`)
    if (!r.ok) throw new Error("加载记录失败")
    setRecords(await r.json())
  }
  // refreshAll 已提前声明

  function toggleType(t: string) {
    setSelectedTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])
    setTypeQuantities(prev => ({ ...prev, [t]: prev[t] && prev[t] > 0 ? prev[t] : 1 }))
  }
  React.useEffect(() => {
    if (selectedTypes.length === 0) { setNotes(""); return }
    const n = selectedTypes.map(t => `${workTypes.find(w => w.value === t)?.text || t}: ${typeQuantities[t] || 1}张`).join("\n")
    setNotes(n)
  }, [selectedTypes, typeQuantities, workTypes])

  const quantity = selectedTypes.reduce((s, t) => s + Number(typeQuantities[t] || 0), 0)

  async function saveRecord() {
  if (selectedTypes.length === 0) { /* no prompt */ return }
    const payload = { date, quantity, type: selectedTypes.join(","), progress, notes }
    try {
      setBusy(true)
      if (editing) {
        const r = await fetch(`${API_BASE}/records/${editing.person_id}/${editing.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        if (!r.ok) throw new Error("更新记录失败")
        // no prompt
      } else {
        if (!personId) { /* no prompt */ return }
        const r = await fetch(`${API_BASE}/records/${personId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        if (!r.ok) throw new Error("添加记录失败")
        // no prompt
      }
      await refreshAll()
      resetForm()
    } catch {
      // no prompt
    } finally {
      setBusy(false)
    }
  }
  function resetForm() {
    setDate(new Date().toISOString().split("T")[0])
    setPersonId("")
    setSelectedTypes([])
    setTypeQuantities({ sku: 1, main: 1, detail: 1, other: 1 })
    setProgress(100)
    setNotes("")
    setEditing(null)
  }
  function edit(rec: RecordItem) {
    setEditing({ id: rec.id, person_id: rec.person_id })
    setDate(rec.date)
    setPersonId(String(rec.person_id))
    setSelectedTypes(rec.type ? rec.type.split(",") : [])
    setProgress(rec.progress)
    setNotes(rec.notes || "")
    // 从备注解析数量
    const next = { ...typeQuantities }
    if (rec.notes) {
      rec.notes.split("\n").forEach(line => {
        workTypes.forEach(t => {
          if (line.includes(t.text)) {
            const m = line.match(/\d+/)
            if (m) next[t.value] = parseInt(m[0], 10)
          }
        })
      })
    }
    setTypeQuantities(next)
    setRecordDialogOpen(true)
  }

  async function remove(rec: RecordItem) {
    setBusy(true)
    try {
      const r = await fetch(`${API_BASE}/records/${rec.person_id}/${rec.id}`, { method: "DELETE" })
      if (!r.ok) throw new Error("删除失败")
  // no prompt
      await refreshAll()
      // 关闭详情弹窗（如果当前展示的就是被删除的记录）
      setDetailRec(prev => (prev && prev.id === rec.id ? null : prev))
  } catch {
  // no prompt
    } finally {
      setBusy(false)
    }
  }

  async function addPerson(name: string) {
    const n = name.trim()
  if (!n) { /* no prompt */ return }
    setBusy(true)
    try {
      const r = await fetch(`${API_BASE}/people`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n }) })
      if (!r.ok) { const err = await r.json().catch(() => null); throw new Error(err?.error || "添加人物失败") }
      // no prompt
      await loadPeople()
  } catch {
      // no prompt
    } finally {
      setBusy(false)
    }
  }
  async function updatePerson(id: number, name: string) {
    const n = name.trim(); if (!n) { /* no prompt */ return }
    setBusy(true)
    try {
      const r = await fetch(`${API_BASE}/people/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n }) })
      if (!r.ok) { const err = await r.json().catch(() => null); throw new Error(err?.error || "更新失败") }
  // no prompt
      await refreshAll()
  } catch {
  // no prompt
    } finally {
      setBusy(false)
    }
  }
  async function deletePerson(id: number) {
    setBusy(true)
    try {
      const r = await fetch(`${API_BASE}/people/${id}`, { method: "DELETE" })
      if (!r.ok) throw new Error("删除人物失败")
  // no prompt
      await refreshAll()
  } catch {
  // no prompt
    } finally {
      setBusy(false)
    }
  }

  // helpers
  function fmtDate(s?: string) { if (!s) return ""; const d = new Date(s); return d.toLocaleDateString("zh-CN") }

  // export preview state
  const [exportOpen, setExportOpen] = React.useState(false)
  const [exportStart, setExportStart] = React.useState("")
  const [exportEnd, setExportEnd] = React.useState("")
  const [exportRows, setExportRows] = React.useState<RecordItem[]>([])
  const [exporting, setExporting] = React.useState(false)
  const [exportUrl, setExportUrl] = React.useState("")
  const [previewOpen, setPreviewOpen] = React.useState(false)

  function openExport() {
    const today = new Date()
    const startOfWeek = new Date(today)
    startOfWeek.setDate(today.getDate() - today.getDay() + (today.getDay() === 0 ? -6 : 1))
    setExportStart(startOfWeek.toISOString().split("T")[0])
    setExportEnd(today.toISOString().split("T")[0])
    setExportRows([])
    setExportUrl("")
    setExportOpen(true)
    setTimeout(updateExportPreview, 100)
  }

  function updateExportPreview() {
    if (!exportOpen) return
    const filtered = records.filter(r => {
      const rd = new Date(r.date)
      let ok = true
      if (exportStart) ok = ok && rd >= new Date(exportStart)
      if (exportEnd) { const ed = new Date(exportEnd); ed.setHours(23,59,59,999); ok = ok && rd <= ed }
      return ok
    })
    setExportRows(filtered)
  }

  function groupedExportData() {
    const grouped: Record<string, RecordItem[]> = {}
    const sorted = [...exportRows].sort((a,b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    sorted.forEach(r => { const name = r.person_name || "未知人员"; if (!grouped[name]) grouped[name] = []; grouped[name].push(r) })
    const ordered: Record<string, RecordItem[]> = {}
    Object.keys(grouped).sort().forEach(k => (ordered[k] = grouped[k]))
    return ordered
  }

  async function generateImage() {
  if (exportRows.length === 0) { /* no prompt */ return }
    setExporting(true)
    try {
      const grouped = groupedExportData()
      let html = `<div style="padding:20px;background:#ffffff;color:#000;font-family:Arial,Helvetica,sans-serif">`
      html += `<h2 style="text-align:center;margin-bottom:12px">工作记录 (${exportStart || ""} - ${exportEnd || ""})</h2>`
      Object.entries(grouped).forEach(([person, rows]) => {
        html += `<div style="margin-bottom:8px">`
        html += `<div style="background:#e3f2fd;padding:8px;border:1px solid #ddd;font-weight:bold">${person}</div>`
        html += `<table style="width:100%;border-collapse:collapse;margin-top:6px">`
        html += `<thead><tr>
          <th style="border:1px solid #ddd;padding:6px;text-align:left">日期</th>
          <th style="border:1px solid #ddd;padding:6px;text-align:left">类型</th>
          <th style="border:1px solid #ddd;padding:6px;text-align:right">数量</th>
          <th style="border:1px solid #ddd;padding:6px;text-align:right">进度</th>
          <th style="border:1px solid #ddd;padding:6px;text-align:left">备注</th>
        </tr></thead><tbody>`
        rows.forEach(rec => {
          const notes = (rec.notes || "").replace(/\n/g, " ")
          const types = rec.type.split(",").map(t => workTypes.find(w => w.value === t)?.text || t).join(", ")
          html += `<tr>
            <td style="border:1px solid #ddd;padding:6px">${fmtDate(rec.date)}</td>
            <td style="border:1px solid #ddd;padding:6px">${types}</td>
            <td style="border:1px solid #ddd;padding:6px;text-align:right">${rec.quantity}</td>
            <td style="border:1px solid #ddd;padding:6px;text-align:right">${rec.progress}%</td>
            <td style="border:1px solid #ddd;padding:6px">${notes}</td>
          </tr>`
        })
        html += `</tbody></table></div>`
      })
      html += `</div>`

      const iframe = document.createElement("iframe")
      iframe.style.position = "fixed"
      iframe.style.left = "-9999px"
      iframe.style.width = "1200px"
      document.body.appendChild(iframe)
      const doc = iframe.contentDocument || iframe.contentWindow?.document
      if (!doc) throw new Error("无法创建 iframe 文档")
      doc.open(); doc.write(`<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`); doc.close()
      await new Promise(r => setTimeout(r, 200))
      const el = doc.body
      const canvas = await html2canvas(el as HTMLElement, { scale: 2, useCORS: true, windowWidth: el.scrollWidth, windowHeight: el.scrollHeight })
  const url = canvas.toDataURL("image/png")
  setExportUrl(url)
  setPreviewOpen(true)
  // no prompt
      document.body.removeChild(iframe)
  } catch {
  // no prompt
    } finally {
      setExporting(false)
    }
  }

  function downloadImage() {
    if (!exportUrl) return
    const a = document.createElement("a")
    a.href = exportUrl
    a.download = `工作记录_${new Date().toLocaleDateString().replace(/\//g, "-")}.png`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  // no prompt
  }

  // derived
  const filtered = React.useMemo(() => {
    return records.filter(rec => {
      const d = new Date(rec.date)
      let ok = true
      if (filterStart) ok = ok && d >= new Date(filterStart)
      if (filterEnd) { const ed = new Date(filterEnd); ed.setHours(23,59,59,999); ok = ok && d <= ed }
      if (filterPerson !== "all") ok = ok && rec.person_id === Number(filterPerson)
      if (filterType !== "all") ok = ok && rec.type.includes(filterType)
      return ok
    })
  }, [records, filterStart, filterEnd, filterPerson, filterType])
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  React.useEffect(() => { if (page > totalPages) setPage(1) }, [page, totalPages])
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize)
  function openDetail(r: RecordItem) { setDetailRec(r) }

  // const isMobile = useIsMobile(); // 未使用
  return (
    <div className="space-y-4 md:space-y-6">
  <ResponsivePageHeader title="工作记录" />
      <div className="space-y-2">
          <Card>
            <CardHeader className="pb-2 flex items-center justify-between">
              <CardTitle className="text-base">工作记录列表</CardTitle>
              <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={() => { resetForm(); setRecordDialogOpen(true) }} disabled={busy} title="新增记录">
                <Plus className="w-4 h-4" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setPeopleDialogOpen(true)} disabled={busy} title="人物管理">
                <Users className="w-4 h-4" />
              </Button>
                <Button variant="ghost" size="icon" onClick={openExport} disabled={busy} title="导出">
                  <Download className="w-4 h-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                <div className="space-y-1">
                  <Label>开始日期</Label>
                  <DatePicker value={filterStart} onChange={setFilterStart} placeholder="不限" />
                </div>
                <div className="space-y-1">
                  <Label>结束日期</Label>
                  <DatePicker value={filterEnd} onChange={setFilterEnd} placeholder="不限" />
                </div>
                <div className="space-y-1">
                  <Label>人物筛选</Label>
          <Select value={filterPerson} onValueChange={v => setFilterPerson(v)}>
                    <SelectTrigger><SelectValue placeholder="所有人物" /></SelectTrigger>
                    <SelectContent>
            <SelectItem value="all">所有人物</SelectItem>
                      {people.map(p => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>类型筛选</Label>
          <Select value={filterType} onValueChange={v => setFilterType(v)}>
                    <SelectTrigger><SelectValue placeholder="所有类型" /></SelectTrigger>
                    <SelectContent>
            <SelectItem value="all">所有类型</SelectItem>
                      {workTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.text}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-2">日期</th>
                      <th className="py-2">人物</th>
                      <th className="py-2 hidden sm:table-cell">类型</th>
                      <th className="py-2">数量</th>
                      <th className="py-2 hidden sm:table-cell">进度</th>
                      <th className="py-2">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((r, i) => (
                      <tr key={`${r.id}-${i}`} className="border-t">
                        <td className="py-2">{fmtDate(r.date)}</td>
                        <td className="py-2">{r.person_name}</td>
                        <td className="py-2 hidden sm:table-cell">
                          <div className="flex flex-wrap gap-1">
                            {r.type.split(",").map(t => (
                              <span key={t} className="px-2 py-0.5 rounded bg-muted text-foreground/90">{workTypes.find(w => w.value === t)?.text || t}</span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2">{r.quantity} 张</td>
                        <td className="py-2 min-w-[140px] hidden sm:table-cell">
                          <div className="flex items-center gap-2">
                            <Progress value={r.progress} className="h-2 flex-1" />
                            <span className="tabular-nums">{r.progress}%</span>
                          </div>
                        </td>
                        <td className="py-2">
                          <div className="flex items-center gap-1">
                            <Button size="icon" variant="ghost" onClick={() => openDetail(r)} title="详情"><Eye className="w-4 h-4" /></Button>
                            <Button size="icon" variant="ghost" onClick={() => edit(r)} title="编辑"><Edit className="w-4 h-4" /></Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {pageRows.length === 0 && (
                      <tr className="border-t">
                        <td colSpan={6} className="py-4">
                          <Alert variant="default">
                            <AlertTitle>没有匹配的记录</AlertTitle>
                            <AlertDescription>调整筛选条件或添加新的工作记录。</AlertDescription>
                          </Alert>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* 分页 */}
              <div className="flex justify-center pt-2">
                <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
              </div>
            </CardContent>
          </Card>
        </div>

  {/* 详情对话框 */}
  <DetailDialog rec={detailRec} setRec={setDetailRec} fmtDate={fmtDate} onDelete={(r) => setDeletingRec(r)} />

      {/* 导出对话框 */}
      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="sm:max-w-[900px]">
          <DialogHeader>
            <DialogTitle>导出数据为图片</DialogTitle>
            <DialogDescription>选择日期范围后生成可下载的图片</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <div className="space-y-1">
              <Label>开始日期</Label>
              <DatePicker value={exportStart} onChange={setExportStart} placeholder="选择日期" />
            </div>
            <div className="space-y-1">
              <Label>结束日期</Label>
              <DatePicker value={exportEnd} onChange={setExportEnd} placeholder="选择日期" />
            </div>
            <div className="self-end">
              <Button variant="outline" onClick={updateExportPreview} disabled={exporting}>更新预览</Button>
            </div>
          </div>

          <div className="max-h-[400px] overflow-auto border rounded-md p-2">
            {exportRows.length === 0 ? (
              <Alert className="text-sm">
                <AlertTitle>没有符合条件的数据</AlertTitle>
                <AlertDescription>请先选择日期范围并点击“更新预览”。</AlertDescription>
              </Alert>
            ) : (
              <div id="exportPreview" className="space-y-2">
                {Object.entries(groupedExportData()).map(([person, rows]) => (
                  <div key={person}>
                    <div className="bg-blue-50 border px-2 py-1 font-medium">{person}</div>
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th className="border px-2 py-1">日期</th>
                          <th className="border px-2 py-1">类型</th>
                          <th className="border px-2 py-1">数量</th>
                          <th className="border px-2 py-1">进度</th>
                          <th className="border px-2 py-1">备注</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(r => (
                          <tr key={r.id}>
                            <td className="border px-2 py-1">{fmtDate(r.date)}</td>
                            <td className="border px-2 py-1">{r.type.split(",").map(t => workTypes.find(w => w.value === t)?.text || t).join(", ")}</td>
                            <td className="border px-2 py-1">{r.quantity}</td>
                            <td className="border px-2 py-1">{r.progress}%</td>
                            <td className="border px-2 py-1">{r.notes || "-"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setExportOpen(false)} disabled={exporting}>关闭</Button>
            <Button onClick={generateImage} disabled={exporting || exportRows.length === 0}>{exporting ? "生成中..." : "生成图片"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* 图片预览弹窗 */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-[1000px]">
          <DialogHeader>
            <DialogTitle>图片预览</DialogTitle>
            <DialogDescription>查看导出的图片并可直接下载</DialogDescription>
          </DialogHeader>
          <div className="max-h-[70vh] overflow-auto border rounded-md p-2">
            {exportUrl ? (
              <div className="w-full flex justify-center">
                <NextImage
                  src={exportUrl}
                  alt="导出预览"
                  width={1200}
                  height={800}
                  className="h-auto max-w-full"
                  unoptimized
                />
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">暂无预览</div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPreviewOpen(false)}>关闭</Button>
            <Button onClick={downloadImage} disabled={!exportUrl} className="bg-black text-white hover:bg-black/90">下载图片</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 新增/编辑记录弹窗 */}
      <Dialog open={recordDialogOpen} onOpenChange={(o) => { setRecordDialogOpen(o); if (!o) { resetForm() } }}>
        <DialogContent className="sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>{editing ? '编辑工作记录' : '添加工作记录'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>日期</Label>
              <DatePicker value={date} onChange={setDate} placeholder="选择日期" disabled={busy} />
            </div>
            <div className="space-y-1">
              <Label>人物</Label>
              <Select value={personId} onValueChange={v => setPersonId(v)} disabled={busy || people.length === 0}>
                <SelectTrigger>
                  <SelectValue placeholder="请选择" />
                </SelectTrigger>
                <SelectContent>
                  {people.map(p => (
                    <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>作图类型</Label>
              <div className="flex flex-wrap gap-1">
                {workTypes.map(t => {
                  const selected = selectedTypes.includes(t.value)
                  return (
                    <Button key={t.value} type="button" size="sm" variant={selected ? 'secondary' : 'outline'} onClick={() => toggleType(t.value)} disabled={busy}>
                      {t.text}
                    </Button>
                  )
                })}
              </div>
            </div>
            {selectedTypes.map(t => (
              <div key={t} className="space-y-1">
                <Label>{(workTypes.find(w => w.value === t)?.text || t) + ' 数量（张）'}</Label>
                <Input type="number" min={1} value={typeQuantities[t] ?? 1} onChange={e => setTypeQuantities(prev => ({ ...prev, [t]: Math.max(1, Number(e.target.value || 1)) }))} disabled={busy} />
              </div>
            ))}
            <div className="space-y-2">
              <div className="text-sm text-muted-foreground">完成进度: {progress}%</div>
              <Slider value={[progress]} onValueChange={v => setProgress(v[0] ?? 0)} min={0} max={100} step={10} disabled={busy} />
            </div>
            <div className="space-y-1">
              <Label>备注</Label>
              <textarea className="w-full border rounded-md p-2 text-sm h-28" value={notes} onChange={e => setNotes(e.target.value)} disabled={busy} />
            </div>
          </div>
          <DialogFooter>
            {editing && (
              <Button variant="ghost" onClick={() => { resetForm() }}>重置</Button>
            )}
            <Button variant="ghost" onClick={() => { setRecordDialogOpen(false); resetForm() }}>取消</Button>
            <Button
              onClick={async () => {
                await saveRecord();
                // 如果成功（判断 selectedTypes 不为空 && personId 或 editing）则关闭
                if (selectedTypes.length > 0 && (editing || personId)) {
                  setRecordDialogOpen(false);
                }
              }}
              disabled={busy || (!editing && !personId) || selectedTypes.length === 0}
            >
              <Plus className="w-4 h-4 mr-1" /> {editing ? '更新' : '添加'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 人物管理弹窗 */}
      <Dialog open={peopleDialogOpen} onOpenChange={setPeopleDialogOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>人物管理</DialogTitle>
            <DialogDescription>新增、编辑或删除人物</DialogDescription>
          </DialogHeader>
          <div className="flex justify-end mb-2">
            <AddPerson addPerson={addPerson} busy={busy} />
          </div>
          <ScrollArea className="h-80 pr-2">
            {people.length === 0 && (
              <Alert className="text-sm">
                <AlertTitle>暂无人物数据</AlertTitle>
                <AlertDescription>点击右上角“添加人物”按钮创建第一位人物。</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1">
              {people.map(p => (
                <div key={p.id} className="flex items-center justify-between border rounded-md p-2">
                  <div className="text-sm">{p.name}</div>
                  <div className="flex items-center gap-1">
                    <EditPerson person={p} updatePerson={updatePerson} busy={busy} />
                    <Button size="icon" variant="ghost" onClick={() => setDeletingPerson(p)} disabled={busy} title="删除"><Trash2 className="w-4 h-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPeopleDialogOpen(false)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除记录确认 */}
      <AlertDialog open={!!deletingRec} onOpenChange={(o) => { if (!o) setDeletingRec(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>确定要删除这条记录吗？此操作不可撤销。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletingRec(null)}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (deletingRec) {
                  const rec = deletingRec
                  setDeletingRec(null)
                  await remove(rec)
                }
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 删除人物确认 */}
      <AlertDialog open={!!deletingPerson} onOpenChange={(o) => { if (!o) setDeletingPerson(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除人物</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingPerson ? `删除人物 ${deletingPerson.name} 将同时删除其所有记录且无法恢复，是否继续？` : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeletingPerson(null)}>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (deletingPerson) {
                  const p = deletingPerson
                  setDeletingPerson(null)
                  await deletePerson(p.id)
                }
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// Simple pagination
function Pagination({ page, totalPages, onPageChange }: { page: number; totalPages: number; onPageChange: (p: number) => void }) {
  const canPrev = page > 1
  const canNext = page < totalPages
  return (
    <div className="inline-flex items-center gap-1">
      <Button size="sm" variant="outline" disabled={!canPrev} onClick={() => canPrev && onPageChange(page - 1)}>上一页</Button>
      <div className="text-sm tabular-nums px-2">{page} / {totalPages}</div>
      <Button size="sm" variant="outline" disabled={!canNext} onClick={() => canNext && onPageChange(page + 1)}>下一页</Button>
    </div>
  )
}

// Add person dialog as inline component
function AddPerson({ addPerson, busy }: { addPerson: (name: string) => void; busy: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
  <Button size="icon" variant="ghost" title="添加人物"><Plus className="w-4 h-4" /></Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>添加新人物</DialogTitle>
          <DialogDescription>输入人物名称后保存</DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label>人物名称</Label>
          <Input value={name} onChange={e => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
          <Button onClick={() => { addPerson(name); setOpen(false) }} disabled={busy}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Detail dialog
function DetailDialog({ rec, setRec, fmtDate, onDelete }: { rec: RecordItem | null; setRec: (r: RecordItem | null) => void; fmtDate: (s?: string) => string; onDelete: (r: RecordItem) => void }) {
  const typeMap: Record<string, string> = { sku: 'SKU', main: '主图', detail: '详情', other: '其它' }
  return (
    <Dialog open={!!rec} onOpenChange={(o) => !o && setRec(null)}>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>记录详情</DialogTitle>
          <DialogDescription className="sr-only">查看并删除工作记录</DialogDescription>
        </DialogHeader>
        {rec ? (
          <div className="space-y-2">
            <div className="flex items-center gap-2"><List className="w-4 h-4" /><div><b>日期：</b>{fmtDate(rec.date)}</div></div>
            <Separator />
            <div className="flex items-center gap-2"><Users className="w-4 h-4" /><div><b>人物：</b>{rec.person_name}</div></div>
            <Separator />
            <div className="flex items-center gap-2"><ImageIcon className="w-4 h-4" /><div><b>类型：</b>{rec.type.split(",").map((t: string) => typeMap[t] || t).join(", ")}</div></div>
            <Separator />
            <div className="flex items-center gap-2"><List className="w-4 h-4" /><div><b>数量：</b>{rec.quantity} 张</div></div>
            <Separator />
            <div className="space-y-1">
              <div className="flex items-center gap-2"><CheckCircle className="w-4 h-4" /><b>进度：</b></div>
              <div className="flex items-center gap-2">
                <Progress value={rec.progress} className="h-2 flex-1" />
                <span className="tabular-nums">{rec.progress}%</span>
              </div>
            </div>
            <Separator />
            <div className="space-y-1">
              <div className="flex items-center gap-2"><List className="w-4 h-4" /><b>备注：</b></div>
              <textarea value={rec.notes || ""} readOnly className="w-full border rounded-md p-2 text-sm min-h-24" />
            </div>
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">无详情数据</div>
        )}
        <DialogFooter>
          {rec && (
            <Button variant="destructive" className="text-white" onClick={() => onDelete(rec)}>删除</Button>
          )}
          <Button variant="ghost" onClick={() => setRec(null)}>关闭</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Edit person inline component
function EditPerson({ person, updatePerson, busy }: { person: Person; updatePerson: (id: number, name: string) => void; busy: boolean }) {
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState(person.name)
  React.useEffect(() => setName(person.name), [person])
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" title="编辑"><Edit className="w-4 h-4" /></Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>修改人物名称</DialogTitle>
        </DialogHeader>
        <div className="space-y-1">
          <Label>新名称</Label>
          <Input value={name} onChange={e => setName(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>取消</Button>
          <Button onClick={() => { updatePerson(person.id, name); setOpen(false) }} disabled={busy}>更新</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Lightweight DatePicker using Popover + Calendar, value is 'YYYY-MM-DD' string
function DatePicker({ value, onChange, placeholder = "选择日期", disabled, clearable = true }: { value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; clearable?: boolean }) {
  function parseDate(s?: string): Date | undefined {
    if (!s) return undefined
    const parts = s.split("-")
    if (parts.length !== 3) return undefined
    const y = Number(parts[0]); const m = Number(parts[1]); const d = Number(parts[2])
    const dt = new Date(y, (m || 1) - 1, d || 1)
    if (Number.isNaN(dt.getTime())) return undefined
    return dt
  }
  function fmt(d: Date): string {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  const selected = parseDate(value)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" disabled={disabled} className="w-full justify-between">
          {selected ? value : <span className="text-muted-foreground">{placeholder}</span>}
          <CalendarIcon className="ml-2 h-4 w-4 opacity-70" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="p-2">
          <Calendar
            mode="single"
            selected={selected}
            onSelect={(d) => onChange(d ? fmt(d) : (clearable ? "" : value))}
            captionLayout="dropdown"
            fromYear={2000}
            toYear={2100}
          />
          {clearable && (
            <div className="flex justify-end pt-2">
              <Button size="sm" variant="ghost" onClick={() => onChange("")}>清除</Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// Global alert dialogs for deletion confirmations
// （放在文件末尾外层组件之后并不会渲染，因为需要在主组件中使用，这里改为在主组件内写入）
