from flask import request
from .db import get_db

class AuthError(Exception):
    pass

def get_current_user_id() -> int:
    uid = request.headers.get('X-User-UID') or request.args.get('uid') or ''
    if not uid:
        raise AuthError('missing uid')
    with get_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id FROM users WHERE uid=?', (uid,))
        r = c.fetchone()
        if not r:
            raise AuthError('invalid uid')
        return int(r[0])

def friend_pair(a: int, b: int) -> tuple[int,int]:
    return (a,b) if a < b else (b,a)

__all__ = ['get_current_user_id','friend_pair','AuthError']
