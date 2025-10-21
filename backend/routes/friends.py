from flask import request
from . import api_bp
from ..db import get_db
from ..ws import broadcast_user_ids
from ..responses import success, error
from ..utils import get_current_user_id, AuthError

# Utility
def _friend_pair(a: int, b: int):
    return (a, b) if a < b else (b, a)

def _get_user_id(uid: str):
    with get_db() as conn:
        c = conn.cursor()
        c.execute("SELECT id FROM users WHERE uid=?", (uid,))
        r = c.fetchone()
        return int(r[0]) if r else None

@api_bp.route('/chat/friends', methods=['GET'])
def list_friends():
    header_uid = request.headers.get('X-User-UID')
    if not header_uid:
        return error('missing uid')
    current_id = _get_user_id(header_uid)
    if not current_id:
        return error('invalid uid')
    with get_db() as conn:
                c = conn.cursor()
                c.execute("""
                        SELECT u.uid, u.name, u.email, u.avatar, u.qq,
                                     (SELECT folder_key FROM friend_file_folders ff 
                                         WHERE (ff.user_id = MIN(f.user_id,f.friend_user_id) 
                                             AND ff.friend_user_id = MAX(f.user_id,f.friend_user_id)) LIMIT 1) AS folder_key
                        FROM friends f
                        JOIN users u ON (u.id = CASE WHEN f.user_id=? THEN f.friend_user_id ELSE f.user_id END)
                        WHERE f.user_id=? OR f.friend_user_id=?
                """, (current_id, current_id, current_id))
                rows = c.fetchall()
                friends = [ {'uid': r[0], 'name': r[1], 'email': r[2], 'avatar': r[3], 'qq': r[4], 'folder_key': r[5]} for r in rows ]
    return success({'friends': friends})

@api_bp.route('/chat/friends', methods=['POST'])
def add_friend():
    """Create (or reuse) a pending friend request requiring acceptance.
    Rules:
      - Cannot add self.
      - If already friends: return already.
      - If existing pending (either direction) return pending.
      - Else insert friend_requests(from_user_id,to_user_id) and return pending:true.
    """
    header_uid = request.headers.get('X-User-UID')
    if not header_uid:
        return error('missing uid', status=401)
    me_id = _get_user_id(header_uid)
    if not me_id:
        return error('invalid uid', status=401)
    data = request.get_json(force=True) or {}
    target_uid = (data.get('uid') or '').strip()
    target_email = (data.get('email') or '').strip()
    if not target_uid and not target_email:
        return error('uid or email required')
    with get_db() as conn:
        c = conn.cursor()
        target_id = None
        if target_uid:
            c.execute('SELECT id FROM users WHERE uid=?', (target_uid,))
            r = c.fetchone(); target_id = int(r[0]) if r else None
        else:
            c.execute('SELECT id, uid FROM users WHERE email=?', (target_email,))
            r = c.fetchone(); target_id = int(r[0]) if r else None; target_uid = r[1] if r else target_uid
        if not target_id:
            return error('user not found', status=404)
        if target_id == me_id:
            return error('cannot add self', status=400)
        a,b = _friend_pair(me_id, target_id)
        # Already friends?
        c.execute('SELECT 1 FROM friends WHERE user_id=? AND friend_user_id=?', (a,b))
        if c.fetchone():
            return success({'already': True})
        # Existing pending request either direction?
        c.execute('SELECT id FROM friend_requests WHERE (from_user_id=? AND to_user_id=?) OR (from_user_id=? AND to_user_id=?)', (me_id, target_id, target_id, me_id))
        existing = c.fetchone()
        if existing:
            return success({'pending': True})
        # Insert new request (me -> target)
        try:
            c.execute('INSERT INTO friend_requests (from_user_id, to_user_id) VALUES (?,?)', (me_id, target_id))
            conn.commit()
        except Exception:
            return error('db error', status=500)
    return success({'pending': True})

# --- Friend requests (migrated) ---
@api_bp.route('/chat/friend_requests', methods=['GET'])
def list_friend_requests():
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id, from_user_id, to_user_id, created_at FROM friend_requests WHERE to_user_id=?', (uid,))
        rows = c.fetchall()
        reqs = []
        if rows:
            from_ids = [r[1] for r in rows]
            placeholders = ','.join(['?']*len(from_ids))
            c.execute(f'SELECT id, uid, name, email FROM users WHERE id IN ({placeholders})', from_ids)
            users = {u[0]: u for u in c.fetchall()}
            for r in rows:
                u = users.get(r[1])
                if not u:
                    continue
                reqs.append({
                    'id': r[0],
                    'from_user_id': r[1],
                    'from_uid': u[1],
                    'from_name': u[2],
                    'from_email': u[3],
                    'created_at': r[3],
                })
    return success({'requests': reqs})

@api_bp.route('/chat/friend_requests/<int:req_id>/accept', methods=['POST'])
def accept_friend_request(req_id: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    import sqlite3, uuid
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT from_user_id, to_user_id FROM friend_requests WHERE id=?', (req_id,))
        row = c.fetchone()
        if not row:
            return error('request not found', status=404)
        if int(row[1]) != uid:
            return error('forbidden', status=403)
        a, b = _friend_pair(int(row[0]), int(row[1]))
        try:
            c.execute('INSERT OR IGNORE INTO friends (user_id, friend_user_id) VALUES (?,?)', (a,b))
            folder_key = f'chat/pair_{a}_{b}_{uuid.uuid4().hex[:10]}'
            c.execute('SELECT folder_key FROM friend_file_folders WHERE user_id=? AND friend_user_id=?', (a,b))
            if not c.fetchone():
                c.execute('INSERT INTO friend_file_folders (user_id, friend_user_id, folder_key) VALUES (?,?,?)', (a,b, folder_key))
            c.execute('DELETE FROM friend_requests WHERE id=?', (req_id,))
            conn.commit()
        except sqlite3.Error:
            return error('db error', status=500)
    # 返回双方基础信息（含头像），便于前端立即更新
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id, uid, name, email, avatar, qq FROM users WHERE id=?', (a,))
        ua = c.fetchone()
        c.execute('SELECT id, uid, name, email, avatar, qq FROM users WHERE id=?', (b,))
        ub = c.fetchone()
    return success({'accepted': True, 'you': {'id': ua[0], 'uid': ua[1], 'name': ua[2], 'email': ua[3], 'avatar': ua[4], 'qq': ua[5]}, 'friend': {'id': ub[0], 'uid': ub[1], 'name': ub[2], 'email': ub[3], 'avatar': ub[4], 'qq': ub[5]}})

@api_bp.route('/chat/friend_requests/<int:req_id>/reject', methods=['POST'])
def reject_friend_request(req_id: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT from_user_id, to_user_id FROM friend_requests WHERE id=?', (req_id,))
        row = c.fetchone()
        if not row:
            return error('request not found', status=404)
        if int(row[1]) != uid:
            return error('forbidden', status=403)
        c.execute('DELETE FROM friend_requests WHERE id=?', (req_id,))
        conn.commit()
    return success({'rejected': True})

# --- Remove existing friend (frontend expects DELETE /chat/friends/<uid>) ---
@api_bp.route('/chat/friends/<string:friend_uid>', methods=['DELETE'])
def delete_friend(friend_uid: str):
    header_uid = request.headers.get('X-User-UID')
    if not header_uid:
        return error('missing uid', status=401)
    if not friend_uid:
        return error('target required', status=400)
    # Cannot remove self
    if header_uid == friend_uid:
        return error('cannot remove self', status=400)
    # Resolve ids
    me_id = _get_user_id(header_uid)
    if not me_id:
        return error('invalid uid', status=401)
    target_id = _get_user_id(friend_uid)
    if not target_id:
        return error('friend not found', status=404)
    a, b = _friend_pair(me_id, target_id)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('DELETE FROM friends WHERE user_id=? AND friend_user_id=?', (a,b))
        if c.rowcount == 0:
            # Not friends
            return error('not friends', status=404)
        # 同时删除双方私聊消息记录
        c.execute('DELETE FROM private_messages WHERE (sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?)', (me_id, target_id, target_id, me_id))
        conn.commit()
    # 广播 friend_removed 给双方，便于实时刷新（载荷中对双方的 friend_uid 各不相同）
    try:
        broadcast_user_ids({me_id}, {"type": "friend_removed", "friend_uid": friend_uid})
        # 需要向对方发送我的 uid，获取 header_uid 即可
        broadcast_user_ids({target_id}, {"type": "friend_removed", "friend_uid": header_uid})
    except Exception:
        pass
    return success({'removed': True, 'friend_uid': friend_uid})
