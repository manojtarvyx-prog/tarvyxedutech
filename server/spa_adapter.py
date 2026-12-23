"""SPA JSON & Vite shell adapter for TarvyX FastAPI routes.

Wraps Jinja2Templates so every existing FastAPI route (auth, CSRF, cookies,
permissions, throttling, redirects, SQL, file downloads) stays 100% unchanged:

  * Requests with header `X-TarvyX-SPA: 1` receive JSON:
      {"template": "<name>.html", "context": {...}, "globals": {...}}
  * Normal browser requests receive the built Vite React SPA shell
    (`client/dist/index.html`) with the initial payload embedded in
    `<script type="application/json" id="__TARVYX_INITIAL__">`, avoiding
    an extra round trip on first load.
  * If `?ssr=1` is passed, `TARVYX_SSR=1` is set, or `client/dist/index.html`
    is absent, use a real Jinja template if available. Split deployments
    send browser navigation to the configured frontend.
"""
from __future__ import annotations

import datetime as _dt
import decimal as _decimal
import json
import os
import re
from typing import Any
from urllib.parse import urlsplit

from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, PlainTextResponse
from fastapi.templating import Jinja2Templates
from jinja2 import TemplateNotFound
from markupsafe import Markup

_SCRIPT_ESCAPE = str.maketrans({
    "<": "\\u003c",
    ">": "\\u003e",
    "&": "\\u0026",
    "'": "\\u0027",
})

_NONCE_SCRIPT_RE = re.compile(r"<script(?=\s|>)(?![^>]*\bnonce=)")

_SKIP_CONTEXT_KEYS = {"request"}


def _is_row(obj: Any) -> bool:
    return (
        not isinstance(obj, (dict, str, bytes))
        and hasattr(obj, "keys")
        and hasattr(obj, "__getitem__")
        and callable(obj.keys)
    )


def _serialize(obj: Any, strip_emoji_fn=None) -> Any:
    if obj is None or isinstance(obj, (bool, int, float)):
        return obj
    if isinstance(obj, Markup):
        return str(obj)
    if isinstance(obj, str):
        return strip_emoji_fn(obj) if strip_emoji_fn else obj
    if isinstance(obj, (_dt.datetime, _dt.date, _dt.time)):
        return obj.isoformat()
    if isinstance(obj, _decimal.Decimal):
        return float(obj)
    if isinstance(obj, (bytes, bytearray, memoryview)):
        return None
    if _is_row(obj):
        try:
            return {str(k): _serialize(obj[k], strip_emoji_fn) for k in obj.keys() if k != "password_hash"}
        except Exception:
            return None
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            if k == "password_hash" or callable(v):
                continue
            out[str(k)] = _serialize(v, strip_emoji_fn)
        return out
    if isinstance(obj, (list, tuple, set)):
        return [_serialize(v, strip_emoji_fn) for v in obj]
    if callable(obj):
        return None
    return str(obj)


class SPATemplates(Jinja2Templates):
    """Drop-in replacement for Jinja2Templates that also powers the Vite React SPA."""

    def __init__(self, directory: str, dist_dir: str | None = None, **env_options: Any):
        super().__init__(directory=directory, **env_options)
        self.dist_dir = dist_dir
        self._spa_index_cache: tuple[float, str] | None = None
        self.strip_emoji_fn = None
        self.avatar_ids: list[str] = []

    def _dist_index_path(self) -> str | None:
        if not self.dist_dir:
            return None
        path = os.path.join(self.dist_dir, "index.html")
        return path if os.path.isfile(path) else None

    def _read_dist_index(self) -> str | None:
        path = self._dist_index_path()
        if not path:
            return None
        try:
            mtime = os.path.getmtime(path)
            if self._spa_index_cache and self._spa_index_cache[0] == mtime:
                return self._spa_index_cache[1]
            with open(path, encoding="utf-8") as fh:
                html = fh.read()
            self._spa_index_cache = (mtime, html)
            return html
        except OSError:
            return None

    def _extract_globals(self) -> dict[str, Any]:
        g = self.env.globals
        email_ready_fn = g.get("email_ready")
        try:
            email_ready = bool(email_ready_fn()) if callable(email_ready_fn) else bool(email_ready_fn)
        except Exception:
            email_ready = False
        return {
            "asset_v": str(g.get("asset_v", "1")),
            "school_tz": str(g.get("school_tz", "Asia/Kolkata")),
            "school_tz_short": str(g.get("school_tz_short", "IST")),
            "ai_tutor_on": bool(g.get("ai_tutor_on", False)),
            "email_ready": email_ready,
            "avatar_ids": list(self.avatar_ids),
            "moods": _serialize(g.get("MOODS"), self.strip_emoji_fn) if "MOODS" in g else {},
        }

    def _build_payload(self, name: str, context: dict[str, Any], request: Any) -> dict[str, Any]:
        clean_ctx = {}
        for k, v in context.items():
            if k in _SKIP_CONTEXT_KEYS or callable(v):
                continue
            clean_ctx[str(k)] = _serialize(v, self.strip_emoji_fn)
        path = str(getattr(request, "url", "").path) if request is not None else ""
        query = str(getattr(request, "url", "").query) if request is not None else ""
        return {
            "template": name,
            "path": path,
            "query": query,
            "context": clean_ctx,
            "globals": self._extract_globals(),
        }

    def serve_spa_shell(self, payload: dict[str, Any] | None = None, status_code: int = 200,
                        headers: dict[str, str] | None = None) -> HTMLResponse | None:
        html = self._read_dist_index()
        if html is None:
            return None
        nonce = ""
        nonce_fn = self.env.globals.get("csp_nonce")
        if callable(nonce_fn):
            try:
                nonce = str(nonce_fn() or "")
            except Exception:
                nonce = ""
        if nonce:
            html = _NONCE_SCRIPT_RE.sub(f'<script nonce="{nonce}"', html)
        if payload is not None:
            data = json.dumps(payload, separators=(",", ":")).translate(_SCRIPT_ESCAPE)
            nonce_attr = f' nonce="{nonce}"' if nonce else ""
            tag = f'<script type="application/json" id="__TARVYX_INITIAL__"{nonce_attr}>{data}</script>'
            if "</head>" in html:
                html = html.replace("</head>", tag + "\n</head>", 1)
            else:
                html = tag + html
        resp_headers = {"Cache-Control": "no-store"}
        if headers:
            resp_headers.update(headers)
        return HTMLResponse(html, status_code=status_code, headers=resp_headers)

    def TemplateResponse(self, *args: Any, **kwargs: Any):
        # Support both Starlette old (name, context, ...) and new (request, name, context, ...) styles
        if args and isinstance(args[0], str):
            name = args[0]
            context = args[1] if len(args) > 1 else kwargs.get("context", {})
            status_code = kwargs.get("status_code", args[2] if len(args) > 2 else 200)
            headers = kwargs.get("headers", args[3] if len(args) > 3 else None)
            request = context.get("request") if isinstance(context, dict) else None
        else:
            request = kwargs.get("request", args[0] if args else None)
            name = kwargs.get("name", args[1] if len(args) > 1 else "")
            context = kwargs.get("context", args[2] if len(args) > 2 else {})
            status_code = kwargs.get("status_code", 200)
            headers = kwargs.get("headers")

        if request is not None:
            want_ssr = (
                os.environ.get("TARVYX_SSR", "0").strip() == "1"
                or request.query_params.get("ssr") == "1"
            )
            want_spa_json = request.headers.get("x-tarvyx-spa") == "1"

            if want_spa_json:
                payload = self._build_payload(name, context or {}, request)
                resp_headers = {"Cache-Control": "no-store"}
                if headers:
                    resp_headers.update(headers)
                return JSONResponse(payload, status_code=status_code, headers=resp_headers)

            if not want_ssr:
                payload = self._build_payload(name, context or {}, request)
                shell = self.serve_spa_shell(payload=payload, status_code=status_code, headers=headers)
                if shell is not None:
                    return shell

        try:
            return super().TemplateResponse(*args, **kwargs)
        except TemplateNotFound as exc:
            if request is None or exc.name != name:
                raise
            # React page names are also payload identifiers, even without HTML files.
            if want_ssr:
                shell = self.serve_spa_shell(self._build_payload(name, context or {}, request),
                                             status_code=status_code, headers=headers)
                if shell is not None:
                    return shell
            import portals
            if request.method in ("GET", "HEAD") and portals.enabled():
                full_path = request.url.path + (f"?{request.url.query}" if request.url.query else "")
                portal_target = portals.portal_url(full_path)
                if portal_target.startswith("http"):
                    return RedirectResponse(portal_target, status_code=302, headers={"Cache-Control": "no-store"})
            origin = (os.getenv("FRONTEND_URL") or os.getenv("SITE_URL") or "").strip().rstrip("/")
            target = urlsplit(origin)
            if (request.method in ("GET", "HEAD") and target.scheme == "https"
                    and target.hostname and not (target.path or target.query or target.fragment or target.username)
                    and target.netloc.lower() != request.url.netloc.lower()):
                url = origin + request.url.path
                if request.url.query:
                    url += "?" + request.url.query
                return RedirectResponse(url, status_code=302, headers={"Cache-Control": "no-store"})
            return PlainTextResponse("Frontend unavailable. Open the Vercel site or configure FRONTEND_URL.",
                                     status_code=503, headers={"Cache-Control": "no-store"})
