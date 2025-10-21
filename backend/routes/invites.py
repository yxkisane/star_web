from flask import request
from . import api_bp
from ..utils import get_current_user_id, AuthError
from ..db import get_db
from ..responses import success, error

@api_bp.route('/chat/groups/<int:group_id>/invites', methods=['GET','POST'])
def group_invites(group_id: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e))
    with get_db() as conn:
        cur = conn.cursor()
        # verify group membership
        cur.execute('SELECT id FROM chat_groups WHERE id=?', (group_id,))
        if not cur.fetchone():
            return error('group not found', status=404)
        cur.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, uid))
        if not cur.fetchone():
            return error('not a member', status=403)
        if request.method == 'GET':
            cur.execute('''SELECT gi.id, gi.group_id, u.uid as invitee_uid, gi.created_at
                           FROM chat_group_invites gi JOIN users u ON u.id = gi.to_user_id
                           WHERE gi.group_id=? ORDER BY gi.id DESC LIMIT 100''', (group_id,))
            rows = cur.fetchall()
            invites = [{'id':r[0],'group_id':r[1],'invitee_uid':r[2],'created_at':r[3]} for r in rows]
            return success({'invites': invites})
        data = request.get_json(force=True) or {}
        invitee_uid = (data.get('invitee_uid') or '').strip()
        if not invitee_uid:
            return error('empty invitee_uid')
        cur.execute('SELECT id FROM users WHERE uid=?', (invitee_uid,))
        r = cur.fetchone()
        if not r:
            return error('invitee not found', status=404)
        invitee_id = r[0]
        cur.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, invitee_id))
        if cur.fetchone():
            return error('already member')
        cur.execute('INSERT INTO chat_group_invites (group_id, from_user_id, to_user_id) VALUES (?,?,?)', (group_id, uid, invitee_id))
        iid = cur.lastrowid
        conn.commit()
        return success({'invite': {'id': iid, 'group_id': group_id, 'invitee_uid': invitee_uid}})


@api_bp.route('/chat/group_invites', methods=['GET'])
def list_group_invites():
    """List group invites targeted to current user (for global watcher).
    Returns fields matching legacy frontend expectations.
    """
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e))
    with get_db() as conn:
        cur = conn.cursor()
        # fetch invites where current user is invitee
        cur.execute('''
            SELECT i.id, i.group_id, g.name as group_name, fu.uid as from_uid, fu.name as from_name, fu.email as from_email, i.created_at
            FROM chat_group_invites i
            JOIN chat_groups g ON g.id=i.group_id
            JOIN users fu ON fu.id=i.from_user_id
            WHERE i.to_user_id=?
            ORDER BY i.id DESC LIMIT 100
        ''', (uid,))
        rows = cur.fetchall()
        invites = [
            {
                'id': r[0],
                'group_id': r[1],
                'group_name': r[2],
                'from_uid': r[3],
                'from_name': r[4],
                'from_email': r[5],
                'created_at': r[6],
            } for r in rows
        ]
    return success({'invites': invites})


@api_bp.route('/chat/group_invites/<int:inv_id>/accept', methods=['POST'])
def accept_group_invite(inv_id: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    import sqlite3
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute('SELECT id, group_id, to_user_id FROM chat_group_invites WHERE id=?', (inv_id,))
        inv = cur.fetchone()
        if not inv:
            return error('invite not found', status=404)
        if int(inv[2]) != uid:
            return error('not your invite', status=403)
        group_id = int(inv[1])
        cur.execute('SELECT 1 FROM chat_group_members WHERE group_id=? AND user_id=?', (group_id, uid))
        if not cur.fetchone():
            try:
                cur.execute('INSERT INTO chat_group_members (group_id, user_id) VALUES (?,?)', (group_id, uid))
            except sqlite3.IntegrityError:
                pass
        cur.execute('DELETE FROM chat_group_invites WHERE id=?', (inv_id,))
        conn.commit()
        return success({'accepted': True, 'group_id': group_id})


@api_bp.route('/chat/group_invites/<int:inv_id>/reject', methods=['POST'])
def reject_group_invite(inv_id: int):
    try:
        uid = get_current_user_id()
    except AuthError as e:
        return error(str(e), status=401)
    with get_db() as conn:
        cur = conn.cursor()
        cur.execute('SELECT id, to_user_id FROM chat_group_invites WHERE id=?', (inv_id,))
        inv = cur.fetchone()
        if not inv:
            return error('invite not found', status=404)
        if int(inv[1]) != uid:
            return error('not your invite', status=403)
        cur.execute('DELETE FROM chat_group_invites WHERE id=?', (inv_id,))
        conn.commit()
        return success({'rejected': True, 'invite_id': inv_id})
