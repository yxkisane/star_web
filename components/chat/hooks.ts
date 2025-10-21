"use client";
import * as React from 'react';

// 自动高度 textarea hook
export function useAutoGrow(maxHeight = 160){
  const ref = React.useRef<HTMLTextAreaElement|null>(null);
  const resize = React.useCallback(()=>{
    const el = ref.current; if(!el) return;
    el.style.height = 'auto';
    const max = maxHeight;
    const next = Math.min(el.scrollHeight, max);
    el.style.height = next+'px';
    el.style.overflowY = el.scrollHeight>max? 'auto':'hidden';
  },[maxHeight]);
  const bind = {
    ref,
    onChange:()=>{ resize(); },
  };
  return { ref, resize, bind };
}

// 本地存储读写
export function useLocalStorageJson<T>(key: string, initial: T){
  const ref = React.useRef<T>(initial);
  React.useEffect(()=>{
    try{ const raw = localStorage.getItem(key); if(raw){ const p = JSON.parse(raw); ref.current = p; } }catch{}
  },[key]);
  const save = React.useCallback(()=>{ try{ localStorage.setItem(key, JSON.stringify(ref.current)); }catch{} },[key]);
  return { ref, save };
}
