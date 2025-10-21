import os
from typing import List
from urllib.parse import urlparse

# Environment-driven configuration
APP_HOST: str = os.getenv('APP_HOST', '0.0.0.0')
APP_PORT: int = int(os.getenv('APP_PORT', '5000'))
APP_DEBUG: bool = os.getenv('APP_DEBUG', 'true').lower() in {'1','true','yes','on'}
VERSION: str = os.getenv('APP_VERSION', '1.0.0')

FRONTEND_ORIGIN = os.getenv('FRONTEND_ORIGIN') or os.getenv('NEXT_PUBLIC_FRONTEND_URL')
BACKEND_ORIGIN = os.getenv('BACKEND_ORIGIN') or os.getenv('PUBLIC_BACKEND_ORIGIN')

_raw_origins_env = os.getenv('ALLOWED_ORIGINS')
if _raw_origins_env:
    ALLOWED_ORIGINS: List[str] = [o.strip() for o in _raw_origins_env.split(',') if o.strip()]
    # ensure uniqueness & stable order
    seen = set()
    uniq: List[str] = []
    for o in ALLOWED_ORIGINS:
        if o not in seen:
            seen.add(o)
            uniq.append(o)
    ALLOWED_ORIGINS = uniq
else:
    # Derive allowed origins from FRONTEND_ORIGIN (fallback to localhost dev defaults)
    base = FRONTEND_ORIGIN or 'http://localhost:3000'
    derived: List[str] = [base]
    try:
        p = urlparse(base)
        host = p.hostname or ''
        if host == 'localhost':
            alt = base.replace('localhost', '127.0.0.1')
            if alt not in derived:
                derived.append(alt)
        # Optionally add https variant for convenience if using http
        if p.scheme == 'http':
            https_variant = base.replace('http://', 'https://', 1)
            # Only add if likely used (custom dev cert scenario)
            if https_variant not in derived:
                derived.append(https_variant)
    except Exception:
        pass
    ALLOWED_ORIGINS = derived

def _normalize_origin(raw: str | None):
    if not raw: return None
    r = raw.strip()
    if not r: return None
    # allow passing full URL path; keep only scheme://host[:port]
    try:
        pu = urlparse(r)
        if pu.scheme and pu.netloc:
            return f"{pu.scheme}://{pu.netloc}"
    except Exception:
        return r
    return r

# Auto-augment: gather candidate origins from common env vars
_candidates_raw = [
    os.getenv('FRONTEND_ORIGIN'),
    os.getenv('NEXT_PUBLIC_FRONTEND_URL'),
    os.getenv('NEXTAUTH_URL'),
    os.getenv('NEXT_PUBLIC_BACKEND_URL'),
    os.getenv('BACKEND_URL'),
    os.getenv('PUBLIC_BACKEND_ORIGIN'),
]
_candidates: List[str] = []
for c in _candidates_raw:
    norm = _normalize_origin(c)
    if norm and norm not in _candidates:
        _candidates.append(norm)

# Ensure sw.ygyx.design / swb.ygyx.design variants included if detected in any candidate
for dom in ['sw.ygyx.design', 'swb.ygyx.design']:
    # only if domain appears in any provided env var (ignore None)
    if any((x is not None) and (dom in x) for x in _candidates_raw):
        for scheme in ['http://', 'https://']:
            cand = scheme + dom
            if cand not in _candidates:
                _candidates.append(cand)

# Merge into ALLOWED_ORIGINS while preserving existing order
for c in _candidates:
    if c and c not in ALLOWED_ORIGINS:
        ALLOWED_ORIGINS.append(c)

# Final safety: force include configured production domains (can override via FORCED_ORIGINS)
_forced_raw = os.getenv('FORCED_ORIGINS')
if _forced_raw:
    _forced_list = [x.strip() for x in _forced_raw.split(',') if x.strip()]
else:
    _forced_list = [
        'http://sw.ygyx.design', 
        'http://swb.ygyx.design', 
    ]
for f in _forced_list:
    if f not in ALLOWED_ORIGINS:
        ALLOWED_ORIGINS.append(f)

BASE_DIR = os.path.dirname(__file__)
DB_PATH = os.getenv('APP_DB_PATH', os.path.join(BASE_DIR, 'app.db'))
WR_DB_PATH = os.getenv('WORK_DB_PATH', os.path.join(BASE_DIR, 'work_records.db'))
MUSIC_DB_PATH = os.getenv('MUSIC_DB_PATH', os.path.join(BASE_DIR, 'music.db'))

# OSS related optional env vars (mirrors NEXT_PRIVATE_ / generic names)
OSS_ACCESS_KEY_ID = os.getenv('NEXT_PRIVATE_OSS_ACCESS_KEY_ID') or os.getenv('OSS_ACCESS_KEY_ID')
OSS_ACCESS_KEY_SECRET = os.getenv('NEXT_PRIVATE_OSS_ACCESS_KEY_SECRET') or os.getenv('OSS_ACCESS_KEY_SECRET')
OSS_REGION = os.getenv('NEXT_PRIVATE_OSS_REGION') or os.getenv('OSS_REGION')
OSS_BUCKET = os.getenv('NEXT_PRIVATE_OSS_BUCKET') or os.getenv('OSS_BUCKET')

__all__ = [
    'APP_HOST','APP_PORT','APP_DEBUG','ALLOWED_ORIGINS','DB_PATH','WR_DB_PATH','MUSIC_DB_PATH','VERSION',
    'OSS_ACCESS_KEY_ID','OSS_ACCESS_KEY_SECRET','OSS_REGION','OSS_BUCKET',
    'FRONTEND_ORIGIN','BACKEND_ORIGIN'
]
