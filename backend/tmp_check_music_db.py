import sqlite3, os
from backend.config import MUSIC_DB_PATH
print('MUSIC_DB_PATH =', MUSIC_DB_PATH, 'exists?', os.path.exists(MUSIC_DB_PATH))
if not os.path.exists(MUSIC_DB_PATH):
    raise SystemExit('music.db 不存在')
conn = sqlite3.connect(MUSIC_DB_PATH)
cur = conn.cursor()
print('\n[table_info user_music_playlist]')
try:
    cur.execute('PRAGMA table_info(user_music_playlist)')
    for r in cur.fetchall():
        print(r)
except Exception as e:
    print('PRAGMA error:', e)
print('\n[last 10 rows]')
try:
    cur.execute('SELECT id,uid,title,url,created_at FROM user_music_playlist ORDER BY id DESC LIMIT 10')
    rows = cur.fetchall()
    if not rows:
        print('(no rows)')
    for r in rows:
        print(r)
except Exception as e:
    print('query rows error:', e)
print('\n[count]')
try:
    cur.execute('SELECT COUNT(*) FROM user_music_playlist')
    print('total:', cur.fetchone()[0])
except Exception as e:
    print('count error:', e)
conn.close()
