from flask import request
from . import api_bp
from ..db import get_db
from ..responses import success, error
from ..utils import get_current_user_id, AuthError

@api_bp.route('/login', methods=['POST'])
def login():
    data = request.get_json(force=True) or {}
    email = data.get('email')
    password = data.get('password')
    if not email or not password:
        return error('missing credentials')
    with get_db() as conn:
        c = conn.cursor()
        c.execute("SELECT id, uid, name, email, role, COALESCE(page_access_rev,0) FROM users WHERE email=? AND password=?", (email, password))
        row = c.fetchone()
    if not row:
        return error('invalid credentials', status=401)
    return success({'user': {"id": row[0], "uid": row[1], "name": row[2], "email": row[3], "role": row[4], "page_access_rev": row[5]}})

# --- Users management (basic admin-like endpoints) ---
@api_bp.route('/users', methods=['GET','POST'])
def users_list_create():
    if request.method == 'GET':
        with get_db() as conn:
            c = conn.cursor()
            c.execute('SELECT id, uid, name, email, role, avatar, qq FROM users ORDER BY id DESC LIMIT 500')
            rows = c.fetchall()
            users=[{'id':r[0],'uid':r[1],'name':r[2],'email':r[3],'role':r[4],'avatar':r[5],'qq':r[6]} for r in rows]
        return success({'users': users})
    data = request.get_json(force=True) or {}
    email = (data.get('email') or '').strip()
    password = (data.get('password') or '').strip() or '123456'
    name = (data.get('name') or '').strip() or None
    role = (data.get('role') or 'user').strip() or 'user'
    if not email:
        return error('email required')
    import uuid, sqlite3
    uid_val = uuid.uuid4().hex
    with get_db() as conn:
        c = conn.cursor()
        try:
            c.execute('INSERT INTO users (uid, email, password, name, role) VALUES (?,?,?,?,?)', (uid_val, email, password, name, role))
            user_id = c.lastrowid
            conn.commit()
        except sqlite3.IntegrityError:
            return error('email exists', status=409)
    return success({'user': {'id': user_id, 'uid': uid_val, 'email': email, 'name': name, 'role': role}})

@api_bp.route('/users/<int:user_id>', methods=['PUT','DELETE'])
def users_update_delete(user_id: int):
    with get_db() as conn:
        c = conn.cursor()
        if request.method == 'DELETE':
            c.execute('DELETE FROM users WHERE id=?', (user_id,))
            conn.commit()
            if c.rowcount == 0:
                return error('not found', status=404)
            return success({'deleted': user_id})
        data = request.get_json(force=True) or {}
        fields=[]; params=[]
        for key in ['name','email','password','role','avatar','qq']:
            if key in data and data[key] is not None:
                fields.append(f'{key}=?'); params.append(data[key])
        if not fields:
            return error('nothing to update')
        params.append(user_id)
        c.execute(f'UPDATE users SET {", ".join(fields)} WHERE id=?', params)
        conn.commit()
        if c.rowcount == 0:
            return error('not found', status=404)
        c.execute('SELECT id, uid, name, email, role, avatar, qq, COALESCE(page_access_rev,0) FROM users WHERE id=?', (user_id,))
        r=c.fetchone()
    return success({'user': {'id': r[0],'uid': r[1],'name': r[2],'email': r[3],'role': r[4],'avatar': r[5],'qq': r[6], 'page_access_rev': r[7]}})

# --- Per-user page access management ---
@api_bp.route('/users/<int:user_id>/page-access', methods=['GET','PUT'])
def user_page_access(user_id: int):
    with get_db() as conn:
        c = conn.cursor()
        # ensure user exists
        c.execute('SELECT id, role FROM users WHERE id=?', (user_id,))
        ur = c.fetchone()
        if not ur:
            return error('not found', status=404)
        if request.method == 'GET':
            c.execute('SELECT page, allowed FROM user_page_access WHERE user_id=?', (user_id,))
            rows = c.fetchall()
            data = {r[0]: bool(r[1]) for r in rows if r[0] != 'dashboard'}  # dashboard 永远允许，不返回
            c.execute('SELECT COALESCE(page_access_rev,0) FROM users WHERE id=?', (user_id,))
            rev = (c.fetchone() or [0])[0]
            return success({'pages': data, 'rev': rev})
        # PUT: replace set
        body = request.get_json(force=True) or {}
        pages = body.get('pages') or {}
        if not isinstance(pages, dict):
            return error('pages must be object')
        # simple validation: page keys string, value bool
        normalized = []
        for k,v in pages.items():
            if not isinstance(k, str):
                continue
            if k == 'dashboard':  # 仪表盘不可禁止，忽略
                continue
            allowed = 1 if bool(v) else 0
            normalized.append((k, allowed))
        try:
            c.execute('DELETE FROM user_page_access WHERE user_id=?', (user_id,))
            if normalized:
                c.executemany('INSERT INTO user_page_access (user_id, page, allowed) VALUES (?,?,?)', [(user_id, k, a) for k,a in normalized])
            c.execute('UPDATE users SET page_access_rev = COALESCE(page_access_rev,0) + 1 WHERE id=?', (user_id,))
            c.execute('SELECT COALESCE(page_access_rev,0) FROM users WHERE id=?', (user_id,))
            new_rev = (c.fetchone() or [0])[0]
            conn.commit()
        except Exception as e:
            return error('save failed')
        return success({'saved': True, 'pages': {k: bool(a) for k,a in normalized}, 'rev': new_rev})

@api_bp.route('/users/<int:user_id>/page-access-rev', methods=['GET'])
def user_page_access_rev(user_id: int):
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT COALESCE(page_access_rev,0) FROM users WHERE id=?', (user_id,))
        r = c.fetchone()
        if not r:
            return error('not found', status=404)
        return success({'rev': r[0]})

# --- System settings (admin only) ---
@api_bp.route('/system/settings', methods=['GET','PUT'])
def system_settings():
    with get_db() as conn:
        c = conn.cursor()
        if request.method == 'GET':
            c.execute('SELECT key, value FROM system_settings')
            rows = c.fetchall()
            data = {r[0]: r[1] for r in rows}
            return success({'settings': data})
        # role validation (placeholder): attempt to extract user id if session integration exists later
        body = request.get_json(force=True) or {}
        role = body.get('role') or request.headers.get('X-User-Role') or ''
        if role != 'admin':
            return error('forbidden', status=403)
        allowed_keys = {'site_title','site_logo','storage_mode','tab_suffix'}
        updates = {}
        for k in allowed_keys:
            if k in body and body[k] is not None:
                v = str(body[k])
                if k == 'storage_mode' and v not in ('oss','local'):
                    continue
                updates[k] = v
        for k,v in updates.items():
            c.execute('REPLACE INTO system_settings (key,value) VALUES (?,?)', (k,v))
        conn.commit()
        # return merged
        c.execute('SELECT key, value FROM system_settings')
        rows = c.fetchall()
        merged = {r[0]: r[1] for r in rows}
        return success({'updated': updates, 'settings': merged})
