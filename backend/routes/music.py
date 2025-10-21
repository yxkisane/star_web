from flask import request, jsonify, send_from_directory, abort, make_response
import os, sqlite3
from . import api_bp
from ..music import search, resolve_download, download_to_library, list_tracks, MusicSearchItem
from ..db import get_db, get_music_db
import requests, json

def _validate_uid(uid: str | None):
    if not uid: return None
    u = uid.strip()
    return u or None

def _extract_uid():
    """统一提取 uid，支持：
    1. 自定义头 X-User-UID（旧方式，会引发预检）
    2. 查询参数 ?uid=
    3. JSON / 表单 body 中的 uid 字段（POST/PUT/PATCH/DELETE）

    这样前端对 GET /music/user/playlist 可改为使用 ?uid=xxx 避免自定义头触发 CORS 预检。
    """
    uid = _validate_uid(request.headers.get('X-User-UID'))
    if not uid:
        uid = _validate_uid(request.args.get('uid'))
    if not uid and request.method in ('POST','PUT','PATCH','DELETE'):
        data = request.get_json(silent=True) or {}
        uid = _validate_uid(data.get('uid'))
    return uid

# --- Basic CORS helper (allow simple cross-origin dev access) ---
ALLOWED_ORIGINS = os.environ.get('MUSIC_CORS_ORIGINS', '*')  # comma separated or '*'

def _corsify(resp):
    """Ensure music endpoints have CORS headers aligned with global config.

    If global CORS already injected headers, we extend (not overwrite) them.
    """
    try:
        import logging
        log = logging.getLogger(__name__)
        origin = request.headers.get('Origin','')
        allow_origin = resp.headers.get('Access-Control-Allow-Origin') or '*'
        if allow_origin == '*':
            if ALLOWED_ORIGINS != '*':
                allowed_set = {o.strip() for o in ALLOWED_ORIGINS.split(',') if o.strip()}
                if origin in allowed_set:
                    allow_origin = origin
                elif allowed_set:
                    allow_origin = next(iter(allowed_set))
        resp.headers['Access-Control-Allow-Origin'] = allow_origin
        existed_hdrs = resp.headers.get('Access-Control-Allow-Headers','')
        base_headers = {'Content-Type','Authorization','X-User-UID'}
        if existed_hdrs:
            for h in existed_hdrs.split(','):
                if h.strip():
                    base_headers.add(h.strip())
        resp.headers['Access-Control-Allow-Headers'] = ', '.join(sorted(base_headers))
        resp.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, PATCH, OPTIONS'
        resp.headers['Access-Control-Max-Age'] = '600'
        if 'Access-Control-Allow-Credentials' not in resp.headers:
            resp.headers['Access-Control-Allow-Credentials'] = 'false'
        if 'Vary' in resp.headers:
            if 'Origin' not in resp.headers['Vary']:
                resp.headers['Vary'] += ', Origin'
        else:
            resp.headers['Vary'] = 'Origin'
        try:
            if not getattr(resp, '_music_cors_logged', False):
                log.info('music.cors origin=%s allow=%s path=%s', origin, allow_origin, request.path)
                resp._music_cors_logged = True  # type: ignore
        except Exception:
            pass
    except Exception:
        pass
    return resp

@api_bp.before_app_request
def _music_cors_preflight():
    # 提前捕获预检（统一返回 200）：某些浏览器/代理对 204 处理不稳定
    if request.method == 'OPTIONS' and '/music/' in request.path:
        r = make_response('', 200)
        return _corsify(r)

@api_bp.after_app_request
def _music_cors_after(resp):
    if '/music/' in request.path:
        return _corsify(resp)
    return resp

# 显式 OPTIONS 通配路由，补充部分环境下 before_app_request 未拦截的情况
@api_bp.route('/music/<path:_any>', methods=['OPTIONS'])
@api_bp.route('/music', methods=['OPTIONS'])
@api_bp.route('/api/music/<path:_any>', methods=['OPTIONS'])
@api_bp.route('/api/music', methods=['OPTIONS'])
def music_options(_any=None):  # type: ignore
    return _corsify(make_response('', 200))

 # (legacy user id lookup removed; using independent music.db with uid string)


def _library_root():
    """Return the unified music library path across OS.

    Priority (first non-empty wins):
      1. env MUSIC_ROOT (points directly to music folder)
      2. env LOCAL_FILE_ROOT (we append /music)
      3. OS-specific default base + /music

    OS specific base defaults:
      - Windows:  %PUBLIC%/star_media  (fallback: %USERPROFILE%/star_media)
      - macOS:    ~/Library/Application Support/star_media
      - Linux/Unix: ~/.local/share/star_media

    This keeps downloaded tracks outside the source tree by default so different
    deployments or code updates don't wipe the library, while still allowing
    explicit override via environment variables.
    """
    # Direct override to final music folder
    music_root_env = os.environ.get('MUSIC_ROOT')
    if music_root_env:
        music_dir = os.path.abspath(music_root_env)
        os.makedirs(music_dir, exist_ok=True)
        return music_dir

    # Base override (legacy) then append music
    base = os.environ.get('LOCAL_FILE_ROOT')
    if not base:
        plat = os.name  # 'nt' or 'posix'
        if plat == 'nt':  # Windows
            base = os.environ.get('PUBLIC') or os.environ.get('USERPROFILE') or os.getcwd()
            base = os.path.join(base, 'star_media')
        else:
            # Distinguish macOS vs Linux via platform.system()
            import platform
            system = platform.system().lower()
            if 'darwin' in system:  # macOS
                base = os.path.expanduser('~/Library/Application Support/star_media')
            else:  # Linux / other Unix
                base = os.path.expanduser('~/.local/share/star_media')
    music_dir = os.path.join(base, 'music')
    try:
        os.makedirs(music_dir, exist_ok=True)
        return music_dir
    except Exception as e:  # 目录创建失败则回退旧逻辑（项目内 uploaded/music）
        try:
            fallback = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'uploaded', 'music'))
            os.makedirs(fallback, exist_ok=True)
            # 记录一次日志（懒加载 logger）
            try:
                import logging; logging.getLogger(__name__).warning('music library fallback due to error creating %s: %s -> %s', music_dir, e, fallback)
            except Exception:
                pass
            return fallback
        except Exception:
            # 最终再尝试当前工作目录 music
            final = os.path.abspath('music')
            os.makedirs(final, exist_ok=True)
            return final


@api_bp.route('/music/search')
def music_search():
    q = (request.args.get('q') or '').strip()
    if not q:
        return jsonify({'ok': True, 'items': []})
    items = search(q)
    resolved = [{'title': it.title, 'page_url': it.page_url} for it in items]
    return jsonify({'ok': True, 'items': resolved})


@api_bp.route('/music/resolve', methods=['POST'])
def music_resolve():
    data = request.get_json(silent=True) or {}
    page_url = (data.get('page_url') or '').strip()
    title = (data.get('title') or '').strip() or '未知'
    browser_flag = data.get('browser')  # true/false optional
    debug_flag = data.get('debug')
    if not page_url:
        return jsonify({'ok': False, 'message': 'page_url required'}), 400
    use_browser = None
    if isinstance(browser_flag, bool):
        use_browser = browser_flag
    elif isinstance(browser_flag, str):
        if browser_flag.lower() in ('1','true','yes','on'):
            use_browser = True
        elif browser_flag.lower() in ('0','false','no','off'):
            use_browser = False
    collect_debug = False
    if isinstance(debug_flag, bool):
        collect_debug = debug_flag
    elif isinstance(debug_flag, str):
        collect_debug = debug_flag.lower() in ('1','true','yes','on')
    result = resolve_download(MusicSearchItem(title=title, page_url=page_url), use_browser=use_browser, collect_debug=collect_debug)
    if collect_debug:
        item, dbg = result  # type: ignore
        return jsonify({'ok': True, 'title': item.title, 'download_url': item.download_url, 'cover_url': item.cover_url, 'debug': dbg})
    else:
        item = result  # type: ignore
        return jsonify({'ok': True, 'title': item.title, 'download_url': item.download_url, 'cover_url': item.cover_url})


@api_bp.route('/music/test-resolve')
def music_test_resolve():
    """测试解析接口：GET 传 page_url(必填) & optional title，始终浏览器模式+debug，便于排查。
    示例：/api/music/test-resolve?page_url=https://www.gequbao.com/song/xxx
    """
    page_url = (request.args.get('page_url') or '').strip()
    title = (request.args.get('title') or '').strip() or '未知'
    if not page_url:
        return jsonify({'ok': False, 'message': 'page_url required'}), 400
    res = resolve_download(MusicSearchItem(title=title, page_url=page_url), use_browser=True, collect_debug=True)
    item, dbg = res  # type: ignore
    return jsonify({'ok': True, 'title': item.title, 'download_url': item.download_url, 'cover_url': item.cover_url, 'debug': dbg})

# ---------------- NetEase (vkeys.cn) proxy search/resolve ----------------
@api_bp.route('/music/netease/search')
def music_netease_search():
    """Proxy to vkeys.cn NetEase search. Returns list of candidates with choose index.
    Front-end supplies q as ?q= keyword.
    """
    kw = (request.args.get('q') or '').strip()
    if not kw:
        return jsonify({'ok': True, 'items': []})
    try:
        page = int(request.args.get('page') or '1')
    except ValueError:
        page = 1
    try:
        num = int(request.args.get('num') or '10')
    except ValueError:
        num = 10
    page = max(1, min(page, 1000))  # simple bounds
    num = max(1, min(num, 50))
    try:
        r = requests.get('https://api.vkeys.cn/v2/music/netease', params={'word': kw, 'page': page, 'num': num}, timeout=10)
        data = r.json()
    except Exception as e:
        return jsonify({'ok': False, 'message': f'external error: {e}'}), 502
    # Expect data list maybe under data['list'] or data['data'] depending on API; defensively extract.
    items_raw = []
    if isinstance(data, dict):
        # Try common keys
        for key in ('data','list','result','songs'):
            v = data.get(key)
            if isinstance(v, list):
                items_raw = v
                break
    results = []
    for idx, it in enumerate(items_raw):
        # Compose title = song + ' - ' + singer(s)
        if not isinstance(it, dict):
            continue
        song = str(it.get('song') or it.get('title') or '')
        singer = str(it.get('singer') or it.get('artist') or it.get('artists') or '')
        album = str(it.get('album') or '')
        display = song
        if singer:
            display += f' - {singer}'
        elif album:
            display += f' ({album})'
        if not display.strip():
            continue
        abs_choose = (page - 1) * num + (idx + 1)
        results.append({
            'id': str(it.get('id') or f'{idx}'),
            'title': display.strip(),
            'choose': abs_choose,  # global index across pages
            'page_index': idx + 1,  # index within this page
            'page': page,
            'page_size': num,
            'word': kw,
            'source': 'netease'
        })
    return jsonify({'ok': True, 'items': results})

@api_bp.route('/music/netease/resolve', methods=['POST'])
def music_netease_resolve():
    data = request.get_json(silent=True) or {}
    word = (data.get('word') or '').strip()
    choose = data.get('choose')  # expected 1-based index
    quality = data.get('quality') or 9  # default high quality
    if not word or not choose:
        return jsonify({'ok': False, 'message': 'word & choose required'}), 400
    try:
        r = requests.get('https://api.vkeys.cn/v2/music/netease', params={'word': word, 'choose': choose, 'quality': quality}, timeout=12)
        j = r.json()
    except Exception as e:
        return jsonify({'ok': False, 'message': f'external error: {e}'}), 502
    # Response sample includes data: { song, singer, cover, url }
    if not isinstance(j, dict) or j.get('code') not in (200, '200'):
        return jsonify({'ok': False, 'message': f'bad upstream response: {j!r}'})
    info = j.get('data') or {}
    if not info:
        return jsonify({'ok': False, 'message': 'no data'}), 404
    song = str(info.get('song') or '')
    singer = str(info.get('singer') or '')
    title = (song + (f' - {singer}' if singer else '')).strip() or '未知'
    cover = info.get('cover') or None
    url = info.get('url') or ''
    if not url:
        return jsonify({'ok': False, 'message': 'no url in upstream'}), 502
    return jsonify({'ok': True, 'title': title, 'download_url': url, 'cover_url': cover})


@api_bp.route('/music/add', methods=['POST'])
def music_add():
    data = request.get_json(silent=True) or {}
    download_url = (data.get('download_url') or '').strip()
    title = (data.get('title') or '').strip() or '未知'
    debug_flag = data.get('debug')
    debug = False
    if isinstance(debug_flag, bool):
        debug = debug_flag
    elif isinstance(debug_flag, str):
        debug = debug_flag.lower() in ('1','true','yes','on')
    if not download_url:
        return jsonify({'ok': False, 'message': 'download_url required'}), 400
    root = _library_root()
    try:
        path = download_to_library(download_url, title, root)
    except Exception as e:
        if debug:
            import traceback
            return jsonify({'ok': False, 'message': f'download failed: {e}', 'library_root': root, 'trace': traceback.format_exc().splitlines()[-8:]}), 500
        return jsonify({'ok': False, 'message': f'download failed: {e}', 'library_root': root}), 500
    return jsonify({'ok': True, 'saved': os.path.basename(path), 'library_root': root})


@api_bp.route('/music/list')
def music_list():
    root = _library_root()
    tracks = list_tracks(root)
    return jsonify({'ok': True, 'tracks': tracks})

@api_bp.route('/music/user/playlist')
def user_playlist():
    uid = _extract_uid()
    if not uid:
        return jsonify({'ok': False, 'message': 'invalid uid'}), 401
    try:
        with get_music_db() as conn:
            c = conn.cursor()
            c.execute('SELECT id, title, url, cover_url, created_at FROM user_music_playlist WHERE uid=? ORDER BY id DESC', (uid,))
            rows = c.fetchall()
            items = [ {'id': r[0], 'title': r[1], 'url': r[2], 'cover_url': r[3], 'created_at': r[4]} for r in rows ]
        return jsonify({'ok': True, 'tracks': items})
    except Exception as e:
        return jsonify({'ok': False, 'message': f'db error: {e}'}), 500

@api_bp.route('/music/user/add', methods=['POST'])
def user_playlist_add():
    uid = _extract_uid()
    if not uid:
        return jsonify({'ok': False, 'message': 'invalid uid'}), 401
    data = request.get_json(silent=True) or {}
    title = (data.get('title') or '').strip() or '未知'
    url = (data.get('url') or '').strip()
    cover_url = (data.get('cover_url') or '').strip() or None
    if not url:
        return jsonify({'ok': False, 'message': 'url required'}), 400
    try:
        with get_music_db() as conn:
            c = conn.cursor()
            # 先尝试插入
            c.execute('INSERT OR IGNORE INTO user_music_playlist (uid, title, url, cover_url) VALUES (?,?,?,?)', (uid, title, url, cover_url))
            # 如果行已存在且传入了新的封面，并且当前封面为空/NULL，则更新
            if cover_url:
                c.execute('UPDATE user_music_playlist SET cover_url=? WHERE uid=? AND url=? AND (cover_url IS NULL OR cover_url="")', (cover_url, uid, url))
            conn.commit()
            c.execute('SELECT id FROM user_music_playlist WHERE uid=? AND url=?', (uid, url))
            rid = c.fetchone()
        return jsonify({'ok': True, 'id': (rid[0] if rid else None)})
    except Exception as e:
        return jsonify({'ok': False, 'message': f'db error: {e}'}), 500

@api_bp.route('/music/user/remove', methods=['POST'])
def user_playlist_remove():
    uid = _extract_uid()
    if not uid:
        return jsonify({'ok': False, 'message': 'invalid uid'}), 401
    data = request.get_json(silent=True) or {}
    pid = data.get('id')
    url = (data.get('url') or '').strip()
    if not pid and not url:
        return jsonify({'ok': False, 'message': 'id or url required'}), 400
    try:
        with get_music_db() as conn:
            c = conn.cursor()
            if pid:
                c.execute('DELETE FROM user_music_playlist WHERE id=? AND uid=?', (pid, uid))
            else:
                c.execute('DELETE FROM user_music_playlist WHERE uid=? AND url=?', (uid, url))
            conn.commit()
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'ok': False, 'message': f'db error: {e}'}), 500

@api_bp.route('/music/delete', methods=['POST'])
def music_delete_library_track():
    """Delete a track file from the shared library. Security: simple name validation."""
    data = request.get_json(silent=True) or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'ok': False, 'message': 'name required'}), 400
    if '..' in name or '/' in name or '\\' in name or name.startswith('.'):
        return jsonify({'ok': False, 'message': 'invalid name'}), 400
    root = _library_root()
    target = os.path.join(root, name)
    if not os.path.isfile(target):
        return jsonify({'ok': False, 'message': 'not found'}), 404
    try:
        os.remove(target)
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'ok': False, 'message': f'fs error: {e}'}), 500

@api_bp.route('/uploaded/music/<path:filename>')
def music_file(filename: str):
    """Serve stored music files so that list_tracks URLs resolve.
    Security: restrict traversal.
    """
    if '..' in filename or filename.startswith('/'):
        abort(404)
    root = _library_root()
    return send_from_directory(root, filename, as_attachment=False)

# ---- Compatibility alias routes under /api/music/* (front-end expecting /api prefix) ----
@api_bp.route('/api/music/search')
def music_search_alias():
    return music_search()

@api_bp.route('/api/music/resolve', methods=['POST'])
def music_resolve_alias():
    return music_resolve()

@api_bp.route('/api/music/test-resolve')
def music_test_resolve_alias():
    return music_test_resolve()

@api_bp.route('/api/music/add', methods=['POST'])
def music_add_alias():
    return music_add()

@api_bp.route('/api/music/list')
def music_list_alias():
    return music_list()

@api_bp.route('/api/music/user/playlist')
def user_playlist_alias():
    return user_playlist()

@api_bp.route('/api/music/user/add', methods=['POST'])
def user_playlist_add_alias():
    return user_playlist_add()

@api_bp.route('/api/music/user/remove', methods=['POST'])
def user_playlist_remove_alias():
    return user_playlist_remove()

@api_bp.route('/api/music/delete', methods=['POST'])
def music_delete_library_track_alias():
    return music_delete_library_track()
