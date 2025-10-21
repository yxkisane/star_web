from flask import Flask, request
from urllib.parse import urlparse
from flask_cors import CORS
try:  # package style
    from .config import ALLOWED_ORIGINS, VERSION, DB_PATH, WR_DB_PATH  # type: ignore
except ImportError:  # script style
    from config import ALLOWED_ORIGINS, VERSION, DB_PATH, WR_DB_PATH  # type: ignore
import os
import logging


def create_app() -> Flask:
    app = Flask(__name__)

    CORS(
        app,
        resources={
            r"/*": {
                "origins": ALLOWED_ORIGINS,
                "methods": ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
                "allow_headers": ["Content-Type", "Authorization", "X-User-UID"],
                "max_age": 3600,
            }
        },
        supports_credentials=False,
    )

    @app.after_request
    def _force_cors_headers(resp):  # type: ignore
        origin = request.headers.get('Origin')
        allow_origin = None
        # 规范化：全部去掉末尾斜杠用于比较
        def _canon(o: str | None):
            if not o: return None
            return o[:-1] if o.endswith('/') else o
        canon_allowed = {_canon(o): o for o in ALLOWED_ORIGINS}
        corigin = _canon(origin)
        if corigin and corigin in canon_allowed:
            # 用原配置值（无多余斜杠）
            allow_origin = _canon(canon_allowed[corigin])
        else:
            # Dev convenience: if APP_DEBUG and origin host is private LAN ip + :3000, allow it temporarily
            try:
                from .config import APP_DEBUG, FRONTEND_ORIGIN  # type: ignore
            except ImportError:  # script style
                from config import APP_DEBUG, FRONTEND_ORIGIN  # type: ignore
            if APP_DEBUG and origin and origin.startswith('http://'):
                import re
                # match http://<private-ip>:3000
                if re.match(r'^http://(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)[0-9.]+:3000$', origin):
                    allow_origin = origin
        if not allow_origin:
            # 优先选择配置中的 FRONTEND_ORIGIN (若在列表中) 或 列表里第一个非 localhost/127.0.0.1 的域名，最后才退回第一个
            candidate = None
            try:
                if 'FRONTEND_ORIGIN' in globals() and FRONTEND_ORIGIN and FRONTEND_ORIGIN in ALLOWED_ORIGINS:
                    candidate = FRONTEND_ORIGIN
            except Exception:
                candidate = None
            # 若请求 origin 在列表中（可能大小写或顺序问题）但上面没命中，直接用它
            if not candidate and origin and origin in ALLOWED_ORIGINS:
                candidate = origin
            # 若仍无，尝试同主机匹配（端口可能不同）：选择第一个 host 相同的条目
            if not candidate and origin:
                try:
                    o_host = urlparse(origin).hostname
                    if o_host:
                        for o in ALLOWED_ORIGINS:
                            try:
                                if urlparse(o).hostname == o_host:
                                    candidate = o
                                    break
                            except Exception:
                                continue
                except Exception:
                    pass
            if not candidate:
                for o in ALLOWED_ORIGINS:
                    if 'localhost' not in o and '127.0.0.1' not in o:
                        candidate = o
                        break
            if not candidate:
                candidate = list(canon_allowed.values())[0]
            # 记录一次与请求不匹配的回退（仅首个不匹配 origin 时打印，避免刷屏）
            try:
                if origin and origin != candidate:
                    if not hasattr(app, '_cors_warned'):
                        app.logger.warning('CORS fallback: request origin %s not in allowed list %s, using %s', origin, ALLOWED_ORIGINS, candidate)
                        app._cors_warned = True  # type: ignore
            except Exception:
                pass
            allow_origin = candidate
        if allow_origin:
            allow_origin = _canon(allow_origin)  # 最终再次去掉可能的斜杠
        resp.headers['Access-Control-Allow-Origin'] = allow_origin or ''
        resp.headers['Vary'] = 'Origin'
        resp.headers['Access-Control-Allow-Methods'] = 'GET,POST,PUT,DELETE,PATCH,OPTIONS'
        resp.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-User-UID'
        resp.headers['Access-Control-Max-Age'] = '3600'
        return resp

    # Register API blueprint (routes split in backend/routes)
    try:
        try:
            from .routes import api_bp  # type: ignore
        except ImportError:  # script style
            from routes import api_bp  # type: ignore
        app.register_blueprint(api_bp)
    except Exception as e:  # pragma: no cover
        app.logger.warning("Failed to register routes blueprint: %s", e)
    # Initialize WebSocket chat hub (optional dependency)
    try:
        try:
            from .ws import init_ws  # type: ignore
        except ImportError:
            from ws import init_ws  # type: ignore
        init_ws(app)
    except Exception as e:  # pragma: no cover
        app.logger.warning("WebSocket init skipped: %s", e)
    # Log allowed origins at startup
    try:
        app.logger.info('Startup version=%s db=%s wr_db=%s origins=%s', VERSION, DB_PATH, WR_DB_PATH, ','.join(ALLOWED_ORIGINS))
    except Exception:
        pass

    # Debug middleware to log first few distinct Origin headers if not in list
    app._seen_cors_origins = set()  # type: ignore
    @app.before_request  # type: ignore
    def _log_origin_debug():  # pragma: no cover
        try:
            origin = request.headers.get('Origin')
            if origin and origin not in app._seen_cors_origins:  # type: ignore
                app._seen_cors_origins.add(origin)  # type: ignore
                in_list = origin in ALLOWED_ORIGINS
                app.logger.info('CORS observe origin=%s in_allowed=%s allowed=%s', origin, in_list, ALLOWED_ORIGINS)
        except Exception:
            pass

    # 确保本地文件存储目录结构存在（仅在本地存储模式需要，但创建不存在也无害）
    try:
        root = os.environ.get('LOCAL_FILE_ROOT') or os.path.join(os.path.dirname(__file__), '..', 'uploaded')
        # 规范化路径
        root = os.path.abspath(root)
        needed = [
            'chat/group_avatars',
            'chat/user_avatars',
            'logo',
            'music',
            'avatar',  # 兼容历史可能使用
            'chat',
            'video',
            'file',
        ]
        for rel in needed:
            p = os.path.join(root, rel)
            os.makedirs(p, exist_ok=True)
        app.logger.info('Ensured storage dirs: %s', ', '.join(needed))
    except Exception as e:  # pragma: no cover
        try:
            logging.getLogger(__name__).warning('Create storage dirs failed: %s', e)
        except Exception:
            pass
    return app

__all__ = ['create_app']
