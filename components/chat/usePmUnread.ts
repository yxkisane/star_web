"use client";
import * as React from 'react';

export interface UsePmUnreadOptions {
  storageKey?: string;
}

export function usePmUnread(opts: UsePmUnreadOptions = {}){
  const storageKey = opts.storageKey || 'pm_read_map';
  const lastSeenRef = React.useRef<Record<string, number>>({});
  const [unreadMap, setUnreadMap] = React.useState<Record<string, number>>({});

  React.useEffect(()=> {
    try { const raw = localStorage.getItem(storageKey); if(raw){ const parsed = JSON.parse(raw); if(parsed && typeof parsed==='object') lastSeenRef.current = parsed } } catch {}
  }, [storageKey]);

  function persist(){ try { localStorage.setItem(storageKey, JSON.stringify(lastSeenRef.current)) } catch {} }
  function markRead(friendUid: string, maxId: number){
    lastSeenRef.current[friendUid] = maxId;
    persist();
    setUnreadMap(m => { if(!m[friendUid]) return m; const cp = { ...m }; delete cp[friendUid]; return cp });
  }
  function applyMessages(friendUid: string, uidSelf: string|undefined, userId: number|null, msgs: { id:number; sender_id:number; sender_uid?:string|null; content:string }[]){
    const maxSeen = lastSeenRef.current[friendUid] || 0;
    const unread = msgs.filter(msg => {
      const senderIsMe = (msg.sender_uid && uidSelf && msg.sender_uid===uidSelf) || (userId!==null && Number(msg.sender_id)===userId);
      return !senderIsMe && msg.id > maxSeen;
    }).length;
    if(unread>0) setUnreadMap(m=> ({ ...m, [friendUid]: unread }));
  }
  return { unreadMap, markRead, applyMessages, lastSeenRef };
}