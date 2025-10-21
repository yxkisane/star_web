from flask import request
from . import api_bp
from ..db import get_db
from ..responses import success, error
import secrets
import string

@api_bp.route('/chat/groups', methods=['GET','POST'])
def groups():
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid')
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,))
        r = c.fetchone()
        if not r:
            return error('invalid uid')
        user_id = int(r[0])
        if request.method == 'GET':
            c.execute('SELECT id, owner_id, name, avatar, code FROM chat_groups WHERE id IN (SELECT group_id FROM chat_group_members WHERE user_id=?)', (user_id,))
            rows = c.fetchall()
            groups = [ { 'id':g[0],'owner_id':g[1],'name':g[2],'avatar':g[3],'code':g[4]} for g in rows ]
            return success({'groups': groups})
        data = request.get_json(force=True) or {}
        name = (data.get('name') or '新群组').strip()[:60]
        c.execute('INSERT INTO chat_groups (owner_id, name) VALUES (?,?)', (user_id, name))
        gid = c.lastrowid
        c.execute('INSERT INTO chat_group_members (group_id,user_id,nickname,role) VALUES (?,?,?,?)', (gid,user_id,None,'owner'))
        conn.commit()
    return success({'group': { 'id': gid, 'name': name, 'owner_id': user_id, 'avatar': None, 'code': None }})


@api_bp.route('/chat/groups/<int:group_id>', methods=['GET','PUT','DELETE'])
def group_detail(group_id: int):
    """Group detail / update / dissolve.
    GET: return group with members.
    PUT: owner (or avatar self?) can update name / avatar.
    DELETE: owner dissolves group.
    """
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); ur = c.fetchone()
        if not ur:
            return error('invalid uid', status=401)
        user_id = int(ur[0])
        c.execute('SELECT id, owner_id, name, avatar, code FROM chat_groups WHERE id=?', (group_id,)); gr = c.fetchone()
        if not gr:
            return error('group not found', status=404)
        gid, owner_id, name, avatar, code = int(gr[0]), int(gr[1]), gr[2], gr[3], gr[4]
        # verify membership for any operation
        c.execute('SELECT role, nickname FROM chat_group_members WHERE group_id=? AND user_id=?', (gid, user_id))
        mr = c.fetchone()
        if not mr:
            return error('not a member', status=403)
        role = mr[0]
        if request.method == 'GET':
            # 返回成员详细：包含用户 name / email 供前端优先展示（昵称 > name > email > uid）
            c.execute('''SELECT m.user_id, u.uid, u.name, u.email, m.nickname, m.role
                         FROM chat_group_members m
                         JOIN users u ON u.id=m.user_id
                         WHERE m.group_id=?
                         ORDER BY m.user_id''', (gid,))
            members = [
                {
                    'user_id': r[0],
                    'uid': r[1],
                    'name': r[2],
                    'email': r[3],
                    'nickname': r[4],
                    'role': r[5],
                } for r in c.fetchall()
            ]
            return success({'group': {'id': gid, 'owner_id': owner_id, 'name': name, 'avatar': avatar, 'code': code, 'members': members}})
        if request.method == 'DELETE':
            if user_id != owner_id:
                return error('only owner can dissolve', status=403)
            # delete members, messages, invites then group (simplified cascade)
            c.execute('DELETE FROM chat_group_messages WHERE group_id=?', (gid,))
            c.execute('DELETE FROM chat_group_members WHERE group_id=?', (gid,))
            c.execute('DELETE FROM chat_group_invites WHERE group_id=?', (gid,))
            c.execute('DELETE FROM chat_groups WHERE id=?', (gid,))
            conn.commit()
            return success({'dissolved': True, 'group_id': gid})
        # PUT update
        data = request.get_json(force=True) or {}
        new_name = data.get('name'); new_avatar = data.get('avatar') if 'avatar' in data else None
        updates = {}
        if new_name is not None:
            if user_id != owner_id:
                return error('only owner can rename', status=403)
            name_str = str(new_name).strip()[:60] or '未命名群'
            c.execute('UPDATE chat_groups SET name=? WHERE id=?', (name_str, gid))
            updates['name'] = name_str
        if 'avatar' in data:
            if user_id != owner_id:
                return error('only owner can set avatar', status=403)
            avatar_val = str(new_avatar).strip() if new_avatar else None
            c.execute('UPDATE chat_groups SET avatar=? WHERE id=?', (avatar_val, gid))
            updates['avatar'] = avatar_val
        if not updates:
            return error('no changes')
        conn.commit()
        return success({'updated': True, **updates})


@api_bp.route('/chat/groups/<int:group_id>/avatar_code', methods=['POST'])
def group_avatar_code(group_id: int):
    """Generate or return existing share code for a group (used by frontend)."""
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); ur = c.fetchone()
        if not ur: return error('invalid uid', status=401)
        user_id = int(ur[0])
        c.execute('SELECT owner_id, code FROM chat_groups WHERE id=?', (group_id,)); gr = c.fetchone()
        if not gr: return error('group not found', status=404)
        owner_id, code = int(gr[0]), gr[1]
        c.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, user_id))
        if not c.fetchone(): return error('not a member', status=403)
        if not code:
            if user_id != owner_id:
                return error('only owner can generate code', status=403)
            alphabet = string.ascii_uppercase + string.digits
            code = ''.join(secrets.choice(alphabet) for _ in range(8))
            c.execute('UPDATE chat_groups SET code=? WHERE id=?', (code, group_id))
            conn.commit()
        return success({'code': code})


@api_bp.route('/chat/groups/<int:group_id>/messages/<int:mid>', methods=['PATCH','DELETE'])
def group_message_modify(group_id: int, mid: int):
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); ur = c.fetchone()
        if not ur: return error('invalid uid', status=401)
        user_id = int(ur[0])
        # verify membership
        c.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, user_id))
        if not c.fetchone(): return error('not a member', status=403)
        # verify ownership of message
        c.execute('SELECT sender_id FROM chat_group_messages WHERE id=? AND group_id=?', (mid, group_id))
        mr = c.fetchone()
        if not mr: return error('message not found', status=404)
        if int(mr[0]) != user_id:
            return error('not owner', status=403)
        if request.method == 'DELETE':
            c.execute('DELETE FROM chat_group_messages WHERE id=?', (mid,))
            conn.commit(); return success({'deleted': mid})
        data = request.get_json(force=True) or {}
        content = (data.get('content') or '').strip()
        if not content: return error('empty content')
        if len(content) > 4000: content = content[:4000]
        c.execute('UPDATE chat_group_messages SET content=? WHERE id=?', (content, mid))
        conn.commit(); return success({'updated': mid, 'content': content})


# --- group member & message utilities migrated from monolith ---
@api_bp.route('/chat/groups/<int:group_id>/members', methods=['POST'])
def group_add_member(group_id: int):
    try:
        uid = request.headers.get('X-User-UID')
        if not uid:
            return error('missing uid', status=401)
        with get_db() as conn:
            c = conn.cursor()
            c.execute('SELECT id FROM users WHERE uid=?', (uid,)); row = c.fetchone()
            if not row:
                return error('invalid uid', status=401)
            user_id = int(row[0])
            data = request.get_json(force=True) or {}
            target_uid = (data.get('uid') or '').strip()
            if not target_uid:
                return error('uid required')
            c.execute('SELECT owner_id FROM chat_groups WHERE id=?', (group_id,)); g = c.fetchone()
            if not g:
                return error('group not found', status=404)
            owner_id = int(g[0])
            if owner_id != user_id:
                return error('only owner can invite', status=403)
            c.execute('SELECT id FROM users WHERE uid=?', (target_uid,)); tr = c.fetchone()
            if not tr:
                return error('user not found', status=404)
            target_id = int(tr[0])
            c.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, target_id))
            if c.fetchone():
                return error('already member', status=409)
            c.execute('SELECT id FROM chat_group_invites WHERE group_id=? AND to_user_id=?', (group_id, target_id))
            if c.fetchone():
                return error('already invited', status=409)
            c.execute('INSERT INTO chat_group_invites (group_id, from_user_id, to_user_id) VALUES (?,?,?)', (group_id, user_id, target_id))
            conn.commit()
        return success({'pending': True})
    except Exception:
        return error('server error', status=500)


@api_bp.route('/chat/groups/<int:group_id>/members/<string:member_uid>', methods=['DELETE','PUT'])
def group_member_ops(group_id: int, member_uid: str):
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); r = c.fetchone()
        if not r:
            return error('invalid uid', status=401)
        uid = int(r[0])
        c.execute('SELECT owner_id FROM chat_groups WHERE id=?', (group_id,)); g = c.fetchone()
        if not g:
            return error('group not found', status=404)
        owner_id = int(g[0])
        c.execute('SELECT id FROM users WHERE uid=?', (member_uid,)); ur = c.fetchone()
        if not ur:
            return error('user not found', status=404)
        member_id = int(ur[0])
        if request.method == 'DELETE':
            if uid != owner_id and uid != member_id:
                return error('no permission', status=403)
            if member_id == owner_id:
                return error('cannot remove owner', status=400)
            c.execute('DELETE FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, member_id))
            if c.rowcount == 0:
                return error('not a member', status=404)
            conn.commit(); return success({'removed': True})
        # PUT nickname: 允许本人或群主修改（群主可改任意成员，成员只能改自己）
        if uid != owner_id and uid != member_id:
            return error('no permission', status=403)
        data = request.get_json(force=True) or {}
        nickname = (data.get('nickname') or '').strip()[:40]
        c.execute('UPDATE chat_group_members SET nickname=? WHERE group_id=? AND user_id=?', (nickname or None, group_id, member_id))
        if c.rowcount == 0:
            return error('not a member', status=404)
        conn.commit(); return success({'updated': True, 'nickname': nickname or None})


@api_bp.route('/chat/groups/<int:group_id>/members/<string:member_uid>/purge_messages', methods=['POST'])
def group_member_purge_messages(group_id: int, member_uid: str):
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); r = c.fetchone()
        if not r: return error('invalid uid', status=401)
        uid = int(r[0])
        c.execute('SELECT owner_id FROM chat_groups WHERE id=?', (group_id,)); g = c.fetchone()
        if not g: return error('group not found', status=404)
        owner_id = int(g[0])
        c.execute('SELECT id FROM users WHERE uid=?', (member_uid,)); ur = c.fetchone()
        if not ur: return error('user not found', status=404)
        member_id = int(ur[0])
        if uid != owner_id and uid != member_id:
            return error('no permission', status=403)
        c.execute('DELETE FROM chat_group_messages WHERE group_id=? AND sender_id=?', (group_id, member_id))
        count = c.rowcount; conn.commit()
    return success({'purged': count})


@api_bp.route('/chat/groups/<int:group_id>/messages', methods=['GET','POST'])
def group_messages(group_id: int):
    uid_hdr = request.headers.get('X-User-UID')
    if not uid_hdr:
        return error('missing uid', status=401)
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid_hdr,)); r = c.fetchone()
        if not r: return error('invalid uid', status=401)
        uid = int(r[0])
        c.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, uid))
        if not c.fetchone(): return error('not a member', status=403)
        if request.method == 'GET':
            since_id_raw = request.args.get('since_id')
            try: since_id = int(since_id_raw) if since_id_raw else None
            except ValueError: since_id=None
            limit_raw = request.args.get('limit') or '50'
            try: limit=int(limit_raw)
            except ValueError: limit=50
            if limit<=0: limit=50
            if limit>200: limit=200
            base = 'SELECT gm.id, gm.sender_id, gm.content, gm.created_at, u.uid as sender_uid FROM chat_group_messages gm JOIN users u ON u.id=gm.sender_id WHERE gm.group_id=?'
            params=[group_id]
            if since_id is not None:
                base += ' AND gm.id > ?'; params.append(since_id)
            base += ' ORDER BY gm.id DESC LIMIT ?'; params.append(limit)
            c.execute(base, params)
            rows=c.fetchall(); msgs=[{'id':r[0],'sender_id':r[1],'content':r[2],'created_at':r[3],'sender_uid':r[4]} for r in rows][::-1]
            return success({'messages': msgs})
        data = request.get_json(force=True) or {}
        content = (data.get('content') or '').strip()
        if not content: return error('empty content')
        if len(content) > 4000: content = content[:4000]
        c.execute('INSERT INTO chat_group_messages (group_id, sender_id, content) VALUES (?,?,?)', (group_id, uid, content))
        mid = c.lastrowid; conn.commit()
        c.execute('SELECT gm.id, gm.sender_id, gm.content, gm.created_at, u.uid as sender_uid FROM chat_group_messages gm JOIN users u ON u.id=gm.sender_id WHERE gm.id=?', (mid,))
        rmsg = c.fetchone()
        if not rmsg: return success({'message': None})
        return success({'message': {'id': rmsg[0],'group_id': group_id,'sender_id': rmsg[1],'content': rmsg[2],'created_at': rmsg[3],'sender_uid': rmsg[4]}})
