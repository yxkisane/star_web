from flask import request
from . import api_bp
from ..utils import get_current_user_id, AuthError, friend_pair
from ..db import get_db
from ..responses import success, error

# Private messages (basic subset)
@api_bp.route('/chat/private/<string:peer_uid>/messages', methods=['GET','POST'])
def private_messages(peer_uid: str):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e))
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (peer_uid,))
        pr = c.fetchone()
        if not pr:
            return error('peer not found', status=404)
        peer_id = int(pr[0])
        if request.method == 'GET':
            since_id_raw = request.args.get('since_id')
            try:
                since_id = int(since_id_raw) if since_id_raw else None
            except ValueError:
                since_id = None
            limit_raw = request.args.get('limit') or '50'
            try:
                limit = int(limit_raw)
            except ValueError:
                limit = 50
            if limit <= 0: limit = 50
            if limit > 200: limit = 200
            base = '''
                SELECT pm.id, pm.sender_id, pm.receiver_id, pm.content, pm.created_at, su.uid as sender_uid, ru.uid as receiver_uid
                FROM private_messages pm
                JOIN users su ON su.id=pm.sender_id
                JOIN users ru ON ru.id=pm.receiver_id
                WHERE ((pm.sender_id=? AND pm.receiver_id=?) OR (pm.sender_id=? AND pm.receiver_id=?))
            '''
            params = [uid, peer_id, peer_id, uid]
            if since_id is not None:
                base += ' AND pm.id > ?'
                params.append(since_id)
            base += ' ORDER BY pm.id DESC LIMIT ?'
            params.append(limit)
            c.execute(base, params)
            rows = c.fetchall()
            msgs = [ {'id':r[0],'sender_id':r[1],'receiver_id':r[2],'content':r[3],'created_at':r[4],'sender_uid':r[5],'receiver_uid':r[6]} for r in rows ][::-1]
            return success({'messages': msgs})
        data = request.get_json(force=True) or {}
        content = (data.get('content') or '').strip()
        if not content:
            return error('empty content')
        if len(content) > 4000:
            return error('too long')
        c.execute('INSERT INTO private_messages (sender_id, receiver_id, content) VALUES (?,?,?)', (uid, peer_id, content))
        mid = c.lastrowid
        conn.commit()
        return success({'message': {'id': mid, 'sender_id': uid, 'receiver_id': peer_id, 'content': content, 'created_at': None, 'sender_uid': None, 'receiver_uid': peer_uid }})


@api_bp.route('/chat/private/<string:peer_uid>/messages/<int:mid>', methods=['DELETE','PATCH'])
def private_message_modify(peer_uid: str, mid: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    with get_db() as conn:
        c = conn.cursor()
        # resolve peer id
        c.execute('SELECT id FROM users WHERE uid=?', (peer_uid,))
        pr = c.fetchone()
        if not pr:
            return error('peer not found', status=404)
        peer_id = int(pr[0])
        # verify ownership and pair integrity
        c.execute('''
            SELECT id FROM private_messages
            WHERE id=? AND sender_id=? AND (
                (sender_id=? AND receiver_id=?) OR (sender_id=? AND receiver_id=?)
            )
        ''', (mid, uid, uid, peer_id, peer_id, uid))
        row = c.fetchone()
        if not row:
            return error('not found or no permission', status=404)
        if request.method == 'DELETE':
            c.execute('DELETE FROM private_messages WHERE id=?', (mid,))
            conn.commit()
            return success({'deleted': mid})
        data = request.get_json(force=True) or {}
        content = (data.get('content') or '').strip()
        if not content:
            return error('empty content')
        if len(content) > 4000:
            content = content[:4000]
        c.execute('UPDATE private_messages SET content=? WHERE id=?', (content, mid))
        conn.commit()
    return success({'updated': mid, 'content': content})


# --- legacy polling helper endpoints (still used by frontend watcher) ---
@api_bp.route('/chat/private/incoming', methods=['GET', 'OPTIONS'])
def private_incoming():
    if request.method == 'OPTIONS':
        return ('', 204)
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    after_raw = request.args.get('after') or '0'
    try:
        after = int(after_raw)
        if after < 0:
            after = 0
    except ValueError:
        after = 0
    limit_raw = request.args.get('limit') or '20'
    try:
        limit = int(limit_raw)
    except ValueError:
        limit = 20
    if limit <= 0:
        limit = 20
    if limit > 100:
        limit = 100
    with get_db() as conn:
        c = conn.cursor()
        c.execute('''
            SELECT pm.id, pm.sender_id, pm.receiver_id, pm.content, pm.created_at, u.uid as sender_uid, u.name, u.email
            FROM private_messages pm
            JOIN users u ON u.id=pm.sender_id
            WHERE pm.receiver_id=? AND pm.id>?
            ORDER BY pm.id ASC
            LIMIT ?
        ''', (uid, after, limit))
        rows = c.fetchall()
        messages = [
            {
                'id': r[0],
                'sender_id': r[1],
                'receiver_id': r[2],
                'content': r[3],
                'created_at': r[4],
                'sender_uid': r[5],
                'sender_name': r[6],
                'sender_email': r[7],
            } for r in rows
        ]
    return success({'messages': messages, 'after': after, 'count': len(messages)})


@api_bp.route('/chat/private/unread_summary', methods=['GET', 'OPTIONS'])
def private_unread_summary():
    if request.method == 'OPTIONS':
        return ('', 204)
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    since_id_raw = request.args.get('since_id')
    try:
        since_id = int(since_id_raw) if since_id_raw else 0
    except ValueError:
        since_id = 0
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT MAX(id) FROM private_messages WHERE receiver_id=?', (uid,))
        max_id_row = c.fetchone()
        max_id = int(max_id_row[0]) if max_id_row and max_id_row[0] is not None else 0
        if since_id > 0:
            c.execute('SELECT COUNT(1) FROM private_messages WHERE receiver_id=? AND id>?', (uid, since_id))
            count = int(c.fetchone()[0])
        else:
            count = 0
    return success({'max_id': max_id, 'count': count, 'since_id': since_id})
