"""Universal backend launcher.

Works in these scenarios:
1. python -m backend.run  (repo root, normal package)
2. python backend/run.py  (repo root)
3. python run.py          (cwd=backend/)
4. Container image COPY backend/ -> /app then python /app/run.py

Strategy: compute project root, ensure its parent is on sys.path, then perform absolute package import.
"""
import os, sys
HERE = os.path.abspath(os.path.dirname(__file__))
# If directory name is not literally 'backend' (e.g. copied to /app) keep a virtual package name 'backend'
PKG_DIR_NAME = os.path.basename(HERE)
PROJECT_ROOT = os.path.abspath(os.path.join(HERE, '..'))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

# If running from relocated path (/app) without parent folder providing 'backend', create a runtime alias:
if PKG_DIR_NAME != 'backend':
    # Allow: import backend.* even if folder renamed; create a module alias
    import types, importlib.util
    if 'backend' not in sys.modules:
        sys.modules['backend'] = types.ModuleType('backend')  # skeleton to appease relative imports
        # Map attribute lookups by lazy loader
        sys.modules['backend'].__path__ = [HERE]  # type: ignore

try:
    from backend.config import APP_HOST, APP_PORT, APP_DEBUG  # type: ignore
    from backend.app_factory import create_app  # type: ignore
    from backend import routes  # noqa: F401  # type: ignore
except ImportError:
    # Final fallback: local directory direct imports
    from config import APP_HOST, APP_PORT, APP_DEBUG  # type: ignore
    from app_factory import create_app  # type: ignore
    import routes  # type: ignore  # noqa: F401

app = create_app()

def main():  # entrypoint
    app.run(host=APP_HOST, port=APP_PORT, debug=APP_DEBUG)

if __name__ == '__main__':  # pragma: no cover
    main()
