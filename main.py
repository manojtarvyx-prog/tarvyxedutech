"""Root entrypoint shim for Vercel and CLI runners (e.g. `uvicorn main:app`).

The backend application lives in `server/main.py` and frontend assets live in `client/`.
"""
import importlib.util
import os
import sys

_ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
_SERVER_DIR = os.path.join(_ROOT_DIR, "server")

if _SERVER_DIR not in sys.path:
    sys.path.insert(0, _SERVER_DIR)

_spec = importlib.util.spec_from_file_location(
    "tarvyx_server_main", os.path.join(_SERVER_DIR, "main.py")
)
_server_main = importlib.util.module_from_spec(_spec)
sys.modules["tarvyx_server_main"] = _server_main
_spec.loader.exec_module(_server_main)

app = _server_main.app
