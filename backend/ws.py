"""WebSocket chat hub (development simple impl).

Replicates logic from legacy monolith: authentication frame, actions
friend_list, group_list, group_detail, pm_history, gm_history, pm_send,
gm_send plus ping/pong. Broadcast helpers exposed for HTTP routes.
"""
from __future__ import annotations

from flask import Flask
import json
from typing import Dict, Set, Any, Iterable

try:  # Optional dependency guard
    from flask_sock import Sock  # type: ignore
except Exception:  # pragma: no cover
    Sock = None  # type: ignore

from .db import get_db

_ws_lock: "threading.Lock" | None = None
_ws_clients: Dict[int, Set[Any]] = {}

def _ensure_lock():
    global _ws_lock
    if _ws_lock is None:
        import threading
        _ws_lock = threading.Lock()
    return _ws_lock

def _register(user_id: int, ws):
    lock = _ensure_lock()
    with lock:
        _ws_clients.setdefault(user_id, set()).add(ws)

def _unregister(ws):
    lock = _ensure_lock()
    with lock:
        remove: list[int] = []
        for uid, conns in _ws_clients.items():
            if ws in conns:
                conns.discard(ws)
            if not conns:
                remove.append(uid)
        for uid in remove:
            _ws_clients.pop(uid, None)

def broadcast_user_ids(user_ids: Iterable[int], payload: dict):
    if not user_ids:
        return
    data = json.dumps(payload, ensure_ascii=False)
    lock = _ensure_lock()
    with lock:
        for uid in list(user_ids):
            conns = _ws_clients.get(uid)
            if not conns:
                continue
            dead = []
            for ws in list(conns):
                try:
                    ws.send(data)
                except Exception:
                    dead.append(ws)
            for d in dead:
                conns.discard(d)
        # cleanup
        for k in [k for k,v in _ws_clients.items() if not v]:
            _ws_clients.pop(k, None)

def init_ws(app: Flask):  # pragma: no cover - runtime only
    if Sock is None:
        app.logger.warning("flask-sock not installed; /ws/chat disabled")
        return
    sock = Sock(app)  # type: ignore

    @sock.route('/ws/chat')  # type: ignore
    def chat_ws(ws):  # noqa: D401
        import json as _json
        user_id_int = None
        try:
            first = ws.receive(timeout=10)
            if not first:
                ws.send(_json.dumps({"type":"error","message":"no auth frame"})); return
            try:
                obj = _json.loads(first)
            except Exception:
                obj = {}
            uid_val = (obj.get('auth') or {}).get('uid') if isinstance(obj, dict) else None
            if not uid_val:
                ws.send(_json.dumps({"type":"error","message":"missing uid"})); return
            with get_db() as conn:
                c = conn.cursor(); c.execute("SELECT id FROM users WHERE uid=?", (uid_val,)); row = c.fetchone()
                if not row:
                    ws.send(_json.dumps({"type":"error","message":"uid not found"})); return
                user_id_int = int(row[0])
            _register(user_id_int, ws)
            ws.send(_json.dumps({"type":"ready"}))
            while True:
                raw = ws.receive()
                if raw is None:
                    break
                try:
                    data = _json.loads(raw)
                except Exception:
                    continue
                req_id = data.get('id') if isinstance(data, dict) else None
                def ws_reply(ok: bool, payload: dict | None = None, error: str | None = None):
                    if req_id is None: return
                    out = { 'type': 'result', 'id': req_id, 'ok': ok }
                    if ok and payload: out.update(payload)
                    if not ok and error: out['error'] = error
                    try: ws.send(_json.dumps(out))
                    except Exception: pass
                # ping
                if data.get('type') == 'ping':
                    try: ws.send(_json.dumps({"type":"pong"}))
                    except Exception: pass
                    continue
                # friend_list
                if data.get('action') == 'friend_list':
                    try:
                        with get_db() as conn:
                            c = conn.cursor()
                            c.execute("SELECT user_id, friend_user_id FROM friends WHERE user_id=? OR friend_user_id=?", (user_id_int, user_id_int))
                            rows = c.fetchall(); ids=[]
                            for r in rows:
                                a,b=int(r[0]),int(r[1]); ids.append(b if a==user_id_int else a)
                            friends_info=[]
                            if ids:
                                placeholders=','.join(['?']*len(ids))
                                c.execute(f"SELECT id, uid, name, email, avatar, qq FROM users WHERE id IN ({placeholders})", ids)
                                um={row[0]: row for row in c.fetchall()}
                                c.execute(f"SELECT user_id, friend_user_id, remark FROM friend_notes WHERE user_id=? AND friend_user_id IN ({placeholders})", [user_id_int, *ids])
                                remarks={r[1]: r[2] for r in c.fetchall()}
                                for fid in ids:
                                    u=um.get(fid)
                                    if not u: continue
                                    friends_info.append({ 'id': u[0], 'uid': u[1], 'name': u[2], 'email': u[3], 'avatar': u[4], 'qq': u[5], 'remark': remarks.get(fid) })
                        ws_reply(True, { 'friends': friends_info })
                    except Exception:
                        ws_reply(False, error='server error')
                    continue
                # group_list
                if data.get('action') == 'group_list':
                    try:
                        with get_db() as conn:
                            c = conn.cursor()
                            c.execute("""
                                SELECT g.id, g.name, g.owner_id, g.avatar, g.code,
                                       (SELECT COUNT(1) FROM chat_group_members m WHERE m.group_id=g.id) as member_count
                                FROM chat_groups g JOIN chat_group_members gm ON gm.group_id=g.id AND gm.user_id=?
                                ORDER BY g.id DESC
                            """, (user_id_int,))
                            groups=[{'id':r[0],'name':r[1],'owner_id':r[2],'avatar':r[3],'code':r[4],'member_count':r[5]} for r in c.fetchall()]
                        ws_reply(True, { 'groups': groups })
                    except Exception:
                        ws_reply(False, error='server error')
                    continue
                # group_detail
                if data.get('action') == 'group_detail':
                    gid = data.get('group_id')
                    if not isinstance(gid, int): ws_reply(False, error='group_id required'); continue
                    try:
                        with get_db() as conn:
                            c = conn.cursor(); c.execute("SELECT id, owner_id, name, avatar, code FROM chat_groups WHERE id=?", (gid,)); g = c.fetchone()
                            if not g: ws_reply(False, error='not found'); continue
                            c.execute("SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?", (gid, user_id_int))
                            if not c.fetchone(): ws_reply(False, error='not member'); continue
                            c.execute("""
                                SELECT gm.user_id, gm.nickname, gm.role, u.uid, u.name, u.email
                                FROM chat_group_members gm JOIN users u ON u.id=gm.user_id
                                WHERE gm.group_id=? ORDER BY gm.id
                            """, (gid,))
                            members=[{'user_id':r[0],'nickname':r[1],'role':r[2],'uid':r[3],'name':r[4],'email':r[5]} for r in c.fetchall()]
                        ws_reply(True, { 'group': { 'id': g[0], 'owner_id': g[1], 'name': g[2], 'avatar': g[3], 'code': g[4], 'members': members } })
                    except Exception:
                        ws_reply(False, error='server error')
                    continue
                # pm_history
                if data.get('action') == 'pm_history':
                    peer_uid = (data.get('peer') or '').strip(); limit = data.get('limit') or 50
                    try: limit=int(limit)
                    except Exception: limit=50
                    if limit<=0: limit=50
                    if limit>200: limit=200
                    if not peer_uid: ws_reply(False, error='peer required'); continue
                    try:
                        with get_db() as conn:
                            c=conn.cursor(); c.execute("SELECT id FROM users WHERE uid=?", (peer_uid,)); pr=c.fetchone()
                            if not pr: ws_reply(False, error='peer not found'); continue
                            pid=int(pr[0])
                            c.execute((
                                "SELECT pm.id, pm.sender_id, pm.receiver_id, pm.content, pm.created_at, su.uid as sender_uid, ru.uid as receiver_uid "
                                "FROM private_messages pm JOIN users su ON su.id=pm.sender_id JOIN users ru ON ru.id=pm.receiver_id "
                                "WHERE ((pm.sender_id=? AND pm.receiver_id=?) OR (pm.sender_id=? AND pm.receiver_id=?)) ORDER BY pm.id DESC LIMIT ?"
                            ), (user_id_int, pid, pid, user_id_int, limit))
                            rows=[{'id':r[0],'sender_id':r[1],'receiver_id':r[2],'content':r[3],'created_at':r[4],'sender_uid':r[5],'receiver_uid':r[6]} for r in c.fetchall()]
                            rows.reverse()
                        ws_reply(True, { 'messages': rows })
                    except Exception:
                        ws_reply(False, error='server error')
                    continue
                # gm_history
                if data.get('action') == 'gm_history':
                    gid = data.get('group_id'); limit = data.get('limit') or 50
                    try: limit=int(limit)
                    except Exception: limit=50
                    if limit<=0: limit=50
                    if limit>200: limit=200
                    if not isinstance(gid, int): ws_reply(False, error='group_id required'); continue
                    try:
                        with get_db() as conn:
                            c=conn.cursor(); c.execute("SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?", (gid, user_id_int))
                            if not c.fetchone(): ws_reply(False, error='not member'); continue
                            c.execute("""
                                SELECT gm.id, gm.sender_id, gm.content, gm.created_at, u.uid as sender_uid
                                FROM chat_group_messages gm JOIN users u ON u.id=gm.sender_id
                                WHERE gm.group_id=? ORDER BY gm.id DESC LIMIT ?
                            """, (gid, limit))
                            rows=[{'id':r[0],'sender_id':r[1],'content':r[2],'created_at':r[3],'sender_uid':r[4]} for r in c.fetchall()]
                            rows.reverse()
                        ws_reply(True, { 'messages': rows })
                    except Exception:
                        ws_reply(False, error='server error')
                    continue
                # pm_send
                if data.get('action') == 'pm_send':
                    to_uid=(data.get('to') or '').strip(); content=(data.get('content') or '').strip(); client_id=(data.get('client_id') or '').strip() or None
                    if not to_uid or not content: continue
                    if len(content)>4000: content=content[:4000]
                    try:
                        with get_db() as conn:
                            c=conn.cursor(); c.execute("SELECT id FROM users WHERE uid=?", (to_uid,)); pr=c.fetchone()
                            if not pr: continue
                            peer_id=int(pr[0])
                            # 验证是否仍为好友（双向存在）
                            c.execute("SELECT 1 FROM friends WHERE user_id=? AND friend_user_id=?", (min(user_id_int, peer_id), max(user_id_int, peer_id)))
                            if not c.fetchone():
                                continue  # 非好友禁止发送
                            c.execute("INSERT INTO private_messages (sender_id, receiver_id, content) VALUES (?,?,?)", (user_id_int, peer_id, content))
                            mid=c.lastrowid; conn.commit()
                            c.execute("""
                                SELECT pm.id, pm.sender_id, pm.receiver_id, pm.content, pm.created_at, su.uid as sender_uid, ru.uid as receiver_uid
                                FROM private_messages pm
                                JOIN users su ON su.id=pm.sender_id
                                JOIN users ru ON ru.id=pm.receiver_id
                                WHERE pm.id=?
                            """, (mid,)); rmsg=c.fetchone()
                        if rmsg:
                            payload={'id':rmsg[0],'sender_id':rmsg[1],'receiver_id':rmsg[2],'content':rmsg[3],'created_at':rmsg[4],'sender_uid':rmsg[5],'receiver_uid':rmsg[6], **({'client_id':client_id} if client_id else {})}
                            broadcast_user_ids({int(rmsg[1]), int(rmsg[2])}, {"type":"pm_message","message":payload})
                    except Exception: pass
                    continue
                # gm_send
                if data.get('action') == 'gm_send':
                    gid=data.get('group_id'); content=(data.get('content') or '').strip(); client_id=(data.get('client_id') or '').strip() or None
                    if not isinstance(gid,int) or not content: continue
                    if len(content)>4000: content=content[:4000]
                    try:
                        with get_db() as conn:
                            c=conn.cursor(); c.execute("SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?", (gid, user_id_int))
                            if not c.fetchone(): continue
                            c.execute("INSERT INTO chat_group_messages (group_id, sender_id, content) VALUES (?,?,?)", (gid, user_id_int, content))
                            mid=c.lastrowid; conn.commit()
                            c.execute("""
                                SELECT gm.id, gm.sender_id, gm.content, gm.created_at, u.uid as sender_uid
                                FROM chat_group_messages gm JOIN users u ON u.id=gm.sender_id
                                WHERE gm.id=?
                            """, (mid,)); rmsg=c.fetchone()
                        if rmsg:
                            payload={'id':rmsg[0],'group_id':gid,'sender_id':rmsg[1],'content':rmsg[2],'created_at':rmsg[3],'sender_uid':rmsg[4], **({'client_id':client_id} if client_id else {})}
                            try:
                                with get_db() as conn2:
                                    c2=conn2.cursor(); c2.execute("SELECT user_id FROM chat_group_members WHERE group_id=?", (gid,)); uids={int(x[0]) for x in c2.fetchall()}
                                broadcast_user_ids(uids, {"type":"group_message","message":payload})
                            except Exception: pass
                    except Exception: pass
                    continue
        except Exception:
            pass
        finally:
            if user_id_int is not None:
                _unregister(ws)

__all__ = ["init_ws", "broadcast_user_ids"]
