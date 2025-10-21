"use client"

import * as React from "react"
import { useSession } from "next-auth/react"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Users, UserPlus } from "lucide-react"
import { FriendList } from '@/components/chat/FriendList'
import { GroupList } from '@/components/chat/GroupList'
import { PrivateChatPanel } from '@/components/chat/PrivateChatPanel'
import { GroupChatPanel } from '@/components/chat/GroupChatPanel'
import { usePmUnread } from '@/components/chat/usePmUnread'
import { deleteFileByKey } from '@/components/chat/fileHelpers'
import { GroupInfoDialog } from '@/components/chat/GroupInfoDialog'
import { GroupAvatarDialog } from '@/components/chat/GroupAvatarDialog'
import { QuickRenameGroupDialog } from '@/components/chat/QuickRenameGroupDialog'
import { GroupNicknameDialog } from '@/components/chat/GroupNicknameDialog'
import { AddFriendDialog } from '@/components/chat/AddFriendDialog'
import { CreateGroupDialog } from '@/components/chat/CreateGroupDialog'
import { RemarkDialog } from '@/components/chat/RemarkDialog'
import { AddMemberDialog } from '@/components/chat/AddMemberDialog'
import { GroupInvitesDialog } from '@/components/chat/GroupInvitesDialog'
import { ConfirmDialog } from '@/components/chat/ConfirmDialog'
import { GroupSettingsDialog } from "@/components/chat/GroupSettingsDialog"
import { ChatWsClient } from '@/lib/chatWs'

import { API_BASE, BACKEND_ORIGIN } from '@/lib/config'
import { toast } from 'sonner'
import { useIsMobile } from '@/hooks/use-mobile'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetClose } from '@/components/ui/sheet'
declare global {
  interface Window {
    __chatRequestLog?: { t: number; dur: number; path: string; url: string; kind: string }[];
    chatReqStats?: (lastMs?: number) => { windowMs: number; total: number; byKind: Record<string, number> };
    _lastFriendSwitch?: number;
  }
}
const PREVIEW_MAX = 30
const INPUT_MAX_HEIGHT = 160
// 组件开始
export default function ChatPage() {
  // ==== 类型定义（简化）====
  interface Friend { uid: string; name?: string | null; email: string; remark?: string; avatar?: string | null; qq?: string | null; folder_key?: string | null }
  interface PrivateMessage { id: number; content: string; sender_id: number; sender_uid?: string | null; receiver_uid?: string | null; client_id?: string }
  interface Group { id: number; name: string; owner_id: number; avatar?: string | null; code?: string | null; member_count?: number }
  interface GroupMember { user_id: number; uid?: string; name?: string | null; email?: string | null; nickname?: string | null; role: 'owner' | 'member' }
  interface GroupMessage { id: number; content: string; sender_id: number; sender_uid?: string | null; group_id?: number; client_id?: string }
  type WsResult = { ok: boolean; [k: string]: unknown }

  // ==== Session / 用户基础 ====
  const { data: session } = useSession()
  interface SessionUser { uid?: string; id?: string; db_id?: string | number;[k: string]: unknown }
  const sessUser = (session?.user ?? {}) as SessionUser
  const uid = sessUser.uid || sessUser.id || undefined
  const userId = sessUser.db_id !== undefined ? Number(sessUser.db_id) : null

  // ==== 状态 ====
  const [friends, setFriends] = React.useState<Friend[]>([])
  const [groups, setGroups] = React.useState<Group[]>([])
  const [activeFriend, setActiveFriend] = React.useState<Friend | null>(null)
  const [activeGroup, setActiveGroup] = React.useState<Group | null>(null)
  // 解决 WebSocket 回调中闭包 stale 问题：使用 ref 始终指向最新的 activeFriend / activeGroup
  const activeFriendRef = React.useRef<Friend | null>(null)
  const activeGroupRef = React.useRef<Group | null>(null)
  React.useEffect(()=> { activeFriendRef.current = activeFriend }, [activeFriend])
  React.useEffect(()=> { activeGroupRef.current = activeGroup }, [activeGroup])
  const [pmMessages, setPmMessages] = React.useState<PrivateMessage[]>([])
  const [groupMessages, setGroupMessages] = React.useState<GroupMessage[]>([])
  const [lastGroupMsgMap, setLastGroupMsgMap] = React.useState<Record<number, { content: string; sender_uid?: string | null; sender_name?: string }>>({})
  const [pmInput, setPmInput] = React.useState("")
  const [gmInput, setGmInput] = React.useState("")
  const [tab, setTab] = React.useState<'private' | 'group'>('private')
  const [busyAction, setBusyAction] = React.useState(false)
  const [addFriendValue, setAddFriendValue] = React.useState("")
  const [createGroupName, setCreateGroupName] = React.useState("")
  const [showAddFriend, setShowAddFriend] = React.useState(false)
  const [showCreateGroup, setShowCreateGroup] = React.useState(false)
  const [renameValue, setRenameValue] = React.useState("")
  const [groupDetail, setGroupDetail] = React.useState<(Group & { members: GroupMember[] }) | null>(null)
  const [showGroupInfo, setShowGroupInfo] = React.useState(false)
  const [showGroupSettings, setShowGroupSettings] = React.useState(false)
  // const [pollTick, setPollTick] = React.useState(0) // removed periodic polling in WS full mode
  const [lastMessages, setLastMessages] = React.useState<Record<string, string>>({})
  const { unreadMap, markRead: markFriendRead, applyMessages, lastSeenRef: lastSeenPmIdRef } = usePmUnread()
  const pmEndRef = React.useRef<HTMLDivElement | null>(null)
  const gmEndRef = React.useRef<HTMLDivElement | null>(null)
  const [editingNicknameUserId, setEditingNicknameUserId] = React.useState<number | null>(null)
  const [nicknameValue, setNicknameValue] = React.useState("")
  const [uploadingGroupAvatar, setUploadingGroupAvatar] = React.useState(false)
  // 已弃用签名缓存：统一用 resolveAvatar + (必要时后端签名)
  // const [tabViewKey] = React.useState(()=> Date.now()) // 早期用于强制 Tabs 刷新, 现已不需要
  const notifiedRef = React.useRef<Set<number>>(new Set())
  const [groupAvatarUrl, setGroupAvatarUrl] = React.useState<string | null>(null)
  // 群头像原始值输入（与个人设置页人物头像逻辑统一：可直接粘贴 key 或 URL）
  const [groupAvatarInput, setGroupAvatarInput] = React.useState<string>('')
  const [savingGroupAvatar, setSavingGroupAvatar] = React.useState(false)
  const [showGroupAvatarDialog, setShowGroupAvatarDialog] = React.useState(false)
  const [groupAvatarDialogTarget, setGroupAvatarDialogTarget] = React.useState<Group | null>(null)
  const [confirmClearAvatar, setConfirmClearAvatar] = React.useState(false)
  const [nicknameDialogOpen, setNicknameDialogOpen] = React.useState(false)
  const [nicknameDialogTargetMember, setNicknameDialogTargetMember] = React.useState<GroupMember | null>(null)
  const [nicknameSelectOpen, setNicknameSelectOpen] = React.useState(false)

  // 监听：直接编辑（仅本人或已传 member）
  // 监听全局事件（从 GroupList 右键触发）打开设置昵称弹窗
  React.useEffect(()=>{
    function handler(e: Event){
      const ce = e as CustomEvent<{ groupId: number; memberUserId: number }>
      const detail = ce.detail; if(!detail) return
      // 若当前 groupDetail 不是该群，先忽略（或可触发加载逻辑后再打开）
      if(!groupDetail || groupDetail.id!==detail.groupId) return
      const m = groupDetail.members.find(mm=> mm.user_id===detail.memberUserId)
      if(!m) return
      setNicknameDialogTargetMember(m)
      setEditingNicknameUserId(m.user_id)
      setNicknameValue(m.nickname || '')
      setNicknameDialogOpen(true)
    }
    window.addEventListener('open-nickname-dialog', handler as EventListener)
    return ()=> window.removeEventListener('open-nickname-dialog', handler as EventListener)
  }, [groupDetail])

  // 监听：打开选择成员窗口
  React.useEffect(()=>{
    function handler(e: Event){
      const ce = e as CustomEvent<{ groupId: number }>
      const detail = ce.detail; if(!detail) return
      if(!groupDetail || groupDetail.id!==detail.groupId) return
      // 如果当前用户不是群主，只能编辑自己，直接进入编辑
      const isOwner = (userId!==null && groupDetail.owner_id===userId) || (uid && groupDetail.members.some(m=> m.role==='owner' && m.uid===uid))
      if(!isOwner){
        const selfM = groupDetail.members.find(m=> (uid && m.uid===uid) || (userId!==null && m.user_id===userId))
        if(!selfM) return
        setNicknameDialogTargetMember(selfM)
        setEditingNicknameUserId(selfM.user_id)
        setNicknameValue(selfM.nickname || '')
        setNicknameDialogOpen(true)
        return
      }
      // 群主：先弹出列表供选择
      setNicknameSelectOpen(true)
    }
    window.addEventListener('open-nickname-select', handler as EventListener)
    return ()=> window.removeEventListener('open-nickname-select', handler as EventListener)
  }, [groupDetail, uid, userId])

  // 已使用 usePmUnread 管理未读与 lastSeen
  const [myAvatar, setMyAvatar] = React.useState<string | null>(null)
  const [myQq, setMyQq] = React.useState<string | null>(null)
  // 群成员头像缓存 uid -> { avatar, qq }
  const [groupAvatars, setGroupAvatars] = React.useState<Record<string, { avatar?: string | null; qq?: string | null }>>({})
  const [quickAddFriendBusy, setQuickAddFriendBusy] = React.useState<Record<number, boolean>>({})
  const groupAvatarsRef = React.useRef(groupAvatars)
  React.useEffect(() => { groupAvatarsRef.current = groupAvatars }, [groupAvatars])
  // 快速重命名弹窗
  const [renameGroupTarget, setRenameGroupTarget] = React.useState<Group | null>(null)
  const [renameGroupValue, setRenameGroupValue] = React.useState("")
  const [showRemarkDialog, setShowRemarkDialog] = React.useState(false)
  const [remarkEditingFriend, setRemarkEditingFriend] = React.useState<Friend | null>(null)
  const [remarkValue, setRemarkValue] = React.useState("")
  const [addFriendMsg, setAddFriendMsg] = React.useState<{ text: string, type: 'success' | 'error' | null }>({ text: '', type: null })
  const [friendRequests, setFriendRequests] = React.useState<{ id: number; from_user_id: number; from_uid: string; from_name: string | null; from_email: string; created_at: string }[]>([])
  const [groupInvites, setGroupInvites] = React.useState<{ id: number; group_id: number; group_name: string; from_user_id: number; from_uid: string; from_name: string | null; from_email: string; created_at: string }[]>([])
  const [showGroupInvites, setShowGroupInvites] = React.useState(false)
  const [showDeleteFriend, setShowDeleteFriend] = React.useState(false)
  const [friendToDelete, setFriendToDelete] = React.useState<Friend | null>(null)
  const [uploading, setUploading] = React.useState(false)
  const [gmUploading, setGmUploading] = React.useState(false)
  const [groupDetailLoadingId, setGroupDetailLoadingId] = React.useState<number | null>(null)
  // 群操作弹窗
  // 保留解散/退出/踢人弹窗状态（若后续仍需要这些操作可继续使用）；如不需要可进一步移除
  const [pendingDissolveGroup, setPendingDissolveGroup] = React.useState<Group | null>(null)
  const [pendingQuitGroup, setPendingQuitGroup] = React.useState<Group | null>(null)
  const [pendingKickMember, setPendingKickMember] = React.useState<{ group: Group; member: GroupMember } | null>(null)
  const [showAddMemberDialog, setShowAddMemberDialog] = React.useState<Group | null>(null)
  const [addMemberInput, setAddMemberInput] = React.useState("")
  const [addSelectedUids, setAddSelectedUids] = React.useState<Set<string>>(new Set())
  const toggleAddSelect = (uidSel: string) => setAddSelectedUids(s => { const n = new Set(s); if (n.has(uidSel)) n.delete(uidSel); else n.add(uidSel); return n })
  const clearAddSelect = () => setAddSelectedUids(new Set())
  const friendByUid = React.useMemo(() => new Map(friends.map(f => [f.uid, f])), [friends])
  // 显示策略：群昵称 > 个人姓名 > 邮箱 > UID > 用户ID
  function memberDisplayName(m: GroupMember): string {
    if (m.nickname) return m.nickname
    if (m.name) return m.name
    if (m.email) return m.email
    if (m.uid) return m.uid
    return '用户' + m.user_id
  }
  // messageId -> progress (0-100). When reaches 100 and patched, entry removed.
  const [uploadProgress, setUploadProgress] = React.useState<Record<number, number>>({})
  const [activeFriendFolder, setActiveFriendFolder] = React.useState<string | undefined>(undefined)
  const pmTextareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const gmTextareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const EMOJIS = React.useMemo(() => ['😀', '😁', '😂', '🤣', '😊', '😍', '😘', '😎', '🤔', '🤨', '😢', '😭', '😡', '👍', '👎', '🙏', '👏', '🔥', '🌟', '❤️', '💔', '✅', '❌', '🎉', '⚡', '🍀', '🍕', '☕', '🌈'], [])
  const isMobile = useIsMobile()

  function insertEmoji(scope: 'pm' | 'gm', emoji: string) {
    if (scope === 'pm') {
      setPmInput(prev => prev + emoji)
      setTimeout(() => {
        if (pmTextareaRef.current) {
          autoResize({ currentTarget: pmTextareaRef.current } as React.ChangeEvent<HTMLTextAreaElement>)
        }
      }, 0)
    } else {
      setGmInput(prev => prev + emoji)
      setTimeout(() => {
        if (gmTextareaRef.current) {
          autoResize({ currentTarget: gmTextareaRef.current } as React.ChangeEvent<HTMLTextAreaElement>)
        }
      }, 0)
    }
  }

  // Drawer 控制
  const mobileChatOpen = isMobile && (!!activeFriend || !!activeGroup)
  const mobileClose = () => { setActiveFriend(null); setActiveGroup(null); setGroupDetail(null) }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>, scope: 'pm' | 'gm') {
    const files = e.target.files; if (!files || !files.length) return
    const file = files[0]
    // reset value so selecting same file again triggers change
    e.target.value = ''
    const form = new FormData()
    form.append('file', file)
    try {
      if (scope === 'pm') setUploading(true); else setGmUploading(true)
      // 1. 先发送占位消息 [uploading:file|原文件名]
      const tempMarker = `[uploading:${file.name}]`
      if (scope === 'pm') {
        if (!activeFriend) return
        const friendUidSnap = activeFriend.uid
        const sendRes = await api(`/chat/private/${friendUidSnap}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: tempMarker }) })
        const sendJson = await sendRes.json().catch(() => null)
        if (sendRes.ok && sendJson?.message) {
          setPmMessages(list => [...list, sendJson.message])
          // 先把预览设为上传中
          setLastMessages(prev => ({ ...prev, [friendUidSnap]: tempMarker }))
          // 异步上传（XHR 监听进度）
          const mid = sendJson.message.id as number
          const xhr = new XMLHttpRequest()
          xhr.open('POST', '/api/chat/upload')
          if (activeFriendFolder) xhr.setRequestHeader('x-friend-folder', activeFriendFolder)
          xhr.upload.onprogress = (pe) => {
            if (pe.lengthComputable) {
              const percent = Math.min(100, Math.round(pe.loaded / pe.total * 100))
              setUploadProgress(p => ({ ...p, [mid]: percent }))
            }
          }
          xhr.onreadystatechange = async () => {
            if (xhr.readyState === 4) {
              if (xhr.status >= 200 && xhr.status < 300) {
                try {
                  const upJson = JSON.parse(xhr.responseText)
                  if (upJson?.ok) {
                    const finalContent = `[file:${upJson.key}|${upJson.name}|${upJson.size}|${upJson.mime}]`
                    await api(`/chat/private/${friendUidSnap}/messages/${mid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: finalContent }) })
                    setPmMessages(list => list.map(m => m.id === mid ? { ...m, content: finalContent } : m))
                    setLastMessages(prev => ({ ...prev, [friendUidSnap]: finalContent }))
                  } else {
                    // 标记失败
                    setPmMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
                  }
                } catch {
                  setPmMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
                }
              } else {
                setPmMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
              }
              // 完成或失败清理进度
              setUploadProgress(p => { const cp = { ...p }; delete cp[mid]; return cp })
            }
          }
          const fd = new FormData(); fd.append('file', file)
          xhr.send(fd)
        }
      } else {
        if (!activeGroup) return
        const groupIdSnap = activeGroup.id
        const sendRes = await api(`/chat/groups/${activeGroup.id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: tempMarker }) })
        const sendJson = await sendRes.json().catch(() => null)
        if (sendRes.ok && sendJson?.message) {
          setGroupMessages(list => [...list, sendJson.message])
          const mid = sendJson.message.id as number
          const xhr = new XMLHttpRequest()
          xhr.open('POST', '/api/chat/upload')
          if (activeFriendFolder) xhr.setRequestHeader('x-friend-folder', activeFriendFolder)
          xhr.upload.onprogress = (pe) => {
            if (pe.lengthComputable) {
              const percent = Math.min(100, Math.round(pe.loaded / pe.total * 100))
              setUploadProgress(p => ({ ...p, [mid]: percent }))
            }
          }
          xhr.onreadystatechange = async () => {
            if (xhr.readyState === 4) {
              if (xhr.status >= 200 && xhr.status < 300) {
                try {
                  const upJson = JSON.parse(xhr.responseText)
                  if (upJson?.ok) {
                    const finalContent = `[file:${upJson.key}|${upJson.name}|${upJson.size}|${upJson.mime}]`
                    await api(`/chat/groups/${groupIdSnap}/messages/${mid}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: finalContent }) })
                    setGroupMessages(list => list.map(m => m.id === mid ? { ...m, content: finalContent } : m))
                  } else {
                    setGroupMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
                  }
                } catch {
                  setGroupMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
                }
              } else {
                setGroupMessages(list => list.map(m => m.id === mid ? { ...m, content: '[上传失败]' } : m))
              }
              setUploadProgress(p => { const cp = { ...p }; delete cp[mid]; return cp })
            }
          }
          const fd = new FormData(); fd.append('file', file)
          xhr.send(fd)
        }
      }
    } finally {
      if (scope === 'pm') setUploading(false); else setGmUploading(false)
    }
  }
  function triggerFile(scope: 'pm' | 'gm') {
    const inputId = scope === 'pm' ? 'pm-file-input' : 'gm-file-input'
    const el = document.getElementById(inputId) as HTMLInputElement | null
    el?.click()
  }

  function formatPreview(msg?: string) {
    if (!msg) return '暂无消息'
    const clean = msg.replace(/\s+/g, ' ').trim()
    if (clean.startsWith('[file:')) return '文件'
    if (clean.startsWith('[uploading:')) return '文件(上传中)'
    return clean.length > PREVIEW_MAX ? clean.slice(0, PREVIEW_MAX) + '…' : clean
  }

  function translateBackendMessage(msg?: string, status?: number) {
    if (!msg) return status ? `操作失败（状态码 ${status}）` : '操作失败'
    const m = msg.toLowerCase()
    if (m.includes('user not found')) return '用户不存在'
    if (m.includes('already friends')) return '已是好友'
    if (m.includes('already pending')) return '已发送申请，等待对方同意'
    if (m.includes('cannot add self')) return '不能添加自己'
    if (m.includes('uid or email required')) return '需要提供 UID 或邮箱'
    if (m.includes('invalid uid')) return '无效的 UID'
    if (m.includes('empty content')) return '内容不能为空'
    if (m.includes('not friends')) return '非好友关系'
    return msg // 默认返回原文（可能后端已是中文）
  }

  // ==== 数据加载函数 useCallback 化，保证依赖明确 ====
  // === 轻量请求埋点 + 统一 header 包装 ===
  // 将最近的请求记录在 window.__chatRequestLog（最多 500 条），方便在控制台分析请求频率
  const api = React.useCallback(async (path: string, init?: RequestInit & { __kind?: string }) => {
    if (!uid) throw new Error('no uid')
    const started = (typeof performance !== 'undefined' ? performance.now() : Date.now())
    const headers: Record<string, string> = { 'X-User-UID': uid as string }
    if (init?.headers) Object.assign(headers, init.headers as Record<string, string>)
    const url = `${API_BASE}${path}`
    try {
      const resp = await fetch(url, { ...init, headers })
      return resp
    } finally {
      try {
        const ended = (typeof performance !== 'undefined' ? performance.now() : Date.now())
  window.__chatRequestLog = window.__chatRequestLog || []
  window.__chatRequestLog.push({ t: Date.now(), dur: +(ended - started).toFixed(1), path, url, kind: init?.__kind || 'api' })
  if (window.__chatRequestLog.length > 500) window.__chatRequestLog.splice(0, window.__chatRequestLog.length - 500)
      } catch { /* ignore */ }
    }
  }, [uid])
  // 暴露一个全局快速统计函数 (window.chatReqStats())
  React.useEffect(() => {
    try {
      if (!window.chatReqStats) {
        window.chatReqStats = function (lastMs = 60000) {
          const log = window.__chatRequestLog || []
          const since = Date.now() - lastMs
            , recent = log.filter(r => r.t >= since)
          const byKind: Record<string, number> = {}
          for (const r of recent) { byKind[r.kind] = (byKind[r.kind] || 0) + 1 }
          return { windowMs: lastMs, total: recent.length, byKind }
        }
      }
    } catch { }
  }, [])

  // === 私聊 / 群聊消息加载的 AbortController，用于快速切换时取消旧请求 ===
  const pmFetchAbortRef = React.useRef<AbortController | null>(null)
  const groupFetchAbortRef = React.useRef<AbortController | null>(null)

  const loadLastMessageForFriend = React.useCallback(async (f: Friend) => {
    try {
      const r = await api(`/chat/private/${encodeURIComponent(f.uid)}/messages?limit=10`)
      if (r.ok) {
        const d = await r.json().catch(() => null)
        const msgs: PrivateMessage[] = d?.messages || []
        const lastIncoming = [...msgs].filter(m => {
          const senderIsMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId)
          return !senderIsMe
        }).pop()
        if (lastIncoming?.content) setLastMessages(m => ({ ...m, [f.uid]: lastIncoming.content }))
        applyMessages(f.uid, uid, userId, msgs)
      }
    } catch { }
  }, [api, uid, userId, applyMessages])

  // 记录是否已经提示过网络错误，避免重复刷屏
  const networkErrorNotifiedRef = React.useRef(false)
  function notifyNetworkErrorOnce() {
    if (networkErrorNotifiedRef.current) return
    networkErrorNotifiedRef.current = true
    try { toast.error('后端暂时不可访问，请确认 Flask 服务已启动 (默认: http://127.0.0.1:5000)') } catch { }
  }

  const loadFriends = React.useCallback(async () => {
    if (!uid) return
    try {
      const r = await api('/chat/friends')
      if (r.ok) {
        const d = await r.json().catch(() => ({ friends: [] }))
        const list: Friend[] = d.friends || []
        setFriends(list)
        for (const f of list) void loadLastMessageForFriend(f)
      } else {
        // 非 2xx 不抛出，只记录
        console.warn('loadFriends non-ok status', r.status)
      }
    } catch (e) {
      console.error('loadFriends network error', e)
      notifyNetworkErrorOnce()
    }
  }, [api, uid, loadLastMessageForFriend])
  const loadFriendRequests = React.useCallback(async () => {
    if (!uid) return
    try {
      const r = await api('/chat/friend_requests')
      if (r.ok) { const d = await r.json().catch(() => null); setFriendRequests(d?.requests || []) }
    } catch (e) { console.error('loadFriendRequests network error', e); notifyNetworkErrorOnce() }
  }, [api, uid])
  const loadGroupInvites = React.useCallback(async () => {
    if (!uid) return
    try {
      const r = await api('/chat/group_invites')
      if (r.ok) { const d = await r.json().catch(() => null); setGroupInvites(d?.invites || []) }
    } catch (e) { console.error('loadGroupInvites network error', e); notifyNetworkErrorOnce() }
  }, [api, uid])
  const loadGroups = React.useCallback(async () => {
    if (!uid) return
    try {
      const r = await api('/chat/groups')
      if (r.ok) { const d = await r.json(); setGroups(d.groups || []) }
    } catch (e) { console.error('loadGroups network error', e); notifyNetworkErrorOnce() }
  }, [api, uid])
  const loadPrivateMessages = React.useCallback(async (f: Friend) => {
    setActiveFriendFolder(f.folder_key || undefined)
    // 取消之前的进行中请求
    pmFetchAbortRef.current?.abort()
    const ac = new AbortController(); pmFetchAbortRef.current = ac
    try {
      const r = await api(`/chat/private/${encodeURIComponent(f.uid)}/messages?limit=50`, { signal: ac.signal, __kind: 'pm:messages' })
      if (r.ok) {
        const d = await r.json();
        const msgs: PrivateMessage[] = d.messages || []
        setPmMessages(msgs)
        const lastIncoming = [...msgs].filter(m => {
          const senderIsMe = (m.sender_uid && m.sender_uid === uid) || (userId !== null && Number(m.sender_id) === userId)
          return !senderIsMe
        }).pop()
        setLastMessages(prev => ({ ...prev, [f.uid]: lastIncoming?.content || '' }))
        const maxId = msgs.reduce((m, cur) => cur.id > m ? cur.id : m, 0)
        markFriendRead(f.uid, maxId)
      }
    } catch (e: unknown) {
      if (e instanceof DOMException && e.name === 'AbortError') { /* 切换过快被取消，忽略 */ }
      else { console.error('loadPrivateMessages network error', e); notifyNetworkErrorOnce() }
    }
  }, [api, uid, userId, markFriendRead])
  const loadGroupMessages = React.useCallback(async (g: Group) => {
    groupFetchAbortRef.current?.abort()
    const ac = new AbortController(); groupFetchAbortRef.current = ac
    try {
      const r = await api(`/chat/groups/${g.id}/messages?limit=50`, { signal: ac.signal, __kind: 'group:messages' })
      if (r.ok) { const d = await r.json(); setGroupMessages(d.messages || []) }
  } catch (e: unknown) { if (e instanceof DOMException && e.name === 'AbortError') { /* ignore */ } else { console.error('loadGroupMessages network error', e); notifyNetworkErrorOnce() } }
  }, [api])

  // 初次加载改为通过 WebSocket 请求列表
  React.useEffect(() => {
    if (!uid) return
    // 等 wsReady 时由 wsReady effect 获取
  }, [uid])

  // WebSocket 实时推送 (作为轮询补充)
  const wsRef = React.useRef<ChatWsClient | null>(null)
  const [wsReady, setWsReady] = React.useState(false)
  // 缓存: groupId -> { uid -> 显示名 }，用于 lastGroupMsgMap 预览时无需等到打开群才显示发送者
  const groupMemberNameCacheRef = React.useRef<Record<number, Record<string,string>>>({})
  // client_id -> 临时负 id 映射，用于服务器回推后替换
  const tempClientMsgRef = React.useRef<Record<string, number>>({})
  React.useEffect(() => {
    if (!uid) return
    // 仅在 uid 变化时建立一次连接，避免切换好友/群引发多次重连
    try {
      wsRef.current?.close()
      const c = new ChatWsClient({
        uid,
        backendOrigin: BACKEND_ORIGIN,
        onPmMessage: (msg) => {
          const friendUid = msg.sender_uid === uid ? msg.receiver_uid : msg.sender_uid
          const curActive = activeFriendRef.current
          if (friendUid && curActive && curActive.uid === friendUid) {
            setPmMessages(list => {
              if (list.some(m => m.id === msg.id)) return list
              if(msg.client_id && tempClientMsgRef.current[msg.client_id]){
                const tempId = tempClientMsgRef.current[msg.client_id]
                const idx = list.findIndex(m => m.id === tempId)
                if(idx !== -1){ const cp = list.slice(); cp[idx] = msg; delete tempClientMsgRef.current[msg.client_id]; return cp }
              }
              // 查找是否存在一条临时消息（负 id）且内容相同，若有则替换为真实消息
              const idx = list.findIndex(m => m.id < 0 && m.content === msg.content && m.sender_uid === uid)
              if (idx !== -1) {
                const cp = list.slice(); cp[idx] = msg; return cp
              }
              return [...list, msg]
            })
            setLastMessages(prev => ({ ...prev, [friendUid]: msg.content }))
          } else if (friendUid) {
            const ev = new CustomEvent('pm-new-in-active', { detail: { id: msg.id, from: friendUid, content: msg.content } })
            window.dispatchEvent(ev)
            setLastMessages(prev => ({ ...prev, [friendUid]: msg.content }))
          }
        },
        onGroupMessage: (msg) => {
          const curGroup = activeGroupRef.current
          if (curGroup && msg.group_id === curGroup.id) {
            setGroupMessages(list => {
              if (list.some(m => m.id === msg.id)) return list
              if(msg.client_id && tempClientMsgRef.current[msg.client_id]){
                const tempId = tempClientMsgRef.current[msg.client_id]
                const idx = list.findIndex(m => m.id === tempId)
                if(idx !== -1){ const cp = list.slice(); cp[idx] = msg; delete tempClientMsgRef.current[msg.client_id]; return cp }
              }
              const idx = list.findIndex(m => m.id < 0 && m.content === msg.content && m.sender_uid === uid)
              if (idx !== -1) { const cp = list.slice(); cp[idx] = msg; return cp }
              return [...list, msg]
            })
          }
          const cache = groupMemberNameCacheRef.current[msg.group_id]
          let senderName: string | undefined
          if(cache && msg.sender_uid){ senderName = cache[msg.sender_uid] }
          setLastGroupMsgMap(m => ({ ...m, [msg.group_id]: { content: msg.content, sender_uid: msg.sender_uid, sender_name: senderName } }))
        },
        onFriendRemoved: ({ friend_uid }) => {
          setFriends(list => list.filter(f => f.uid !== friend_uid))
          setPmMessages(list => list.filter(m => m.sender_uid !== friend_uid && m.receiver_uid !== friend_uid))
          setLastMessages(prev => { const cp = { ...prev }; delete cp[friend_uid]; return cp })
          if(activeFriendRef.current && activeFriendRef.current.uid === friend_uid){ setActiveFriend(null) }
        },
        onReady: () => { setWsReady(true) },
  onClose: () => { setWsReady(false) },
  logger: () => { /* 静默，可根据需要输出 */ }
      })
      c.connect()
      wsRef.current = c
    } catch { }
    return () => { wsRef.current?.close(); wsRef.current = null }
  }, [uid])

  // 简单的 WS 请求/响应调用封装 (id 递增)
  const wsReqIdRef = React.useRef(1)
  const pendingWsReqRef = React.useRef<Record<number, {resolve:(v: WsResult)=>void; reject:(e: unknown)=>void; timeout: ReturnType<typeof setTimeout>}>>({})
  React.useEffect(()=>{
    const ws = (wsRef.current as unknown as { ws?: WebSocket })?.ws
    if(!ws) return
    const handler = (ev: MessageEvent)=>{
      try{ const data = JSON.parse(ev.data) as { type?: string; id?: number; ok?: boolean; error?: string } & WsResult; if(data.type==='result' && typeof data.id==='number') { const p = pendingWsReqRef.current[data.id]; if(p){ clearTimeout(p.timeout); if(data.ok){ p.resolve(data) } else { p.reject(data.error || 'error') } delete pendingWsReqRef.current[data.id] } } }catch{/* ignore parse errors */}
    }
    ws.addEventListener('message', handler)
    return ()=> ws.removeEventListener('message', handler)
  }, [wsReady])
  const wsCall = React.useCallback(<T extends WsResult = WsResult>(payload: Record<string, unknown>, timeoutMs=8000)=>{
    return new Promise<T>((resolve,reject)=>{
      const raw = (wsRef.current as unknown as { ws?: WebSocket })?.ws
      if(!raw || raw.readyState!==1){ reject(new Error('ws not ready')); return }
      const id = wsReqIdRef.current++
      ;(payload as Record<string, unknown>).id = id
      try { raw.send(JSON.stringify(payload)) } catch { reject(new Error('send failed')); return }
      const timeout = setTimeout(()=>{ const p = pendingWsReqRef.current[id]; if(p){ delete pendingWsReqRef.current[id]; reject(new Error('timeout')) } }, timeoutMs)
      pendingWsReqRef.current[id] = { resolve: resolve as (v: WsResult)=>void, reject, timeout }
    })
  }, [])

  // wsReady 后请求好友和群列表
  React.useEffect(()=>{ if(!wsReady) return; (async()=>{ try { const fr = await wsCall<{ ok:boolean; friends: Friend[] }>({ action:'friend_list' }); if(fr.friends) setFriends(fr.friends) } catch{} try { const gr = await wsCall<{ ok:boolean; groups: Group[] }>({ action:'group_list' }); if(gr.groups) setGroups(gr.groups) } catch{} try { await Promise.all([loadFriendRequests(), loadGroupInvites()]) } catch{} })() }, [wsReady, loadFriendRequests, loadGroupInvites, wsCall])

  // === 首次通过 WS 加载完好友列表后，后台并发（限流）获取每个好友最近 30 条以便：
  // 1. 计算未读数量 (applyMessages)
  // 2. 生成预览 lastMessages
  // 避免一次性大量请求，采用 4 并发 + 去重（只做一次，新增好友再补）
  const hydratedFriendsRef = React.useRef<Set<string>>(new Set())
  React.useEffect(() => {
    if(!wsReady || friends.length===0) return
    let cancelled = false
    const queue = friends.filter(f => !hydratedFriendsRef.current.has(f.uid))
    if(queue.length===0) return
    const CONCURRENCY = 4
    let index = 0
    async function worker(){
      while(index < queue.length && !cancelled){
        const cur = queue[index++]
        try {
          const res = await wsCall<{ ok:boolean; messages: PrivateMessage[] }>({ action:'pm_history', peer: cur.uid, limit:30 }).catch(()=>null)
          const msgs: PrivateMessage[] = res?.messages || []
          if(msgs.length){
            const lastIncoming = [...msgs].filter(m=> m.sender_uid !== uid).pop()
            if(lastIncoming?.content){ setLastMessages(m => ({ ...m, [cur.uid]: lastIncoming.content })) }
            applyMessages(cur.uid, uid, userId, msgs)
          }
        } catch { /* ignore */ }
        finally { hydratedFriendsRef.current.add(cur.uid) }
      }
    }
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
    ;(async()=>{ await Promise.all(workers) })()
    return () => { cancelled = true }
  }, [wsReady, friends, uid, userId, applyMessages, wsCall])

  // === 群聊最近消息预览后台填充：取每个群最近 1 条消息，填入 lastGroupMsgMap ===
  const hydratedGroupsRef = React.useRef<Set<number>>(new Set())
  React.useEffect(() => {
    if(!wsReady || groups.length===0) return
    let cancelled = false
    const queue = groups.filter(g => !hydratedGroupsRef.current.has(g.id))
    if(queue.length===0) return
    const CONCURRENCY = 4
    let index = 0
    async function worker(){
      while(index < queue.length && !cancelled){
        const cur = queue[index++]
        try {
          const res = await wsCall<{ ok:boolean; messages: GroupMessage[] }>({ action:'gm_history', group_id: cur.id, limit:1 }).catch(()=>null)
          const msgs: GroupMessage[] = res?.messages || []
          if(msgs.length){
            const last = msgs[msgs.length-1]
            let senderName: string | undefined
            const cache = groupMemberNameCacheRef.current[cur.id]
            if(cache && last.sender_uid){ senderName = cache[last.sender_uid] }
            setLastGroupMsgMap(m => ({ ...m, [cur.id]: { content: last.content, sender_uid: last.sender_uid, sender_name: senderName } }))
          }
          // 若没有缓存成员映射，后台再取一次 group_detail（只拉一次），填充缓存并回填 lastGroupMsgMap 中已有的 sender_uid
          if(!groupMemberNameCacheRef.current[cur.id]){
            const detail = await wsCall<{ ok:boolean; group?: { members: GroupMember[] } }>({ action:'group_detail', group_id: cur.id }).catch(()=>null)
            if(detail?.group?.members){
              const map: Record<string,string> = {}
              for(const m of detail.group.members){ if(m.uid) map[m.uid] = m.nickname || m.name || m.email || m.uid }
              groupMemberNameCacheRef.current[cur.id] = map
              setLastGroupMsgMap(m => {
                const existing = m[cur.id]
                if(existing && existing.sender_uid && !existing.sender_name){
                  const nn = map[existing.sender_uid]
                  if(nn){ return { ...m, [cur.id]: { ...existing, sender_name: nn } } }
                }
                return m
              })
            }
          }
        } catch { }
        finally { hydratedGroupsRef.current.add(cur.id) }
      }
    }
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
    ;(async()=>{ await Promise.all(workers) })()
    return () => { cancelled = true }
  }, [wsReady, groups, wsCall])

  // Load self profile avatar/qq (for showing own avatar in messages)
  React.useEffect(() => {
    if (!uid || !session?.user?.email) return
      ; (async () => {
        try {
          const qs = `uid=${encodeURIComponent(uid)}`
          const r = await fetch(`${API_BASE}/profile?${qs}`)
          const d = await r.json().catch(() => null)
          if (d?.ok) {
            setMyAvatar(d.user?.avatar || null)
            setMyQq(d.user?.qq || null)
          }
        } catch { }
      })()
  }, [uid, session?.user?.email])

  // Poll messages every 5s when a conversation is open
  // 已移除轮询 interval
  // 避免因 activeFriend 对象引用变化 + pollTick 同时变化导致重复请求
  // 已移除轮询逻辑，lastPmFetchSigRef 不再需要
  // activeFriend 切换时通过 WS 拉取历史
  React.useEffect(()=>{ if(!activeFriend || !wsReady) return; (async()=>{ try { const res = await wsCall<{ ok:boolean; messages: PrivateMessage[] }>({ action:'pm_history', peer: activeFriend.uid, limit:50 }); setPmMessages(res.messages||[]); const lastIncoming = [...(res.messages||[])].filter((m:PrivateMessage)=> m.sender_uid!==uid).pop(); if(lastIncoming?.content) setLastMessages(m=>({...m,[activeFriend.uid]:lastIncoming.content})) } catch { /* fallback 使用 REST */ void loadPrivateMessages(activeFriend) } })() }, [activeFriend, activeFriend?.uid, wsReady, loadPrivateMessages, uid, wsCall])
  // 全局监听新消息事件（在当前未打开该好友会话时提示）
  React.useEffect(() => {
    function handler(e: Event) {
      const ce = e as CustomEvent<{ id: number; from: string; content: string }>
      const fromUid = ce.detail?.from; if (!fromUid) return
      if (!activeFriend || activeFriend.uid !== fromUid) {
        const sender = friends.find(x => x.uid === fromUid)
        const who = sender ? (sender.remark || sender.name || sender.email) : fromUid
        toast(`来自 ${who} 的新私聊消息`, {
          description: '点击查看',
          action: { label: '查看', onClick: () => { const f = friends.find(x => x.uid === fromUid); if (f) { setActiveFriend(f); void loadPrivateMessages(f) } } },
          duration: 6000
        })
      }
    }
    window.addEventListener('pm-new-in-active', handler as EventListener)
    return () => window.removeEventListener('pm-new-in-active', handler as EventListener)
  }, [activeFriend, friends, loadPrivateMessages])
  React.useEffect(()=>{ if(!activeGroup || !wsReady) return; (async()=>{ try { const res = await wsCall<{ ok:boolean; messages: GroupMessage[] }>({ action:'gm_history', group_id: activeGroup.id, limit:50 }); setGroupMessages(res.messages||[]) } catch { void loadGroupMessages(activeGroup) } })() }, [activeGroup, activeGroup?.id, wsReady, loadGroupMessages, wsCall])
  // 已移除基于 pollTick 的好友 / 邀请刷新，后续可通过 WS 推送事件实现

  // 计算当前群头像显示 URL（签名或直接 URL）
  React.useEffect(() => {
    if (!groupDetail) { setGroupAvatarUrl(null); return }
    const key = groupDetail.avatar
    if (!key) { setGroupAvatarUrl(null); return }
    // 使用统一解析：本地模式直接 view，OSS 由后端签名接口返回 URL
    (async () => {
      if (/^https?:\/\//i.test(key)) { setGroupAvatarUrl(key); return }
      try {
        const r = await fetch('/api/chat/file/sign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) })
        const d = await r.json().catch(() => null)
        if (d?.ok && d.url) { setGroupAvatarUrl(d.url); return }
      } catch {}
      // 兜底：假设本地模式
      setGroupAvatarUrl(`/dashboard/files/api/view?key=${encodeURIComponent(key)}`)
    })()
  }, [groupDetail, groupDetail?.avatar, groupDetail?.id])

  // groupDetail 变化时同步输入框值
  React.useEffect(()=> {
    setGroupAvatarInput(groupDetail?.avatar || '')
  }, [groupDetail?.avatar, groupDetail?.id])

  // （已用 useCallback 替换旧版加载函数）
  async function loadGroupDetail(g: Group) {
    const r = await api(`/chat/groups/${g.id}`)
    if (r.ok) { const d = await r.json(); setGroupDetail(d.group || null) }
  }
  async function ensureGroupDetail(g: Group, opts?: { force?: boolean }) {
    if (!opts?.force && groupDetail?.id === g.id) return
    setGroupDetailLoadingId(g.id)
    try { await loadGroupDetail(g) } finally { setGroupDetailLoadingId(prev => prev === g.id ? null : prev) }
  }
  // 批量群头像 URL 预取已不再需要（统一按需解析）
  // 已去除群设置界面后仍保留解散逻辑
  async function performDissolve(g: Group) {
    const r = await api(`/chat/groups/${g.id}`, { method: 'DELETE' })
    if (r.ok) { setGroups(list => list.filter(x => x.id !== g.id)); if (activeGroup?.id === g.id) { setActiveGroup(null); setGroupDetail(null); setGroupMessages([]) }; toast.success('群已解散') }
    else { const d = await r.json().catch(() => null); toast.error(d?.message || '解散失败') }
    setPendingDissolveGroup(null)
  }
  async function performQuit(g: Group) {
    if (!groupDetail || groupDetail.id !== g.id) {
      await ensureGroupDetail(g)
    }
    if (!groupDetail || groupDetail.id !== g.id) { toast.error('未能加载群详情'); setPendingQuitGroup(null); return }
    const selfMember = groupDetail.members.find(m => (userId !== null && m.user_id === userId) || (uid && m.uid === uid))
    if (!selfMember || !selfMember.uid) { toast.error('无法确定本人成员 UID'); setPendingQuitGroup(null); return }
    const r = await api(`/chat/groups/${g.id}/members/${encodeURIComponent(selfMember.uid)}`, { method: 'DELETE' })
    if (r.ok) { setGroups(list => list.filter(x => x.id !== g.id)); if (activeGroup?.id === g.id) { setActiveGroup(null); setGroupDetail(null); setGroupMessages([]) }; toast.success('已退出群聊') }
    else { const d = await r.json().catch(() => null); toast.error(d?.message || '退出失败') }
    setPendingQuitGroup(null)
  }
  async function performKick(member: GroupMember) {
    if (!groupDetail || groupDetail.id !== (pendingKickMember?.group.id)) {
      if (pendingKickMember?.group) await ensureGroupDetail(pendingKickMember.group)
    }
    if (!groupDetail || !member.uid) { toast.error('缺少成员UID'); setPendingKickMember(null); return }
    const r = await api(`/chat/groups/${groupDetail.id}/members/${encodeURIComponent(member.uid)}`, { method: 'DELETE' })
    if (r.ok) { setGroupDetail(g => g ? { ...g, members: g.members.filter(m => m.user_id !== member.user_id) } : g); toast.success('已移出') }
    else { const d = await r.json().catch(() => null); toast.error(d?.message || '操作失败') }
    setPendingKickMember(null)
  }

  // 加载群成员头像（仅当进入该群或右键加载详情后）
  React.useEffect(() => {
    if (!groupDetail) return
    (async () => {
      for (const m of groupDetail.members) {
        const u = m.uid; if (!u) continue
        // 已有或在好友列表里已有头像则缓存
        if (groupAvatarsRef.current[u]) continue
        const friend = friends.find(f => f.uid === u)
        if (friend?.avatar || friend?.qq) {
          setGroupAvatars(prev => ({ ...prev, [u]: { avatar: friend.avatar, qq: friend.qq || undefined } }))
          continue
        }
        try {
          const pr = await fetch(`${API_BASE}/profile?uid=${encodeURIComponent(u)}`)
          const pj = await pr.json().catch(() => null)
          if (pj?.ok) {
            setGroupAvatars(prev => ({ ...prev, [u]: { avatar: pj.user?.avatar, qq: pj.user?.qq } }))
          }
        } catch { }
      }
    })()
  }, [groupDetail, friends])
  async function addMember(g: Group) {
    const v = addMemberInput.trim(); if (!v) return
    const r = await api(`/chat/groups/${g.id}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: v }) })
    if (r.ok) { const dj = await r.json().catch(() => null); if (dj?.pending) { toast.success('邀请已发送，等待对方同意'); } else { toast.success('已处理'); } setAddMemberInput(''); setShowAddMemberDialog(null) }
    else { const d = await r.json().catch(() => null); toast.error(d?.message || '邀请失败') }
  }
  async function addSelectedMembers(g: Group) {
    if (addSelectedUids.size === 0) return
    setBusyAction(true)
    try {
      let ok = 0, exist = 0
      for (const u of addSelectedUids) {
        const rr = await api(`/chat/groups/${g.id}/members`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: u }) })
        if (rr.ok) ok++; else { const dj = await rr.json().catch(() => null); if (dj?.message === 'already invited' || dj?.message === 'already member') exist++; }
      }
      toast.success(`已发送 ${ok} 份邀请${exist ? `，${exist} 已存在` : ''}`)
      clearAddSelect(); setShowAddMemberDialog(null)
    } finally { setBusyAction(false) }
  }
  async function quickRenameGroup() {
    if (!renameGroupTarget) return
    const v = renameGroupValue.trim()
    if (!v || v === renameGroupTarget.name) { setRenameGroupTarget(null); return }
    setBusyAction(true)
    try {
      const r = await api(`/chat/groups/${renameGroupTarget.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v }) })
      if (r.ok) {
        toast.success('已重命名')
        setGroups(gs => gs.map(g => g.id === renameGroupTarget.id ? { ...g, name: v } : g))
        if (activeGroup?.id === renameGroupTarget.id) setActiveGroup(g => g ? { ...g, name: v } : g)
        if (groupDetail?.id === renameGroupTarget.id) setGroupDetail(g => g ? { ...g, name: v } : g)
      } else { const d = await r.json().catch(() => null); toast.error(d?.message || '重命名失败') }
    } finally { setBusyAction(false); setRenameGroupTarget(null); setRenameGroupValue('') }
  }
  async function saveMemberNickname(member: GroupMember, value: string) {
    if (!groupDetail || !member.uid) return
    const body = { nickname: value.trim() }
    const r = await api(`/chat/groups/${groupDetail.id}/members/${encodeURIComponent(member.uid)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (r.ok) { setGroupDetail(g => g ? { ...g, members: g.members.map(m => m.user_id === member.user_id ? { ...m, nickname: body.nickname || undefined } : m) } : g); toast.success('已更新昵称') }
    else { const d = await r.json().catch(() => null); toast.error(d?.message || '失败') }
    setEditingNicknameUserId(null); setNicknameValue('')
  }

  async function quickAddFriendByUid(targetUid: string, memberUserId: number) {
    if (!uid || !targetUid || friendByUid.has(targetUid)) return
    setQuickAddFriendBusy(b => ({ ...b, [memberUserId]: true }))
    try {
      const r = await api('/chat/friends', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ uid: targetUid }) })
      const d = await r.json().catch(() => null)
      if (r.ok) {
        if (d?.pending) { toast.success('好友申请已发送') } else { toast.success('已加为好友'); await loadFriends() }
      } else {
        toast.error(translateBackendMessage(d?.message, r.status))
      }
    } finally { setQuickAddFriendBusy(b => { const cp = { ...b }; delete cp[memberUserId]; return cp }) }
  }

  async function sendPm() {
    if (!activeFriend) return
    const content = pmInput.trim(); if (!content) return
    setPmInput("")
    const tempId = Date.now()*-1
  const clientId = 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2)
  tempClientMsgRef.current[clientId] = tempId
  setPmMessages(m => [...m, { id: tempId, content, sender_id: userId || 0, sender_uid: uid, client_id: clientId }])
  try { wsRef.current?.sendPm(activeFriend.uid, content, clientId) } catch { /* ignore */ }
  }
  async function sendGm() {
    if (!activeGroup) return
    const content = gmInput.trim(); if (!content) return
    setGmInput("")
    const tempId = Date.now()*-1
  const clientId = 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2)
  tempClientMsgRef.current[clientId] = tempId
  setGroupMessages(m => [...m, { id: tempId, content, sender_id: userId || 0, sender_uid: uid, client_id: clientId, group_id: activeGroup.id }])
  setLastGroupMsgMap(m => ({ ...m, [activeGroup.id]: { content, sender_uid: uid } }))
  try { wsRef.current?.sendGroup(activeGroup.id, content, clientId) } catch { }
  }

  async function addFriend() {
    const v = addFriendValue.trim(); if (!v) return
    setBusyAction(true)
    try {
      const body = v.includes('@') ? { email: v } : { uid: v }
      const r = await api('/chat/friends', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (r.ok) {
        const d = await r.json().catch(() => null)
        if (d?.pending) {
          setAddFriendMsg({ text: '申请已发送，等待对方同意', type: 'success' })
          await loadFriendRequests()
        } else {
          setAddFriendMsg({ text: '添加成功', type: 'success' })
          await loadFriends()
        }
        setAddFriendValue('')
      } else {
        const d = await r.json().catch(() => null)
        setAddFriendMsg({ text: translateBackendMessage(d?.message, r.status), type: 'error' })
      }
    } finally { setBusyAction(false) }
  }

  // loadLastMessageForFriend 已 useCallback 化
  function requestRemoveFriend(f: Friend) {
    setFriendToDelete(f)
    setShowDeleteFriend(true)
  }
  async function confirmRemoveFriend() {
    if (!friendToDelete) return
    const f = friendToDelete
    const r = await api(`/chat/friends/${encodeURIComponent(f.uid)}`, { method: 'DELETE' })
    if (r.ok) {
      setFriends(list => list.filter(x => x.uid !== f.uid))
      setLastMessages(m => { const cp = { ...m }; delete cp[f.uid]; return cp })
      if (activeFriend?.uid === f.uid) { setActiveFriend(null); setPmMessages([]) }
    }
    setShowDeleteFriend(false)
    setFriendToDelete(null)
  }
  function openRemarkDialog(f: Friend) {
    setRemarkEditingFriend(f)
    setRemarkValue(f.remark || '')
    setShowRemarkDialog(true)
  }
  // 自动滚动到底部
  React.useEffect(() => { pmEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [pmMessages.length, activeFriend])
  React.useEffect(() => { gmEndRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [groupMessages.length, activeGroup])

  function autoResize(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget
    el.style.height = 'auto'
    const max = INPUT_MAX_HEIGHT
    const next = Math.min(el.scrollHeight, max)
    el.style.height = next + 'px'
    if (el.scrollHeight > max) {
      el.style.overflowY = 'auto'
    } else {
      el.style.overflowY = 'hidden'
    }
  }
  async function saveRemark() {
    if (!remarkEditingFriend) return
    const v = remarkValue.trim()
    const r = await api(`/chat/friends/${encodeURIComponent(remarkEditingFriend.uid)}/remark`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ remark: v }) })
    if (r.ok) {
      setFriends(fs => fs.map(f => f.uid === remarkEditingFriend.uid ? { ...f, remark: v || undefined } : f))
      if (activeFriend?.uid === remarkEditingFriend.uid) setActiveFriend(a => a ? { ...a, remark: v || undefined } as Friend : a)
      setShowRemarkDialog(false)
    }
  }
  async function createGroup() {
    const name = (createGroupName.trim() || '新群组').slice(0, 60)
    setBusyAction(true)
    try {
      const r = await api('/chat/groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) })
      if (r.ok) { setCreateGroupName(''); setShowCreateGroup(false); await loadGroups() }
    } finally { setBusyAction(false) }
  }
  async function ensureGroupAvatarCode() {
    if (!groupDetail) return null
    if (groupDetail.code) return groupDetail.code
    try {
      const r = await api(`/chat/groups/${groupDetail.id}/avatar_code`, { method: 'POST' })
      if (r.ok) { const d = await r.json().catch(() => null); if (d?.code) { setGroupDetail(g => g ? { ...g, code: d.code } : g); setGroups(gs => gs.map(x => x.id === groupDetail.id ? { ...x, code: d.code } : x)); return d.code } }
    } catch { }
    return null
  }
  async function uploadGroupAvatar(file: File) {
    if (!groupDetail) return
    setUploadingGroupAvatar(true)
    try {
      if (!file.type.startsWith('image/')) { toast.error('请选择图片文件'); return }
      if (file.size > 2 * 1024 * 1024) { toast.error('图片大小不能超过 2MB'); return }
      // 确保识别码存在（使用 group.code 而不是 id）
      let code = groupDetail.code
      if (!code) {
        code = await ensureGroupAvatarCode() || ''
      }
      if (!code) { toast.error('生成识别码失败'); return }
      const fd = new FormData();
      // 保留原文件名，服务端会统一转换/裁剪并使用 groupId 作为 key
      fd.append('file', file)
      fd.append('group_avatar_for', code)
      const xhr = new XMLHttpRequest()
      xhr.open('POST', '/api/chat/upload')
      xhr.onreadystatechange = async () => {
        if (xhr.readyState === 4) {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              const up = JSON.parse(xhr.responseText); if (up?.ok) {
                const objectKey = up.key // e.g. chat/group_avatars/ABCD1234
                const r = await api(`/chat/groups/${groupDetail.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: objectKey }) })
                if (r.ok) { setGroupDetail(g => g ? { ...g, avatar: objectKey } : g); setGroups(gs => gs.map(x => x.id === groupDetail.id ? { ...x, avatar: objectKey } : x)); toast.success('群头像已更新') }
                setGroupAvatarInput(objectKey)
              }
            } catch { toast.error('解析上传响应失败') }
          } else {
            toast.error('上传失败')
          }
          setUploadingGroupAvatar(false)
        }
      }
      xhr.send(fd)
    } catch { setUploadingGroupAvatar(false) }
  }
  function triggerGroupAvatarSelect() {
    const inputId = 'group-avatar-file-input'
    let el = document.getElementById(inputId) as HTMLInputElement | null
    if (!el) {
      el = document.createElement('input')
      el.type = 'file'
      el.id = inputId
      el.accept = 'image/*'
      el.style.display = 'none'
      el.onchange = (e: Event) => {
        const target = e.target as HTMLInputElement | null
        const f = target?.files?.[0]
        if (f) uploadGroupAvatar(f)
        if (target) target.value = ''
      }
      document.body.appendChild(el)
    }
    el.click()
  }
  async function resetGroupAvatar() {
    if (!groupDetail) return
    try {
      const r = await api(`/chat/groups/${groupDetail.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: '' }) })
      if (r.ok) { setGroupDetail(g => g ? { ...g, avatar: null } : g); setGroups(gs => gs.map(x => x.id === groupDetail.id ? { ...x, avatar: null } : x)); toast.success('已清除群头像') }
      else { const d = await r.json().catch(() => null); toast.error(d?.message || '清除失败') }
    } catch { }
  }

  async function saveGroupAvatarInput() {
    if (!groupDetail) return
    const raw = groupAvatarInput.trim()
    setSavingGroupAvatar(true)
    try {
      const r = await api(`/chat/groups/${groupDetail.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ avatar: raw }) })
      if (r.ok) {
        setGroupDetail(g => g ? { ...g, avatar: raw || null } : g)
        setGroups(gs => gs.map(x => x.id === groupDetail.id ? { ...x, avatar: raw || null } : x))
        toast.success('群头像已保存')
      } else { const d = await r.json().catch(()=>null); toast.error(d?.message || '保存失败') }
    } finally { setSavingGroupAvatar(false) }
  }

  if (!session) return <div className="p-6 text-sm text-muted-foreground">需要登录才能使用聊天功能。</div>

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">聊天</h1>
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setShowAddFriend(true)} className="relative"><UserPlus className="w-4 h-4 mr-1" />加好友{friendRequests.length > 0 && <span className="absolute -top-1 -right-1 inline-flex h-3 w-3 rounded-full bg-red-500" title="新的好友申请" />}</Button>
          <Button size="sm" variant="outline" onClick={() => setShowGroupInvites(true)} className="relative">群邀请{groupInvites.length > 0 && <span className="absolute -top-1 -right-1 inline-flex h-3 w-3 rounded-full bg-red-500" title="新的群邀请" />}</Button>
          <Button size="sm" onClick={() => setShowCreateGroup(true)}><Users className="w-4 h-4 mr-1" />建群</Button>
        </div>
      </div>
      <Tabs value={tab} onValueChange={(v) => setTab(v as 'private' | 'group')} className="w-full">
        <TabsList>
          <TabsTrigger value="private">好友聊天</TabsTrigger>
          <TabsTrigger value="group">群聊</TabsTrigger>
        </TabsList>
        <TabsContent value="private">
          <div className="grid lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-4 h-[520px] flex flex-col">
              <CardHeader className="py-3"><CardTitle className="text-base">好友</CardTitle></CardHeader>
              <CardContent className="flex-1 overflow-hidden p-0">
                <FriendList
                  friends={friends}
                  activeFriend={activeFriend}
                  unreadMap={unreadMap}
                  lastMessages={lastMessages}
                  formatPreview={formatPreview}
                  onSelect={(f) => {
                    // 简单去抖：若 400ms 内重复切换同一个 uid，不再触发新的加载
                    const now = Date.now()
                    const last = window._lastFriendSwitch || 0
                      ; window._lastFriendSwitch = now
                    if (now - last < 400 && activeFriend?.uid === f.uid) { setActiveFriend(f); return }
                    setActiveFriend(f); void loadPrivateMessages(f)
                  }}
                  onRemark={openRemarkDialog}
                  onRemove={requestRemoveFriend}
                />
              </CardContent>
            </Card>
            {!isMobile && (
              <PrivateChatPanel
                activeFriend={activeFriend}
                messages={pmMessages}
                uid={uid}
                userId={userId}
                myAvatar={myAvatar}
                myQq={myQq}
                resolveFriendAvatar={(f) => f?.avatar || (f?.qq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(f.qq)}&s=100` : undefined)}
                uploadProgress={uploadProgress}
                lastSeenPmIdRef={lastSeenPmIdRef}
                notifiedRef={notifiedRef}
                markFriendRead={markFriendRead}
                onRevoke={async (m) => { if (!activeFriend) return; try { if (m.content.startsWith('[file:')) { const inner = m.content.slice(6, -1); const parts = inner.split('|'); const key = parts[0]; await deleteFileByKey(key) } await api(`/chat/private/${activeFriend.uid}/messages/${m.id}`, { method: 'DELETE' }); setPmMessages(list => list.filter(x => x.id !== m.id)) } catch { } }}
                pmInput={pmInput}
                setPmInput={setPmInput}
                onSend={() => void sendPm()}
                onFileSelect={(e) => handleFileSelect(e, 'pm')}
                onTriggerFile={() => triggerFile('pm')}
                onInsertEmoji={(emo) => insertEmoji('pm', emo)}
                uploading={uploading}
                pmTextareaRef={pmTextareaRef as React.RefObject<HTMLTextAreaElement>}
                pmEndRef={pmEndRef as React.RefObject<HTMLDivElement>}
                autoResize={autoResize}
                EMOJIS={EMOJIS}
              />
            )}
          </div>
        </TabsContent>
        <TabsContent value="group">
          <div className="grid lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-4 h-[520px] flex flex-col">
              <CardHeader className="py-3"><CardTitle className="text-base">群组</CardTitle></CardHeader>
              <CardContent className="flex-1 overflow-hidden p-0">
                <GroupList
                  groups={groups}
                  activeGroup={activeGroup}
                  uid={uid}
                  userId={userId}
                  groupDetail={groupDetail}
                  groupDetailLoadingId={groupDetailLoadingId}
                  ensureGroupDetail={ensureGroupDetail}
                  setActiveGroup={setActiveGroup}
                  loadGroupMessages={(g) => void loadGroupMessages(g)}
                  setShowGroupInfo={setShowGroupInfo}
                  setShowAddMemberDialog={setShowAddMemberDialog}
                  setAddMemberInput={setAddMemberInput}
                  setPendingKickMember={setPendingKickMember}
                  setPendingDissolveGroup={setPendingDissolveGroup}
                  setPendingQuitGroup={setPendingQuitGroup}
                  memberDisplayName={memberDisplayName}
                  onRequestRename={(g)=> { setRenameGroupTarget(g); setRenameGroupValue(g.name) }}
                  onRequestAvatar={(g)=> { setGroupAvatarDialogTarget(g); setShowGroupAvatarDialog(true); void ensureGroupDetail(g) }}
                  lastGroupMsgMap={lastGroupMsgMap}
                />
              </CardContent>
            </Card>
            {!isMobile && (
              <GroupChatPanel
                activeGroup={activeGroup}
                groupDetail={groupDetail}
                messages={groupMessages}
                uid={uid}
                userId={userId}
                myAvatar={myAvatar}
                myQq={myQq}
                groupAvatars={groupAvatars}
                memberDisplayName={memberDisplayName}
                uploadProgress={uploadProgress}
                onRevoke={async (m) => { if (!activeGroup) return; try { if (m.content.startsWith('[file:')) { const inner = m.content.slice(6, -1); const parts = inner.split('|'); const key = parts[0]; await deleteFileByKey(key) } await api(`/chat/groups/${activeGroup.id}/messages/${m.id}`, { method: 'DELETE' }); setGroupMessages(list => list.filter(x => x.id !== m.id)) } catch { } }}
                gmInput={gmInput}
                setGmInput={setGmInput}
                onSend={() => void sendGm()}
                onFileSelect={(e) => handleFileSelect(e, 'gm')}
                onTriggerFile={() => triggerFile('gm')}
                onInsertEmoji={(emo) => insertEmoji('gm', emo)}
                uploading={gmUploading}
                gmTextareaRef={gmTextareaRef as React.RefObject<HTMLTextAreaElement>}
                gmEndRef={gmEndRef as React.RefObject<HTMLDivElement>}
                autoResize={autoResize}
                EMOJIS={EMOJIS}
              />
            )}
          </div>
        </TabsContent>
      </Tabs>
      <Sheet open={mobileChatOpen} onOpenChange={(o)=> { if(!o) mobileClose() }}>
        <SheetContent
          side="right"
          className="!w-full !max-w-none p-0 flex flex-col border-0 shadow-none rounded-none data-[state=open]:animate-in data-[state=closed]:animate-out"
        >
          <SheetHeader className="flex-row items-center gap-2 border-b p-2">
            <SheetClose asChild>
              <Button size="sm" variant="ghost" onClick={mobileClose}>返回</Button>
            </SheetClose>
            <SheetTitle className="truncate text-sm">
              {activeFriend && !activeGroup ? (activeFriend.remark || activeFriend.name || activeFriend.email || activeFriend.uid || '好友') : (activeGroup ? activeGroup.name : '会话')}
            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-hidden flex flex-col px-2 pb-2">
            {activeFriend && !activeGroup && (
              <PrivateChatPanel
                activeFriend={activeFriend}
                messages={pmMessages}
                uid={uid}
                userId={userId}
                myAvatar={myAvatar}
                myQq={myQq}
                resolveFriendAvatar={(f) => f?.avatar || (f?.qq ? `https://q1.qlogo.cn/g?b=qq&nk=${encodeURIComponent(f.qq)}&s=100` : undefined)}
                uploadProgress={uploadProgress}
                lastSeenPmIdRef={lastSeenPmIdRef}
                notifiedRef={notifiedRef}
                markFriendRead={markFriendRead}
                onRevoke={async (m) => { try { if (m.content.startsWith('[file:')) { const inner = m.content.slice(6, -1); const parts = inner.split('|'); const key = parts[0]; await deleteFileByKey(key) } await api(`/chat/private/${activeFriend.uid}/messages/${m.id}`, { method: 'DELETE' }); setPmMessages(list => list.filter(x => x.id !== m.id)) } catch { } }}
                pmInput={pmInput}
                setPmInput={setPmInput}
                onSend={() => void sendPm()}
                onFileSelect={(e) => handleFileSelect(e, 'pm')}
                onTriggerFile={() => triggerFile('pm')}
                onInsertEmoji={(emo) => insertEmoji('pm', emo)}
                uploading={uploading}
                pmTextareaRef={pmTextareaRef as React.RefObject<HTMLTextAreaElement>}
                pmEndRef={pmEndRef as React.RefObject<HTMLDivElement>}
                autoResize={autoResize}
                EMOJIS={EMOJIS}
                minimalMobile={true}
              />
            )}
            {activeGroup && (
              <GroupChatPanel
                activeGroup={activeGroup}
                groupDetail={groupDetail}
                messages={groupMessages}
                uid={uid}
                userId={userId}
                myAvatar={myAvatar}
                myQq={myQq}
                groupAvatars={groupAvatars}
                memberDisplayName={memberDisplayName}
                uploadProgress={uploadProgress}
                onRevoke={async (m) => { try { if (m.content.startsWith('[file:')) { const inner = m.content.slice(6, -1); const parts = inner.split('|'); const key = parts[0]; await deleteFileByKey(key) } await api(`/chat/groups/${activeGroup.id}/messages/${m.id}`, { method: 'DELETE' }); setGroupMessages(list => list.filter(x => x.id !== m.id)) } catch { } }}
                gmInput={gmInput}
                setGmInput={setGmInput}
                onSend={() => void sendGm()}
                onFileSelect={(e) => handleFileSelect(e, 'gm')}
                onTriggerFile={() => triggerFile('gm')}
                onInsertEmoji={(emo) => insertEmoji('gm', emo)}
                uploading={gmUploading}
                gmTextareaRef={gmTextareaRef as React.RefObject<HTMLTextAreaElement>}
                gmEndRef={gmEndRef as React.RefObject<HTMLDivElement>}
                autoResize={autoResize}
                EMOJIS={EMOJIS}
                minimalMobile={true}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>

      <AddFriendDialog
        open={showAddFriend}
        onOpenChange={setShowAddFriend}
        value={addFriendValue}
        setValue={setAddFriendValue}
        busy={busyAction}
        message={addFriendMsg}
        onSubmit={addFriend}
        friendRequests={friendRequests}
        accept={async (id: number) => {
          try {
            const r = await api(`/chat/friend_requests/${id}/accept`, { method: 'POST' })
            if (r.ok) {
              const d = await r.json().catch(()=>null)
              // d.friend 是新加的好友（另一方）或我方之一，需要判断哪一个不是自己
              if (d?.accepted && d.friend && d.friend.uid) {
                setFriends(prev => {
                  if (prev.some(f => f.uid === d.friend.uid)) return prev
                  return [...prev, { uid: d.friend.uid, name: d.friend.name, email: d.friend.email, avatar: d.friend.avatar, qq: d.friend.qq }]
                })
              }
              // 立即刷新未处理申请列表（移除刚接受的）
              setFriendRequests(reqs => reqs.filter(fr => fr.id !== id))
            } else {
              await loadFriends(); await loadFriendRequests()
            }
          } catch { await loadFriends(); await loadFriendRequests() }
        }}
        reject={async (id: number) => { await api(`/chat/friend_requests/${id}/reject`, { method: 'POST' }); await loadFriendRequests() }}
      />

      <CreateGroupDialog
        open={showCreateGroup}
        onOpenChange={setShowCreateGroup}
        value={createGroupName}
        setValue={setCreateGroupName}
        busy={busyAction}
        onSubmit={createGroup}
      />
      <RemarkDialog
        open={showRemarkDialog}
        onOpenChange={setShowRemarkDialog}
        value={remarkValue}
        setValue={setRemarkValue}
        onSave={saveRemark}
      />

      <GroupInfoDialog
        open={showGroupInfo}
        onOpenChange={setShowGroupInfo}
        groupDetail={groupDetail}
        loadingGroupId={groupDetailLoadingId}
        groupAvatarUrl={groupAvatarUrl}
        uid={uid}
        userId={userId}
        friendByUid={friendByUid}
  memberDisplayName={memberDisplayName}
  quickAddFriendBusy={quickAddFriendBusy}
  quickAddFriendByUid={quickAddFriendByUid}
      />
      <GroupSettingsDialog
        open={showGroupSettings}
        onOpenChange={setShowGroupSettings}
        groupDetail={groupDetail}
        userId={userId}
        uid={uid}
        loadingGroupId={groupDetailLoadingId}
        renameValue={renameValue}
        setRenameValue={setRenameValue}
        busy={busyAction}
        onRename={async () => { /* 简化: 使用 quickRenameGroup 逻辑 */ if (groupDetail) { const v = renameValue.trim(); if (!v) return; setBusyAction(true); try { const r = await api(`/chat/groups/${groupDetail.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v }) }); if (r.ok) { setGroupDetail(g => g ? { ...g, name: v } : g); setGroups(gs => gs.map(x => x.id === groupDetail.id ? { ...x, name: v } : x)); toast.success('已更新群名') } } finally { setBusyAction(false) } } }}
        uploadingAvatar={uploadingGroupAvatar}
        groupAvatarUrl={groupAvatarUrl}
        triggerSelect={triggerGroupAvatarSelect}
        resetAvatar={resetGroupAvatar}
  avatarInput={groupAvatarInput}
  setAvatarInput={setGroupAvatarInput}
  saveAvatarInput={saveGroupAvatarInput}
  savingAvatar={savingGroupAvatar}
        editingNicknameUserId={editingNicknameUserId}
        setEditingNicknameUserId={setEditingNicknameUserId}
        nicknameValue={nicknameValue}
        setNicknameValue={setNicknameValue}
        saveMemberNickname={saveMemberNickname}
        friendByUid={friendByUid}
        memberDisplayName={memberDisplayName}
        quickAddFriendBusy={quickAddFriendBusy}
        quickAddFriendByUid={quickAddFriendByUid}
        markClose={() => { setEditingNicknameUserId(null); setNicknameValue('') }}
      />
      <GroupAvatarDialog
        open={showGroupAvatarDialog}
        onOpenChange={(o) => { setShowGroupAvatarDialog(o); if (!o) setGroupAvatarDialogTarget(null) }}
        group={groupAvatarDialogTarget}
        avatarUrl={groupAvatarUrl}
        uploading={uploadingGroupAvatar}
        triggerSelect={triggerGroupAvatarSelect}
        reset={() => setConfirmClearAvatar(true)}
      />
      <GroupNicknameDialog
        open={nicknameDialogOpen}
        onOpenChange={(o)=> { setNicknameDialogOpen(o); if(!o){ setEditingNicknameUserId(null); setNicknameDialogTargetMember(null); setNicknameValue('') } }}
        group={groupDetail && nicknameDialogTargetMember ? groupDetail : activeGroup}
        member={nicknameDialogTargetMember}
        value={nicknameValue}
        setValue={setNicknameValue}
        onSave={async () => {
          if(!groupDetail || !nicknameDialogTargetMember?.uid) return
          const body = { nickname: nicknameValue.trim() }
          const r = await api(`/chat/groups/${groupDetail.id}/members/${encodeURIComponent(nicknameDialogTargetMember.uid)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
          if (r.ok) { setGroupDetail(g => g ? { ...g, members: g.members.map(m => m.user_id === nicknameDialogTargetMember.user_id ? { ...m, nickname: body.nickname || undefined } : m) } : g); toast.success('已更新昵称') }
          else { const d = await r.json().catch(() => null); toast.error(d?.message || '失败') }
          setNicknameDialogOpen(false); setEditingNicknameUserId(null); setNicknameDialogTargetMember(null); setNicknameValue('')
        }}
      />
      {nicknameSelectOpen && groupDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-background border rounded-md shadow-lg w-full max-w-sm p-4 space-y-3 text-sm">
            <div className="font-medium">选择成员</div>
            <div className="max-h-64 overflow-auto divide-y border rounded">
              {groupDetail.members.map(m => (
                <button
                  key={m.user_id}
                  className="w-full text-left px-3 py-2 hover:bg-accent flex items-center justify-between gap-2"
                  onClick={()=> {
                    setNicknameSelectOpen(false)
                    setNicknameDialogTargetMember(m)
                    setEditingNicknameUserId(m.user_id)
                    setNicknameValue(m.nickname || '')
                    setNicknameDialogOpen(true)
                  }}
                >
                  <span className="truncate">{memberDisplayName(m)}</span>
                  {m.nickname && <span className="text-xs text-muted-foreground truncate">({m.nickname})</span>}
                </button>
              ))}
              {groupDetail.members.length===0 && <div className="p-3 text-xs text-muted-foreground">无成员</div>}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button className="text-xs px-2 py-1 rounded border hover:bg-accent" onClick={()=> setNicknameSelectOpen(false)}>取消</button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmClearAvatar}
        onOpenChange={setConfirmClearAvatar}
        title="清除群头像"
        description={<>确定清除当前群头像？该操作不可撤销。</>}
        confirmText="清除"
        onConfirm={async () => { setConfirmClearAvatar(false); await resetGroupAvatar() }}
      />
      <QuickRenameGroupDialog
        target={renameGroupTarget}
        onOpenChange={setRenameGroupTarget}
        value={renameGroupValue}
        setValue={setRenameGroupValue}
        busy={busyAction}
        onSubmit={quickRenameGroup}
      />
      <ConfirmDialog
        open={showDeleteFriend}
        onOpenChange={setShowDeleteFriend}
        title="确认删除好友"
        description={<>{friendToDelete ? (friendToDelete.remark || friendToDelete.name || friendToDelete.email) : ''} 的聊天记录将被同时清空，操作不可恢复。</>}
        confirmText="删除"
        onConfirm={confirmRemoveFriend}
      />
      <ConfirmDialog
        open={!!pendingDissolveGroup}
        onOpenChange={(o) => { if (!o) setPendingDissolveGroup(null) }}
        title="解散群聊"
        description={<>确定要解散 “{pendingDissolveGroup?.name}” 吗？此操作不可恢复，消息记录不会自动清理。</>}
        confirmText="解散"
        onConfirm={() => { if (pendingDissolveGroup) return performDissolve(pendingDissolveGroup) }}
      />
      <ConfirmDialog
        open={!!pendingQuitGroup}
        onOpenChange={(o) => { if (!o) setPendingQuitGroup(null) }}
        title="退出群聊"
        description={<>确认退出 “{pendingQuitGroup?.name}”？退出后需群主再次邀请才能加入。</>}
        confirmText="退出"
        onConfirm={() => { if (pendingQuitGroup) return performQuit(pendingQuitGroup) }}
      />
      <ConfirmDialog
        open={!!pendingKickMember}
        onOpenChange={(o) => { if (!o) setPendingKickMember(null) }}
        title="移出成员"
        description={<>确认将该成员移出群聊？</>}
        confirmText="移出"
        onConfirm={() => { if (pendingKickMember) return performKick(pendingKickMember.member) }}
      />

      <AddMemberDialog
        openGroup={showAddMemberDialog}
        onOpenChange={setShowAddMemberDialog}
        friends={friends}
        groupDetail={groupDetail}
        addMemberInput={addMemberInput}
        setAddMemberInput={setAddMemberInput}
        addSelectedUids={addSelectedUids}
        toggleAddSelect={toggleAddSelect}
        clearAddSelect={clearAddSelect}
        busy={busyAction}
        addMember={addMember}
        addSelectedMembers={addSelectedMembers}
      />
  {/* 已移除 QuickRenameGroupDialog */}
      <GroupInvitesDialog
        open={showGroupInvites}
        onOpenChange={setShowGroupInvites}
        invites={groupInvites}
        accept={async (id) => { await api(`/chat/group_invites/${id}/accept`, { method: 'POST' }); await Promise.all([loadGroups(), loadGroupInvites()]) }}
        reject={async (id) => { await api(`/chat/group_invites/${id}/reject`, { method: 'POST' }); await loadGroupInvites() }}
      />
    </div>
  )
}
// 组件结束
