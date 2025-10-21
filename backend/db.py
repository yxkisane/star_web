import sqlite3
from contextlib import contextmanager
from .config import DB_PATH, WR_DB_PATH, MUSIC_DB_PATH

PRAGMAS = [
    ("PRAGMA journal_mode=WAL;"),
    ("PRAGMA busy_timeout=5000;"),
    ("PRAGMA synchronous=NORMAL;")
]

def get_db():
    conn = sqlite3.connect(DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    for p in PRAGMAS:
        conn.execute(p)
    return conn

def get_wr_db():
    conn = sqlite3.connect(WR_DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    for p in PRAGMAS:
        conn.execute(p)
    return conn

def get_music_db():
    conn = sqlite3.connect(MUSIC_DB_PATH, timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    for p in PRAGMAS:
        conn.execute(p)
    return conn

# --- Work records helpers (migrated from monolith) ---
def wr_init_db():
    """Initialize base people table (idempotent)."""
    try:
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute(
                """
                CREATE TABLE IF NOT EXISTS people (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL UNIQUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.commit()
    except Exception:
        pass

def wr_create_table_for_person(person_id: int):
    table = f"work_records_{int(person_id)}"
    with get_wr_db() as conn:
        c = conn.cursor()
        c.execute(
            f"""
            CREATE TABLE IF NOT EXISTS {table} (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date DATE NOT NULL,
                quantity INTEGER NOT NULL,
                type TEXT NOT NULL,
                progress INTEGER NOT NULL,
                notes TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.commit()

def wr_drop_table_for_person(person_id: int):
    table = f"work_records_{int(person_id)}"
    with get_wr_db() as conn:
        c = conn.cursor()
        c.execute(f"DROP TABLE IF EXISTS {table}")
        conn.commit()

# Ensure base WR DB table exists
wr_init_db()

# --- User page access table (for per-user page permissions) ---
def init_user_page_access():
    try:
        with get_db() as conn:
            c = conn.cursor()
            c.execute(
                """
                CREATE TABLE IF NOT EXISTS user_page_access (
                    user_id INTEGER NOT NULL,
                    page TEXT NOT NULL,
                    allowed INTEGER NOT NULL,
                    UNIQUE(user_id, page)
                )
                """
            )
            # ensure revision column exists on users
            try:
                c.execute('ALTER TABLE users ADD COLUMN page_access_rev INTEGER NOT NULL DEFAULT 0')
            except Exception:
                pass
            conn.commit()
    except Exception:
        pass

init_user_page_access()

# --- System settings table ---
def init_system_settings():
    try:
        with get_db() as conn:
            c = conn.cursor()
            c.execute(
                """
                CREATE TABLE IF NOT EXISTS system_settings (
                    key TEXT PRIMARY KEY,
                    value TEXT
                )
                """
            )
            # seed defaults if not exist
            defaults = {
                'site_title': 'Star Web',
                'site_logo': '',
                'storage_mode': 'oss',
                'tab_suffix': '· Star Web'
            }
            for k,v in defaults.items():
                c.execute('INSERT OR IGNORE INTO system_settings (key,value) VALUES (?,?)', (k,v))
            conn.commit()
    except Exception:
        pass

init_system_settings()

# --- Users table init (for auth) ---
def init_users_table():
    try:
        with get_db() as conn:
            c = conn.cursor()
            c.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    uid TEXT NOT NULL UNIQUE,
                    email TEXT NOT NULL UNIQUE,
                    password TEXT NOT NULL,
                    name TEXT,
                    role TEXT DEFAULT 'user',
                    avatar TEXT,
                    qq TEXT,
                    page_access_rev INTEGER DEFAULT 0,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
            conn.commit()
    except Exception:
        pass

init_users_table()

@contextmanager
def db_cursor():
    with get_db() as conn:
        yield conn.cursor()

@contextmanager
def wr_db_cursor():
    with get_wr_db() as conn:
        yield conn.cursor()

__all__ = ['get_db','get_wr_db','db_cursor','wr_db_cursor','wr_init_db','wr_create_table_for_person','wr_drop_table_for_person','init_user_page_access','init_system_settings','init_users_table']
 
# --- Music playlist DB init ---
def init_music_db():
    try:
        with get_music_db() as conn:
            c = conn.cursor()
            c.execute(
                """
                CREATE TABLE IF NOT EXISTS user_music_playlist (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    uid TEXT NOT NULL,
                    title TEXT NOT NULL,
                    url TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(uid, url)
                )
                """
            )
            # 添加封面列（如果已存在忽略错误）
            try:
                c.execute('ALTER TABLE user_music_playlist ADD COLUMN cover_url TEXT')
            except Exception:
                pass
            # 可选索引（加速按 uid 查询）
            try:
                c.execute('CREATE INDEX IF NOT EXISTS idx_playlist_uid_id ON user_music_playlist(uid, id DESC)')
            except Exception:
                pass
            conn.commit()
    except Exception:
        pass

init_music_db()

__all__.append('get_music_db')
__all__.append('init_music_db')
