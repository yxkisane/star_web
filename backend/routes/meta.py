from . import api_bp
from ..responses import success
from ..config import VERSION, FRONTEND_ORIGIN, BACKEND_ORIGIN, ALLOWED_ORIGINS

@api_bp.route('/health', methods=['GET'])
def health():
    return success({'status': 'ok'})

@api_bp.route('/version', methods=['GET'])
def version():
    return success({'version': VERSION, 'frontend_origin': FRONTEND_ORIGIN, 'backend_origin': BACKEND_ORIGIN})

@api_bp.route('/debug/cors', methods=['GET'])
def debug_cors():  # lightweight diagnostics
    from flask import request
    origin = request.headers.get('Origin')
    return success({
        'request_origin': origin,
        'allowed_origins': ALLOWED_ORIGINS,
        'matched': bool(origin in ALLOWED_ORIGINS) if origin else None,
    })

# Backward / doc alias (so both /debug/cors and /meta/debug/cors work)
@api_bp.route('/meta/debug/cors', methods=['GET'])
def debug_cors_alias():  # pragma: no cover
    return debug_cors()

__all__ = ['health','version','debug_cors','debug_cors_alias']