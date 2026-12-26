"""Security middleware for TarvyX.

Adds, for every request:
  * security headers (CSP, clickjacking, MIME-sniffing, referrer, permissions, HSTS on HTTPS)
  * cross-site request forgery protection (POST/PUT/PATCH/DELETE must come from this site)
  * a request-size cap so nobody can fill the disk with one giant upload
  * sign-in throttling: too many failed logins from one address -> temporary lock-out
    (counted in the database, so every Vercel instance sees the same count)
  * a fresh script "nonce" on every page: only <script> blocks the server wrote itself may run
  * private uploads: files under /static/uploads/ need a signed-in session, and
    teacher payslips are only visible to admins and teachers
  * no-store caching for pages, so "Back" after logging out doesn't show private data
  * the Secure flag on cookies whenever the site is reached over HTTPS

Tune with environment variables (or .env):
  MAX_UPLOAD_MB=25           largest request body accepted
  LOGIN_MAX_FAILURES=8       failed sign-ins allowed per address ...
  LOGIN_WINDOW_MINUTES=15    ... within this many minutes, then locked for the same time
  TRUSTED_ORIGINS=https://a.example,https://b.example   extra origins allowed to POST
  COOKIE_SECURE=1            always mark cookies Secure (set when serving only over HTTPS)
"""
import os
import time
import secrets
import threading
import contextvars
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit

from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import HTMLResponse, PlainTextResponse

# Vercel Functions reject request bodies over 4.5 MB, so default lower there.
MAX_BODY = int(os.environ.get("MAX_UPLOAD_MB", "4" if os.environ.get("VERCEL") else "25")) * 1024 * 1024
LOGIN_MAX_FAILURES = int(os.environ.get("LOGIN_MAX_FAILURES", "8"))
LOGIN_WINDOW = int(os.environ.get("LOGIN_WINDOW_MINUTES", "15")) * 60
TRUSTED_ORIGINS = {o.strip().rstrip("/").lower() for o in os.environ.get("TRUSTED_ORIGINS", "").split(",") if o.strip()}
FORCE_SECURE_COOKIES = os.environ.get("COOKIE_SECURE", "0").strip() == "1"

# Sign-in style endpoints. A 200 response from one of these means "show the form
# again with an error", i.e. a failed attempt; a redirect means it worked.
THROTTLED_PATHS = {"/login", "/teacher/login", "/admin/login", "/parent/login",
                   "/verify-otp", "/forgot-password", "/forgot-password/verify",
                   "/forgot-password/reset", "/signup"}

# Per-request nonce for inline <script> blocks (templates write nonce="{{ csp_nonce() }}").
_NONCE = contextvars.ContextVar("tarvyx_csp_nonce", default="")


def csp_nonce():
    return _NONCE.get()


# Inline <script> blocks run only with this request's nonce. 'unsafe-inline' stays in the list for
# very old browsers only: every browser that understands nonces ignores it. onclick="…" attributes
# are still allowed (script-src-attr); all text in them comes from our own templates.
def build_csp(nonce):
    return CSP.replace("script-src 'self'", f"script-src 'self' 'nonce-{nonce}'", 1)


CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
    "script-src-attr 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' data: blob:",
    "connect-src 'self'",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])

BASE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), geolocation=(), payment=(), usb=(), microphone=(self), fullscreen=(self)",
    "Cross-Origin-Opener-Policy": "same-origin",
    "X-Permitted-Cross-Domain-Policies": "none",
}


# Live class (AI Tutor → Live class): the 3D teacher needs the microphone and camera,
# WebAssembly (face tracking), an audio worklet from a blob: URL, and a WebSocket to the
# Aggie server. These pages get exactly that, and may only be framed by TarvyX itself.
AI_TUTOR_PERMISSIONS = "camera=(self), microphone=(self), autoplay=(self), fullscreen=(self), geolocation=(), payment=(), usb=()"


def aggie_csp(connect_origins: str = "") -> str:
    return "; ".join([
        "default-src 'self'",
        "script-src 'self' 'wasm-unsafe-eval' blob:",
        "worker-src 'self' blob:",
        "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:",
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        # blob:/data: = textures and sounds the 3D teacher unpacks inside the page
        f"connect-src 'self' blob: data: {connect_origins}".strip(),
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'self'",
    ])


class _MemoryThrottle:
    """In-memory sliding window of failed attempts per (client address, endpoint).
    Used only when the database can't be reached."""

    def __init__(self):
        self.lock = threading.Lock()
        self.fails = defaultdict(deque)

    def _prune(self, key, now):
        q = self.fails[key]
        while q and now - q[0] > LOGIN_WINDOW:
            q.popleft()
        if not q:
            self.fails.pop(key, None)
        return q

    def blocked_for(self, key):
        now = time.time()
        with self.lock:
            q = self._prune(key, now)
            if len(q) >= LOGIN_MAX_FAILURES:
                return int(LOGIN_WINDOW - (now - q[0])) + 1
        return 0

    def fail(self, key):
        with self.lock:
            self.fails[key].append(time.time())

    def clear(self, key):
        with self.lock:
            self.fails.pop(key, None)


class _Throttle:
    """Failed sign-ins, kept in the database table login_failures.

    On Vercel each request may land on a different copy of the app, and copies restart
    often, so a count kept in memory resets and splits up. The database is shared by all
    of them, so 8 failures really means 8. If the database is unreachable the memory
    counter takes over, so sign-in never breaks because of this."""

    def __init__(self):
        self.memory = _MemoryThrottle()
        self._ready = False
        self._ensure_lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=2, thread_name_prefix="tarvyx-throttle")
        self._last_prune = 0.0

    @staticmethod
    def _k(key):
        ip, path = key
        return f"{path}|{ip}"[:300]

    def _db(self):
        from database import get_db   # imported lazily: database imports storage, which reads env
        return get_db()

    def _ensure(self, conn):
        if self._ready:
            return
        with self._ensure_lock:
            if self._ready:
                return
            conn.execute("CREATE TABLE IF NOT EXISTS login_failures (k TEXT NOT NULL, at REAL NOT NULL)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_login_failures_k ON login_failures (k, at)")
            self._ready = True

    def blocked_for(self, key):
        now = time.time()
        mem_wait = self.memory.blocked_for(key)
        if mem_wait > 0:
            return mem_wait
        try:
            with self._db() as conn:
                self._ensure(conn)
                row = conn.execute("SELECT COUNT(*), MIN(at) FROM login_failures WHERE k=? AND at>?",
                                   (self._k(key), now - LOGIN_WINDOW)).fetchone()
            count, first = (row[0] or 0), row[1]
            if count >= LOGIN_MAX_FAILURES and first is not None:
                return int(LOGIN_WINDOW - (now - float(first))) + 1
            return 0
        except Exception:
            return self.memory.blocked_for(key)

    def fail(self, key):
        now = time.time()
        self.memory.fail(key)
        try:
            with self._db() as conn:
                self._ensure(conn)
                conn.execute("INSERT INTO login_failures (k, at) VALUES (?, ?)", (self._k(key), now))
                # Prune old rows at most once per minute instead of every failed login.
                if now - self._last_prune >= 60:
                    self._last_prune = now
                    conn.execute("DELETE FROM login_failures WHERE at<?", (now - LOGIN_WINDOW,))
        except Exception:
            pass

    def _clear_db(self, key_str):
        try:
            with self._db() as conn:
                self._ensure(conn)
                conn.execute("DELETE FROM login_failures WHERE k=?", (key_str,))
        except Exception:
            pass

    def clear(self, key):
        self.memory.clear(key)
        # Clear asynchronously so successful concurrent logins never wait on a DB DELETE.
        self._pool.submit(self._clear_db, self._k(key))


throttle = _Throttle()


def _client_ip(request):
    """The visitor's real address.
    On Vercel, the edge sets x-real-ip / x-vercel-forwarded-for itself (a visitor can't fake them).
    Elsewhere, uvicorn resolves X-Forwarded-For only when started with --proxy-headers, so a
    forged header can't be used to dodge the sign-in lock-out."""
    if os.environ.get("VERCEL"):
        for h in ("x-real-ip", "x-vercel-forwarded-for", "x-forwarded-for"):
            v = (request.headers.get(h) or "").split(",")[0].strip()
            if v:
                return v
    return request.client.host if request.client else "unknown"


client_ip = _client_ip


def _same_origin(request, value):
    if not value or value == "null":
        return value != "null"      # missing header = not a browser form post; "null" = sandboxed/opaque
    parts = urlsplit(value)
    origin = f"{parts.scheme}://{parts.netloc}".lower()
    if origin in TRUSTED_ORIGINS:
        return True
    host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").lower()
    return parts.netloc.lower() == host


def _locked_page(seconds):
    minutes = max(1, round(seconds / 60))
    return HTMLResponse(
        f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Too many attempts · TarvyX</title>
<link rel="stylesheet" href="/static/css/theme.css"></head>
<body class="auth-body"><main class="state-page"><div class="state-card">
<div class="state-icon state-icon--warn" aria-hidden="true">!</div>
<h1>Too many attempts</h1>
<p>For your security, sign-in from this device is paused. Please try again in about {minutes} minute{'s' if minutes != 1 else ''}.</p>
<a class="btn btn-purple" href="/" onclick="history.back();return false;">Go back</a>
</div></main></body></html>""",
        status_code=429, headers={"Retry-After": str(seconds)})


class SecurityMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, upload_access=None):
        super().__init__(app)
        # upload_access(request, path) -> bool, supplied by main.py (knows about sessions)
        self.upload_access = upload_access

    async def dispatch(self, request, call_next):
        method = request.method.upper()
        path = request.url.path

        # 1. Body size cap
        length = request.headers.get("content-length")
        if length and length.isdigit() and int(length) > MAX_BODY:
            return PlainTextResponse(f"Upload too large (limit {MAX_BODY // (1024 * 1024)} MB).", status_code=413)

        # 2. CSRF: state-changing requests must originate from this site
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            origin = request.headers.get("origin")
            ok = _same_origin(request, origin) if origin is not None else _same_origin(request, request.headers.get("referer"))
            if not ok:
                return PlainTextResponse("Cross-site request blocked.", status_code=403)

        # 3. Private uploads
        if path.startswith("/static/uploads/") and self.upload_access is not None:
            if ".." in path or not await run_in_threadpool(self.upload_access, request, path):
                return PlainTextResponse("Not found", status_code=404)

        # 4. Sign-in throttling (database calls run off the event loop)
        key = None
        if method == "POST" and path in THROTTLED_PATHS:
            key = (_client_ip(request), path)
            wait = await run_in_threadpool(throttle.blocked_for, key)
            if wait:
                return _locked_page(wait)

        nonce = secrets.token_urlsafe(16)
        token = _NONCE.set(nonce)
        try:
            response = await call_next(request)
        finally:
            _NONCE.reset(token)

        if key is not None:
            if response.status_code == 200:
                await run_in_threadpool(throttle.fail, key)
            elif 300 <= response.status_code < 400:
                await run_in_threadpool(throttle.clear, key)

        # 5. Headers
        if path.startswith("/aggie/") or path == "/aggie":
            import ai_tutor
            response.headers.setdefault("Content-Security-Policy", aggie_csp(ai_tutor.live_connect_origin()))
            response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
            response.headers.setdefault("Permissions-Policy", AI_TUTOR_PERMISSIONS)
        elif path.startswith("/aitutor"):
            response.headers.setdefault("Permissions-Policy", AI_TUTOR_PERMISSIONS)
        response.headers.setdefault("Content-Security-Policy", build_csp(nonce))
        for k, v in BASE_HEADERS.items():
            response.headers.setdefault(k, v)
        https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
        if https:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        ctype = response.headers.get("content-type", "")
        if path.startswith("/static/"):
            if path.startswith("/static/uploads/"):
                response.headers["Cache-Control"] = "private, no-store"
            else:
                # Browsers re-check hourly; Vercel's CDN keeps a copy near each visitor until the next
                # deployment (every deployment starts with a fresh CDN cache), so CSS, JS and images
                # stop travelling to the app's region on every page.
                response.headers.setdefault("Cache-Control", "public, max-age=3600, s-maxage=31536000, stale-while-revalidate=86400")
        elif ctype.startswith("text/html") or ctype.startswith("application/json"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Pragma"] = "no-cache"

        # 6. Secure cookies over HTTPS
        if https or FORCE_SECURE_COOKIES:
            raw = response.raw_headers
            for i, (name, value) in enumerate(raw):
                if name.lower() == b"set-cookie" and b"secure" not in value.lower():
                    raw[i] = (name, value + b"; Secure")
        return response
