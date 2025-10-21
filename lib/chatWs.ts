// Simple WebSocket client helper for chat
// Handles auto-reconnect and event dispatching.

export interface WsPmMessage {
  id: number;
  sender_id: number;
  receiver_id: number;
  content: string;
  created_at: string;
  sender_uid: string;
  receiver_uid: string;
  client_id?: string;
}
export interface WsGroupMessage {
  id: number;
  group_id: number;
  sender_id: number;
  content: string;
  created_at: string;
  sender_uid: string;
  client_id?: string;
}

export interface ChatWsOptions {
  url?: string; // default ws(s)://<host>/ws/chat
  backendOrigin?: string; // fallback to API_BASE
  uid: string;
  onPmMessage?: (msg: WsPmMessage) => void;
  onGroupMessage?: (msg: WsGroupMessage) => void;
  onFriendRemoved?: (payload: { friend_uid: string }) => void;
  onReady?: () => void;
  onOpen?: () => void;
  onClose?: (ev: CloseEvent) => void;
  onError?: (ev: Event) => void;
  logger?: (...args: unknown[]) => void;
}

export class ChatWsClient {
  private opts: ChatWsOptions;
  private ws: WebSocket | null = null;
  private reconnectAttempts = 0;
  private closedByUser = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ready = false;

  constructor(opts: ChatWsOptions){
    this.opts = opts;
  }

  private endpoint(): string {
    if (this.opts.url) return this.opts.url;
  const origin = this.opts.backendOrigin || (typeof window !== 'undefined' ? (window as unknown as { __CHAT_BACKEND__?: string }).__CHAT_BACKEND__ || '' : '');
    const loc = origin || (typeof window!=='undefined' ? `${window.location.protocol}//${window.location.hostname}:5000` : 'http://127.0.0.1:5000');
    const u = new URL(loc);
    u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
    u.pathname = '/ws/chat';
    return u.toString();
  }
  private endpointCandidates(): string[] {
    const first = this.endpoint();
    try {
      const url = new URL(first);
      const list = new Set<string>();
      list.add(first);
      // 如果是 localhost 尝试 127.0.0.1, 以及当前 hostname
      if (url.hostname === 'localhost') {
        const u2 = new URL(first); u2.hostname = '127.0.0.1'; list.add(u2.toString());
      }
      if (typeof window !== 'undefined') {
        const curHost = window.location.hostname;
        if (curHost && curHost !== url.hostname) { const u3 = new URL(first); u3.hostname = curHost; list.add(u3.toString()); }
      }
      return Array.from(list);
    } catch { return [first]; }
  }

  connect(){
    this.closedByUser = false;
    const candidates = this.endpointCandidates();
    let attemptIndex = 0;
    const tryConnect = () => {
      const ep = candidates[attemptIndex];
      this.opts.logger?.('[chat-ws] connect attempt', attemptIndex+1, '->', ep);
      const ws = new WebSocket(ep);
      this.ws = ws;
      ws.onopen = () => {
        this.opts.logger?.('[chat-ws] open', ep);
        this.reconnectAttempts = 0;
        // auth frame
        ws.send(JSON.stringify({ auth: { uid: this.opts.uid }}));
        this.opts.onOpen?.();
      };
      ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        switch(data.type){
          case 'ready':
            this.opts.logger?.('[chat-ws] ready');
            this.ready = true;
            this.opts.onReady?.();
            break;
          case 'pm_message':
            this.opts.onPmMessage?.(data.message);
            break;
          case 'group_message':
            this.opts.onGroupMessage?.(data.message);
            break;
          case 'friend_removed':
            this.opts.onFriendRemoved?.({ friend_uid: data.friend_uid });
            break;
          case 'error':
            this.opts.logger?.('[chat-ws] error frame', data.message);
            break;
          case 'pong':
            this.opts.logger?.('[chat-ws] pong');
            break;
        }
      } catch {/* ignore */}
      };
      ws.onclose = (ev) => {
        this.opts.logger?.('[chat-ws] close', ev.code, ev.reason, 'from', ep);
        const wasReady = this.ready;
        this.ws = null;
        this.ready = false;
        this.opts.onClose?.(ev);
        if (this.closedByUser) return;
        // 如果还没有 ready 且还有候选 endpoint，尝试下一个
        if (!wasReady && attemptIndex < candidates.length - 1) {
          attemptIndex++;
          setTimeout(tryConnect, 300); // 快速切换到下一个
        } else {
          this.scheduleReconnect();
        }
      };
      ws.onerror = (ev) => {
        this.opts.logger?.('[chat-ws] socket error on', ep);
  this.opts.onError?.(ev as Event);
      };
    };
    tryConnect();
  }

  private scheduleReconnect(){
    this.reconnectAttempts++;
    const delay = Math.min(30000, 1000 * Math.pow(2, this.reconnectAttempts - 1));
  if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.timer = setTimeout(()=> this.connect(), delay);
    this.opts.logger?.('[chat-ws] reconnect in', delay, 'ms');
  }

  close(){
    this.closedByUser = true;
  if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    this.ws?.close();
    this.ws = null;
    this.ready = false;
  }

  isReady(){ return this.ready && !!this.ws && this.ws.readyState === WebSocket.OPEN }
  private sendRaw(obj: unknown){
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try { this.ws.send(JSON.stringify(obj)); return true } catch { return false }
  }
  sendPm(toUid: string, content: string, clientId?: string){
    return this.sendRaw({ action: 'pm_send', to: toUid, content, client_id: clientId });
  }
  sendGroup(groupId: number, content: string, clientId?: string){
    return this.sendRaw({ action: 'gm_send', group_id: groupId, content, client_id: clientId });
  }
  ping(){ return this.sendRaw({ type: 'ping' }) }
}
