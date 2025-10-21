import { NextRequest, NextResponse } from 'next/server'
import { getOssClient } from '@/lib/oss'
import path from 'node:path'
import fs from 'node:fs/promises'
import { fetchSystemSettings } from '@/lib/systemSettings'

export const runtime = 'nodejs'

// 上传文件到 OSS: 路径 chat/YYYY-MM-DD/时间戳_随机_原文件名
export async function POST(req: NextRequest) {
  try {
    const form = await req.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ ok: false, message: '缺少文件字段 file' }, { status: 400 })
    // Decide storage mode from system settings
    let storageMode: 'oss' | 'local' = 'oss'
    try { const s = await fetchSystemSettings(); if (s['storage_mode'] === 'local') storageMode = 'local' } catch {}
    const today = new Date()
    const dateFolder = today.toISOString().slice(0,10) // YYYY-MM-DD
  // 过滤潜在的 .. 路径跳转
  const friendFolder = req.headers.get('x-friend-folder')?.replace(/\.\.+/g,'').replace(/^\/+|\/+$/g,'') || ''
  const rawSafeName = file.name || 'file'
  // 群头像 / 用户头像稳定命名标识
  const groupAvatarFor = (form.get('group_avatar_for') as string | null)?.trim() || ''
  const userAvatarFor = (form.get('user_avatar_for') as string | null)?.trim() || ''
  const lowered = rawSafeName.toLowerCase()
  const siteLogoFor = (form.get('site_logo_for') as string | null)?.trim() || ''
    const basePath = friendFolder && friendFolder.startsWith('chat/') ? friendFolder : `chat/${dateFolder}`

    // 特殊：群头像 / 用户头像 / 站点 Logo（仅允许 jpg/png）
    if (groupAvatarFor || userAvatarFor || siteLogoFor) {
      if (!lowered.endsWith('.jpg') && !lowered.endsWith('.jpeg') && !lowered.endsWith('.png')) {
        return NextResponse.json({ ok:false, message:'仅允许 jpg/png' }, { status:400 })
      }
      let finalBuffer: Buffer
      const targetMime = 'image/jpeg'
      try {
        const ab = await file.arrayBuffer(); finalBuffer = Buffer.from(ab)
      } catch {
        const ab = await file.arrayBuffer(); finalBuffer = Buffer.from(ab)
      }
      const safeBase = lowered.replace(/[^a-z0-9_.\-\u4e00-\u9fa5]/g,'_')
      const nameNoExt = safeBase.replace(/\.(png|jpg|jpeg)$/,'')
      let key: string
      if (groupAvatarFor) {
        const codeSafe = groupAvatarFor.replace(/[^a-zA-Z0-9_-]/g,'')
        key = `chat/group_avatars/${codeSafe}`
      } else if (userAvatarFor) {
        const uidSafe = userAvatarFor.replace(/[^a-zA-Z0-9_-]/g,'')
        key = `chat/user_avatars/${uidSafe}`
      } else {
        const logoSafe = siteLogoFor.replace(/[^a-zA-Z0-9_-]/g,'') || 'site'
        key = `logo/${logoSafe}`
      }
      if (!(key.startsWith('chat/') || key.startsWith('logo/'))) {
        return NextResponse.json({ ok:false, message:'非法存储路径' }, { status:400 })
      }
      if (storageMode === 'local') {
        const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded')
        const fullPath = path.join(root, key)
        await fs.mkdir(path.dirname(fullPath), { recursive: true })
        await fs.writeFile(fullPath, finalBuffer)
        return NextResponse.json({ ok: true, key, name: nameNoExt + '.jpg', size: finalBuffer.length, mime: targetMime , storage: 'local', ext: 'jpg' })
      } else {
        const client = getOssClient()
        const headers: Record<string,string> = { 'Content-Type': targetMime }
        await client.put(key, finalBuffer, { headers })
        return NextResponse.json({ ok: true, key, name: nameNoExt + '.jpg', size: finalBuffer.length, mime: targetMime, storage: 'oss', ext: 'jpg' })
      }
    }

    // 一般聊天文件：允许任意类型，保留原始扩展名与 mime
    const ab = await file.arrayBuffer();
    const finalBuffer = Buffer.from(ab)
    const mime = (file.type && typeof file.type === 'string') ? file.type : 'application/octet-stream'
    const safeName = (rawSafeName || 'file').replace(/[^a-z0-9_.\-\u4e00-\u9fa5]/gi,'_')
    const key = `${basePath}/${Date.now()}_${Math.random().toString(36).slice(2,8)}_${safeName}`
    if (!(key.startsWith('chat/') || key.startsWith('logo/'))) {
      return NextResponse.json({ ok:false, message:'非法存储路径' }, { status:400 })
    }
    if (storageMode === 'local') {
      const root = process.env.LOCAL_FILE_ROOT || path.join(process.cwd(), 'uploaded')
      const fullPath = path.join(root, key)
      await fs.mkdir(path.dirname(fullPath), { recursive: true })
      await fs.writeFile(fullPath, finalBuffer)
      return NextResponse.json({ ok: true, key, name: safeName, size: finalBuffer.length, mime, storage: 'local' })
    } else {
      const client = getOssClient()
      const headers: Record<string,string> = { 'Content-Type': mime }
      headers['x-oss-forbid-overwrite'] = 'true'
      await client.put(key, finalBuffer, { headers })
      return NextResponse.json({ ok: true, key, name: safeName, size: finalBuffer.length, mime, storage: 'oss' })
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : '上传失败'
    return NextResponse.json({ ok: false, message: msg }, { status: 500 })
  }
}
