import requests, os
base = os.environ.get('BACKEND_TEST_ORIGIN','http://127.0.0.1:5000')
uid = 'debug-test-uid'
print('Testing base', base)
try:
    r = requests.post(f'{base}/api/music/user/add', json={'title':'TestSong','url':'https://example.com/a.mp3'}, headers={'X-User-UID':uid}, timeout=5)
    print('ADD status', r.status_code, r.text)
    r2 = requests.get(f'{base}/api/music/user/playlist', headers={'X-User-UID':uid}, timeout=5)
    print('PLAYLIST status', r2.status_code, r2.text)
except Exception as e:
    print('HTTP error', e)
