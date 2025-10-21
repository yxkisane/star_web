from flask import request
from . import api_bp
from ..utils import get_current_user_id, AuthError
from ..db import get_db
from ..responses import success, error

@api_bp.route('/records', methods=['GET'])
def list_records():
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e))
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute('SELECT id, user_id, action, created_at FROM work_records WHERE user_id=? ORDER BY id DESC LIMIT 100', (uid,))
        rows = cur.fetchall()
        recs = [{'id':r[0],'user_id':r[1],'action':r[2],'created_at':r[3]} for r in rows]
    return success({'records': recs})

@api_bp.route('/records', methods=['POST'])
def add_record():
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e))
    data = request.get_json(force=True) or {}
    action = (data.get('action') or '').strip()
    if not action:
        return error('empty action')
    if len(action) > 1024:
        return error('too long')
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute('INSERT INTO work_records (user_id, action) VALUES (?,?)', (uid, action))
        rid = cur.lastrowid
        conn.commit()
    return success({'record': {'id': rid, 'user_id': uid, 'action': action}})
