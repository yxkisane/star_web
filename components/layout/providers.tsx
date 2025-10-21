"use client";

import { SessionProvider, useSession } from "next-auth/react";
import { Toaster, toast } from "sonner";
import { useEffect, useRef } from 'react';
import { API_BASE } from '@/lib/config';

function GlobalIncomingWatcher() {
  const { data: session } = useSession();
  const lastIdRef = useRef(0);
  const lastGroupInviteIdRef = useRef(0);
  // restore last id from storage
  useEffect(() => {
    try {
      const v = localStorage.getItem('pm_global_last_id');
      if (v) {
        const n = parseInt(v, 10); if(!Number.isNaN(n)) lastIdRef.current = n;
      }
      const gi = localStorage.getItem('group_invites_last_id');
      if(gi){ const gni = parseInt(gi,10); if(!Number.isNaN(gni)) lastGroupInviteIdRef.current = gni }
    } catch {}
  }, []);
  useEffect(() => {
  const uid = (session?.user as { uid?: string } | undefined)?.uid;
    if (!uid) return;
    // 登录后立即把 uid 持久化，供音乐歌单等直接读取
    try {
      const existing = localStorage.getItem('uid');
      if (uid && existing !== uid) {
        localStorage.setItem('uid', uid);
      }
    } catch {}
    let stop = false;
  type FriendMap = Record<string, { remark?: string; name?: string; email?: string }>;
  const watcherAny = GlobalIncomingWatcher as unknown as { _friendMapRef?: { current: FriendMap } };
  const friendMapRef = watcherAny._friendMapRef || (watcherAny._friendMapRef = { current: {} as FriendMap });

    async function loadFriendsOnce() {
      try {
  const r = await fetch(`${API_BASE}/chat/friends`, { headers: { 'X-User-UID': uid! } });
        const d = await r.json().catch(()=>null);
        if (d?.friends) {
          const map: Record<string, { remark?: string; name?: string; email?: string }> = {};
            for (const f of d.friends) {
              map[f.uid] = { remark: f.remark, name: f.name, email: f.email };
            }
            friendMapRef.current = map;
        }
      } catch {}
    }
    loadFriendsOnce();

    async function loop() {
      try {
        // 如果当前在聊天页面，避免与聊天页自身的轮询/加载造成重复请求压力
        if (window.location.pathname.startsWith('/dashboard/chat')) {
          // 直接跳过本轮网络请求，但保持下次循环计划
          if (!stop) setTimeout(loop, 5000)
          return
        }
  const r = await fetch(`${API_BASE}/chat/private/incoming?after=${lastIdRef.current}`, { headers: { 'X-User-UID': uid! } });
        const d = await r.json().catch(()=>null);
        if (d?.ok && Array.isArray(d.messages) && d.messages.length) {
          for (const msg of d.messages) {
            lastIdRef.current = Math.max(lastIdRef.current, msg.id);
            try { localStorage.setItem('pm_global_last_id', String(lastIdRef.current)) } catch {}
            const fm = friendMapRef.current[msg.sender_uid] || {};
            const display = fm.remark || msg.sender_name || fm.name || fm.email || msg.sender_email || msg.sender_uid || '好友';
            // 如果当前已经在聊天主页面，避免重复 toast 打扰
            if (window.location.pathname.startsWith('/dashboard/chat')) {
              continue
            }
            toast(`来自 ${display} 的新私聊消息`, {
              description: '点击查看',
              action: {
                label: '查看',
                onClick: () => { window.location.href = '/dashboard/chat'; }
              },
              duration: 6000
            });
          }
        }
        // 轮询群邀请
  const giRes = await fetch(`${API_BASE}/chat/group_invites`, { headers: { 'X-User-UID': uid! } });
        const giJson = await giRes.json().catch(()=>null);
        if(giJson?.invites && Array.isArray(giJson.invites)){
          let maxInviteId = lastGroupInviteIdRef.current;
            // 按 id 升序便利保证按时间顺序提示
          const sorted = [...giJson.invites].sort((a,b)=> a.id-b.id);
          for(const inv of sorted){
            if(inv.id > lastGroupInviteIdRef.current){
              maxInviteId = Math.max(maxInviteId, inv.id);
              if(!window.location.pathname.startsWith('/dashboard/chat')){
                toast(`新的群邀请: ${inv.group_name}`, {
                  description: `来自 ${inv.from_name || inv.from_uid || inv.from_email || '成员'}`,
                  action: {
                    label: '查看',
                    onClick: () => { window.location.href = '/dashboard/chat'; }
                  },
                  duration: 7000
                });
              }
            }
          }
          if(maxInviteId !== lastGroupInviteIdRef.current){
            lastGroupInviteIdRef.current = maxInviteId;
            try { localStorage.setItem('group_invites_last_id', String(maxInviteId)) } catch {}
          }
        }
      } catch {}
      if (!stop) setTimeout(loop, 5000);
    }
    loop();
    return () => { stop = true };
  }, [session?.user]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      {children}
      <GlobalIncomingWatcher />
      <Toaster richColors position="top-center" />
    </SessionProvider>
  );
}
