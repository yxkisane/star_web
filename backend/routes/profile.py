from flask import request, jsonify
from . import api_bp
from ..db import get_db
from ..responses import success, error

@api_bp.route('/profile', methods=['GET','POST'])
def profile():
    if request.method == 'GET':
        email = request.args.get('email')
        uid = request.args.get('uid')
        if not email and not uid:
            return error('missing identifier', status=400)
        with get_db() as conn:
            c = conn.cursor()
            if uid:
                c.execute('SELECT id, uid, name, email, avatar, qq, role FROM users WHERE uid=?', (uid,))
            else:
                c.execute('SELECT id, uid, name, email, avatar, qq, role FROM users WHERE email=?', (email,))
            row = c.fetchone()
            if not row:
                return error('not found', status=404)
            return success({'user': {'id': row[0], 'uid': row[1], 'name': row[2], 'email': row[3], 'avatar': row[4], 'qq': row[5], 'role': row[6]}})
    data = request.get_json(force=True) or {}
    email = data.get('email')
    uid = data.get('uid')
    name = data.get('name')
    avatar = data.get('avatar')
    qq = data.get('qq')
    password = data.get('password')
    new_email = data.get('newEmail')
    if not email and not uid:
        return error('missing identifier', status=400)
    if name is None and avatar is None and qq is None and password is None and new_email is None:
        return error('nothing to update', status=400)
    with get_db() as conn:
        c = conn.cursor()
        # resolve user id
        if uid:
            c.execute('SELECT id FROM users WHERE uid=?', (uid,))
        else:
            c.execute('SELECT id FROM users WHERE email=?', (email,))
        r = c.fetchone()
        if not r:
            return error('not found', status=404)
        user_id = int(r[0])
        # apply updates
        if password is not None:
            c.execute('UPDATE users SET password=? WHERE id=?', (password, user_id))
        if new_email is not None:
            try:
                c.execute('UPDATE users SET email=? WHERE id=?', (new_email, user_id))
            except Exception:
                return error('email exists', status=409)
        # partial field set combos
        sets = []
        params = []
        if name is not None:
            sets.append('name=?'); params.append(name)
        if avatar is not None:
            sets.append('avatar=?'); params.append(avatar)
        if qq is not None:
            sets.append('qq=?'); params.append(qq)
        if sets:
            sql = f"UPDATE users SET {', '.join(sets)} WHERE id=?"
            params.append(user_id)
            c.execute(sql, params)
        conn.commit()
    return success({'updated': True})

__all__ = ['profile']