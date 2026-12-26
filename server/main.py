import json, secrets, os, hashlib, hmac
from urllib.parse import quote, urlencode

# Ensure .env values (e.g. GROQ_API_KEY) load even when started via `uvicorn main:app` from server/.
for _env_path in (
    os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"),
    os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env"),
):
    if os.path.exists(_env_path):
        with open(_env_path, encoding="utf-8") as _ef:
            for _line in _ef:
                _line = _line.strip()
                if _line and not _line.startswith("#") and "=" in _line:
                    _k, _, _v = _line.partition("=")
                    os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))
import csv
import io
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import threading as _threading
from markupsafe import Markup
from fastapi import FastAPI, Request, Form, UploadFile, File
from fastapi.responses import HTMLResponse, RedirectResponse, JSONResponse, FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
from fastapi.templating import Jinja2Templates
from starlette.concurrency import run_in_threadpool
from datetime import date, datetime, timedelta, timezone
from database import (get_db, init_db, apply_initial_admin_password, seed_demo_data, hash_password, verify_password, log_activity,
                      notify_user, PERSON_REFERENCES, demo_seed_disabled)
from email_utils import (send_password_change_email, send_otp_email, send_otp_email_async, email_configured, send_email, send_welcome_email,
                         send_password_changed_notice, send_notice, send_notice_async, site_url)
from security import SecurityMiddleware, csp_nonce, client_ip as _security_client_ip
import portals
import admin_perms
import storage
import ai_tutor
import kyro

PORTAL_LOGIN_HINTS = {
    "teacher": ("Teacher Portal", "/teacher/login"),
    "student": ("Student Portal", "/login"),
    "parent": ("Parent Portal", "/parent/login"),
    "admin": ("Admin Console", "/admin/login"),
}

def apply_password_change(role: str, user_id: int, table: str, full_name: str, email: str,
                           requested_password: str) -> tuple[str, bool, str | None]:
    """Shared by the admin-side 'reset password' forms for admins/teachers/students/parents.
    Uses `requested_password` if it is strong enough, else generates one; the account
    holder must choose their own password at their next sign-in. Emails the details and
    returns (new_password, email_ok, email_error)."""
    requested_password = (requested_password or "").strip()
    new_pw = requested_password if not password_problem(requested_password) else gen_temp_password()
    with get_db() as conn:
        conn.execute(f"UPDATE {table} SET password_hash=?, must_change_password=1 WHERE id=?",
                     (hash_password(new_pw), user_id))
        row = conn.execute(f"SELECT member_id FROM {table} WHERE id=?", (user_id,)).fetchone()
    portal_label, login_url = PORTAL_LOGIN_HINTS[role]
    email_ok, email_error = send_password_change_email(portal_label, login_url, full_name, email, new_pw,
                                                       member_id=(row["member_id"] if row else ""))
    return new_pw, email_ok, email_error


def password_problem(pw: str):
    """None if `pw` is acceptable, otherwise a short reason."""
    pw = pw or ""
    if len(pw) < 8:
        return "Password must be at least 8 characters."
    if not (any(c.isalpha() for c in pw) and any(c.isdigit() for c in pw)):
        return "Password must contain at least one letter and one number."
    if pw.lower() in ("password1", "password123", "12345678a", "qwerty123"):
        return "That password is too common."
    return None


ROLE_TABLES = {"student": "students", "teacher": "teachers", "parent": "parents", "admin": "admins"}


def account_login_url(request, role):
    path = PORTAL_LOGIN_HINTS[role][1]
    if portals.enabled():
        return portals.portal_url(path)
    return (site_url() or str(request.base_url).rstrip("/")) + path


def credentials_ctx(request, role, user_id, password, kind="created", email_ok=False, email_error=None):
    """Template context for the one-time 'sign-in details' card shown to the admin
    after creating an account or resetting its password."""
    with get_db() as conn:
        row = conn.execute(f"SELECT full_name, email, member_id FROM {ROLE_TABLES[role]} WHERE id=?",
                           (user_id,)).fetchone()
    label, _ = PORTAL_LOGIN_HINTS[role]
    return {
        "temp_password": password, "temp_password_for": row["full_name"] if row else "",
        "email_sent": email_ok, "email_error": email_error,
        "cred": {"kind": kind, "role": role, "role_label": label, "name": row["full_name"] if row else "",
                 "email": row["email"] if row else "", "member_id": row["member_id"] if row else "",
                 "login_url": account_login_url(request, role)},
    }


def send_new_account_email(role, user_id, password, request):
    """Welcome email with the user ID, temporary password and sign-in link."""
    with get_db() as conn:
        row = conn.execute(f"SELECT full_name, email, member_id FROM {ROLE_TABLES[role]} WHERE id=?",
                           (user_id,)).fetchone()
    label, _ = PORTAL_LOGIN_HINTS[role]
    login_link = account_login_url(request, role)
    return send_welcome_email(label, login_link, row["full_name"], row["email"], row["member_id"], password)


def notify_password_changed(role, row, how):
    """Security notice to the account holder after they changed their own password."""
    if not row or not row["email"]:
        return
    label, path = PORTAL_LOGIN_HINTS.get(role, PORTAL_LOGIN_HINTS["student"])
    try:
        send_password_changed_notice(label, row["full_name"], row["email"], how, path)
    except Exception:
        pass

# The interactive API explorer (/docs, /redoc, /openapi.json) is switched off: it
# would publish a map of every endpoint to anyone on the internet.
from spa_adapter import SPATemplates

_SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
_CLIENT_DIR = os.path.join(os.path.dirname(_SERVER_DIR), "client")
_STATIC_DIR = os.path.join(_CLIENT_DIR, "static")
_TEMPLATES_DIR = os.path.join(_CLIENT_DIR, "templates")
_DIST_DIR = os.path.join(_CLIENT_DIR, "dist")

app = FastAPI(title="TarvyX", docs_url=None, redoc_url=None, openapi_url=None)

_FRONTEND_URL = (os.environ.get("FRONTEND_URL") or "").strip().rstrip("/")
_CORS_ORIGINS = sorted({
    o.strip().rstrip("/")
    for o in [*(os.environ.get("TRUSTED_ORIGINS", "").split(",")), _FRONTEND_URL]
    if o.strip()
})
if _CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
app.mount("/static", StaticFiles(directory=_STATIC_DIR), name="static")
if os.path.isdir(os.path.join(_DIST_DIR, "assets")):
    app.mount("/assets", StaticFiles(directory=os.path.join(_DIST_DIR, "assets")), name="vite_assets")
templates = SPATemplates(directory=_TEMPLATES_DIR, dist_dir=_DIST_DIR)

# Create any missing tables/columns and apply idempotent schema migrations on every
# startup (safe to call repeatedly — each step checks before acting), then seed demo
# data only if the database is empty. This was previously imported but never called,
# so a fresh deployment with no tarvyx.db would have failed immediately, and newer
# migrations silently never applied against an existing one.
init_db()
apply_initial_admin_password()
seed_demo_data()

_JSON_SCRIPT_ESCAPES = {ord("<"): "\\u003c", ord(">"): "\\u003e", ord("&"): "\\u0026", ord("'"): "\\u0027"}
def tojson_filter(obj):
    """Like Flask's `tojson`: dump to JSON safely embeddable inside a <script> block
    (escapes </script>-breakout characters) since user-entered names/text pass through here."""
    return Markup(json.dumps(obj).translate(_JSON_SCRIPT_ESCAPES))
templates.env.filters["tojson"] = tojson_filter

# Professional UI: line icons instead of emoji. `icon()` renders an inline SVG
# (see icons.py); emoji stored in older database rows (notice titles, badges,
# resource types …) are stripped from anything a template prints.
from icons import icon as _icon
import re as _re
templates.env.globals["icon"] = _icon
from icons import brand_icon as _brand_icon
templates.env.globals["brand_icon"] = _brand_icon
templates.env.globals["email_ready"] = email_configured
templates.env.globals["csp_nonce"] = csp_nonce   # <script nonce="{{ csp_nonce() }}">
templates.env.globals["asset_v"] = "3.21.0"   # bump to make browsers fetch fresh CSS/JS
templates.env.globals["school_tz"] = storage.SCHOOL_TZ   # the school clock, for the browser (tt-status.js)
import time as _time
templates.env.globals["school_tz_short"] = _time.strftime("%Z") or storage.SCHOOL_TZ   # e.g. IST
_EMOJI_RE = _re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\u23E9-\u23FA\u231A\u231B\uFE0F\u200D]+ ?")
def strip_emoji(value):
    if isinstance(value, str) and not isinstance(value, Markup):
        return _EMOJI_RE.sub("", value)
    return value
templates.env.finalize = strip_emoji
templates.env.filters["noemoji"] = strip_emoji
templates.strip_emoji_fn = strip_emoji

# Avatar codes stored in students.avatar_emoji now reference image files
# instead of raw emoji. "fox" + "a1".."a12" map to static/img/avatars/*.png.
# Any legacy/unknown value (e.g. an old emoji character already saved for a
# seeded/demo row) falls through to being rendered as plain text, so existing
# rows never break.
AVATAR_IDS = ["fox"] + [f"a{i}" for i in range(1, 13)]

def avatar_src(code):
    if code in AVATAR_IDS:
        return f"/static/img/avatars/{code}.png"
    return None

def avatar_full_src(code):
    if code in AVATAR_IDS:
        return f"/static/img/avatars/{code}_full.png"
    return None

templates.env.globals["avatar_src"] = avatar_src
templates.env.globals["avatar_full_src"] = avatar_full_src
templates.avatar_ids = list(AVATAR_IDS)

# ── ADMIN ACCESS CONTROL ─────────────────────────────────────────
from database import MASTER_ADMIN_EMAILS

def ensure_admin_access_schema():
    """Add the admin_access flag to existing databases without destroying data.
    Existing accounts start disabled; the Master Admin accounts are enabled.
    Newly-created admin accounts also start disabled until a Master Admin grants access.
    """
    with get_db() as conn:
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(admins)").fetchall()}
        if "admin_access" not in cols:
            conn.execute(
                "ALTER TABLE admins ADD COLUMN admin_access INTEGER NOT NULL DEFAULT 0"
            )

        # Master Admins are always enabled.
        placeholders = ",".join("?" for _ in MASTER_ADMIN_EMAILS)
        conn.execute(
            f"UPDATE admins SET admin_access=1 WHERE lower(email) IN ({placeholders})",
            tuple(MASTER_ADMIN_EMAILS),
        )

        # Revoke former master accounts without changing ordinary sub-admin grants.
        conn.execute(
            f"""UPDATE admins SET is_master=0, admin_access=0, status='disabled', permissions='[]'
                WHERE is_master=1 AND lower(trim(email)) NOT IN ({placeholders})""",
            tuple(MASTER_ADMIN_EMAILS),
        )

ensure_admin_access_schema()

def is_master_admin(admin):
    return bool(admin and admin.get("email", "").strip().lower() in MASTER_ADMIN_EMAILS)

def require_master_admin(request):
    """Return the logged-in Master Admin, otherwise redirect to the normal admin area."""
    admin = get_admin(request)
    if not admin:
        return None
    if not is_master_admin(admin):
        return None
    return admin

# ── SESSIONS ─────────────────────────────────────────────────
# Session cookies carry "<user id>.<HMAC>" rather than a bare id, so a browser
# can't sign in as someone else just by editing the cookie. The secret is
# generated once and kept in the database (no .env change needed).
def _load_session_secret():
    # Preferred on Vercel: a fixed secret in an environment variable (TARVYX_SECRET).
    env = (os.environ.get("TARVYX_SECRET") or os.environ.get("SESSION_SECRET") or "").strip()
    if len(env) >= 16:
        return env
    with get_db() as conn:
        row = conn.execute("SELECT value FROM app_settings WHERE key='session_secret'").fetchone()
        if row: return row["value"]
        value = secrets.token_hex(32)
        conn.execute("INSERT INTO app_settings (key,value) VALUES ('session_secret',?)", (value,))
        return value

SESSION_SECRET = _load_session_secret()
SESSION_COOKIES = {"student": "tarvyx_sid", "teacher": "tarvyx_tid", "admin": "tarvyx_aid", "parent": "tarvyx_pid"}
SESSION_TABLES = {"student": "students", "teacher": "teachers", "admin": "admins", "parent": "parents"}
# How long a sign-in lasts. Admin sessions are deliberately short.
SESSION_HOURS = {
    "admin": int(os.environ.get("ADMIN_SESSION_HOURS", "12")),
    "student": int(os.environ.get("SESSION_HOURS", str(24 * 7))),
    "teacher": int(os.environ.get("SESSION_HOURS", str(24 * 7))),
    "parent": int(os.environ.get("SESSION_HOURS", str(24 * 7))),
}

def _sign(text):
    return hmac.new(SESSION_SECRET.encode(), text.encode(), hashlib.sha256).hexdigest()[:32]

# ── Per-request memo ─────────────────────────────────────────────
# Every page used to look the signed-in account up 3-4 times (session check in two
# middlewares, the "must change password" check, then the page itself). Each lookup is a
# round trip to the database, so they are remembered for the length of ONE request only.
# Nothing is kept between requests: a password change still signs out other devices at once.
import contextvars as _contextvars
_REQUEST_MEMO = _contextvars.ContextVar("tarvyx_request_memo", default=None)


class RequestMemoMiddleware:
    """Outermost ASGI layer: gives each page view (GET) its own empty memo."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") not in ("GET", "HEAD"):
            # Form posts (saves, changes) always read fresh data: no memo at all.
            return await self.app(scope, receive, send)
        token = _REQUEST_MEMO.set({})
        try:
            await self.app(scope, receive, send)
        finally:
            _REQUEST_MEMO.reset(token)


def request_memo(key, compute):
    """Run `compute()` once per request for `key` (read-only lookups only)."""
    memo = _REQUEST_MEMO.get()
    if memo is None:
        return compute()
    if key not in memo:
        memo[key] = compute()
    return memo[key]


def _account_state(role, user_id, fresh=False):
    """(password-hash tail, must_change_password) for one account, at most one query per request."""
    memo = _REQUEST_MEMO.get()
    key = ("acct", role, user_id)
    if not fresh and memo is not None and key in memo:
        return memo[key]
    with get_db() as conn:
        try:
            row = conn.execute(f"SELECT password_hash, must_change_password FROM {SESSION_TABLES[role]} WHERE id=?",
                               (user_id,)).fetchone()
            state = ((row["password_hash"] or "")[-16:], bool(row["must_change_password"])) if row else None
        except Exception:
            row = conn.execute(f"SELECT password_hash FROM {SESSION_TABLES[role]} WHERE id=?", (user_id,)).fetchone()
            state = ((row["password_hash"] or "")[-16:], False) if row else None
    if memo is not None:
        memo[key] = state
    return state


def _password_fingerprint(role, user_id, fresh=False):
    """Last characters of the stored password hash (which are random per hash). Signing
    the cookie over this means changing a password signs out every other device."""
    state = _account_state(role, user_id, fresh)
    return state[0] if state else None

_CROSS_SITE_COOKIES = os.environ.get("CROSS_SITE_COOKIES", "").strip() == "1" or bool(_FRONTEND_URL)
_COOKIE_SAMESITE = "none" if _CROSS_SITE_COOKIES else "lax"
_COOKIE_SECURE = _CROSS_SITE_COOKIES or os.environ.get("COOKIE_SECURE", "").strip() == "1"

_BG_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="tarvyx-bg")
_TTL_CACHE = {}
_TTL_LOCK = _threading.Lock()


def _ttl_cache(key, ttl_seconds, compute):
    """Short-lived in-memory cache for shared school-wide read-only queries."""
    now = _time.monotonic()
    with _TTL_LOCK:
        hit = _TTL_CACHE.get(key)
        if hit is not None and hit[0] > now:
            return hit[1]
    val = compute()
    with _TTL_LOCK:
        _TTL_CACHE[key] = (now + ttl_seconds, val)
    return val


def set_session(resp, role, user_id, password_hash=None):
    expires = int(datetime.now(timezone.utc).timestamp()) + SESSION_HOURS[role] * 3600
    if password_hash is not None:
        fp = (password_hash or "")[-16:]
    else:
        fp = _password_fingerprint(role, user_id, fresh=True) or ""   # fresh: the password may have just changed
    sig = _sign(f"{role}:{user_id}:{expires}:{fp}")
    resp.set_cookie(SESSION_COOKIES[role], f"{user_id}.{expires}.{sig}",
                    max_age=SESSION_HOURS[role] * 3600, httponly=True,
                    samesite=_COOKIE_SAMESITE, secure=_COOKIE_SECURE, path="/")

def session_user_id(request, role):
    value = request.cookies.get(SESSION_COOKIES[role]) or ""
    parts = value.split(".")
    if len(parts) != 3 or not parts[0].isdigit() or not parts[1].isdigit():
        return None
    uid, expires, sig = parts
    if int(expires) < datetime.now(timezone.utc).timestamp():
        return None
    fp = _password_fingerprint(role, int(uid))
    if fp is None or not hmac.compare_digest(sig, _sign(f"{role}:{uid}:{expires}:{fp}")):
        return None
    return int(uid)

# The same roster and ownership rules apply to lists, bookmarks and stored files.
STUDENT_RESOURCE_ACCESS = """EXISTS (
                SELECT 1 FROM class_students e JOIN classes c ON c.id=e.class_id
                WHERE e.student_id=? AND e.status='active' AND (
                    (r.class_id=c.id AND (e.teacher_id IS NULL OR e.teacher_id=r.teacher_id))
                    OR (r.class_id IS NULL AND TRIM(r.subject)!='' AND
                        LOWER(TRIM(r.subject)) IN (LOWER(TRIM(c.subject)), LOWER(TRIM(c.name))))
                )
            )"""
TEACHER_RESOURCE_ACCESS = """(r.teacher_id=? OR (r.teacher_id IS NULL AND r.uploaded_by=?
    AND (SELECT COUNT(*) FROM teachers WHERE full_name=?)=1))"""


def upload_access(request, path):
    """Who may download files under /static/uploads/ (enforced by SecurityMiddleware)."""
    if path.startswith("/static/uploads/resources/"):
        student = get_student(request)
        teacher = get_teacher(request)
        with get_db() as conn:
            if student and conn.execute(f"SELECT 1 FROM resources r WHERE r.url=? AND {STUDENT_RESOURCE_ACCESS}",
                                        (path, student["id"])).fetchone():
                return True
            if teacher and conn.execute(f"SELECT 1 FROM resources r WHERE r.url=? AND {TEACHER_RESOURCE_ACCESS}",
                                        (path, teacher["id"], teacher["full_name"], teacher["full_name"])).fetchone():
                return True
        return False
    if path.startswith("/static/uploads/payslips/"):
        if session_user_id(request, "teacher"):
            return True
        admin = get_admin(request)
        return bool(admin and admin_perms.can(admin, "payroll", is_master_admin(admin)))
    return any(session_user_id(request, role) for role in SESSION_COOKIES)

# Page views (GET) remember the signed-in account for the rest of that request, so the
# permission check, layout and page don't each fetch it again. Form posts always re-read.
def _memo_user(fn, role):
    def wrapper(request):
        memo = _REQUEST_MEMO.get()
        if memo is None or request.method not in ("GET", "HEAD"):
            return fn(request)
        key = ("user", role, request.cookies.get(SESSION_COOKIES[role]) or "")
        if key not in memo:
            memo[key] = fn(request)
        row = memo[key]
        return dict(row) if row else row          # callers may change their copy freely
    wrapper.__name__, wrapper.__doc__ = fn.__name__, fn.__doc__
    return wrapper

# SecurityMiddleware is added at the very end of this file so it wraps everything.

def get_student(request):
    sid = session_user_id(request, "student")
    if not sid: return None
    with get_db() as conn:
        r = conn.execute("SELECT * FROM students WHERE id=? AND status='active'", (sid,)).fetchone()
        return dict(r) if r else None

def get_teacher(request):
    tid = session_user_id(request, "teacher")
    if not tid: return None
    with get_db() as conn:
        r = conn.execute("SELECT * FROM teachers WHERE id=? AND status='active'", (tid,)).fetchone()
        return dict(r) if r else None

def get_admin(request):
    aid = session_user_id(request, "admin")
    if not aid:
        return None
    with get_db() as conn:
        r = conn.execute(
            "SELECT * FROM admins WHERE id=? AND admin_access=1", (aid,)
        ).fetchone()
        return dict(r) if r else None

def get_parent(request):
    pid = session_user_id(request, "parent")
    if not pid: return None
    with get_db() as conn:
        r = conn.execute("SELECT * FROM parents WHERE id=? AND status='active'", (pid,)).fetchone()
        return dict(r) if r else None

get_student = _memo_user(get_student, "student")
get_teacher = _memo_user(get_teacher, "teacher")
get_admin = _memo_user(get_admin, "admin")
get_parent = _memo_user(get_parent, "parent")

def find_account_by_email(conn, email, preferred_role=None):
    """Returns (role, row) for whichever of students/teachers/admins/parents holds
    this email or user ID (e.g. STU-2026-0001), case-insensitive, or (None, None).
    Checks `preferred_role` first so normal portal logins use 1 query instead of 4."""
    email = (email or "").strip()
    column = "email" if "@" in email else "member_id"
    order = [("student", "students"), ("teacher", "teachers"), ("admin", "admins"), ("parent", "parents")]
    if preferred_role:
        order.sort(key=lambda item: 0 if item[0] == preferred_role else 1)
    for role, table in order:
        row = conn.execute(f"SELECT * FROM {table} WHERE lower({column})=lower(?)", (email,)).fetchone()
        if row: return role, row
    return None, None

def delete_person_records(conn, table, person_id):
    """Remove everything that references a student/parent being deleted, so no
    orphaned rows linger (they surfaced as 'Unnamed #id' duplicates elsewhere)."""
    existing = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    for ref_table, col in PERSON_REFERENCES[table]:
        if ref_table in existing:
            conn.execute(f"DELETE FROM {ref_table} WHERE {col}=?", (person_id,))
    if "kyro_memory" in existing:
        conn.execute("DELETE FROM kyro_memory WHERE portal=? AND owner_id=?", (table[:-1], person_id))

def email_in_use(conn, email, exclude=None):
    """True if any portal account already uses this email. `exclude` is an optional
    (table, id) pair so an account being edited doesn't collide with itself."""
    for table in ("students", "teachers", "admins", "parents"):
        row = conn.execute(f"SELECT id FROM {table} WHERE lower(email)=lower(?)", (email.strip(),)).fetchone()
        if row and (table, row["id"]) != exclude:
            return True
    return False

def ctx(s, **kwargs):
    xp_need = s["level"] * 100
    xp_pct = min(100, int((s["total_points"] % xp_need) / xp_need * 100))
    return {"student": s, "xp_pct": xp_pct, "xp_needed": xp_need, **kwargs}

def _portal_login_for_request(request: Request) -> str:
    """Return the login path for the portal subdomain this request arrived on."""
    raw_host = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "").split(",")[0]
    role = portals.role_for_host(raw_host)
    if role in PORTAL_LOGIN_HINTS:
        return PORTAL_LOGIN_HINTS[role][1]
    return "/login"


# ── ROOT ─────────────────────────────────────────────────────
@app.get("/")
def root(request: Request):
    return RedirectResponse(_portal_login_for_request(request))

@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    # Browsers ask for /favicon.ico on their own: serve the Edu-Tech mark there too.
    return FileResponse(os.path.join(_STATIC_DIR, "img", "brand", "favicon.ico"), media_type="image/x-icon")

# ── STUDENT AUTH ─────────────────────────────────────────────
@app.get("/login", response_class=HTMLResponse)
def login_get(request: Request, welcome: str = ""):
    return templates.TemplateResponse("login.html", {"request": request, "error": None, "welcome": welcome == "1"})

@app.post("/login", response_class=HTMLResponse)
def login_post(request: Request, email: str = Form(""), password: str = Form("")):
    if not email.strip() or not password:
        return templates.TemplateResponse("login.html", {"request": request, "error": "Please enter your email (or user ID) and password."})
    with get_db() as conn:
        role, row = find_account_by_email(conn, email, preferred_role="student")
    if role in ("teacher", "admin", "parent"):
        return templates.TemplateResponse("login.html", {"request": request,
            "error": "Access Denied: You do not have permission to access the Student Portal."})
    if role != "student" or not verify_password(password, row["password_hash"]):
        return templates.TemplateResponse("login.html", {"request": request, "error": "Incorrect email, user ID or password."})
    if row["status"] != "active":
        return templates.TemplateResponse("login.html", {"request": request,
            "error": "Your account has been disabled. Please contact your Admin."})
    return begin_login("student", row)

@app.get("/logout")
def logout():
    r = RedirectResponse("/login")
    r.delete_cookie("tarvyx_sid")
    return r

def add_xp(conn, student_id, points):
    conn.execute("UPDATE students SET total_points=total_points+? WHERE id=?", (points, student_id))
    conn.execute("""INSERT INTO xp_history(student_id,recorded_on,points)
        SELECT id,?,total_points FROM students WHERE id=?
        ON CONFLICT(student_id,recorded_on) DO UPDATE SET points=excluded.points""",
        (date.today().isoformat(), student_id))


def compute_daily_goal(conn, student_id):
    """Real 'today's XP vs personal daily target' tracking, with a day-streak.
    XP sources counted for today: homework submitted today (+10 each), projects
    submitted today (+50 each), game scores played today, and AI tutor questions
    asked today (+5 each) — the same amounts each of those actions already awards
    elsewhere in the app."""
    today = date.today().strftime("%Y-%m-%d")
    yesterday = (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")
    hw_xp = 10 * conn.execute(
        "SELECT COUNT(*) c FROM homework WHERE student_id=? AND completed_on=?", (student_id, today)).fetchone()["c"]
    proj_xp = 50 * conn.execute(
        "SELECT COUNT(*) c FROM projects WHERE student_id=? AND submitted_on=?", (student_id, today)).fetchone()["c"]
    game_xp = conn.execute(
        "SELECT COALESCE(SUM(score),0) s FROM game_scores WHERE student_id=? AND date(played_on)=?", (student_id, today)).fetchone()["s"]
    chat_xp = 5 * conn.execute(
        "SELECT COUNT(*) c FROM chat_history WHERE student_id=? AND role='user' AND date(created_at)=?", (student_id, today)).fetchone()["c"]
    today_xp = hw_xp + proj_xp + game_xp + chat_xp

    goal = conn.execute("SELECT * FROM daily_goals WHERE student_id=?", (student_id,)).fetchone()
    if not goal:
        conn.execute("INSERT INTO daily_goals (student_id) VALUES (?)", (student_id,))
        target_xp, streak, last_met = 50, 0, ""
    else:
        target_xp, streak, last_met = goal["target_xp"], goal["streak"], goal["last_met_date"]

    met_today = today_xp >= target_xp
    if met_today and last_met != today:
        streak = streak + 1 if last_met == yesterday else 1
        conn.execute("UPDATE daily_goals SET streak=?, last_met_date=? WHERE student_id=?", (streak, today, student_id))

    return {"today_xp": today_xp, "target_xp": target_xp, "streak": streak,
            "goal_pct": min(100, round(today_xp / target_xp * 100)) if target_xp else 0, "met_today": met_today}

def student_courses(hw_rows, enrolled_classes=None):
    """'Your Courses' built from the student's active enrolled courses merged with
    homework progress (matched case-insensitively by course name / subject)."""
    by_key = {}
    for cl in (enrolled_classes or []):
        label = (cl.get("name") or cl.get("subject") or "General").strip()
        subj = (cl.get("subject") or "").strip()
        key = label.lower()
        by_key[key] = {"subject": label, "alt": subj.lower(), "total": 0, "done": 0}
    for h in hw_rows:
        raw = (h["subject"] or "General").strip()
        hkey = raw.lower()
        match_key = hkey if hkey in by_key else next(
            (k for k, v in by_key.items() if v["alt"] and v["alt"] == hkey),
            None,
        )
        if match_key is None:
            by_key[hkey] = {"subject": raw, "alt": "", "total": 0, "done": 0}
            match_key = hkey
        by_key[match_key]["total"] += 1
        if h["status"] == "submitted":
            by_key[match_key]["done"] += 1
    courses = []
    for d in by_key.values():
        pct = round(d["done"] / d["total"] * 100) if d["total"] else 0
        if d["total"] == 0:
            status, sclass = "Enrolled", "tag-purple"
        elif pct == 100:
            status, sclass = "Completed", "tag-green"
        elif pct == 0:
            status, sclass = "Not Started", "tag-gray"
        else:
            status, sclass = "In Progress", "tag-purple"
        courses.append({"subject": d["subject"], "total": d["total"], "done": d["done"],
                         "pct": pct, "status": status, "sclass": sclass})
    courses.sort(key=lambda c: (c["pct"], c["subject"].lower()))
    return courses

def days_until_birthday(dob, today):
    """Days from today until this person's next birthday (today counts as 0)."""
    try:
        mm, dd = int(dob[5:7]), int(dob[8:10])
        next_bday = date(today.year, mm, dd)
    except (ValueError, IndexError, TypeError):
        return None
    if next_bday < today:
        try:
            next_bday = date(today.year + 1, mm, dd)
        except ValueError:
            return None
    return (next_bday - today).days

# ── DASHBOARD ────────────────────────────────────────────────
@app.get("/dashboard", response_class=HTMLResponse)
def dashboard(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    new_user = request.cookies.get("tarvyx_new") == "1"
    with get_db() as conn:
        # Only the few rows each block needs (this page used to load every student).
        cols = "id, full_name, avatar_emoji, grade, dob, joined_on, total_points, level"
        today_str = date.today().strftime("%m-%d")
        cutoff = (datetime.now() - timedelta(days=14)).strftime("%Y-%m-%d")
        raw_birthdays = _ttl_cache(("dash_bdays", today_str), 60, lambda: [
            dict(r) for r in conn.execute(
                f"SELECT {cols} FROM students WHERE status='active' AND substr(dob, 6, 5)=? ORDER BY full_name LIMIT 10",
                (today_str,)).fetchall()
        ])
        birthdays = sorted(raw_birthdays, key=lambda r: (0 if r["id"] == s["id"] else 1, r["full_name"] or ""))
        raw_joiners = _ttl_cache(("dash_joiners", cutoff), 60, lambda: [
            dict(r) for r in conn.execute(
                f"SELECT {cols} FROM students WHERE joined_on>=? ORDER BY joined_on DESC LIMIT 6",
                (cutoff,)).fetchall()
        ])
        new_joiners = [r for r in raw_joiners if r["id"] != s["id"]][:5]
        leaderboard = _ttl_cache("dash_leaderboard", 30, lambda: [
            dict(r) for r in conn.execute(
                f"SELECT {cols} FROM students ORDER BY total_points DESC, id LIMIT 5").fetchall()
        ])
        hw = [dict(r) for r in conn.execute("SELECT * FROM homework WHERE student_id=?", (s["id"],)).fetchall()]
        enrolled_classes = [dict(r) for r in conn.execute(
            """SELECT c.id, c.name, c.subject FROM class_students cs
               JOIN classes c ON c.id=cs.class_id
               WHERE cs.student_id=? AND cs.status='active' ORDER BY c.name""", (s["id"],)).fetchall()]
        week = student_week(conn, s["id"])
        notices = recipient_notices(conn, ("all", "students"), "student", s["id"], 5)
        badges = [dict(r) for r in conn.execute("SELECT * FROM badges WHERE student_id=?", (s["id"],)).fetchall()]
        mood = conn.execute("SELECT mood FROM moods WHERE student_id=? AND logged_on=?",
                            (s["id"], date.today().strftime("%Y-%m-%d"))).fetchone()
        wof_row = _ttl_cache("dash_wof", 60, lambda: (
            lambda r: dict(r) if r else None
        )(conn.execute("""SELECT w.*,st.full_name,st.avatar_emoji,p.title as proj_title
            FROM wall_of_fame w JOIN students st ON w.student_id=st.id
            JOIN projects p ON w.project_id=p.id ORDER BY w.id DESC LIMIT 1""").fetchone()))
        goal = compute_daily_goal(conn, s["id"])
    hw_done = sum(1 for h in hw if h["status"]=="submitted")
    hw_pending = len(hw) - hw_done
    resp = templates.TemplateResponse("dashboard.html", ctx(s,
        request=request, page="home", new_user=new_user,
        birthdays=birthdays, new_joiners=new_joiners, leaderboard=leaderboard,
        hw_done=hw_done, hw_pending=hw_pending, hw_total=len(hw),
        notices=notices, badges=badges, courses=student_courses(hw, enrolled_classes),
        mood_today=mood["mood"] if mood else None,
        wof=wof_row,
        goal=goal, week=week,
        now_hour=datetime.now().hour))
    resp.delete_cookie("tarvyx_new")
    return resp

@app.get("/profile", response_class=HTMLResponse)
def profile_page(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw_total = conn.execute("SELECT COUNT(*) c FROM homework WHERE student_id=?", (s["id"],)).fetchone()["c"]
        proj_total = conn.execute("SELECT COUNT(*) c FROM projects WHERE student_id=?", (s["id"],)).fetchone()["c"]
        badge_total = conn.execute("SELECT COUNT(*) c FROM badges WHERE student_id=?", (s["id"],)).fetchone()["c"]
    return templates.TemplateResponse("profile.html", ctx(s,
        request=request, page="profile", avatar_ids=AVATAR_IDS,
        hw_total=hw_total, proj_total=proj_total, badge_total=badge_total))

@app.post("/profile/avatar")
def profile_update_avatar(request: Request, avatar_emoji: str = Form(...)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    if avatar_emoji not in AVATAR_IDS: avatar_emoji = "fox"
    with get_db() as conn:
        conn.execute("UPDATE students SET avatar_emoji=? WHERE id=?", (avatar_emoji, s["id"]))
    return RedirectResponse("/profile", status_code=303)

@app.get("/api/helpdesk/alerts")
def api_helpdesk_alerts(request: Request, portal: str = ""):
    """Help Desk replies waiting to be read, for the reply alert (chime + note + badge).
    portal = the portal the page belongs to, so a browser signed in to two portals
    only hears about the one on screen."""
    who = None
    if portal == "admin":
        a = get_admin(request)
        if a and admin_perm_levels(a).get("tickets", "none") != "none" or (a and is_master_admin(a)):
            with get_db() as conn:
                rows = conn.execute("""SELECT t.id, t.ticket_no, t.subject, t.updated_at, t.user_name FROM tickets t
                    WHERE t.status NOT IN ('Resolved','Closed') AND (
                        SELECT m.sender_role FROM ticket_messages m WHERE m.ticket_id=t.id AND m.is_internal=0
                        ORDER BY m.id DESC LIMIT 1) <> 'admin'
                    ORDER BY t.updated_at DESC LIMIT 20""").fetchall()
            return JSONResponse({"items": [{"id": r["id"], "no": r["ticket_no"], "subject": r["subject"], "at": r["updated_at"],
                                             "from": r["user_name"], "url": f"/admin/tickets/{r['id']}"} for r in rows],
                                 "title": "New message on the Help Desk"}, headers={"Cache-Control": "no-store"})
        return JSONResponse({"items": []}, headers={"Cache-Control": "no-store"})
    if portal == "teacher":
        t = get_teacher(request); who = ("teacher", t["id"], "/teacher/helpdesk/") if t else None
    elif portal == "parent":
        p = get_parent(request); who = ("parent", p["id"], "/parent/helpdesk/") if p else None
    else:
        s = get_student(request); who = ("student", s["id"], "/helpdesk/") if s else None
    if not who:
        return JSONResponse({"items": []}, headers={"Cache-Control": "no-store"})
    with get_db() as conn:
        rows = conn.execute("""SELECT id, ticket_no, subject, updated_at FROM tickets
            WHERE user_role=? AND user_id=? AND user_unread=1 ORDER BY updated_at DESC LIMIT 20""", who[:2]).fetchall()
    return JSONResponse({"items": [{"id": r["id"], "no": r["ticket_no"], "subject": r["subject"], "at": r["updated_at"],
                                     "from": "Support team", "url": f"{who[2]}{r['id']}"} for r in rows],
                         "title": "Support replied to your ticket"}, headers={"Cache-Control": "no-store"})

@app.get("/parent/api/notices")
def parent_notices(request: Request):
    parent = get_parent(request)
    if not parent:
        return JSONResponse({"error": "Please sign in again."}, status_code=401)
    with get_db() as conn:
        notices = recipient_notices(conn, ("all", "parents"), "parent", parent["id"], 8)
    return JSONResponse({"notices": notices}, headers={"Cache-Control": "no-store"})


@app.get("/api/notices")
def api_notices(request: Request):
    s, t = get_student(request), None
    role, uid = None, None
    if s:
        audiences, role, uid = ("all", "students"), "student", s["id"]
    elif (t := get_teacher(request)):
        audiences, role, uid = ("all", "teachers"), "teacher", t["id"]
    elif (pa := get_parent(request)):
        audiences, role, uid = ("all", "parents"), "parent", pa["id"]
    else:
        return JSONResponse({"notices": []})
    with get_db() as conn:
        combined = recipient_notices(conn, audiences, role, uid, 8)
    return JSONResponse({"notices": combined})

@app.get("/leaderboard", response_class=HTMLResponse)
def leaderboard_page(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        all_s = [dict(r) for r in conn.execute("SELECT * FROM students ORDER BY total_points DESC").fetchall()]
    return templates.TemplateResponse("leaderboard.html", ctx(s,
        request=request, page="leaderboard", leaderboard=all_s))

@app.get("/notifications", response_class=HTMLResponse)
def notifications_page(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        notices = recipient_notices(conn, ("all", "students"), "student", s["id"])
    return templates.TemplateResponse("notifications.html", ctx(s,
        request=request, page="notifications", notices=notices))

# Daily mood options (older rows may still hold the emoji that used to be stored).
MOODS = [("Great", "laugh"), ("Good", "smile"), ("Okay", "meh"), ("Low", "frown"), ("Stressed", "angry")]
LEGACY_MOODS = {"\U0001F604": "Great", "\U0001F60A": "Good", "\U0001F610": "Okay", "\U0001F614": "Low", "\U0001F629": "Stressed"}
def mood_label(value):
    value = (value or "").strip()
    return LEGACY_MOODS.get(value, value)
def mood_icon(value):
    return dict(MOODS).get(mood_label(value), "smile")
templates.env.globals.update(MOODS=MOODS, mood_label=mood_label, mood_icon=mood_icon)

@app.post("/mood")
def log_mood(request: Request, mood: str = Form(...)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    mood = mood_label(mood)
    if mood not in dict(MOODS):
        return RedirectResponse("/dashboard", status_code=303)
    today = date.today().strftime("%Y-%m-%d")
    with get_db() as conn:
        conn.execute("DELETE FROM moods WHERE student_id=? AND logged_on=?", (s["id"], today))
        conn.execute("INSERT INTO moods (student_id,mood,logged_on) VALUES (?,?,?)", (s["id"], mood, today))
        conn.execute("UPDATE students SET mood=? WHERE id=?", (mood, s["id"]))
    if request.headers.get("accept") == "application/json":
        return JSONResponse({"mood": mood})
    return RedirectResponse("/dashboard", status_code=303)

@app.post("/play/{game_name}")
def play_game(request: Request, game_name: str, score: int = Form(...)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        conn.execute("INSERT INTO game_scores (student_id,game_name,score) VALUES (?,?,?)", (s["id"],game_name,score))
        add_xp(conn, s["id"], score)
    return RedirectResponse("/dashboard", status_code=303)

# ── HOMEWORK ─────────────────────────────────────────────────
@app.get("/homework", response_class=HTMLResponse)
def homework(request: Request, filter_sub: str = "", filter_due: str = "", error: str = "", submitted: str = ""):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        q = "SELECT * FROM homework WHERE student_id=?"
        params = [s["id"]]
        if filter_sub: q += " AND subject=?"; params.append(filter_sub)
        if filter_due == "urgent": q += " AND due_date <= date('now','+2 days') AND status!='submitted'"
        hw = [dict(r) for r in conn.execute(q, params).fetchall()]
        subjects = [r["subject"] for r in conn.execute("SELECT DISTINCT subject FROM homework WHERE student_id=?", (s["id"],)).fetchall()]
    by_status = {"new": [], "in-progress": [], "submitted": []}
    for h in hw:
        by_status.get(h["status"], by_status["new"]).append(h)
    return templates.TemplateResponse("homework.html", ctx(s,
        request=request, page="homework", by_status=by_status,
        subjects=subjects, filter_sub=filter_sub, filter_due=filter_due,
        error=HW_ERRORS.get(error), submitted=submitted == "1"))

HOMEWORK_UPLOAD_DIR = os.path.join("static", "uploads", "homework")
# A submission must show real work: a written answer of at least this many
# characters, or an attached file.
HW_MIN_ANSWER_CHARS = 20

def _student_homework(conn, hw_id, student_id):
    row = conn.execute("SELECT * FROM homework WHERE id=? AND student_id=?", (hw_id, student_id)).fetchone()
    return dict(row) if row else None

def _start_homework(conn, hw):
    if hw["status"] == "new":
        conn.execute("UPDATE homework SET status='in-progress', started_on=date('now') WHERE id=?", (hw["id"],))

async def _save_homework_file(file):
    """Returns (stored path or '', error code or None)."""
    if file is None or not file.filename:
        return "", None
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_UPLOAD_EXT:
        return "", "filetype"
    safe_name = f"{secrets.token_hex(8)}{ext}"
    storage.save_upload(get_db, os.path.join(HOMEWORK_UPLOAD_DIR, safe_name), await file.read())
    return f"/static/uploads/homework/{safe_name}", None

HW_ERRORS = {
    "filetype": "That file type isn't allowed. Use PDF, Word, PowerPoint, an image, MP4 or TXT.",
    "incomplete": f"Your homework isn't complete yet — write your answer (at least {HW_MIN_ANSWER_CHARS} characters) or attach your work before submitting.",
    "notfound": "That homework couldn't be found.",
}

@app.get("/homework/{hw_id}", response_class=HTMLResponse)
def homework_detail(request: Request, hw_id: int, error: str = "", saved: str = ""):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw = _student_homework(conn, hw_id, s["id"])
    if not hw: return RedirectResponse("/homework?error=notfound", status_code=303)
    return templates.TemplateResponse("homework_detail.html", ctx(s, request=request, page="homework",
        hw=hw, error=HW_ERRORS.get(error), saved=saved == "1", min_chars=HW_MIN_ANSWER_CHARS))

@app.post("/homework/{hw_id}/start")
def homework_start(request: Request, hw_id: int):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw = _student_homework(conn, hw_id, s["id"])
        if not hw: return RedirectResponse("/homework?error=notfound", status_code=303)
        _start_homework(conn, hw)
    return RedirectResponse(f"/homework/{hw_id}", status_code=303)

@app.post("/homework/{hw_id}/work")
async def homework_work(request: Request, hw_id: int, action: str = Form("save"),
                        answer_text: str = Form(""), file: UploadFile | None = File(None)):
    """Save a draft, or submit. Submitting is refused unless the student has
    actually done the work (an answer or an attached file)."""
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    file_path, file_error = await _save_homework_file(file)
    if file_error:
        return RedirectResponse(f"/homework/{hw_id}?error={file_error}", status_code=303)
    answer_text = answer_text.strip()
    with get_db() as conn:
        hw = _student_homework(conn, hw_id, s["id"])
        if not hw: return RedirectResponse("/homework?error=notfound", status_code=303)
        if hw["status"] == "submitted":
            return RedirectResponse(f"/homework/{hw_id}", status_code=303)
        _start_homework(conn, hw)
        conn.execute("UPDATE homework SET answer_text=?, file_path=CASE WHEN ?!='' THEN ? ELSE file_path END WHERE id=?",
            (answer_text, file_path, file_path, hw_id))
        if action != "submit":
            return RedirectResponse(f"/homework/{hw_id}?saved=1", status_code=303)
        has_file = bool(file_path or hw["file_path"])
        if len(answer_text) < HW_MIN_ANSWER_CHARS and not has_file:
            return RedirectResponse(f"/homework/{hw_id}?error=incomplete", status_code=303)
        conn.execute("UPDATE homework SET status='submitted', completed_on=date('now'), submitted_at=datetime('now') WHERE id=?", (hw_id,))
        add_xp(conn, s["id"], 10)
    log_activity("student", s["id"], s["full_name"], "submit_homework", hw["title"])
    return RedirectResponse("/homework?submitted=1", status_code=303)

@app.post("/homework/status")
def hw_status(request: Request, hw_id: int = Form(...), status: str = Form(...)):
    """Kept for older links/forms: it can only *start* homework now. Submitting
    always goes through the workspace so incomplete work can't be handed in."""
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw = _student_homework(conn, hw_id, s["id"])
        if not hw: return RedirectResponse("/homework?error=notfound", status_code=303)
        _start_homework(conn, hw)
    return RedirectResponse(f"/homework/{hw_id}", status_code=303)

@app.post("/homework/upload")
async def hw_upload(request: Request, hw_id: int = Form(...), file: UploadFile = File(...)):
    """Kept for older forms: attaching a file counts as completed work, so this
    saves it and submits through the same rules as the workspace."""
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw = _student_homework(conn, hw_id, s["id"]) or {}
    return await homework_work(request, hw_id, action="submit", answer_text=hw.get("answer_text") or "", file=file)

# ── PROJECTS ─────────────────────────────────────────────────
PROJECT_COLUMNS = [("assigned", "Not started"), ("in-progress", "In progress"), ("submitted", "Handed in"), ("graded", "Reviewed")]

@app.get("/projects", response_class=HTMLResponse)
def projects(request: Request, filter_sub: str = "", submitted: int = 0, error: str = ""):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        proj = [dict(r) for r in conn.execute("SELECT * FROM projects WHERE student_id=? ORDER BY id DESC", (s["id"],)).fetchall()]
    subjects = sorted({p["subject"] for p in proj if p["subject"]})
    shown = [p for p in proj if not filter_sub or p["subject"] == filter_sub]
    by_status = {k: [] for k, _ in PROJECT_COLUMNS}
    for p in shown:
        st = p["status"] if p["status"] in by_status else ("in-progress" if (p["progress"] or 0) > 0 else "assigned")
        by_status[st].append(p)
    errors = {"filetype": "That file type can't be uploaded. Use PDF, Word, PowerPoint, PNG/JPG, MP4 or TXT.",
              "nofile": "Attach your project file before handing it in.", "empty": "That file is empty. Please choose the real file."}
    return templates.TemplateResponse("projects.html", ctx(s, request=request, page="projects", projects=proj,
        by_status=by_status, columns=PROJECT_COLUMNS, subjects=subjects, filter_sub=filter_sub,
        submitted=submitted, error=errors.get(error, "")))

PROJECT_UPLOAD_DIR = os.path.join("static", "uploads", "projects")

@app.post("/projects/{project_id}/start")
def proj_start(request: Request, project_id: int):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        conn.execute("UPDATE projects SET status='in-progress', progress=CASE WHEN COALESCE(progress,0)<10 THEN 10 ELSE progress END "
                     "WHERE id=? AND student_id=? AND status='assigned'", (project_id, s["id"]))
    return RedirectResponse(f"/projects#p{project_id}", status_code=303)

@app.post("/projects/{project_id}/progress")
def proj_progress(request: Request, project_id: int, progress: int = Form(0)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    progress = max(0, min(90, int(progress)))          # 100% is reached by handing it in
    with get_db() as conn:
        conn.execute("UPDATE projects SET progress=?, status='in-progress' WHERE id=? AND student_id=? AND status IN ('assigned','in-progress')",
                     (progress, project_id, s["id"]))
    return RedirectResponse(f"/projects#p{project_id}", status_code=303)

@app.post("/projects/submit")
async def proj_submit(request: Request, project_id: int = Form(...), file: UploadFile | None = File(None)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    if file is None or not file.filename:
        return RedirectResponse("/projects?error=nofile", status_code=303)
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_UPLOAD_EXT:
        return RedirectResponse("/projects?error=filetype", status_code=303)
    data = await file.read()
    if not data:
        return RedirectResponse("/projects?error=empty", status_code=303)
    with get_db() as conn:
        row = conn.execute("SELECT status FROM projects WHERE id=? AND student_id=?", (project_id, s["id"])).fetchone()
        if not row:
            return RedirectResponse("/projects", status_code=303)
        safe_name = f"{secrets.token_hex(8)}{ext}"
        storage.save_upload(get_db, os.path.join(PROJECT_UPLOAD_DIR, safe_name), data)
        conn.execute("UPDATE projects SET status='submitted',progress=100,submitted_on=?,file_name=?,file_path=? WHERE id=? AND student_id=?",
            (date.today().strftime("%Y-%m-%d"), file.filename[:200], f"/static/uploads/projects/{safe_name}", project_id, s["id"]))
        if row["status"] not in ("submitted", "graded"):          # XP once, not for every re-upload
            add_xp(conn, s["id"], 50)
    return RedirectResponse("/projects?submitted=1", status_code=303)

# ── RESOURCES ────────────────────────────────────────────────
@app.get("/resources", response_class=HTMLResponse)
def resources(request: Request, subject: str = ""):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        # New uploads target a roster. Older uploads only have a subject label.
        rows = conn.execute(f"""
            SELECT r.*, EXISTS (SELECT 1 FROM bookmarks b
                WHERE b.student_id=? AND b.resource_id=r.id) AS bookmarked
            FROM resources r WHERE {STUDENT_RESOURCE_ACCESS} ORDER BY r.id DESC""", (s["id"], s["id"])).fetchall()
        subjects = sorted({r["subject"] for r in rows if r["subject"]})
        res = [dict(r) for r in rows if not subject or
               (r["subject"] or "").strip().casefold() == subject.strip().casefold()]
    return templates.TemplateResponse("resources.html", ctx(s,
        request=request, page="resources", resources=res, subjects=subjects, active_subject=subject))

@app.post("/resources/bookmark")
def bookmark(request: Request, resource_id: int = Form(...)):
    s = get_student(request)
    if not s: return JSONResponse({"error": "not logged in"}, 401)
    with get_db() as conn:
        if not conn.execute(f"SELECT 1 FROM resources r WHERE r.id=? AND {STUDENT_RESOURCE_ACCESS}",
                            (resource_id, s["id"])).fetchone():
            return JSONResponse({"error": "Resource unavailable."}, 404)
        existing = conn.execute("SELECT 1 FROM bookmarks WHERE student_id=? AND resource_id=?", (s["id"],resource_id)).fetchone()
        if existing:
            conn.execute("DELETE FROM bookmarks WHERE student_id=? AND resource_id=?", (s["id"],resource_id))
            return JSONResponse({"bookmarked": False})
        conn.execute("INSERT INTO bookmarks (student_id,resource_id) VALUES (?,?)", (s["id"],resource_id))
        return JSONResponse({"bookmarked": True})

# ── TIMETABLE ────────────────────────────────────────────────
@app.get("/timetable", response_class=HTMLResponse)
def timetable(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        week = student_week(conn, s["id"])
    return templates.TemplateResponse("timetable.html", ctx(s,
        request=request, page="timetable", week=week, days=WEEK_DAYS,
        today_name=datetime.now().strftime("%a")))

def student_week(conn, student_id):
    """{day: [slots]} for this student: their own one-to-one enrolment slots, plus
    class-wide slots of courses they're actively enrolled in (unless they have their
    own timings for that course). Each slot keeps its own day and start/end time."""
    rows = slot_rows(conn, """t.student_id=? OR (t.student_id IS NULL AND (t.class_id IS NULL OR (
            t.class_id IN (SELECT class_id FROM class_students WHERE student_id=? AND status='active')
            AND NOT EXISTS (SELECT 1 FROM timetable x WHERE x.class_id=t.class_id AND x.student_id=?))))""",
        (student_id, student_id, student_id))
    # Pin each slot to its date in the current week, then decide what the student
    # actually sees: locked before they joined the course, otherwise the real
    # attendance once the class is over (not just "completed" because time passed).
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    dates = {d: (monday + timedelta(days=i)).isoformat() for i, d in enumerate(WEEK_DAYS)}
    joined = conn.execute("SELECT joined_on FROM students WHERE id=?", (student_id,)).fetchone()
    joined = ((joined["joined_on"] if joined else "") or "")[:10]
    starts = {r["class_id"]: ((r["start_date"] or r["enrolled_on"] or joined or "")[:10])
              for r in conn.execute("SELECT class_id, start_date, enrolled_on FROM class_students WHERE student_id=?",
                                    (student_id,)).fetchall()}
    att_by_slot, att_by_class = {}, {}
    for a in conn.execute("SELECT class_id, att_date, timetable_id, status FROM attendance "
                          "WHERE student_id=? AND att_date BETWEEN ? AND ?",
                          (student_id, dates["Mon"], dates["Sun"])).fetchall():
        if a["timetable_id"]:
            att_by_slot[(a["timetable_id"], a["att_date"])] = a["status"]
        elif a["timetable_id"] is None:
            att_by_class[(a["class_id"], a["att_date"])] = a["status"]
    for r in rows:
        r["date"] = dates.get(r["day"], "")
        start = starts.get(r["class_id"], joined) if r["class_id"] else joined
        r["starts_on"] = start
        r["before_start"] = bool(start and r["date"] and r["date"] < start)
        r["att_status"] = "" if r["before_start"] else (
            att_by_slot.get((r["id"], r["date"])) or att_by_class.get((r["class_id"], r["date"])) or "")
        if r["before_start"]:
            try:
                r["starts_label"] = datetime.strptime(start, "%Y-%m-%d").strftime("%a %d %b")
            except ValueError:
                r["starts_label"] = start
    return {d: [r for r in rows if r["day"] == d] for d in WEEK_DAYS}

def attendance_summary(rows):
    s = {"present": 0, "absent": 0, "late": 0, "cancelled": 0}
    for r in rows:
        if r["status"] in s: s[r["status"]] += 1
    # Cancelled classes didn't happen, so they don't count either way.
    s["total"] = s["present"] + s["absent"] + s["late"]
    # Late still counts as attending the class.
    s["pct"] = round((s["present"] + s["late"]) / s["total"] * 100) if s["total"] else None
    return s

# ── ATTENDANCE (student view) ────────────────────────────────
@app.get("/attendance", response_class=HTMLResponse)
def student_attendance(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        rows = [dict(r) for r in conn.execute(
            """SELECT a.*, c.name as class_name, tc.full_name as teacher_name FROM attendance a
               LEFT JOIN classes c ON a.class_id=c.id LEFT JOIN teachers tc ON tc.id=a.teacher_id
               WHERE a.student_id=? ORDER BY a.att_date DESC, a.start_time DESC, c.name""", (s["id"],)).fetchall()]
    by_class = defaultdict(list)
    for r in rows: by_class[r["class_name"] or "General"].append(r)
    class_stats = [{"name": n, **attendance_summary(rs)} for n, rs in sorted(by_class.items())]
    return templates.TemplateResponse("student_attendance.html", ctx(s, request=request, page="attendance",
        records=rows, summary=attendance_summary(rows), class_stats=class_stats))

# ── PROGRESS ─────────────────────────────────────────────────
@app.get("/progress", response_class=HTMLResponse)
def progress(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        hw = [dict(r) for r in conn.execute("SELECT * FROM homework WHERE student_id=?", (s["id"],)).fetchall()]
        proj = [dict(r) for r in conn.execute("SELECT * FROM projects WHERE student_id=?", (s["id"],)).fetchall()]
        badges = [dict(r) for r in conn.execute("SELECT * FROM badges WHERE student_id=?", (s["id"],)).fetchall()]
        moods = [dict(r) for r in conn.execute("SELECT * FROM moods WHERE student_id=? ORDER BY logged_on DESC LIMIT 7", (s["id"],)).fetchall()]
        scores = [dict(r) for r in conn.execute("SELECT * FROM game_scores WHERE student_id=? ORDER BY played_on DESC LIMIT 10", (s["id"],)).fetchall()]
        history = [dict(r) for r in conn.execute("""SELECT recorded_on,points FROM xp_history
            WHERE student_id=? ORDER BY recorded_on DESC LIMIT 30""", (s["id"],))][::-1]
        if not history or history[-1]["recorded_on"] != date.today().isoformat():
            history.append({"recorded_on": date.today().isoformat(), "points": s["total_points"]})
        skills = [dict(r) for r in conn.execute("""SELECT e.subject AS label, ROUND(AVG(a.score)) AS score
            FROM exam_attempts a JOIN exams e ON e.id=a.exam_id
            WHERE a.student_id=? AND a.status='completed' GROUP BY e.subject ORDER BY e.subject""", (s["id"],))]
        my_teachers = [dict(r) for r in conn.execute(
            """SELECT DISTINCT t.id, t.full_name, t.subject FROM class_students cs
               JOIN teachers t ON t.id=cs.teacher_id
               WHERE cs.student_id=? AND cs.status='active' AND cs.teacher_id IS NOT NULL
               UNION
               SELECT DISTINCT t.id, t.full_name, t.subject FROM class_students cs
               JOIN class_teachers ct ON ct.class_id=cs.class_id
               JOIN teachers t ON t.id=ct.teacher_id
               WHERE cs.student_id=? AND cs.status='active' AND cs.teacher_id IS NULL
               ORDER BY full_name""", (s["id"], s["id"])).fetchall()]
        my_feedback = {r["teacher_id"]: dict(r) for r in conn.execute(
            "SELECT * FROM teacher_feedback WHERE student_id=?", (s["id"],)).fetchall()}
    hw_done = sum(1 for h in hw if h["status"]=="submitted")
    hw_pending = len(hw) - hw_done
    proj_done = sum(1 for p in proj if p["status"]=="graded")
    return templates.TemplateResponse("progress.html", ctx(s,
        request=request, page="progress",
        hw=hw, hw_done=hw_done, hw_pending=hw_pending, hw_total=len(hw),
        proj=proj, proj_done=proj_done, proj_total=len(proj),
        badges=badges, moods=moods, scores=scores,
        my_teachers=my_teachers, my_feedback=my_feedback, skills=skills, xp_history=history))

@app.post("/feedback/teacher")
def submit_teacher_feedback(request: Request, teacher_id: int = Form(...),
                             rating: int = Form(5), comment: str = Form("")):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    rating = max(1, min(5, rating))
    with get_db() as conn:
        conn.execute("""INSERT INTO teacher_feedback (teacher_id,student_id,rating,comment)
            VALUES (?,?,?,?)
            ON CONFLICT(teacher_id,student_id) DO UPDATE SET
                rating=excluded.rating, comment=excluded.comment, submitted_on=datetime('now')""",
            (teacher_id, s["id"], rating, comment))
    return RedirectResponse("/progress", status_code=303)

# ── COMMUNITY ────────────────────────────────────────────────
@app.get("/community", response_class=HTMLResponse)
def community(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        doubts = [dict(r) for r in conn.execute(
            "SELECT d.*,st.full_name,st.avatar_emoji FROM doubts d JOIN students st ON d.student_id=st.id WHERE d.student_id=? ORDER BY d.asked_on DESC", (s["id"],)).fetchall()]
        posts = [dict(r) for r in conn.execute(
            "SELECT fp.*,st.full_name,st.avatar_emoji FROM forum_posts fp JOIN students st ON fp.student_id=st.id ORDER BY fp.posted_on DESC").fetchall()]
        wof = conn.execute(
            "SELECT w.*,st.full_name,st.avatar_emoji,p.title as proj_title FROM wall_of_fame w JOIN students st ON w.student_id=st.id JOIN projects p ON w.project_id=p.id ORDER BY w.id DESC LIMIT 1").fetchone()
        all_s = [dict(r) for r in conn.execute("SELECT id, full_name, avatar_emoji, dob FROM students WHERE status='active' ORDER BY full_name")]
        recipients = [{"id": r["id"], "name": r["full_name"]} for r in all_s if r["id"] != s["id"]]
        wishes = [dict(r) for r in conn.execute("""SELECT w.message,w.sent_on,st.full_name FROM student_wishes w
            JOIN students st ON st.id=w.sender_id WHERE w.recipient_id=? ORDER BY w.sent_on DESC LIMIT 20""", (s["id"],))]
    today = date.today()
    upcoming_birthdays = []
    for x in all_s:
        if not x["dob"]: continue
        days = days_until_birthday(x["dob"], today)
        if days is None: continue
        x["days_until"] = days
        x["bday_display"] = datetime.strptime(x["dob"], "%Y-%m-%d").strftime("%d %b")
        upcoming_birthdays.append(x)
    upcoming_birthdays.sort(key=lambda x: (x["days_until"], x["id"] != s["id"]))
    upcoming_birthdays = upcoming_birthdays[:10]
    return templates.TemplateResponse("community.html", ctx(s,
        request=request, page="community", doubts=doubts, posts=posts,
        wof=dict(wof) if wof else None, upcoming_birthdays=upcoming_birthdays,
        recipients=recipients, wishes=wishes, wish_status=request.query_params.get("wish")))

@app.post("/community/wish")
def send_wish(request: Request, recipient_id: int = Form(...), message: str = Form(...)):
    student = get_student(request)
    if not student:
        return RedirectResponse("/login", status_code=303)
    message = message.strip()
    if student["id"] == recipient_id or not 1 <= len(message) <= 240:
        return RedirectResponse("/community?wish=invalid", status_code=303)
    with get_db() as conn:
        if not conn.execute("SELECT 1 FROM students WHERE id=? AND status='active'", (recipient_id,)).fetchone():
            return RedirectResponse("/community?wish=invalid", status_code=303)
        result = conn.execute("""INSERT INTO student_wishes(sender_id,recipient_id,message,sent_on)
            VALUES (?,?,?,?) ON CONFLICT(sender_id,recipient_id,sent_on) DO NOTHING""",
            (student["id"], recipient_id, message, date.today().isoformat()))
        if not result.rowcount:
            return RedirectResponse("/community?wish=duplicate", status_code=303)
        notify_user(conn, "student", recipient_id, "Wishes from " + student["full_name"], message)
    return RedirectResponse("/community?wish=sent", status_code=303)


@app.post("/community/doubt")
def ask_doubt(request: Request, question: str = Form(...), subject: str = Form("General")):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        conn.execute("INSERT INTO doubts (student_id,question,subject) VALUES (?,?,?)",
            (s["id"], question, clean_choice(subject, "General")))
    return RedirectResponse("/community", status_code=303)

@app.post("/community/doubt/{doubt_id}/edit")
def edit_doubt(request: Request, doubt_id: int, question: str = Form(...), subject: str = Form(...)):
    student = get_student(request)
    if not student:
        return RedirectResponse("/login", status_code=303)
    if question.strip():
        with get_db() as conn:
            conn.execute("UPDATE doubts SET question=?, subject=? WHERE id=? AND student_id=?",
                         (question.strip(), clean_choice(subject, "General"), doubt_id, student["id"]))
    return RedirectResponse("/community", status_code=303)


@app.post("/community/doubt/{doubt_id}/delete")
def delete_doubt(request: Request, doubt_id: int):
    student = get_student(request)
    if not student:
        return RedirectResponse("/login", status_code=303)
    with get_db() as conn:
        conn.execute("DELETE FROM doubts WHERE id=? AND student_id=?", (doubt_id, student["id"]))
    return RedirectResponse("/community", status_code=303)


@app.post("/community/post/{post_id}/edit")
def edit_forum_post(request: Request, post_id: int, body: str = Form(...), subject: str = Form(...)):
    student = get_student(request)
    if not student:
        return RedirectResponse("/login", status_code=303)
    if not body.strip():
        return JSONResponse({"error": "Post text is required."}, 400)
    with get_db() as conn:
        conn.execute("UPDATE forum_posts SET body=?,subject=? WHERE id=? AND student_id=?",
                     (body.strip(), clean_choice(subject, "General"), post_id, student["id"]))
    return RedirectResponse("/community", status_code=303)


@app.post("/community/post/{post_id}/delete")
def delete_forum_post(request: Request, post_id: int):
    student = get_student(request)
    if not student:
        return RedirectResponse("/login", status_code=303)
    with get_db() as conn:
        conn.execute("DELETE FROM forum_posts WHERE id=? AND student_id=?", (post_id, student["id"]))
    return RedirectResponse("/community", status_code=303)


@app.post("/community/post")
def forum_post(request: Request, body: str = Form(...), subject: str = Form("General")):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        conn.execute("INSERT INTO forum_posts (student_id,body,subject) VALUES (?,?,?)",
            (s["id"], body, clean_choice(subject, "General")))
    return RedirectResponse("/community", status_code=303)

# ── TEACHER AUTH ─────────────────────────────────────────────
@app.get("/teacher/login", response_class=HTMLResponse)
def teacher_login_get(request: Request):
    return templates.TemplateResponse("teacher_login.html", {"request": request, "error": None})

@app.post("/teacher/login", response_class=HTMLResponse)
def teacher_login_post(request: Request, email: str = Form(""), password: str = Form("")):
    if not email.strip() or not password:
        return templates.TemplateResponse("teacher_login.html", {"request": request, "error": "Please enter your email (or user ID) and password."})
    with get_db() as conn:
        role, row = find_account_by_email(conn, email, preferred_role="teacher")
    if role in ("student", "admin", "parent"):
        return templates.TemplateResponse("teacher_login.html", {"request": request,
            "error": "Access Denied: You do not have permission to access the Teacher Portal."})
    if role != "teacher" or not verify_password(password, row["password_hash"]):
        return templates.TemplateResponse("teacher_login.html", {"request": request, "error": "Incorrect email, user ID or password."})
    if row["status"] != "active":
        return templates.TemplateResponse("teacher_login.html", {"request": request,
            "error": "Your account has been disabled. Please contact your Admin."})
    return begin_login("teacher", row)

@app.get("/teacher/logout")
def teacher_logout():
    r = RedirectResponse("/teacher/login")
    r.delete_cookie("tarvyx_tid")
    return r

# ── ADMIN AUTH ───────────────────────────────────────────────
@app.get("/admin/login", response_class=HTMLResponse)
def admin_login_get(request: Request):
    return templates.TemplateResponse("admin_login.html", {"request": request, "error": None,
                                                           "restored": request.query_params.get("restored") == "1"})

@app.post("/admin/login", response_class=HTMLResponse)
def admin_login_post(request: Request, email: str = Form(""), password: str = Form("")):
    if not email.strip() or not password:
        return templates.TemplateResponse("admin_login.html", {"request": request, "error": "Please enter your email (or user ID) and password."})
    with get_db() as conn:
        role, row = find_account_by_email(conn, email, preferred_role="admin")
    if role in ("student", "teacher", "parent"):
        return templates.TemplateResponse("admin_login.html", {"request": request,
            "error": "Access Denied: You do not have permission to access the Admin Portal."})
    if role != "admin" or not verify_password(password, row["password_hash"]):
        return templates.TemplateResponse("admin_login.html", {"request": request, "error": "Incorrect email, user ID or password."})
    if not row["admin_access"]:
        return templates.TemplateResponse(
            "admin_login.html",
            {
                "request": request,
                "error": "Admin access is not enabled for this account. Please contact Manoj."
            },
        )
    resp = RedirectResponse("/admin", status_code=303)
    set_session(resp, "admin", row["id"], password_hash=row["password_hash"])
    return resp

@app.get("/admin/logout")
def admin_logout():
    r = RedirectResponse("/admin/login")
    r.delete_cookie("tarvyx_aid")
    return r

# ── PARENT AUTH ──────────────────────────────────────────────
@app.get("/parent/login", response_class=HTMLResponse)
def parent_login_get(request: Request):
    return templates.TemplateResponse("parent_login.html", {"request": request, "error": None})

@app.post("/parent/login", response_class=HTMLResponse)
def parent_login_post(request: Request, email: str = Form(""), password: str = Form("")):
    if not email.strip() or not password:
        return templates.TemplateResponse("parent_login.html", {"request": request, "error": "Please enter your email (or user ID) and password."})
    with get_db() as conn:
        role, row = find_account_by_email(conn, email, preferred_role="parent")
    if role in ("student", "teacher", "admin"):
        return templates.TemplateResponse("parent_login.html", {"request": request,
            "error": "Access Denied: You do not have permission to access the Parent Portal."})
    if role != "parent" or not verify_password(password, row["password_hash"]):
        return templates.TemplateResponse("parent_login.html", {"request": request, "error": "Incorrect email, user ID or password."})
    if row["status"] != "active":
        return templates.TemplateResponse("parent_login.html", {"request": request,
            "error": "Your account has been disabled. Please contact your Admin."})
    return begin_login("parent", row)

@app.get("/parent/logout")
def parent_logout():
    r = RedirectResponse("/parent/login")
    r.delete_cookie("tarvyx_pid")
    return r

# ── ONE-TIME CODES (login verification + Forgot Password) ─────
# role -> (table, login page, label, home page after sign-in)
OTP_ROLES = {
    "student": ("students", "/login", "Student", "/dashboard"),
    "teacher": ("teachers", "/teacher/login", "Teacher", "/teacher/studio"),
    "parent": ("parents", "/parent/login", "Parent", "/parent/dashboard"),
}
# "Forgot password" also covers the Admin Console (sign-in codes stay for the other portals).
RESET_ROLES = {**OTP_ROLES, "admin": ("admins", "/admin/login", "Admin", "/admin")}
OTP_VALID_MINUTES = 10
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_SECONDS = 30
LOGIN_OTP_COOKIE = "tarvyx_otp"
# Email-code verification at sign-in is on by default; set LOGIN_OTP_ENABLED=0
# in the environment to fall back to password-only sign-in.
# The emailed 6-digit sign-in code needs a working email server. If none is set up
# (e.g. a fresh Vercel deployment), it is off unless LOGIN_OTP_ENABLED=1 forces it.
_otp_setting = os.environ.get("LOGIN_OTP_ENABLED", "").strip()
LOGIN_OTP_ENABLED = (_otp_setting != "0") if _otp_setting else email_configured()

def _utc_now_str(offset_minutes=0):
    # Same "YYYY-MM-DD HH:MM:SS" UTC format SQLite's datetime('now') produces.
    return (datetime.now(timezone.utc) + timedelta(minutes=offset_minutes)).strftime("%Y-%m-%d %H:%M:%S")

def _code_hash(code):
    return _sign(f"otp:{code.strip()}")

def mask_email(email):
    name, _, domain = (email or "").partition("@")
    if len(name) <= 2: return f"{name[:1]}***@{domain}"
    return f"{name[0]}***{name[-1]}@{domain}"

def issue_otp(role, row, purpose, token="", payload="", async_send=False):
    """Create a fresh 6-digit code for this account (voiding any earlier unused one
    for the same purpose), email it to row['email'], and return (email_ok, email_error).
    `payload` holds a pending change (e.g. a new password hash) applied only once the
    code is confirmed. With `async_send=True`, dispatches SMTP in the background so
    concurrent logins never stall waiting on Gmail."""
    code = f"{secrets.randbelow(1_000_000):06d}"
    with get_db() as conn:
        conn.execute("UPDATE otp_codes SET used=1 WHERE role=? AND user_id=? AND purpose=? AND used=0",
            (role, row["id"], purpose))
        conn.execute("""INSERT INTO otp_codes (role,user_id,email,purpose,code_hash,token_hash,expires_at,payload)
            VALUES (?,?,?,?,?,?,?,?)""",
            (role, row["id"], row["email"].lower(), purpose, _code_hash(code),
             _sign(f"tok:{token}") if token else "", _utc_now_str(OTP_VALID_MINUTES), payload))
    sender = send_otp_email_async if async_send else send_otp_email
    return sender(RESET_ROLES[role][2], row["full_name"], row["email"], code, purpose, OTP_VALID_MINUTES)

def send_email_notice(to_email, subject, body):
    """Security notice (password/email changed). Never blocks the action itself."""
    try:
        lines = [l.strip() for l in body.replace("— TarvyX Edutech", "").split("\n\n") if l.strip()]
        send_notice_async(to_email, subject, subject.replace("Your TarvyX Edutech ", "Your ").capitalize(), lines, "warn")
    except Exception:
        pass

def check_otp(otp_row, code):
    """None if `code` matches this pending code (which is then used up),
    otherwise a message to show the user."""
    if not otp_row or otp_row["used"] or otp_row["expires_at"] < _utc_now_str():
        return "That code has expired. Please request a new one."
    if otp_row["attempts"] >= OTP_MAX_ATTEMPTS:
        return "Too many incorrect attempts. Please request a new code."
    with get_db() as conn:
        if not hmac.compare_digest(otp_row["code_hash"], _code_hash(code or "")):
            conn.execute("UPDATE otp_codes SET attempts=attempts+1 WHERE id=?", (otp_row["id"],))
            left = OTP_MAX_ATTEMPTS - otp_row["attempts"] - 1
            return f"Incorrect code — {left} attempt(s) left." if left > 0 else "Too many incorrect attempts. Please request a new code."
        conn.execute("UPDATE otp_codes SET used=1 WHERE id=?", (otp_row["id"],))
    return None

def recently_sent(otp_row):
    return bool(otp_row) and otp_row["created_at"] > _utc_now_str(-OTP_RESEND_SECONDS / 60)

def login_destination(role, row):
    if row["must_change_password"]:
        return f"/account/set-password?role={role}"
    return OTP_ROLES[role][3]


def begin_login(role, row):
    """Password was correct — email a sign-in code and send the browser to the
    verification step. Only a correct code turns this into a real session."""
    if not LOGIN_OTP_ENABLED:
        resp = RedirectResponse(login_destination(role, row), status_code=303)
        set_session(resp, role, row["id"], password_hash=row["password_hash"])
        return resp
    token = secrets.token_urlsafe(24)
    email_ok, _ = issue_otp(role, row, "login", token, async_send=True)
    resp = RedirectResponse("/verify-otp" + ("" if email_ok else "?sent=0"), status_code=303)
    resp.set_cookie(LOGIN_OTP_COOKIE, f"{role}:{token}", max_age=OTP_VALID_MINUTES * 60,
                    httponly=True, samesite=_COOKIE_SAMESITE, secure=_COOKIE_SECURE)
    return resp

def pending_login(request):
    """(role, latest login-code row) for the sign-in this browser started, or (None, None)."""
    role, _, token = (request.cookies.get(LOGIN_OTP_COOKIE) or "").partition(":")
    if role not in OTP_ROLES or not token:
        return None, None
    with get_db() as conn:
        row = conn.execute("""SELECT * FROM otp_codes WHERE purpose='login' AND role=? AND token_hash=?
            ORDER BY id DESC LIMIT 1""", (role, _sign(f"tok:{token}"))).fetchone()
    return role, (dict(row) if row else None)

def render_verify_otp(request, role, otp, error=None, info=None, sent_failed=False):
    return templates.TemplateResponse("verify_otp.html", {
        "request": request, "role_label": OTP_ROLES[role][2], "login_url": OTP_ROLES[role][1],
        "masked_email": mask_email(otp["email"]) if otp else "", "valid_minutes": OTP_VALID_MINUTES,
        "error": error, "info": info, "simulated": not email_configured(), "sent_failed": sent_failed})

@app.get("/verify-otp", response_class=HTMLResponse)
def verify_otp_get(request: Request, sent: str = "", resent: str = ""):
    role, otp = pending_login(request)
    if not role or not otp:
        return RedirectResponse(_portal_login_for_request(request))
    return render_verify_otp(request, role, otp, sent_failed=(sent == "0"),
        info="A new code is on its way." if resent == "1" else None)

@app.post("/verify-otp", response_class=HTMLResponse)
def verify_otp_post(request: Request, code: str = Form("")):
    role, otp = pending_login(request)
    if not role or not otp:
        return RedirectResponse(_portal_login_for_request(request), status_code=303)
    error = check_otp(otp, code)
    if error:
        return render_verify_otp(request, role, otp, error=error)
    table, login_url, _, _ = OTP_ROLES[role]
    with get_db() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE id=? AND status='active'", (otp["user_id"],)).fetchone()
        if row and role == "teacher":
            conn.execute("UPDATE teachers SET last_login_at=datetime('now') WHERE id=?", (row["id"],))
    if not row:
        return RedirectResponse(login_url, status_code=303)
    resp = RedirectResponse(login_destination(role, row), status_code=303)
    set_session(resp, role, row["id"], password_hash=row["password_hash"])
    resp.delete_cookie(LOGIN_OTP_COOKIE)
    _BG_POOL.submit(log_activity, role, row["id"], row["full_name"], "login_verified", "Signed in with email code")
    return resp

@app.post("/verify-otp/resend", response_class=HTMLResponse)
def verify_otp_resend(request: Request):
    role, otp = pending_login(request)
    if not role or not otp:
        return RedirectResponse(_portal_login_for_request(request), status_code=303)
    if recently_sent(otp):
        return render_verify_otp(request, role, otp,
            error=f"Please wait {OTP_RESEND_SECONDS} seconds before requesting another code.")
    table = OTP_ROLES[role][0]
    with get_db() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE id=? AND status='active'", (otp["user_id"],)).fetchone()
    if not row:
        return RedirectResponse(OTP_ROLES[role][1], status_code=303)
    token = (request.cookies.get(LOGIN_OTP_COOKIE) or "").partition(":")[2]
    email_ok, _ = issue_otp(role, row, "login", token, async_send=True)
    return RedirectResponse("/verify-otp?" + ("resent=1" if email_ok else "sent=0"), status_code=303)

# ── FORGOT PASSWORD (student / teacher / parent / admin self-service, via emailed code) ──
def forgot_ctx(request, role, step, **kwargs):
    return {"request": request, "role": role, "role_label": RESET_ROLES[role][2],
            "login_url": RESET_ROLES[role][1], "step": step, "valid_minutes": OTP_VALID_MINUTES,
            "simulated": not email_configured(), "email": "", "error": None, "info": None, **kwargs}

def active_account(role, email):
    table = RESET_ROLES[role][0]
    with get_db() as conn:
        row = conn.execute(f"SELECT * FROM {table} WHERE lower(email)=lower(?) AND status='active'",
            (email.strip(),)).fetchone()
    if row and role == "admin" and not (row["admin_access"] or is_master_admin(dict(row))):
        return None   # admins whose console access is switched off can't reset into it
    return dict(row) if row else None

def latest_reset_otp(role, user_id):
    with get_db() as conn:
        row = conn.execute("""SELECT * FROM otp_codes WHERE purpose='reset' AND role=? AND user_id=?
            ORDER BY id DESC LIMIT 1""", (role, user_id)).fetchone()
    return dict(row) if row else None

@app.get("/forgot-password", response_class=HTMLResponse)
def forgot_password_get(request: Request, role: str = "student"):
    if role not in RESET_ROLES: role = "student"
    return templates.TemplateResponse("forgot_password.html", forgot_ctx(request, role, "email"))

@app.post("/forgot-password", response_class=HTMLResponse)
def forgot_password_post(request: Request, role: str = Form("student"), email: str = Form("")):
    """Step 1: email a reset code. The response is identical whether or not the
    email belongs to an account, so this page can't be used to probe for accounts."""
    if role not in RESET_ROLES: role = "student"
    email = email.strip()
    if not email:
        return templates.TemplateResponse("forgot_password.html", forgot_ctx(request, role, "email",
            error="Please enter the email address on your account."))
    row = active_account(role, email)
    if row and not recently_sent(latest_reset_otp(role, row["id"])):
        issue_otp(role, row, "reset", async_send=True)
    return templates.TemplateResponse("forgot_password.html", forgot_ctx(request, role, "code", email=email,
        info=f"If an active {RESET_ROLES[role][2]} account uses {email}, a 6-digit code has been sent to it."))

@app.post("/forgot-password/verify", response_class=HTMLResponse)
def forgot_password_verify(request: Request, role: str = Form("student"), email: str = Form(""),
                           code: str = Form(""), new_password: str = Form(""), confirm_password: str = Form("")):
    """Step 2: check the code and set the new password the user chose."""
    if role not in RESET_ROLES: role = "student"
    email = email.strip()
    def fail(message):
        return templates.TemplateResponse("forgot_password.html", forgot_ctx(request, role, "code",
            email=email, error=message))
    if len(new_password) < 8:
        return fail("Your new password must be at least 8 characters.")
    if new_password != confirm_password:
        return fail("The two passwords don't match.")
    row = active_account(role, email)
    error = check_otp(latest_reset_otp(role, row["id"]) if row else None, code)
    if error:
        return fail(error)
    with get_db() as conn:
        conn.execute(f"UPDATE {RESET_ROLES[role][0]} SET password_hash=?, must_change_password=0 WHERE id=?",
            (hash_password(new_password), row["id"]))
    log_activity(role, row["id"], row["full_name"], "Self-service password reset", f"{row['email']} verified by email code")
    notify_password_changed(role, row, "reset with 'Forgot password' and an emailed code")
    return templates.TemplateResponse("forgot_password.html", forgot_ctx(request, role, "done", email=email))

@app.get("/parent/attendance", response_class=HTMLResponse)
def parent_attendance(request: Request, student_id: int = 0):
    parent = get_parent(request)
    if not parent:
        return RedirectResponse("/parent/login")
    with get_db() as conn:
        children = [dict(r) for r in conn.execute("""SELECT s.id,s.full_name,s.grade FROM students s
            JOIN parent_students p ON p.student_id=s.id WHERE p.parent_id=? ORDER BY s.full_name""", (parent["id"],))]
        selected = next((s for s in children if s["id"] == student_id), children[0] if children else None)
        records = [dict(r) for r in conn.execute("""SELECT a.att_date,a.status,a.notes,c.name AS class_name
            FROM attendance a LEFT JOIN classes c ON c.id=a.class_id WHERE a.student_id=?
            ORDER BY a.att_date DESC,a.id DESC""", (selected["id"],))] if selected else []
    return templates.TemplateResponse("parent_attendance.html", {
        "request": request, "parent": parent, "children": children, "sel": selected, "records": records})


@app.get("/parent/dashboard", response_class=HTMLResponse)
def parent_dashboard(request: Request, student_id: int = 0):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    with get_db() as conn:
        children = [dict(r) for r in conn.execute(
            """SELECT s.* FROM students s JOIN parent_students ps ON s.id=ps.student_id
               WHERE ps.parent_id=? ORDER BY s.full_name""", (pa["id"],)).fetchall()]
        # Only this parent's own linked children can ever be selected; any other
        # student_id falls back to their first child.
        sel = next((c for c in children if c["id"] == student_id), children[0] if children else None)
        notices = recipient_notices(conn, ("all", "parents"), "parent", pa["id"], 5)
        hw = proj = badges = sel_classes = []
        exam_results = []
        att_summary = {"present": 0, "absent": 0, "late": 0, "avg_rating": 0}
        att_recent = []
        bills = {"paid": 0, "pending": 0, "paid_count": 0, "pending_count": 0}
        week = {d: [] for d in WEEK_DAYS}
        if sel:
            sel_classes = [dict(r) for r in conn.execute(
                """SELECT c.name, c.subject,
                          CASE WHEN cs.teacher_id IS NOT NULL THEN
                              (SELECT t.full_name FROM teachers t WHERE t.id=cs.teacher_id)
                          ELSE
                              (SELECT GROUP_CONCAT(t.full_name, ', ') FROM class_teachers ct
                               JOIN teachers t ON t.id=ct.teacher_id WHERE ct.class_id=c.id)
                          END AS teachers
                   FROM classes c
                   JOIN class_students cs ON cs.class_id=c.id
                   WHERE cs.student_id=? AND cs.status='active' ORDER BY c.name""", (sel["id"],)).fetchall()]
            bills = bill_totals(conn, [sel["id"]])
            week = student_week(conn, sel["id"])
            hw = [dict(r) for r in conn.execute("SELECT * FROM homework WHERE student_id=? ORDER BY due_date", (sel["id"],)).fetchall()]
            proj = [dict(r) for r in conn.execute("SELECT * FROM projects WHERE student_id=?", (sel["id"],)).fetchall()]
            badges = [dict(r) for r in conn.execute("SELECT * FROM badges WHERE student_id=?", (sel["id"],)).fetchall()]
            for attempt in conn.execute("""SELECT e.title,e.subject,a.score,a.ended_at,a.violations,a.violation_counts
                    FROM exam_attempts a JOIN exams e ON e.id=a.exam_id
                    WHERE a.student_id=? AND a.status IN ('completed','pending') ORDER BY a.id DESC""", (sel["id"],)):
                exam_results.append(dict(attempt, details=violation_summary(attempt)))
            att_rows = [dict(r) for r in conn.execute(
                """SELECT a.*, c.name as class_name FROM attendance a LEFT JOIN classes c ON c.id=a.class_id
                   WHERE a.student_id=? ORDER BY a.att_date DESC""", (sel["id"],)).fetchall()]
            for r in att_rows:
                if r["status"] in att_summary: att_summary[r["status"]] += 1
            if att_rows:
                att_summary["avg_rating"] = round(sum(r["behavior_rating"] for r in att_rows) / len(att_rows), 1)
            att_recent = att_rows[:10]
    hw_done = sum(1 for h in hw if h["status"] == "submitted")
    proj_done = sum(1 for p in proj if p["status"] == "graded")
    return templates.TemplateResponse("parent_dashboard.html", {
        "request": request, "parent": pa, "children": children, "sel": sel, "page": "dashboard",
        "sel_classes": sel_classes, "bills": bills, "week": week, "days": WEEK_DAYS,
        "today_name": datetime.now().strftime("%a"),
        "hw": hw, "hw_done": hw_done, "hw_total": len(hw),
        "proj": proj, "proj_done": proj_done, "proj_total": len(proj),
        "badges": badges, "notices": notices, "exam_results": exam_results,
        "att_summary": att_summary, "att_recent": att_recent,
        "att_total": sum(att_summary[k] for k in ("present", "absent", "late"))})

def admin_perm_levels(a):
    """{area: 'none'|'view'|'manage'} for the signed-in admin (Master Admins: everything)."""
    if is_master_admin(a):
        return {k: admin_perms.MANAGE if admin_perms.MANAGE in lv else admin_perms.VIEW
                for k, *_, lv in admin_perms.AREAS}
    return admin_perms.parse(a.get("permissions") if a else None)


def admin_ctx(request, a, page, **kwargs):
    perms = admin_perm_levels(a)
    area = admin_perms.area_for_path(request.url.path)
    return {
        "request": request,
        "admin": a,
        "page": page,
        "is_master_admin": is_master_admin(a),
        "perms": perms,
        # The page is open read-only: forms are switched off and a notice is shown.
        "view_only": bool(area and perms.get(area) == admin_perms.VIEW),
        "view_only_area": admin_perms.AREA_LABELS.get(area, ""),
        "perm_areas": admin_perms.AREAS,
        **kwargs,
    }

# ── HELP DESK / SUPPORT TICKETS ─────────────────────────────────
TICKET_CATEGORIES = ["Technical Issue", "Assessment", "Account", "Payment", "Content", "Other"]
TICKET_PRIORITIES = ["Low", "Medium", "High"]
TICKET_STATUSES = ["Open", "In Progress", "Waiting for User", "Resolved", "Closed"]
HELPDESK_UPLOAD_DIR = os.path.join("static", "uploads", "helpdesk")

async def save_helpdesk_attachment(file):
    if not file or not file.filename: return "", ""
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in ALLOWED_UPLOAD_EXT: return "", ""
    safe_name = f"{secrets.token_hex(8)}{ext}"
    storage.save_upload(get_db, os.path.join(HELPDESK_UPLOAD_DIR, safe_name), await file.read())
    return f"/static/uploads/helpdesk/{safe_name}", file.filename

def create_ticket_row(role, user_id, user_name, user_email, subject, category, priority, message, attach_path, attach_name):
    category = clean_choice(category, "Other")            # users may type their own category
    if priority not in TICKET_PRIORITIES: priority = "Low"
    with get_db() as conn:
        cur = conn.execute("""INSERT INTO tickets (user_role,user_id,user_name,user_email,subject,category,priority)
            VALUES (?,?,?,?,?,?,?)""", (role, user_id, user_name, user_email, subject, category, priority))
        tid = cur.lastrowid
        ticket_no = f"TKT-{tid:05d}"
        conn.execute("UPDATE tickets SET ticket_no=? WHERE id=?", (ticket_no, tid))
        conn.execute("""INSERT INTO ticket_messages (ticket_id,sender_role,sender_name,message,attachment_path,attachment_name)
            VALUES (?,?,?,?,?,?)""", (tid, role, user_name, message, attach_path, attach_name))
    log_activity(role, user_id, user_name, "Opened support ticket", f"{ticket_no}: {subject}")
    return tid, ticket_no

def get_user_tickets(role, user_id):
    with get_db() as conn:
        return [dict(r) for r in conn.execute(
            "SELECT * FROM tickets WHERE user_role=? AND user_id=? ORDER BY updated_at DESC", (role, user_id)).fetchall()]

def get_ticket_for_user(ticket_id, role, user_id):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM tickets WHERE id=? AND user_role=? AND user_id=?",
            (ticket_id, role, user_id)).fetchone()
        if not row: return None, []
        msgs = [dict(m) for m in conn.execute(
            "SELECT * FROM ticket_messages WHERE ticket_id=? AND is_internal=0 ORDER BY created_at", (ticket_id,)).fetchall()]
        conn.execute("UPDATE tickets SET user_unread=0 WHERE id=?", (ticket_id,))
    return dict(row), msgs

def add_ticket_message(ticket_id, sender_role, sender_name, message, attach_path, attach_name,
                        mark_unread_for_user=False, is_internal=False):
    with get_db() as conn:
        conn.execute("""INSERT INTO ticket_messages (ticket_id,sender_role,sender_name,message,attachment_path,attachment_name,is_internal)
            VALUES (?,?,?,?,?,?,?)""", (ticket_id, sender_role, sender_name, message, attach_path, attach_name, 1 if is_internal else 0))
        sets = "updated_at=datetime('now')"
        if mark_unread_for_user: sets += ", user_unread=1"
        conn.execute(f"UPDATE tickets SET {sets} WHERE id=?", (ticket_id,))

def reopen_if_needed(ticket_id, current_status):
    if current_status in ("Resolved", "Closed", "Waiting for User"):
        with get_db() as conn:
            conn.execute("UPDATE tickets SET status='Open' WHERE id=?", (ticket_id,))

# --- Student ---
@app.get("/helpdesk", response_class=HTMLResponse)
def helpdesk_list(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    tickets = get_user_tickets("student", s["id"])
    return templates.TemplateResponse("helpdesk.html", ctx(s, request=request, page="helpdesk",
        tickets=tickets, categories=TICKET_CATEGORIES, priorities=TICKET_PRIORITIES))

@app.post("/helpdesk/create")
async def helpdesk_create(request: Request, subject: str = Form(...), category: str = Form("Other"),
                           priority: str = Form("Low"), description: str = Form(""), file: UploadFile = File(None)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    tid, _ = create_ticket_row("student", s["id"], s["full_name"], s["email"], subject, category, priority, description, attach_path, attach_name)
    return RedirectResponse(f"/helpdesk/{tid}", status_code=303)

@app.get("/helpdesk/{ticket_id}", response_class=HTMLResponse)
def helpdesk_detail(request: Request, ticket_id: int):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    ticket, msgs = get_ticket_for_user(ticket_id, "student", s["id"])
    if not ticket: return RedirectResponse("/helpdesk")
    return templates.TemplateResponse("helpdesk_detail.html", ctx(s, request=request, page="helpdesk",
        ticket=ticket, msgs=msgs))

@app.post("/helpdesk/{ticket_id}/reply")
async def helpdesk_reply(request: Request, ticket_id: int, message: str = Form(""), file: UploadFile = File(None)):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    ticket, _ = get_ticket_for_user(ticket_id, "student", s["id"])
    if not ticket: return RedirectResponse("/helpdesk")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    add_ticket_message(ticket_id, "student", s["full_name"], message, attach_path, attach_name)
    reopen_if_needed(ticket_id, ticket["status"])
    return RedirectResponse(f"/helpdesk/{ticket_id}", status_code=303)

# --- Teacher ---
@app.get("/teacher/helpdesk", response_class=HTMLResponse)
def teacher_helpdesk_list(request: Request):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    tickets = get_user_tickets("teacher", t["id"])
    return templates.TemplateResponse("teacher_helpdesk.html", {"request": request, "teacher": t,
        "tickets": tickets, "categories": TICKET_CATEGORIES, "priorities": TICKET_PRIORITIES})

@app.post("/teacher/helpdesk/create")
async def teacher_helpdesk_create(request: Request, subject: str = Form(...), category: str = Form("Other"),
                                   priority: str = Form("Low"), description: str = Form(""), file: UploadFile = File(None)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    tid, _ = create_ticket_row("teacher", t["id"], t["full_name"], t["email"], subject, category, priority, description, attach_path, attach_name)
    return RedirectResponse(f"/teacher/helpdesk/{tid}", status_code=303)

@app.get("/teacher/helpdesk/{ticket_id}", response_class=HTMLResponse)
def teacher_helpdesk_detail(request: Request, ticket_id: int):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    ticket, msgs = get_ticket_for_user(ticket_id, "teacher", t["id"])
    if not ticket: return RedirectResponse("/teacher/helpdesk")
    return templates.TemplateResponse("teacher_helpdesk_detail.html", {"request": request, "teacher": t,
        "ticket": ticket, "msgs": msgs})

@app.post("/teacher/helpdesk/{ticket_id}/reply")
async def teacher_helpdesk_reply(request: Request, ticket_id: int, message: str = Form(""), file: UploadFile = File(None)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    ticket, _ = get_ticket_for_user(ticket_id, "teacher", t["id"])
    if not ticket: return RedirectResponse("/teacher/helpdesk")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    add_ticket_message(ticket_id, "teacher", t["full_name"], message, attach_path, attach_name)
    reopen_if_needed(ticket_id, ticket["status"])
    return RedirectResponse(f"/teacher/helpdesk/{ticket_id}", status_code=303)

# --- Parent ---
def get_parent_children(parent_id):
    with get_db() as conn:
        return [dict(r) for r in conn.execute(
            """SELECT s.* FROM students s JOIN parent_students ps ON s.id=ps.student_id
               WHERE ps.parent_id=? ORDER BY s.full_name""", (parent_id,)).fetchall()]

@app.get("/parent/helpdesk", response_class=HTMLResponse)
def parent_helpdesk_list(request: Request):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    tickets = get_user_tickets("parent", pa["id"])
    return templates.TemplateResponse("parent_helpdesk.html", {"request": request, "parent": pa, "page": "helpdesk",
        "children": get_parent_children(pa["id"]),
        "tickets": tickets, "categories": TICKET_CATEGORIES, "priorities": TICKET_PRIORITIES})

@app.post("/parent/helpdesk/create")
async def parent_helpdesk_create(request: Request, subject: str = Form(...), category: str = Form("Other"),
                                  priority: str = Form("Low"), description: str = Form(""), file: UploadFile = File(None)):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    tid, _ = create_ticket_row("parent", pa["id"], pa["full_name"], pa["email"], subject, category, priority, description, attach_path, attach_name)
    return RedirectResponse(f"/parent/helpdesk/{tid}", status_code=303)

@app.get("/parent/helpdesk/{ticket_id}", response_class=HTMLResponse)
def parent_helpdesk_detail(request: Request, ticket_id: int):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    ticket, msgs = get_ticket_for_user(ticket_id, "parent", pa["id"])
    if not ticket: return RedirectResponse("/parent/helpdesk")
    return templates.TemplateResponse("parent_helpdesk_detail.html", {"request": request, "parent": pa, "page": "helpdesk",
        "children": get_parent_children(pa["id"]),
        "ticket": ticket, "msgs": msgs})

@app.post("/parent/helpdesk/{ticket_id}/reply")
async def parent_helpdesk_reply(request: Request, ticket_id: int, message: str = Form(""), file: UploadFile = File(None)):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    ticket, _ = get_ticket_for_user(ticket_id, "parent", pa["id"])
    if not ticket: return RedirectResponse("/parent/helpdesk")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    add_ticket_message(ticket_id, "parent", pa["full_name"], message, attach_path, attach_name)
    reopen_if_needed(ticket_id, ticket["status"])
    return RedirectResponse(f"/parent/helpdesk/{ticket_id}", status_code=303)

# --- Admin ---
@app.get("/admin/tickets", response_class=HTMLResponse)
def admin_tickets_list(request: Request, status: str = "", role: str = "", category: str = "",
                        priority: str = "", q: str = "", pg: int = 1):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    conds, params = [], []
    if status: conds.append("status=?"); params.append(status)
    if role: conds.append("user_role=?"); params.append(role)
    if category: conds.append("category=?"); params.append(category)
    if priority: conds.append("priority=?"); params.append(priority)
    if q:
        conds.append("(ticket_no LIKE ? OR user_name LIKE ? OR subject LIKE ?)")
        like = f"%{q}%"; params += [like, like, like]
    where = ("WHERE " + " AND ".join(conds)) if conds else ""
    per_page = 15
    pg = max(1, pg)
    with get_db() as conn:
        total = conn.execute(f"SELECT COUNT(*) c FROM tickets {where}", params).fetchone()["c"]
        rows = [dict(r) for r in conn.execute(
            f"SELECT * FROM tickets {where} ORDER BY updated_at DESC LIMIT ? OFFSET ?",
            params + [per_page, (pg - 1) * per_page]).fetchall()]
        used = [r["category"] for r in conn.execute("SELECT DISTINCT category FROM tickets").fetchall() if r["category"]]
    total_pages = max(1, (total + per_page - 1) // per_page)
    categories = TICKET_CATEGORIES + sorted(c for c in set(used) if c not in TICKET_CATEGORIES)
    return templates.TemplateResponse("admin_tickets.html", admin_ctx(request, a, "tickets",
        tickets=rows, statuses=TICKET_STATUSES, categories=categories, priorities=TICKET_PRIORITIES,
        f_status=status, f_role=role, f_category=category, f_priority=priority, q=q,
        pg=pg, total_pages=total_pages, total=total))

@app.get("/admin/tickets/{ticket_id}", response_class=HTMLResponse)
def admin_ticket_detail(request: Request, ticket_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        ticket = conn.execute("SELECT * FROM tickets WHERE id=?", (ticket_id,)).fetchone()
        if not ticket: return RedirectResponse("/admin/tickets")
        msgs = [dict(m) for m in conn.execute(
            "SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY created_at", (ticket_id,)).fetchall()]
        admins = [dict(r) for r in conn.execute("SELECT id,full_name FROM admins ORDER BY full_name").fetchall()]
    return templates.TemplateResponse("admin_ticket_detail.html", admin_ctx(request, a, "tickets",
        ticket=dict(ticket), msgs=msgs, statuses=TICKET_STATUSES, admins=admins))

@app.post("/admin/tickets/{ticket_id}/reply")
async def admin_ticket_reply(request: Request, ticket_id: int, message: str = Form(""),
                              is_internal: str = Form(""), file: UploadFile = File(None)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    attach_path, attach_name = await save_helpdesk_attachment(file)
    internal = bool(is_internal)
    add_ticket_message(ticket_id, "admin", a["full_name"], message, attach_path, attach_name,
        mark_unread_for_user=not internal, is_internal=internal)
    if not internal:
        with get_db() as conn:
            row = conn.execute("SELECT status FROM tickets WHERE id=?", (ticket_id,)).fetchone()
            if row and row["status"] == "Open":
                conn.execute("UPDATE tickets SET status='In Progress' WHERE id=?", (ticket_id,))
    log_activity("admin", a["id"], a["full_name"], "Replied to ticket", f"ticket #{ticket_id}" + (" (internal note)" if internal else ""))
    return RedirectResponse(f"/admin/tickets/{ticket_id}", status_code=303)

@app.post("/admin/tickets/{ticket_id}/status")
def admin_ticket_status(request: Request, ticket_id: int, status: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    if status in TICKET_STATUSES:
        with get_db() as conn:
            conn.execute("UPDATE tickets SET status=?, updated_at=datetime('now'), user_unread=1 WHERE id=?", (status, ticket_id))
        log_activity("admin", a["id"], a["full_name"], "Changed ticket status", f"ticket #{ticket_id} -> {status}")
    return RedirectResponse(f"/admin/tickets/{ticket_id}", status_code=303)

@app.post("/admin/tickets/{ticket_id}/assign")
def admin_ticket_assign(request: Request, ticket_id: int, admin_id: int = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        target = conn.execute("SELECT full_name FROM admins WHERE id=?", (admin_id,)).fetchone()
        conn.execute("UPDATE tickets SET assigned_admin_id=?, assigned_admin_name=?, updated_at=datetime('now') WHERE id=?",
            (admin_id, target["full_name"] if target else "", ticket_id))
    log_activity("admin", a["id"], a["full_name"], "Assigned ticket", f"ticket #{ticket_id} -> {target['full_name'] if target else admin_id}")
    return RedirectResponse(f"/admin/tickets/{ticket_id}", status_code=303)

PASSWORD_WORDS = [
    "Coral", "Falcon", "Maple", "Tiger", "Comet", "Willow", "Nimbus", "Ember",
    "Otter", "Quartz", "Harbor", "Meadow", "Zephyr", "Lantern", "Cobalt", "Sable",
    "Aspen", "Ridge", "Marble", "Breeze", "Cedar", "Delta", "Ember", "Frost",
]
def gen_temp_password():
    """A temp password a human can actually read back and type — two random
    words plus a 2-digit number (e.g. "Coral-Falcon-42") — instead of an
    opaque token like the old secrets.token_urlsafe() output."""
    w1, w2 = secrets.choice(PASSWORD_WORDS), secrets.choice(PASSWORD_WORDS)
    return f"{w1}-{w2}-{secrets.randbelow(90) + 10}"

@app.get("/admin", response_class=HTMLResponse)
def admin_dashboard(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        c_row = conn.execute("""SELECT
            (SELECT COUNT(*) FROM students) AS students,
            (SELECT COUNT(*) FROM teachers) AS teachers,
            (SELECT COUNT(*) FROM classes) AS classes,
            (SELECT COUNT(*) FROM parents) AS parents,
            (SELECT COUNT(*) FROM students WHERE status!='active')
              + (SELECT COUNT(*) FROM teachers WHERE status!='active') AS disabled""").fetchone()
        counts = {
            "students": c_row["students"],
            "teachers": c_row["teachers"],
            "classes": c_row["classes"],
            "parents": c_row["parents"],
            "disabled": c_row["disabled"],
        }
        bills = bill_totals(conn)
        counts["revenue"], counts["pending"] = bills["paid"], bills["pending"]
        recent = [dict(r) for r in conn.execute(
            "SELECT * FROM activity_log ORDER BY id DESC LIMIT 12").fetchall()]
    return templates.TemplateResponse("admin_dashboard.html", admin_ctx(request, a, "dashboard", counts=counts, recent=recent))

# ── ADMIN: ADMIN MANAGEMENT ───────────────────────────────────
def admin_rows(conn):
    """Admins for the Admin Management page: masters first, with their permissions."""
    rows = []
    bio_sel = ", ".join(ADMIN_BIO_FIELDS)
    for r in conn.execute(
        f"""SELECT id, member_id, full_name, email, designation, admin_access, permissions, {bio_sel}
           FROM admins
           ORDER BY CASE WHEN lower(email) IN ({','.join('?' for _ in MASTER_ADMIN_EMAILS)}) THEN 0 ELSE 1 END, full_name""",
        tuple(MASTER_ADMIN_EMAILS),
    ).fetchall():
        d = dict(r)
        d["is_master"] = d["email"].strip().lower() in MASTER_ADMIN_EMAILS
        d["perm"] = admin_perms.parse(d.get("permissions"))
        d["perm_full"], d["perm_view"] = admin_perms.summary(d["perm"])
        rows.append(d)
    return rows


def admin_mgmt_ctx(request, a, **kw):
    base = dict(admins=None, error=None, success=None, form_name="", form_email="",
                form_designation="Administrator", form_perm=None, form_access=True, open_perm=None)
    base.update(kw)
    if base["admins"] is None:
        with get_db() as conn:
            base["admins"] = admin_rows(conn)
    return admin_ctx(request, a, "admins", areas=admin_perms.AREAS, presets=admin_perms.PRESETS, **base)


@app.get("/admin/admins", response_class=HTMLResponse)
def admin_admins(request: Request, saved: str = "", access: str = ""):
    a = get_admin(request)
    if not a:
        return RedirectResponse("/admin/login")
    # Only the Master Admins manage administrator accounts and permissions.
    if not is_master_admin(a):
        return RedirectResponse("/admin")
    with get_db() as conn:
        rows = admin_rows(conn)
    who = next((r["full_name"] for r in rows if str(r["id"]) in (saved, access)), "")
    error = request.query_params.get("error") or None
    success = request.query_params.get("success") or None
    if saved and who:
        success = f"Permissions saved for {who}. They apply from their next click."
    elif access and who:
        on = next(r["admin_access"] for r in rows if str(r["id"]) == access)
        success = f"Admin Console access switched {'ON' if on else 'OFF'} for {who}."
    return templates.TemplateResponse("admin_admins.html", admin_mgmt_ctx(request, a, admins=rows, error=error, success=success))


ADMIN_BIO_FIELDS = (
    "phone", "alternate_phone", "dob", "gender", "blood_group", "nationality",
    "department", "qualification", "employee_code",
    "address", "city", "state", "pincode",
    "emergency_contact_name", "emergency_contact_phone", "bio_notes",
)

TEACHER_BIO_FIELDS = (
    "dob", "gender", "blood_group", "nationality",
    "qualification", "experience_years", "specialization", "department", "employee_code",
    "alternate_phone", "address", "city", "state", "pincode",
    "emergency_contact_name", "emergency_contact_phone", "bio_notes",
)

PARENT_BIO_FIELDS = (
    "relationship", "dob", "gender", "blood_group", "nationality",
    "occupation", "organization", "alternate_phone",
    "address", "city", "state", "pincode",
    "emergency_contact_name", "emergency_contact_phone", "bio_notes",
)

def _extract_bio(form, fields) -> dict:
    return {k: (form.get(k) or "").strip() for k in fields}

@app.post("/admin/admins", response_class=HTMLResponse)
async def admin_admin_create(request: Request):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    designation = (form.get("designation") or "").strip() or "Administrator"
    password = (form.get("password") or "").strip()
    confirm_password = (form.get("confirm_password") or "").strip()
    perms = admin_perms.from_form(form)
    access_now = form.get("access_now") == "1"
    bio = _extract_bio(form, ADMIN_BIO_FIELDS)

    def render_error(message):
        return templates.TemplateResponse("admin_admins.html", admin_mgmt_ctx(
            request, a, error=message, form_name=full_name, form_email=email,
            form_designation=designation, form_perm=perms, form_access=access_now))

    if not full_name or not email:
        return render_error("Please fill in the name and email.")
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        return render_error("Please enter a valid email address.")
    if password and password_problem(password):
        return render_error(password_problem(password))
    if password and confirm_password and password != confirm_password:
        return render_error("Passwords do not match.")
    if email in MASTER_ADMIN_EMAILS:
        return render_error("That email is reserved for a Master Admin.")
    if all(v == admin_perms.NONE for v in perms.values()):
        return render_error("Choose at least one area this admin can see or manage.")
    if not password:
        password = gen_temp_password()

    with get_db() as conn:
        # One email = one account across all portals.
        for table in ("students", "teachers", "admins", "parents"):
            if conn.execute(f"SELECT id FROM {table} WHERE lower(email)=?", (email,)).fetchone():
                return render_error("An account with this email already exists.")
        cols = ["full_name", "email", "password_hash", "designation", "admin_access", "permissions", "must_change_password", *ADMIN_BIO_FIELDS]
        placeholders = ",".join("?" for _ in cols)
        vals = [full_name, email, hash_password(password), designation, 1 if access_now else 0, admin_perms.dump(perms), 1, *[bio[k] for k in ADMIN_BIO_FIELDS]]
        new_admin_id = conn.execute(f"INSERT INTO admins ({','.join(cols)}) VALUES ({placeholders})", vals).lastrowid
        new_member_id = conn.execute("SELECT member_id FROM admins WHERE id=?", (new_admin_id,)).fetchone()["member_id"]

    full, view = admin_perms.summary(perms)
    log_activity("admin", a["id"], a["full_name"], "create_admin",
                 f"{full_name} <{email}> [{designation}] access {'ON' if access_now else 'OFF'}; "
                 f"full: {', '.join(full) or '-'}; view: {', '.join(view) or '-'}")

    email_ok, email_error = send_new_account_email("admin", new_admin_id, password, request)
    note = ("They can sign in now." if access_now
            else "Admin Console access is OFF until you switch it on in the list.")
    return templates.TemplateResponse("admin_admins.html", admin_mgmt_ctx(
        request, a,
        success=f"Sub-admin account created for {full_name} (user ID {new_member_id}). {note} "
                "They will be asked to choose a new password at first sign-in.",
        **credentials_ctx(request, "admin", new_admin_id, password, "created", email_ok, email_error)))

@app.post("/admin/admins/{admin_id}/edit")
async def admin_admin_edit(request: Request, admin_id: int):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    designation = (form.get("designation") or "").strip() or "Administrator"
    bio = _extract_bio(form, ADMIN_BIO_FIELDS)
    if not full_name:
        return RedirectResponse(f"/admin/admins?error={quote('Full name is required.')}", status_code=303)
    with get_db() as conn:
        target = conn.execute("SELECT id, email, is_master FROM admins WHERE id=?", (admin_id,)).fetchone()
        if not target:
            return RedirectResponse("/admin/admins", status_code=303)
        if target["is_master"]:
            return RedirectResponse(f"/admin/admins?error={quote('Master Admin accounts cannot be edited here.')}", status_code=303)
        set_clause = "full_name=?, designation=?, " + ", ".join(f"{k}=?" for k in ADMIN_BIO_FIELDS)
        vals = [full_name, designation, *[bio[k] for k in ADMIN_BIO_FIELDS], admin_id]
        conn.execute(f"UPDATE admins SET {set_clause} WHERE id=?", vals)
    log_activity("admin", a["id"], a["full_name"], "edit_admin", f"{full_name} <{target['email']}>")
    return RedirectResponse(f"/admin/admins?success={quote('Sub-admin bio data saved.')}", status_code=303)


@app.post("/admin/admins/{admin_id}/permissions")
async def admin_admin_permissions(request: Request, admin_id: int):
    """Master Admins change what a sub-admin can see and do."""
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")
    form = await request.form()
    perms = admin_perms.from_form(form)
    with get_db() as conn:
        target = conn.execute("SELECT id, full_name, email FROM admins WHERE id=?", (admin_id,)).fetchone()
        if not target or target["email"].strip().lower() in MASTER_ADMIN_EMAILS:
            return RedirectResponse("/admin/admins", status_code=303)
        conn.execute("UPDATE admins SET permissions=? WHERE id=?", (admin_perms.dump(perms), admin_id))
    full, view = admin_perms.summary(perms)
    log_activity("admin", a["id"], a["full_name"], "admin_permissions_change",
                 f"{target['full_name']} <{target['email']}>: full: {', '.join(full) or '-'}; view: {', '.join(view) or '-'}")
    return RedirectResponse(f"/admin/admins?saved={admin_id}#admin-{admin_id}", status_code=303)


@app.post("/admin/admins/{admin_id}/access")
def admin_admin_access(
    request: Request,
    admin_id: int,
    action: str = Form(...),
):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")

    action = action.strip().lower()
    if action not in {"grant", "revoke"}:
        return RedirectResponse("/admin/admins", status_code=303)

    with get_db() as conn:
        target = conn.execute(
            "SELECT id, full_name, email, designation, admin_access FROM admins WHERE id=?",
            (admin_id,),
        ).fetchone()

        if not target:
            return RedirectResponse("/admin/admins", status_code=303)

        target_email = target["email"].strip().lower()

        # Manoj is the permanent Master Admin.
        if target_email in MASTER_ADMIN_EMAILS:
            return RedirectResponse("/admin/admins", status_code=303)

        new_access = 1 if action == "grant" else 0
        conn.execute(
            "UPDATE admins SET admin_access=? WHERE id=?",
            (new_access, admin_id),
        )

    verb = "Granted Admin Portal access" if new_access else "Revoked Admin Portal access"
    log_activity(
        "admin",
        a["id"],
        a["full_name"],
        "admin_access_change",
        f"{verb}: {target['full_name']} <{target['email']}>",
    )

    return RedirectResponse(f"/admin/admins?access={admin_id}#admin-{admin_id}", status_code=303)


@app.post("/admin/admins/{admin_id}/delete")
def admin_admin_delete(request: Request, admin_id: int):
    """Permanently delete a non-Master Admin account.

    Master Admin accounts are protected and can never be deleted from the UI.
    Any support tickets assigned to the deleted admin are unassigned first so
    ticket records do not retain a stale administrator reference.
    """
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")

    with get_db() as conn:
        target = conn.execute(
            "SELECT id, full_name, email, designation FROM admins WHERE id=?",
            (admin_id,),
        ).fetchone()

        if not target:
            return RedirectResponse("/admin/admins", status_code=303)

        target_email = target["email"].strip().lower()

        # Master Admins are permanent and cannot be deleted.
        if target_email in MASTER_ADMIN_EMAILS:
            return RedirectResponse("/admin/admins", status_code=303)

        # Remove stale ticket assignment references before deleting the admin.
        # The tickets table exists in the current TarvyX schema.
        conn.execute(
            "UPDATE tickets SET assigned_admin_id=NULL, assigned_admin_name='' "
            "WHERE assigned_admin_id=?",
            (admin_id,),
        )

        # PERMANENT DELETE: remove the administrator account itself.
        conn.execute("DELETE FROM kyro_memory WHERE portal='admin' AND owner_id=?", (admin_id,))
        conn.execute(
            "DELETE FROM admins WHERE id=?",
            (admin_id,),
        )

    log_activity(
        "admin",
        a["id"],
        a["full_name"],
        "delete_admin",
        f"Permanently deleted: {target['full_name']} <{target['email']}> "
        f"[{target['designation'] or 'Administrator'}]",
    )
    return RedirectResponse("/admin/admins", status_code=303)


# ── ADMIN: MY PROFILE ──────────────────────────────────────────
@app.get("/admin/profile", response_class=HTMLResponse)
def admin_profile_get(request: Request):
    """The signed-in admin's own account: who they are, what they can access, recent activity."""
    a = get_admin(request)
    if not a:
        return RedirectResponse("/admin/login")
    with get_db() as conn:
        recent = [dict(r) for r in conn.execute(
            "SELECT action, detail, created_at FROM activity_log WHERE actor_role='admin' AND actor_id=? "
            "ORDER BY id DESC LIMIT 6", (a["id"],)).fetchall()]
    return templates.TemplateResponse(
        "admin_profile.html",
        admin_ctx(request, a, "profile", recent=recent),
    )


# ── ADMIN: PASSWORD MANAGEMENT ─────────────────────────────────
@app.get("/admin/change-password", response_class=HTMLResponse)
def admin_change_password_get(request: Request):
    a = get_admin(request)
    if not a:
        return RedirectResponse("/admin/login")
    return templates.TemplateResponse(
        "admin_change_password.html",
        admin_ctx(request, a, "change_password", error=None, success=None),
    )


@app.post("/admin/change-password", response_class=HTMLResponse)
def admin_change_password_post(
    request: Request,
    current_password: str = Form(""),
    new_password: str = Form(""),
    confirm_password: str = Form(""),
):
    a = get_admin(request)
    if not a:
        return RedirectResponse("/admin/login")

    def render(error=None, success=None):
        return templates.TemplateResponse(
            "admin_change_password.html",
            admin_ctx(request, a, "change_password", error=error, success=success),
        )

    if not current_password or not new_password or not confirm_password:
        return render(error="Please fill in all password fields.")

    if not verify_password(current_password, a["password_hash"]):
        return render(error="Current password is incorrect.")

    if len(new_password) < 8:
        return render(error="New password must be at least 8 characters.")

    if new_password != confirm_password:
        return render(error="New passwords do not match.")

    if verify_password(new_password, a["password_hash"]):
        return render(error="New password must be different from your current password.")

    with get_db() as conn:
        conn.execute(
            "UPDATE admins SET password_hash=? WHERE id=?",
            (hash_password(new_password), a["id"]),
        )

    log_activity(
        "admin", a["id"], a["full_name"], "change_own_password",
        "Administrator changed their own password",
    )
    notify_password_changed("admin", a, "changed from Admin Console > Change Password")
    # Other devices are signed out by the password change; keep this one signed in.
    resp = render(success="Your password has been changed successfully.")
    set_session(resp, "admin", a["id"])
    return resp


@app.post("/admin/admins/{admin_id}/password", response_class=HTMLResponse)
def admin_admin_password_reset(
    request: Request,
    admin_id: int,
    new_password: str = Form(""),
):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")

    with get_db() as conn:
        target = conn.execute(
            "SELECT id, full_name, email, designation FROM admins WHERE id=?",
            (admin_id,),
        ).fetchone()

        if not target:
            return RedirectResponse("/admin/admins", status_code=303)

        target_email = target["email"].strip().lower()
        # Master Admin passwords are changed through their own profile only.
        if target_email in MASTER_ADMIN_EMAILS:
            return RedirectResponse("/admin/admins", status_code=303)

    new_pw, email_ok, email_error = apply_password_change(
        "admin", admin_id, "admins", target["full_name"], target["email"], new_password)

    log_activity(
        "admin", a["id"], a["full_name"], "reset_admin_password",
        f"Changed password for {target['full_name']} <{target['email']}> ",
    )
    return templates.TemplateResponse(
        "admin_admins.html",
        admin_mgmt_ctx(request, a, **credentials_ctx(request, "admin", admin_id, new_pw, "reset", email_ok, email_error)),
    )


# ── ADMIN: TEACHERS ──────────────────────────────────────────
def _payslips_by_teacher(conn):
    by_teacher = defaultdict(list)
    for r in conn.execute("SELECT * FROM teacher_payslips ORDER BY uploaded_on DESC").fetchall():
        by_teacher[r["teacher_id"]].append(dict(r))
    return by_teacher

def admin_teacher_rows(conn):
    """Teachers for Admin → Teachers, with their login/security details and classes."""
    rows = [dict(r) for r in conn.execute("SELECT * FROM teachers ORDER BY full_name").fetchall()]
    for t in rows:
        t["classes"] = teacher_attendance_classes(conn, t["id"])
        t["n_students"] = len(teacher_students(conn, t["id"]))
        t["weekly_slots"] = len(teacher_timetable(conn, t["id"]))
    return rows

def admin_teachers_page(request, a, **extra):
    with get_db() as conn:
        teachers = admin_teacher_rows(conn)
        payslips_by_teacher = _payslips_by_teacher(conn)
    ctx = dict(teachers=teachers, payslips_by_teacher=payslips_by_teacher, temp_password=None, temp_password_for=None,
               error=request.query_params.get("error"), success=request.query_params.get("success"),
               email_simulated=not email_configured())
    ctx.update(extra)
    return templates.TemplateResponse("admin_teachers.html", admin_ctx(request, a, "teachers", **ctx))

@app.get("/admin/teachers", response_class=HTMLResponse)
def admin_teachers(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    return admin_teachers_page(request, a)

@app.post("/admin/teachers")
async def admin_teacher_create(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    password = (form.get("password") or "").strip()
    subject = (form.get("subject") or "General").strip()[:60]
    phone = (form.get("phone") or "").strip()[:30]
    bio = _extract_bio(form, TEACHER_BIO_FIELDS)
    if not full_name or "@" not in email:
        return admin_teachers_page(request, a, error="A name and a valid email are required.")
    if password and password_problem(password):
        return admin_teachers_page(request, a, error=password_problem(password))
    password = password or gen_temp_password()
    with get_db() as conn:
        if email_in_use(conn, email):
            return admin_teachers_page(request, a,
                error="An account with that email already exists (as a student, teacher, parent or admin).")
        cols = ["full_name", "email", "password_hash", "subject", "phone", "must_change_password", *TEACHER_BIO_FIELDS]
        placeholders = ",".join("?" for _ in cols) + ",date('now')"
        vals = [full_name, email, hash_password(password), subject, phone, 1, *[bio[k] for k in TEACHER_BIO_FIELDS]]
        tid = conn.execute(f"INSERT INTO teachers ({','.join(cols)},joined_on) VALUES ({placeholders})", vals).lastrowid
    email_ok, email_error = send_new_account_email("teacher", tid, password, request)
    log_activity("admin", a["id"], a["full_name"], "create_teacher", f"{full_name} <{email}>")
    return admin_teachers_page(request, a, error=None, success=None,
                               **credentials_ctx(request, "teacher", tid, password, "created", email_ok, email_error))

@app.post("/admin/teachers/{teacher_id}/edit")
async def admin_teacher_edit(request: Request, teacher_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    subject = (form.get("subject") or "General").strip()[:60]
    phone = (form.get("phone") or "").strip()[:30]
    bio = _extract_bio(form, TEACHER_BIO_FIELDS)
    if not full_name:
        return RedirectResponse(f"/admin/teachers?error={quote('Full name is required.')}", status_code=303)
    with get_db() as conn:
        set_clause = "full_name=?, subject=?, phone=?, " + ", ".join(f"{k}=?" for k in TEACHER_BIO_FIELDS)
        vals = [full_name, subject, phone, *[bio[k] for k in TEACHER_BIO_FIELDS], teacher_id]
        conn.execute(f"UPDATE teachers SET {set_clause} WHERE id=?", vals)
    log_activity("admin", a["id"], a["full_name"], "edit_teacher", f"{full_name}")
    return RedirectResponse(f"/admin/teachers?success={quote('Teacher bio data saved.')}", status_code=303)

@app.post("/admin/teachers/{teacher_id}/status")
def admin_teacher_status(request: Request, teacher_id: int, status: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    status = "active" if status == "active" else "disabled"
    with get_db() as conn:
        conn.execute("UPDATE teachers SET status=? WHERE id=?", (status, teacher_id))
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (teacher_id,)).fetchone()
    log_activity("admin", a["id"], a["full_name"], "teacher_status", f"{t['full_name'] if t else teacher_id} -> {status}")
    return RedirectResponse("/admin/teachers", status_code=303)

@app.post("/admin/teachers/{teacher_id}/password", response_class=HTMLResponse)
def admin_teacher_reset_password(request: Request, teacher_id: int, new_password: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        target = conn.execute("SELECT full_name, email FROM teachers WHERE id=?", (teacher_id,)).fetchone()
    if not target:
        return RedirectResponse("/admin/teachers", status_code=303)
    new_pw, email_ok, email_error = apply_password_change(
        "teacher", teacher_id, "teachers", target["full_name"], target["email"], new_password)
    log_activity("admin", a["id"], a["full_name"], "reset_teacher_password", f"{target['full_name']} <{target['email']}>")
    return admin_teachers_page(request, a, **credentials_ctx(request, "teacher", teacher_id, new_pw, "reset", email_ok, email_error))

@app.post("/admin/teachers/{teacher_id}/email")
def admin_teacher_email(request: Request, teacher_id: int, email: str = Form("")):
    """Teacher Email Management: change a teacher's assigned login email. Two-step
    verification stays on — their next sign-in sends the code to the new address —
    and both the old and new addresses are told about the change."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    email = email.strip().lower()
    if "@" not in email or "." not in email.rsplit("@", 1)[-1]:
        return RedirectResponse(f"/admin/teachers?error={quote('Enter a valid email address.')}", status_code=303)
    with get_db() as conn:
        t = conn.execute("SELECT * FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        if not t:
            return RedirectResponse("/admin/teachers", status_code=303)
        if email_in_use(conn, email, exclude=("teachers", teacher_id)):
            return RedirectResponse(f"/admin/teachers?error={quote('Another account already uses that email.')}", status_code=303)
        conn.execute("UPDATE teachers SET email=? WHERE id=?", (email, teacher_id))
        # Any pending codes were for the old address — void them.
        conn.execute("UPDATE otp_codes SET used=1 WHERE role='teacher' AND user_id=? AND used=0", (teacher_id,))
    for to in {t["email"], email}:
        send_email_notice(to, "Your TarvyX Edutech login email was changed",
            f"Hi {t['full_name']},\n\nAn administrator changed your Teacher Portal login email from {t['email']} to {email}.\n"
            "Sign-in codes will now be sent to the new address.\n\n— TarvyX Edutech")
    log_activity("admin", a["id"], a["full_name"], "teacher_email", f"{t['full_name']}: {t['email']} -> {email}")
    return RedirectResponse(f"/admin/teachers?success={quote(t['full_name'] + ' now signs in with ' + email + '.')}", status_code=303)

@app.post("/admin/teachers/{teacher_id}/delete")
def admin_teacher_delete(request: Request, teacher_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        conn.execute("DELETE FROM class_teachers WHERE teacher_id=?", (teacher_id,))
        conn.execute("DELETE FROM kyro_memory WHERE portal='teacher' AND owner_id=?", (teacher_id,))
        conn.execute("DELETE FROM teachers WHERE id=?", (teacher_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_teacher", t["full_name"] if t else str(teacher_id))
    return RedirectResponse("/admin/teachers", status_code=303)

PAYSLIP_UPLOAD_DIR = os.path.join("static", "uploads", "payslips")

@app.post("/admin/teachers/{teacher_id}/payslip")
async def admin_teacher_payslip_upload(request: Request, teacher_id: int, title: str = Form(...),
                                        file: UploadFile = File(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext != ".pdf":
        return RedirectResponse("/admin/teachers", status_code=303)
    fname = f"{secrets.token_hex(8)}{ext}"
    fpath = os.path.join(PAYSLIP_UPLOAD_DIR, fname)
    storage.save_upload(get_db, fpath, await file.read())
    rel_path = fpath.replace("\\", "/")
    with get_db() as conn:
        conn.execute("INSERT INTO teacher_payslips (teacher_id,title,file_path,uploaded_by) VALUES (?,?,?,?)",
            (teacher_id, title.strip(), rel_path, a["full_name"]))
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (teacher_id,)).fetchone()
        notify_user(conn, "teacher", teacher_id, f"New payslip: {title.strip()}",
            "Your admin has uploaded a new payslip — view it from your Analytics tab.")
    log_activity("admin", a["id"], a["full_name"], "upload_payslip", f"{title.strip()} -> {t['full_name'] if t else teacher_id}")
    return RedirectResponse("/admin/teachers", status_code=303)

@app.post("/admin/teachers/{teacher_id}/payslip/{payslip_id}/delete")
def admin_teacher_payslip_delete(request: Request, teacher_id: int, payslip_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        p = conn.execute("SELECT * FROM teacher_payslips WHERE id=? AND teacher_id=?", (payslip_id, teacher_id)).fetchone()
        if p:
            storage.delete_upload(get_db, p["file_path"])
            conn.execute("DELETE FROM teacher_payslips WHERE id=?", (payslip_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_payslip", str(payslip_id))
    return RedirectResponse("/admin/teachers", status_code=303)

# ── ADMIN: STUDENTS ──────────────────────────────────────────
def admin_students_page(request, a, status="", q="", **extra):
    """The Students list, with each student's classes, teachers and parents shown
    inline so the record is visible without opening every row."""
    with get_db() as conn:
        sql, params = """SELECT students.*, (SELECT m.mood FROM moods m WHERE m.student_id=students.id
            AND m.logged_on=? ORDER BY m.id DESC LIMIT 1) AS mood_today FROM students WHERE 1=1""", [date.today().isoformat()]
        if status in ("active", "disabled"):
            sql += " AND status=?"; params.append(status)
        if q.strip():
            sql += " AND (full_name LIKE ? OR email LIKE ? OR grade LIKE ?)"; params += [f"%{q.strip()}%"] * 3
        students = [dict(r) for r in conn.execute(sql + " ORDER BY full_name", params).fetchall()]
        classes_by_student, teachers_by_student, parents_by_student = defaultdict(list), defaultdict(set), defaultdict(list)
        for r in conn.execute("""SELECT cs.student_id, c.name FROM class_students cs
                JOIN classes c ON c.id=cs.class_id ORDER BY c.name""").fetchall():
            classes_by_student[r["student_id"]].append(r["name"])
        # Each enrolment's own teacher; enrolments without one fall back to the class's teachers.
        for r in conn.execute("""SELECT cs.student_id, t.full_name FROM class_students cs
                JOIN teachers t ON t.id=cs.teacher_id
                UNION SELECT cs.student_id, t.full_name FROM class_students cs
                JOIN class_teachers ct ON ct.class_id=cs.class_id JOIN teachers t ON t.id=ct.teacher_id
                WHERE cs.teacher_id IS NULL""").fetchall():
            teachers_by_student[r["student_id"]].add(r["full_name"])
        for r in conn.execute("""SELECT ps.student_id, p.full_name FROM parent_students ps
                JOIN parents p ON p.id=ps.parent_id ORDER BY p.full_name""").fetchall():
            parents_by_student[r["student_id"]].append(r["full_name"])
        for s in students:
            s["class_names"] = classes_by_student.get(s["id"], [])
            s["teacher_names"] = sorted(teachers_by_student.get(s["id"], []))
            s["parent_names"] = parents_by_student.get(s["id"], [])
        total = conn.execute("SELECT COUNT(*) c FROM students").fetchone()["c"]
        classes = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY name").fetchall()]
        teachers = [dict(r) for r in conn.execute("SELECT * FROM teachers ORDER BY full_name").fetchall()]
    ctx_args = dict(students=students, total_students=total, f_status=status, q=q,
        classes=classes, teachers=teachers, days=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],
        avatar_ids=AVATAR_IDS, temp_password=None, temp_password_for=None)
    ctx_args.update(extra)
    return templates.TemplateResponse("admin_students.html", admin_ctx(request, a, "students", **ctx_args))

@app.get("/admin/students", response_class=HTMLResponse)
def admin_students(request: Request, status: str = "", q: str = ""):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    return admin_students_page(request, a, status, q)

def enrol_and_schedule(conn, student_id, student_name, class_value, teacher_id, day_times, meeting_link="",
                       start_date="", status="active"):
    """Create one course enrolment for a student: course (picked or typed), its own
    teacher, start date, status and — if days are given — its own timetable slots,
    which belong to this enrolment only. Returns (class_id, error)."""
    cid = resolve_class_id(conn, class_value)
    if not cid:
        return None, None
    if conn.execute("SELECT 1 FROM class_students WHERE class_id=? AND student_id=?", (cid, student_id)).fetchone():
        name = conn.execute("SELECT name FROM classes WHERE id=?", (cid,)).fetchone()["name"]
        return cid, f"Already enrolled in {name} — edit that enrolment instead."
    status = status if status in ENROL_STATUSES else "active"
    conn.execute("""INSERT INTO class_students (class_id,student_id,teacher_id,start_date,status,enrolled_on)
        VALUES (?,?,?,?,?,date('now'))""", (cid, student_id, teacher_id, start_date or "", status))
    if teacher_id:
        conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (cid, teacher_id))
    c = conn.execute("SELECT name, subject FROM classes WHERE id=?", (cid,)).fetchone()
    c_subject = (c["subject"] or c["name"]) if c else ""
    t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (teacher_id,)).fetchone() if teacher_id else None
    slot_ids = []
    if day_times:
        # Picking exactly the course's existing group timings just joins that group;
        # any other timing gives this enrolment its own one-to-one slots.
        group = {(r["day"], r["start_time"], r["end_time"]): r["id"] for r in slot_rows(
            conn, "t.class_id=? AND t.student_id IS NULL", (cid,))}
        if all(dt in group for dt in day_times):
            slot_ids = [group[dt] for dt in day_times]
        else:
            slot_ids, conflict = schedule_class_days(conn, cid, teacher_id, day_times, c_subject, "", False,
                "#7B5EA7", meeting_link, student_id=student_id)
            if conflict:
                return cid, conflict
    when = describe_days(day_times) if day_times else "schedule to be announced"
    link_note = f" · {meeting_link.strip()}" if (meeting_link or "").strip() else ""
    notify_user(conn, "student", student_id, f"You've joined {c['name']}",
        f"With {t['full_name'] if t else 'a teacher (TBD)'} · {when}{link_note}", slot_ids[0] if slot_ids else None)
    if teacher_id:
        notify_user(conn, "teacher", teacher_id, f"New student: {student_name}",
            f"Joined your {c['name']} · {when}{link_note}", slot_ids[0] if slot_ids else None)
    return cid, None

def set_class_roster(conn, class_id, wanted, teacher_id=None):
    """Make `wanted` the class's enrolled students without wiping the details
    (teacher, start date, status) of enrolments that stay. New enrolments get
    `teacher_id` if given."""
    current = {r["student_id"] for r in conn.execute(
        "SELECT student_id FROM class_students WHERE class_id=?", (class_id,)).fetchall()}
    for sid in current - wanted:
        conn.execute("DELETE FROM timetable WHERE class_id=? AND student_id=?", (class_id, sid))
        conn.execute("DELETE FROM class_students WHERE class_id=? AND student_id=?", (class_id, sid))
    for sid in wanted - current:
        conn.execute("""INSERT OR IGNORE INTO class_students (class_id,student_id,teacher_id,status,enrolled_on)
            VALUES (?,?,?,'active',date('now'))""", (class_id, sid, teacher_id))
    if teacher_id:
        conn.execute("UPDATE class_students SET teacher_id=? WHERE class_id=? AND teacher_id IS NULL",
            (teacher_id, class_id))

def student_enrolments(conn, student_id):
    """Every course enrolment of one student with its teacher, start date, status
    and schedule (its own one-to-one slots, else the class's shared slots).
    Uses bulk queries instead of per-enrolment round trips."""
    rows = [dict(r) for r in conn.execute(
        """SELECT e.*, c.name AS class_name, c.subject, t.full_name AS teacher_name
           FROM class_students e JOIN classes c ON c.id=e.class_id LEFT JOIN teachers t ON t.id=e.teacher_id
           WHERE e.student_id=? ORDER BY CASE e.status WHEN 'active' THEN 0 ELSE 1 END, c.name""",
        (student_id,)).fetchall()]
    if not rows:
        return rows
    cids = [e["class_id"] for e in rows]
    ph = _placeholders(cids)
    own_by_class = defaultdict(list)
    shared_by_class = defaultdict(list)
    for r in conn.execute(
        f"""SELECT t.id, t.class_id, t.student_id, t.day, p.start_time, p.end_time, t.meeting_link
            FROM timetable t JOIN periods p ON p.id=t.period_id
            WHERE t.class_id IN ({ph}) AND (t.student_id=? OR t.student_id IS NULL)""",
        [*cids, student_id]).fetchall():
        d = dict(r)
        if d["student_id"] == student_id:
            own_by_class[d["class_id"]].append(d)
        elif d["student_id"] is None:
            shared_by_class[d["class_id"]].append(d)
    teachers_by_class = defaultdict(list)
    for r in conn.execute(
        f"""SELECT ct.class_id, t.full_name FROM teachers t
            JOIN class_teachers ct ON ct.teacher_id=t.id
            WHERE ct.class_id IN ({ph}) ORDER BY t.full_name""",
        cids).fetchall():
        teachers_by_class[r["class_id"]].append(r["full_name"])
    for e in rows:
        cid = e["class_id"]
        own = own_by_class.get(cid) or []
        e["own_schedule"] = bool(own)
        slots = own if own else list(shared_by_class.get(cid) or [])
        slots.sort(key=lambda s: (WEEK_DAYS.index(s["day"]) if s["day"] in WEEK_DAYS else 9, s["start_time"] or ""))
        e["slots"] = slots
        e["meeting_link"] = next((s["meeting_link"] for s in slots if s["meeting_link"]), "")
        e["class_teachers"] = teachers_by_class.get(cid, [])
    return rows

STUDENT_BIO_FIELDS = (
    "gender", "blood_group", "nationality", "phone", "alternate_phone", "previous_school",
    "address", "city", "state", "pincode",
    "father_name", "mother_name", "guardian_phone", "guardian_email",
    "emergency_contact_name", "emergency_contact_phone",
    "medical_notes", "bio_notes",
)

def _extract_student_bio(form) -> dict:
    return {k: (form.get(k) or "").strip() for k in STUDENT_BIO_FIELDS}

@app.post("/admin/students")
async def admin_student_create(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    password = (form.get("password") or "").strip()
    avatar_emoji = form.get("avatar_emoji") or "fox"
    if avatar_emoji not in AVATAR_IDS: avatar_emoji = "fox"
    teacher_id = (form.get("teacher_id") or "").strip()
    tid = int(teacher_id) if teacher_id.isdigit() else None
    bio = _extract_student_bio(form)
    if not full_name or "@" not in email:
        return admin_students_page(request, a, error="A name and a valid email are required.")
    if password and password_problem(password):
        return admin_students_page(request, a, error=password_problem(password))
    password = password or gen_temp_password()
    day_times, error = parse_day_times(form)
    if error:
        return admin_students_page(request, a, error=error)
    with get_db() as conn:
        if email_in_use(conn, email):
            return admin_students_page(request, a,
                error="An account with that email already exists (as a student, teacher, parent or admin).")
        cols = ["full_name", "email", "password_hash", "avatar_emoji", "dob", "grade", "must_change_password", *STUDENT_BIO_FIELDS]
        placeholders = ",".join("?" for _ in cols)
        vals = [full_name, email, hash_password(password), avatar_emoji, (form.get("dob") or "").strip(), (form.get("grade") or "").strip(), 1, *[bio[k] for k in STUDENT_BIO_FIELDS]]
        student_id = conn.execute(f"INSERT INTO students ({','.join(cols)}) VALUES ({placeholders})", vals).lastrowid
        _, conflict = enrol_and_schedule(conn, student_id, full_name, form.get("class_id"), tid, day_times,
            form.get("meeting_link") or "", form.get("start_date") or "")
        if conflict:
            conn.rollback()      # nothing is saved — not even the student — so the admin can fix and resubmit
            return admin_students_page(request, a, error=f"Student not created: {conflict}")
    email_ok, email_error = send_new_account_email("student", student_id, password, request)
    log_activity("admin", a["id"], a["full_name"], "create_student", f"{full_name} <{email}>")
    return admin_students_page(request, a, **credentials_ctx(request, "student", student_id, password, "created", email_ok, email_error))

def _form_teacher(form):
    v = (form.get("teacher_id") or "").strip()
    return int(v) if v.isdigit() else None

@app.post("/admin/students/{student_id}/schedule")
@app.post("/admin/students/{student_id}/enrolments")
async def admin_student_add_enrolment(request: Request, student_id: int):
    """Add a new course enrolment (own teacher, timings, start date, status)."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    day_times, error = parse_day_times(form)
    back = f"/admin/students/{student_id}"
    if error:
        return RedirectResponse(f"{back}?error={quote(error)}#enrolments", status_code=303)
    with get_db() as conn:
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
        if not s:
            return RedirectResponse("/admin/students", status_code=303)
        cid, conflict = enrol_and_schedule(conn, student_id, s["full_name"], form.get("class_id"), _form_teacher(form),
            day_times, form.get("meeting_link") or "", form.get("start_date") or "", form.get("status") or "active")
        if conflict:
            conn.rollback()
            return RedirectResponse(f"{back}?error={quote(conflict)}#enrolments", status_code=303)
        if not cid:
            return RedirectResponse(f"{back}?error={quote('Please choose or type a course.')}#enrolments", status_code=303)
        cname = conn.execute("SELECT name FROM classes WHERE id=?", (cid,)).fetchone()["name"]
    msg = f"Enrolled in {cname}" + (f" on {describe_days(day_times)}." if day_times else ".")
    log_activity("admin", a["id"], a["full_name"], "add_enrolment", f"{s['full_name']}: {msg}")
    return RedirectResponse(f"{back}?success={quote(msg)}#enrolments", status_code=303)

@app.post("/admin/students/{student_id}/enrolments/{class_id}/edit")
async def admin_student_edit_enrolment(request: Request, student_id: int, class_id: int):
    """Change ONE enrolment's teacher, start date, status, meeting link and — when
    'Change timings' is ticked — its own days/times. Other enrolments are untouched."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    back = f"/admin/students/{student_id}"
    tid = _form_teacher(form)
    status = form.get("status") if form.get("status") in ENROL_STATUSES else "active"
    start_date = (form.get("start_date") or "").strip()
    link = (form.get("meeting_link") or "").strip()
    change_times = bool(form.get("change_times"))
    day_times, error = parse_day_times(form) if change_times else ([], None)
    if error:
        return RedirectResponse(f"{back}?error={quote(error)}#enrolments", status_code=303)
    with get_db() as conn:
        e = conn.execute("SELECT * FROM class_students WHERE class_id=? AND student_id=?", (class_id, student_id)).fetchone()
        if not e:
            return RedirectResponse(f"{back}?error={quote('That enrolment no longer exists.')}#enrolments", status_code=303)
        crow = conn.execute("SELECT name, subject FROM classes WHERE id=?", (class_id,)).fetchone()
        cname = crow["name"]
        c_subject = crow["subject"] or cname
        conn.execute("UPDATE class_students SET teacher_id=?, start_date=?, status=? WHERE class_id=? AND student_id=?",
            (tid, start_date, status, class_id, student_id))
        if tid:
            conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (class_id, tid))
        old_tid = e["teacher_id"]
        if old_tid and old_tid != tid and not conn.execute(
                """SELECT 1 FROM class_students WHERE class_id=? AND teacher_id=? AND student_id!=?
                   UNION SELECT 1 FROM timetable WHERE class_id=? AND teacher_id=? AND (student_id IS NULL OR student_id!=?)""",
                (class_id, old_tid, student_id, class_id, old_tid, student_id)).fetchone():
            # The previous teacher no longer teaches anyone in this course.
            conn.execute("DELETE FROM class_teachers WHERE class_id=? AND teacher_id=?", (class_id, old_tid))
        own = {r["day"]: r["id"] for r in conn.execute(
            "SELECT id, day FROM timetable WHERE class_id=? AND student_id=?", (class_id, student_id)).fetchall()}
        # Teacher / link changes follow onto this enrolment's own slots.
        conn.execute("""UPDATE timetable SET teacher_id=?, meeting_link=CASE WHEN ?!='' THEN ? ELSE meeting_link END,
            is_online=CASE WHEN ?!='' THEN 1 ELSE is_online END WHERE class_id=? AND student_id=?""",
            (tid, link, link, link, class_id, student_id))
        if change_times:
            picked = {d for d, _, _ in day_times}
            for d, start, end in day_times:
                conflict = slot_conflict(conn, d, start, end, class_id, tid, student_id, exclude_ids=tuple(own.values()))
                if conflict:
                    conn.rollback()
                    return RedirectResponse(f"{back}?error={quote(conflict)}#enrolments", status_code=303)
            for d, start, end in day_times:
                period_id = find_or_create_period(conn, start, end)
                if d in own:      # keep the same slot (and its attendance history), new time
                    conn.execute("UPDATE timetable SET period_id=? WHERE id=?", (period_id, own[d]))
                else:
                    conn.execute("""INSERT INTO timetable (day,period_id,subject,room,color,is_online,class_id,teacher_id,
                        meeting_link,student_id) VALUES (?,?,?,'','#7B5EA7',?,?,?,?,?)""",
                        (d, period_id, c_subject, 1 if link else 0, class_id, tid, link, student_id))
            for d, slot_id in own.items():
                if d not in picked:
                    conn.execute("DELETE FROM timetable WHERE id=?", (slot_id,))
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (tid,)).fetchone() if tid else None
        notify_user(conn, "student", student_id, f"{cname} updated",
            f"Teacher: {t['full_name'] if t else 'TBD'}" + (f" · {describe_days(day_times)}" if change_times else ""))
        if tid:
            notify_user(conn, "teacher", tid, f"{s['full_name']} · {cname}",
                "Enrolment updated" + (f" · {describe_days(day_times)}" if change_times else ""))
    log_activity("admin", a["id"], a["full_name"], "edit_enrolment",
        f"{s['full_name']} · {cname}: teacher={t['full_name'] if t else '-'}, status={status}"
        + (f", {describe_days(day_times)}" if change_times else ""))
    return RedirectResponse(f"{back}?success={quote('Enrolment in ' + cname + ' updated.')}#enrolments", status_code=303)

@app.post("/admin/students/{student_id}/enrolments/{class_id}/delete")
def admin_student_delete_enrolment(request: Request, student_id: int, class_id: int):
    """Remove one course enrolment and its own timetable slots. Attendance already
    recorded for it is kept as history."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        c = conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone()
        conn.execute("DELETE FROM timetable WHERE class_id=? AND student_id=?", (class_id, student_id))
        conn.execute("DELETE FROM class_students WHERE class_id=? AND student_id=?", (class_id, student_id))
    name = c["name"] if c else f"class #{class_id}"
    log_activity("admin", a["id"], a["full_name"], "remove_enrolment", f"student #{student_id} from {name}")
    return RedirectResponse(f"/admin/students/{student_id}?success={quote('Removed from ' + name + '.')}#enrolments", status_code=303)

@app.post("/admin/students/{student_id}/status")
def admin_student_status(request: Request, student_id: int, status: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    status = "active" if status == "active" else "disabled"
    with get_db() as conn:
        conn.execute("UPDATE students SET status=? WHERE id=?", (status, student_id))
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
    log_activity("admin", a["id"], a["full_name"], "student_status", f"{s['full_name'] if s else student_id} -> {status}")
    return RedirectResponse("/admin/students", status_code=303)

@app.post("/admin/students/{student_id}/password", response_class=HTMLResponse)
def admin_student_reset_password(request: Request, student_id: int, new_password: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        target = conn.execute("SELECT full_name, email FROM students WHERE id=?", (student_id,)).fetchone()
    if not target:
        return RedirectResponse("/admin/students", status_code=303)
    new_pw, email_ok, email_error = apply_password_change(
        "student", student_id, "students", target["full_name"], target["email"], new_password)
    log_activity("admin", a["id"], a["full_name"], "reset_student_password", f"{target['full_name']} <{target['email']}>")
    return admin_students_page(request, a, **credentials_ctx(request, "student", student_id, new_pw, "reset", email_ok, email_error))

@app.post("/admin/students/{student_id}/delete")
def admin_student_delete(request: Request, student_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
        delete_person_records(conn, "students", student_id)
        conn.execute("DELETE FROM students WHERE id=?", (student_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_student", s["full_name"] if s else str(student_id))
    return RedirectResponse("/admin/students", status_code=303)

@app.get("/admin/students/{student_id}", response_class=HTMLResponse)
def admin_student_detail(request: Request, student_id: int):
    """The admin's full 'Student 360' record: enrolled classes and their teachers,
    every homework/project with completion dates, full attendance history, and any
    exams assigned to this student — everything tracked about one student in one place."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        student = conn.execute("SELECT * FROM students WHERE id=?", (student_id,)).fetchone()
        if not student:
            return RedirectResponse("/admin/students", status_code=303)
        student = dict(student)

        classes = [dict(r) for r in conn.execute(
            """SELECT c.*, cs.teacher_id AS assigned_teacher_id FROM classes c JOIN class_students cs ON c.id=cs.class_id
               WHERE cs.student_id=? ORDER BY c.name""", (student_id,)).fetchall()]
        class_ids = [c["id"] for c in classes]

        teachers_by_class = {}
        if class_ids:
            all_t_names = {r["id"]: r["full_name"] for r in conn.execute("SELECT id, full_name FROM teachers").fetchall()}
            fallback_ids = [c["id"] for c in classes if not c.get("assigned_teacher_id")]
            fallback_map = {}
            if fallback_ids:
                placeholders = ",".join("?" * len(fallback_ids))
                for r in conn.execute(
                    f"""SELECT ct.class_id, t.full_name FROM class_teachers ct
                        JOIN teachers t ON t.id=ct.teacher_id
                        WHERE ct.class_id IN ({placeholders}) ORDER BY t.full_name""", fallback_ids).fetchall():
                    fallback_map.setdefault(r["class_id"], []).append(r["full_name"])
            for c in classes:
                atid = c.get("assigned_teacher_id")
                if atid and atid in all_t_names:
                    teachers_by_class[c["id"]] = [all_t_names[atid]]
                elif fallback_map.get(c["id"]):
                    teachers_by_class[c["id"]] = fallback_map[c["id"]]

        homework = [dict(r) for r in conn.execute(
            "SELECT * FROM homework WHERE student_id=? ORDER BY due_date DESC", (student_id,)).fetchall()]
        projects = [dict(r) for r in conn.execute(
            "SELECT * FROM projects WHERE student_id=? ORDER BY id DESC", (student_id,)).fetchall()]

        attendance = [dict(r) for r in conn.execute(
            """SELECT att.*, c.name as class_name FROM attendance att
               LEFT JOIN classes c ON att.class_id=c.id
               WHERE att.student_id=? ORDER BY att.att_date DESC""", (student_id,)).fetchall()]
        att_present = sum(1 for r in attendance if r["status"] == "present")
        att_absent = sum(1 for r in attendance if r["status"] == "absent")
        att_late = sum(1 for r in attendance if r["status"] == "late")
        att_total = len(attendance)
        att_pct = round(att_present / att_total * 100) if att_total else None

        exams = [dict(r) for r in conn.execute(
            """SELECT e.id, e.title, e.subject, e.duration_mins, e.created_by_name, ea.assigned_on,
                      att.score, att.status as attempt_status, att.ended_at
               FROM exam_assignments ea
               JOIN exams e ON e.id=ea.exam_id
               LEFT JOIN exam_attempts att ON att.exam_id=e.id AND att.student_id=ea.student_id
               WHERE ea.student_id=? ORDER BY ea.assigned_on DESC""", (student_id,)).fetchall()]

        parents = [dict(r) for r in conn.execute(
            """SELECT p.id, p.full_name, p.email, p.status FROM parents p
               JOIN parent_students ps ON ps.parent_id=p.id WHERE ps.student_id=? ORDER BY p.full_name""",
            (student_id,)).fetchall()]
        bills = [dict(r) for r in conn.execute(
            "SELECT * FROM parent_bills WHERE student_id=? ORDER BY created_at DESC", (student_id,)).fetchall()]
        schedule = [dict(r) for r in conn.execute(
            f"""SELECT t.day, t.subject, t.room, t.meeting_link, p.start_time, p.end_time, c.name as class_name,
                       tc.full_name as teacher_name
                FROM timetable t LEFT JOIN periods p ON p.id=t.period_id LEFT JOIN classes c ON c.id=t.class_id
                LEFT JOIN teachers tc ON tc.id=t.teacher_id
                WHERE t.class_id IN ({_placeholders(class_ids)}) AND (t.student_id IS NULL OR t.student_id=?)
                ORDER BY CASE t.day WHEN 'Mon' THEN 1 WHEN 'Tue' THEN 2 WHEN 'Wed' THEN 3 WHEN 'Thu' THEN 4
                         WHEN 'Fri' THEN 5 WHEN 'Sat' THEN 6 ELSE 7 END, p.start_time""", [*class_ids, student_id]).fetchall()] if class_ids else []
        badges = [dict(r) for r in conn.execute("SELECT * FROM badges WHERE student_id=?", (student_id,)).fetchall()]
        all_classes = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY name").fetchall()]
        all_teachers = [dict(r) for r in conn.execute(
            "SELECT id, full_name, subject FROM teachers WHERE status='active' ORDER BY full_name").fetchall()]
        week = student_week(conn, student_id)
        enrolments = student_enrolments(conn, student_id)

    hw_done = sum(1 for h in homework if h["status"] == "submitted")
    proj_done = sum(1 for p in projects if p["status"] == "graded")
    return templates.TemplateResponse("admin_student_detail.html", admin_ctx(request, a, "students",
        student=student, classes=classes, teachers_by_class=teachers_by_class,
        homework=homework, hw_done=hw_done, hw_total=len(homework),
        projects=projects, proj_done=proj_done, proj_total=len(projects),
        attendance=attendance, att_present=att_present, att_absent=att_absent,
        att_late=att_late, att_total=att_total, att_pct=att_pct,
        exams=exams, parents=parents, bills=bills, schedule=schedule, badges=badges,
        all_classes=all_classes, all_teachers=all_teachers, week=week, days=WEEK_DAYS,
        enrolments=enrolments, enrol_statuses=ENROL_STATUSES, att_labels=ATT_LABELS,
        today_name=datetime.now().strftime("%a"), avatar_ids=AVATAR_IDS,
        error=request.query_params.get("error"), success=request.query_params.get("success")))

@app.post("/admin/students/{student_id}/edit")
async def admin_student_edit(request: Request, student_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    grade = (form.get("grade") or "").strip()
    dob = (form.get("dob") or "").strip()
    avatar_emoji = form.get("avatar_emoji") or "fox"
    bio = _extract_student_bio(form)
    if avatar_emoji not in AVATAR_IDS: avatar_emoji = "fox"
    if not full_name or "@" not in email:
        return RedirectResponse(f"/admin/students/{student_id}?error={quote('Name and a valid email are required.')}", status_code=303)
    with get_db() as conn:
        if email_in_use(conn, email, exclude=("students", student_id)):
            return RedirectResponse(f"/admin/students/{student_id}?error={quote('Another account already uses that email.')}", status_code=303)
        set_clause = "full_name=?, email=?, grade=?, dob=?, avatar_emoji=?, " + ", ".join(f"{k}=?" for k in STUDENT_BIO_FIELDS)
        vals = [full_name, email, grade, dob, avatar_emoji, *[bio[k] for k in STUDENT_BIO_FIELDS], student_id]
        conn.execute(f"UPDATE students SET {set_clause} WHERE id=?", vals)
    log_activity("admin", a["id"], a["full_name"], "edit_student", f"{full_name} <{email}>")
    return RedirectResponse(f"/admin/students/{student_id}?success={quote('Student details saved.')}", status_code=303)

@app.post("/admin/students/{student_id}/classes")
def admin_student_classes(request: Request, student_id: int, class_ids: list[str] = Form([])):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    wanted = {int(c) for c in class_ids if c.strip().isdigit()}
    with get_db() as conn:
        # Keep existing enrolments (with their teacher/dates/status); only add/remove.
        current = {r["class_id"] for r in conn.execute("SELECT class_id FROM class_students WHERE student_id=?", (student_id,)).fetchall()}
        for cid in current - wanted:
            conn.execute("DELETE FROM timetable WHERE class_id=? AND student_id=?", (cid, student_id))
            conn.execute("DELETE FROM class_students WHERE class_id=? AND student_id=?", (cid, student_id))
        for cid in wanted - current:
            conn.execute("INSERT OR IGNORE INTO class_students (class_id,student_id,enrolled_on) VALUES (?,?,date('now'))", (cid, student_id))
    log_activity("admin", a["id"], a["full_name"], "student_classes", f"student #{student_id} -> {len(class_ids)} class(es)")
    return RedirectResponse(f"/admin/students/{student_id}?success={quote('Class enrolment updated.')}", status_code=303)

# ── ADMIN: PARENTS ───────────────────────────────────────────
def admin_parents_page(request, a, **extra):
    with get_db() as conn:
        parents = [dict(r) for r in conn.execute("SELECT * FROM parents ORDER BY full_name").fetchall()]
        all_students = [dict(r) for r in conn.execute("SELECT * FROM students ORDER BY full_name").fetchall()]
        student_names = {s["id"]: (s["full_name"] or f"Unnamed #{s['id']}") + (f" ({s['member_id']})" if s.get("member_id") else "")
                         for s in all_students}
        links = defaultdict(list)                     # one query instead of one per parent
        for r in conn.execute("SELECT parent_id, student_id FROM parent_students").fetchall():
            links[r["parent_id"]].append(r["student_id"])
        for p in parents:
            p["student_ids"] = links.get(p["id"], [])
            p["children_names"] = [student_names.get(sid, f"Unnamed #{sid}") for sid in p["student_ids"]]
    ctx = dict(parents=parents, all_students=all_students, temp_password=None, temp_password_for=None,
               email_simulated=not email_configured())
    ctx.update(extra)
    return templates.TemplateResponse("admin_parents.html", admin_ctx(request, a, "parents", **ctx))

@app.get("/admin/parents", response_class=HTMLResponse)
def admin_parents(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    return admin_parents_page(request, a)

@app.get("/admin/parents/{parent_id}", response_class=HTMLResponse)
def admin_parent_detail(request: Request, parent_id: int):
    """One parent's profile: contact details and every linked child, with link /
    unlink per child. Unlinking never deletes the child's student profile."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        p = conn.execute("SELECT * FROM parents WHERE id=?", (parent_id,)).fetchone()
        if not p:
            return RedirectResponse("/admin/parents", status_code=303)
        children = [dict(r) for r in conn.execute(
            """SELECT s.* FROM students s JOIN parent_students ps ON ps.student_id=s.id
               WHERE ps.parent_id=? ORDER BY s.full_name""", (parent_id,)).fetchall()]
        for c in children:
            c["enrolments"] = [e for e in student_enrolments(conn, c["id"]) if e["status"] == "active"]
            c["other_parents"] = [r["full_name"] for r in conn.execute(
                """SELECT p.full_name FROM parents p JOIN parent_students ps ON ps.parent_id=p.id
                   WHERE ps.student_id=? AND p.id!=?""", (c["id"], parent_id)).fetchall()]
        linked = {c["id"] for c in children}
        available = [dict(r) for r in conn.execute("SELECT id, full_name, email, grade FROM students ORDER BY full_name").fetchall()
                     if r["id"] not in linked]
        bills = bill_totals(conn, [c["id"] for c in children]) if children else bill_totals(conn, [])
    return templates.TemplateResponse("admin_parent_detail.html", admin_ctx(request, a, "parents",
        parent=dict(p), children=children, available=available, bills=bills,
        error=request.query_params.get("error"), success=request.query_params.get("success")))

@app.post("/admin/parents/{parent_id}/edit")
async def admin_parent_edit(request: Request, parent_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    phone = (form.get("phone") or "").strip()[:30]
    bio = _extract_bio(form, PARENT_BIO_FIELDS)
    back = f"/admin/parents/{parent_id}"
    if not full_name or "@" not in email:
        return RedirectResponse(f"{back}?error={quote('Name and a valid email are required.')}", status_code=303)
    if phone and not all(ch.isdigit() or ch in "+-() " for ch in phone):
        return RedirectResponse(f"{back}?error={quote('Contact number can only contain digits, spaces, + - ( ).')}", status_code=303)
    with get_db() as conn:
        if email_in_use(conn, email, exclude=("parents", parent_id)):
            return RedirectResponse(f"{back}?error={quote('Another account already uses that email.')}", status_code=303)
        set_clause = "full_name=?, email=?, phone=?, " + ", ".join(f"{k}=?" for k in PARENT_BIO_FIELDS)
        vals = [full_name, email, phone, *[bio[k] for k in PARENT_BIO_FIELDS], parent_id]
        conn.execute(f"UPDATE parents SET {set_clause} WHERE id=?", vals)
    log_activity("admin", a["id"], a["full_name"], "edit_parent", f"{full_name} <{email}>")
    return RedirectResponse(f"{back}?success={quote('Parent details saved.')}", status_code=303)

@app.post("/admin/parents/{parent_id}/link")
def admin_parent_link(request: Request, parent_id: int, student_ids: list[str] = Form([])):
    """Link one or more additional children to this parent (existing links stay)."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    ids = [int(s) for s in student_ids if s.isdigit()]
    back = f"/admin/parents/{parent_id}"
    if not ids:
        return RedirectResponse(f"{back}?error={quote('Choose at least one child to link.')}", status_code=303)
    with get_db() as conn:
        names = []
        for sid in ids:
            s = conn.execute("SELECT full_name FROM students WHERE id=?", (sid,)).fetchone()
            if s:
                conn.execute("INSERT OR IGNORE INTO parent_students (parent_id,student_id) VALUES (?,?)", (parent_id, sid))
                names.append(s["full_name"])
    log_activity("admin", a["id"], a["full_name"], "link_child", f"parent #{parent_id} + {', '.join(names)}")
    return RedirectResponse(f"{back}?success={quote('Linked: ' + ', '.join(names))}", status_code=303)

@app.post("/admin/parents/{parent_id}/unlink/{student_id}")
def admin_parent_unlink(request: Request, parent_id: int, student_id: int):
    """Remove ONE child-parent link. The child's student profile is not touched."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
        conn.execute("DELETE FROM parent_students WHERE parent_id=? AND student_id=?", (parent_id, student_id))
    name = s["full_name"] if s else f"student #{student_id}"
    log_activity("admin", a["id"], a["full_name"], "unlink_child", f"parent #{parent_id} - {name}")
    return RedirectResponse(f"/admin/parents/{parent_id}?success={quote(name + ' unlinked (their student profile is kept).')}", status_code=303)

@app.post("/admin/parents")
async def admin_parent_create(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    full_name = (form.get("full_name") or "").strip()
    email = (form.get("email") or "").strip().lower()
    password = (form.get("password") or "").strip()
    phone = (form.get("phone") or "").strip()[:30]
    student_ids = form.getlist("student_ids")
    bio = _extract_bio(form, PARENT_BIO_FIELDS)
    if not full_name or "@" not in email:
        return admin_parents_page(request, a, error="A name and a valid email are required.")
    if password and password_problem(password):
        return admin_parents_page(request, a, error=password_problem(password))
    password = password or gen_temp_password()
    with get_db() as conn:
        if email_in_use(conn, email):
            return admin_parents_page(request, a,
                error="An account with that email already exists (as a student, teacher, parent or admin).")
        cols = ["full_name", "email", "password_hash", "phone", "must_change_password", *PARENT_BIO_FIELDS]
        placeholders = ",".join("?" for _ in cols)
        vals = [full_name, email, hash_password(password), phone, 1, *[bio[k] for k in PARENT_BIO_FIELDS]]
        parent_id = conn.execute(f"INSERT INTO parents ({','.join(cols)}) VALUES ({placeholders})", vals).lastrowid
        for sid in student_ids:
            if str(sid).isdigit():
                conn.execute("INSERT OR IGNORE INTO parent_students (parent_id,student_id) VALUES (?,?)", (parent_id, int(sid)))
    email_ok, email_error = send_new_account_email("parent", parent_id, password, request)
    log_activity("admin", a["id"], a["full_name"], "create_parent", f"{full_name} <{email}> ({len(student_ids)} children)")
    return admin_parents_page(request, a, **credentials_ctx(request, "parent", parent_id, password, "created", email_ok, email_error))

@app.post("/admin/parents/{parent_id}/assign")
def admin_parent_assign(request: Request, parent_id: int, student_ids: list[str] = Form([])):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("DELETE FROM parent_students WHERE parent_id=?", (parent_id,))
        for sid in student_ids:
            conn.execute("INSERT OR IGNORE INTO parent_students (parent_id,student_id) VALUES (?,?)", (parent_id, int(sid)))
        p = conn.execute("SELECT full_name FROM parents WHERE id=?", (parent_id,)).fetchone()
    log_activity("admin", a["id"], a["full_name"], "assign_parent_students", f"{p['full_name'] if p else parent_id} -> {len(student_ids)} children")
    return RedirectResponse("/admin/parents", status_code=303)

@app.post("/admin/parents/{parent_id}/status")
def admin_parent_status(request: Request, parent_id: int, status: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    status = "active" if status == "active" else "disabled"
    with get_db() as conn:
        conn.execute("UPDATE parents SET status=? WHERE id=?", (status, parent_id))
        p = conn.execute("SELECT full_name FROM parents WHERE id=?", (parent_id,)).fetchone()
    log_activity("admin", a["id"], a["full_name"], "parent_status", f"{p['full_name'] if p else parent_id} -> {status}")
    return RedirectResponse("/admin/parents", status_code=303)

@app.post("/admin/parents/{parent_id}/password", response_class=HTMLResponse)
def admin_parent_reset_password(request: Request, parent_id: int, new_password: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        target = conn.execute("SELECT full_name, email FROM parents WHERE id=?", (parent_id,)).fetchone()
    if not target:
        return RedirectResponse("/admin/parents", status_code=303)
    new_pw, email_ok, email_error = apply_password_change(
        "parent", parent_id, "parents", target["full_name"], target["email"], new_password)
    log_activity("admin", a["id"], a["full_name"], "reset_parent_password", f"{target['full_name']} <{target['email']}>")
    return admin_parents_page(request, a, **credentials_ctx(request, "parent", parent_id, new_pw, "reset", email_ok, email_error))

@app.post("/admin/parents/{parent_id}/delete")
def admin_parent_delete(request: Request, parent_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        p = conn.execute("SELECT full_name FROM parents WHERE id=?", (parent_id,)).fetchone()
        delete_person_records(conn, "parents", parent_id)
        conn.execute("DELETE FROM parents WHERE id=?", (parent_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_parent", p["full_name"] if p else str(parent_id))
    return RedirectResponse("/admin/parents", status_code=303)

# ── ADMIN: CLASSES ───────────────────────────────────────────
@app.get("/admin/classes", response_class=HTMLResponse)
def admin_classes(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        classes = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY name").fetchall()]
        ct_by_class = defaultdict(list)
        for r in conn.execute("SELECT class_id, teacher_id FROM class_teachers").fetchall():
            ct_by_class[r["class_id"]].append(r["teacher_id"])
        cs_by_class = defaultdict(list)
        teacher_class_students = defaultdict(list)
        for r in conn.execute("SELECT class_id, student_id, teacher_id, status FROM class_students").fetchall():
            cs_by_class[r["class_id"]].append(r["student_id"])
            if r["status"] == "active":
                if r["teacher_id"] is not None:
                    teacher_class_students[f"{r['teacher_id']}:{r['class_id']}"].append(r["student_id"])
                else:
                    for tid in ct_by_class.get(r["class_id"], []):
                        teacher_class_students[f"{tid}:{r['class_id']}"].append(r["student_id"])
        slots_by_class = defaultdict(list)
        for r in conn.execute(
            """SELECT t.class_id, t.day, p.start_time, p.end_time, tc.full_name AS teacher_name FROM timetable t
               LEFT JOIN periods p ON p.id=t.period_id LEFT JOIN teachers tc ON tc.id=t.teacher_id
               ORDER BY CASE t.day WHEN 'Mon' THEN 1 WHEN 'Tue' THEN 2 WHEN 'Wed' THEN 3
               WHEN 'Thu' THEN 4 WHEN 'Fri' THEN 5 WHEN 'Sat' THEN 6 ELSE 7 END, p.start_time"""
        ).fetchall():
            slots_by_class[r["class_id"]].append(dict(r))
        all_teachers = [dict(r) for r in conn.execute(
            "SELECT id, full_name, subject, status FROM teachers ORDER BY full_name").fetchall()]
        all_students = [dict(r) for r in conn.execute(
            "SELECT id, full_name, status FROM students ORDER BY full_name").fetchall()]
        t_names = {t["id"]: t["full_name"] for t in all_teachers}
        s_names = {s["id"]: s["full_name"] or f"Unnamed #{s['id']}" for s in all_students}
        teacher_classes = defaultdict(list)
        for c in classes:
            cid = c["id"]
            c["teacher_ids"] = ct_by_class.get(cid, [])
            c["student_ids"] = cs_by_class.get(cid, [])
            c["teacher_names"] = [t_names[i] for i in c["teacher_ids"] if i in t_names]
            c["student_names"] = [s_names[i] for i in c["student_ids"] if i in s_names]
            c["slots"] = slots_by_class.get(cid, [])
            for tid in c["teacher_ids"]:
                teacher_classes[tid].append(cid)
    return templates.TemplateResponse("admin_classes.html", admin_ctx(request, a, "classes",
        classes=classes, all_teachers=all_teachers, all_students=all_students,
        teacher_classes=dict(teacher_classes),
        class_students={c["id"]: c["student_ids"] for c in classes},
        teacher_class_students=dict(teacher_class_students),
        error=request.query_params.get("error"), success=request.query_params.get("success")))

@app.post("/admin/classes/assign")
def admin_class_assign(request: Request, teacher_id: str = Form(""), class_id: str = Form(""),
                       student_ids: list[str] = Form([])):
    """Assign students to a teacher's class in one step: pick the teacher, pick (or
    type) the class, tick the students. Scoped to this teacher so other teachers'
    students in the same course are never wiped out."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    if not teacher_id.isdigit():
        return RedirectResponse(f"/admin/classes?error={quote('Choose a teacher first.')}", status_code=303)
    with get_db() as conn:
        t = conn.execute("SELECT id, full_name FROM teachers WHERE id=?", (int(teacher_id),)).fetchone()
        cid = resolve_class_id(conn, class_id)
        if not t or not cid:
            return RedirectResponse(f"/admin/classes?error={quote('Choose a teacher and a class.')}", status_code=303)
        conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (cid, t["id"]))
        existing = conn.execute(
            "SELECT student_id, teacher_id FROM class_students WHERE class_id=?", (cid,)).fetchall()
        before_mine = {r["student_id"] for r in existing if r["teacher_id"] == t["id"]}
        removable = {r["student_id"] for r in existing if r["teacher_id"] in (None, t["id"])}
        existing_ids = {r["student_id"] for r in existing}
        wanted = {int(s) for s in student_ids if s.isdigit()}
        for sid in removable - wanted:
            conn.execute("DELETE FROM timetable WHERE class_id=? AND student_id=?", (cid, sid))
            conn.execute("DELETE FROM class_students WHERE class_id=? AND student_id=?", (cid, sid))
        for sid in wanted:
            if sid in existing_ids:
                conn.execute(
                    "UPDATE class_students SET teacher_id=?, status='active' WHERE class_id=? AND student_id=?",
                    (t["id"], cid, sid))
            else:
                conn.execute(
                    """INSERT OR IGNORE INTO class_students (class_id,student_id,teacher_id,status,enrolled_on)
                       VALUES (?,?,?,'active',date('now'))""", (cid, sid, t["id"]))
        cname = conn.execute("SELECT name FROM classes WHERE id=?", (cid,)).fetchone()["name"]
        for sid in wanted - before_mine:
            notify_user(conn, "student", sid, f"You've been added to {cname}", f"Teacher: {t['full_name']}")
        if wanted - before_mine:
            notify_user(conn, "teacher", t["id"], f"{len(wanted - before_mine)} student(s) added to {cname}", "")
    msg = f"{t['full_name']} now teaches {cname} with {len(wanted)} student(s)."
    log_activity("admin", a["id"], a["full_name"], "assign_class", msg)
    return RedirectResponse(f"/admin/classes?success={quote(msg)}", status_code=303)

@app.post("/admin/classes/{class_id}/teachers/{teacher_id}/remove")
def admin_class_remove_teacher(request: Request, class_id: int, teacher_id: int):
    """Unlink a teacher from a class (e.g. a second teacher wrongly attached to it)."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("DELETE FROM class_teachers WHERE class_id=? AND teacher_id=?", (class_id, teacher_id))
        conn.execute("UPDATE timetable SET teacher_id=NULL WHERE class_id=? AND teacher_id=?", (class_id, teacher_id))
    log_activity("admin", a["id"], a["full_name"], "unassign_teacher", f"teacher #{teacher_id} from class #{class_id}")
    return RedirectResponse(f"/admin/classes?success={quote('Teacher removed from the class.')}", status_code=303)

@app.post("/admin/classes")
def admin_class_create(request: Request, name: str = Form(...), subject: str = Form("General"),
                        grade: str = Form(""), teacher_ids: list[str] = Form([]), student_ids: list[str] = Form([])):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        cur = conn.execute("INSERT INTO classes (name,subject,grade) VALUES (?,?,?)", (name, subject, grade))
        class_id = cur.lastrowid
        for tid in teacher_ids:
            conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (class_id, int(tid)))
        for sid in student_ids:
            conn.execute("INSERT OR IGNORE INTO class_students (class_id,student_id) VALUES (?,?)", (class_id, int(sid)))
    log_activity("admin", a["id"], a["full_name"], "create_class", f"{name} ({len(teacher_ids)} teachers, {len(student_ids)} students)")
    return RedirectResponse("/admin/classes", status_code=303)

@app.post("/admin/classes/{class_id}/edit")
def admin_class_edit(request: Request, class_id: int, name: str = Form(...), subject: str = Form("General"),
                      grade: str = Form(""), teacher_ids: list[str] = Form([]), student_ids: list[str] = Form([])):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        old_cls = conn.execute("SELECT name, subject FROM classes WHERE id=?", (class_id,)).fetchone()
        conn.execute("UPDATE classes SET name=?, subject=?, grade=? WHERE id=?", (name, subject, grade, class_id))
        new_subj = (subject or name).strip()
        if old_cls and new_subj:
            conn.execute(
                """UPDATE timetable SET subject=?
                   WHERE class_id=? AND lower(trim(COALESCE(subject,''))) IN (lower(trim(?)), lower(trim(?)), '')""",
                (new_subj, class_id, old_cls["subject"] or "", old_cls["name"] or ""))
        conn.execute("DELETE FROM class_teachers WHERE class_id=?", (class_id,))
        for tid in teacher_ids:
            conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (class_id, int(tid)))
        set_class_roster(conn, class_id, {int(s) for s in student_ids if s.isdigit()})
    log_activity("admin", a["id"], a["full_name"], "edit_class", name)
    return RedirectResponse("/admin/classes", status_code=303)

@app.post("/admin/classes/{class_id}/delete")
def admin_class_delete(request: Request, class_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        c = conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone()
        conn.execute("DELETE FROM class_teachers WHERE class_id=?", (class_id,))
        conn.execute("DELETE FROM class_students WHERE class_id=?", (class_id,))
        # Its slots go too — leaving them with no class would show them to every student.
        conn.execute("DELETE FROM timetable WHERE class_id=?", (class_id,))
        conn.execute("DELETE FROM classes WHERE id=?", (class_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_class", c["name"] if c else str(class_id))
    return RedirectResponse("/admin/classes", status_code=303)

# ── ADMIN: PERIODS ───────────────────────────────────────────
@app.get("/admin/periods", response_class=HTMLResponse)
def admin_periods(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        periods = [dict(r) for r in conn.execute("SELECT * FROM periods ORDER BY start_time").fetchall()]
        in_use = {r["period_id"] for r in conn.execute(
            "SELECT DISTINCT period_id FROM timetable WHERE period_id IS NOT NULL").fetchall()}
    return templates.TemplateResponse("admin_periods.html", admin_ctx(request, a, "periods",
        periods=periods, in_use=in_use, error=request.query_params.get("error")))

@app.post("/admin/periods")
def admin_periods_create(request: Request, name: str = Form(...), start_time: str = Form(...), end_time: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("INSERT INTO periods (name,start_time,end_time) VALUES (?,?,?)",
            (name.strip(), start_time, end_time))
    log_activity("admin", a["id"], a["full_name"], "create_period", f"{name} {start_time}-{end_time}")
    return RedirectResponse("/admin/periods", status_code=303)

@app.post("/admin/periods/{period_id}/delete")
def admin_periods_delete(request: Request, period_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        used = conn.execute("SELECT COUNT(*) c FROM timetable WHERE period_id=?", (period_id,)).fetchone()["c"]
        if used:
            msg = quote(f"Can't delete — {used} scheduled slot(s) still use this period. Cancel or move them first.")
            return RedirectResponse(f"/admin/periods?error={msg}", status_code=303)
        conn.execute("DELETE FROM periods WHERE id=?", (period_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_period", str(period_id))
    return RedirectResponse("/admin/periods", status_code=303)

# ── ADMIN: TIMETABLE ─────────────────────────────────────────
def find_or_create_period(conn, start_time, end_time):
    """Timing on a session is entered as free-form start/end time (any time of
    day) rather than picked from a fixed list — this resolves that pair to a
    periods row, reusing one if it already exists at the exact same time."""
    p = conn.execute("SELECT id FROM periods WHERE start_time=? AND end_time=?", (start_time, end_time)).fetchone()
    if p: return p["id"]
    cur = conn.execute("INSERT INTO periods (name,start_time,end_time) VALUES (?,?,?)",
        (f"{start_time}–{end_time}", start_time, end_time))
    return cur.lastrowid

def resolve_class_id(conn, value):
    """Course dropdowns let the admin pick an existing class (its id) or type a new
    course name. A typed name reuses a class with the same name (any case) or creates
    it, so typing an existing course never produces a duplicate. None if blank."""
    value = (value or "").strip()
    if not value:
        return None
    if value.isdigit():
        row = conn.execute("SELECT id FROM classes WHERE id=?", (int(value),)).fetchone()
        return row["id"] if row else None
    name = value[:80]
    row = conn.execute("SELECT id FROM classes WHERE lower(trim(name))=lower(?)", (name,)).fetchone()
    if row:
        return row["id"]
    return conn.execute("INSERT INTO classes (name,subject) VALUES (?,?)", (name, name)).lastrowid

def parse_day_times(form):
    """Read the multi-day picker (_day_times.html): ticked `days` plus a start_<Day> /
    end_<Day> pair for each, so every day keeps its own timing. Also accepts the old
    single day/start_time/end_time fields. Returns ([(day, start, end), ...], error)."""
    picked = [d for d in form.getlist("days") if d in WEEK_DAYS]
    if not picked and form.get("day") in WEEK_DAYS:
        picked = [form.get("day")]
    out = []
    for d in WEEK_DAYS:
        if d not in picked:
            continue
        start = (form.get(f"start_{d}") or form.get("start_time") or "").strip()
        end = (form.get(f"end_{d}") or form.get("end_time") or "").strip()
        if not start or not end:
            return [], f"Set a start and end time for {d}."
        if end <= start:
            return [], f"On {d} the end time must be after the start time."
        out.append((d, start, end))
    return out, None

def describe_days(day_times):
    return ", ".join(f"{d} {s}–{e}" for d, s, e in day_times)

def schedule_class_days(conn, class_id, teacher_id, day_times, subject, room="", is_online=False,
                        color="#7B5EA7", meeting_link="", student_id=None):
    """One timetable slot per (day, start, end). With `student_id` the slots belong to
    that student's enrolment only (their own timings); otherwise to the whole class.
    Every day is conflict-checked before anything is written, so a clash on one day
    schedules nothing. A slot already at the same day/time is reused (teacher/link
    updated) instead of duplicated. Returns (slot_ids, error)."""
    meeting_link = (meeting_link or "").strip()
    online = 1 if (is_online or meeting_link) else 0
    plan = []
    for d, start, end in day_times:
        period_id = find_or_create_period(conn, start, end)
        existing = conn.execute(
            "SELECT id FROM timetable WHERE class_id=? AND day=? AND period_id=? AND student_id IS ?",
            (class_id, d, period_id, student_id)).fetchone()
        if not existing:
            conflict = slot_conflict(conn, d, start, end, class_id, teacher_id, student_id, room or "")
            if conflict:
                return [], conflict
        plan.append((d, period_id, existing["id"] if existing else None))
    ids = []
    for d, period_id, existing_id in plan:
        if existing_id:
            conn.execute("""UPDATE timetable SET teacher_id=COALESCE(?,teacher_id), subject=?,
                meeting_link=CASE WHEN ?!='' THEN ? ELSE meeting_link END,
                is_online=CASE WHEN ?=1 THEN 1 ELSE is_online END WHERE id=?""",
                (teacher_id, subject, meeting_link, meeting_link, online, existing_id))
            ids.append(existing_id)
        else:
            ids.append(conn.execute("""INSERT INTO timetable (day,period_id,subject,room,color,is_online,class_id,
                teacher_id,meeting_link,student_id) VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (d, period_id, subject, room or "", color, online, class_id, teacher_id, meeting_link, student_id)).lastrowid)
    if teacher_id:
        conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (class_id, teacher_id))
    return ids, None

def slot_conflict(conn, day, start, end, class_id, teacher_id, student_id=None, room="", exclude_ids=()):
    """A clash message if a new slot (day, start–end) overlaps in time with:
    the same teacher; the same student (their own slots, or class-wide slots of
    courses they attend); for class-wide slots, the same class; or the same room."""
    student_classes = set()
    if student_id:
        student_classes = {r["class_id"] for r in conn.execute(
            "SELECT class_id FROM class_students WHERE student_id=? AND status='active'", (student_id,)).fetchall()}
    for r in slot_rows(conn, "t.day=?", (day,)):
        if r["id"] in exclude_ids or not r["start_time"]:
            continue
        if not (start < r["end_time"] and r["start_time"] < end):
            continue
        when = f"{day} {r['start_time']}–{r['end_time']}"
        if teacher_id and r["teacher_id"] == teacher_id:
            who = f" with {r['student_name']}" if r["student_name"] else ""
            return f"{r['teacher_name'] or 'That teacher'} already teaches {r['class_name']}{who} at {when}."
        if student_id:
            if r["student_id"] == student_id or (r["student_id"] is None and r["class_id"] in student_classes):
                return f"This student already has {r['class_name']} at {when}."
        elif class_id is not None and r["class_id"] == class_id and r["student_id"] is None:
            return f"{r['class_name'] or 'This class'} already has a lesson at {when}."
        if room.strip() and (r["room"] or "").strip().lower() == room.strip().lower():
            return f'Room "{room.strip()}" is already in use at {when}.'
    return None

def timetable_conflict(conn, day, period_id, class_id, teacher_id, room, exclude_id=None):
    """Single-slot clash check used when editing a timetable slot."""
    p = conn.execute("SELECT start_time, end_time FROM periods WHERE id=?", (period_id,)).fetchone()
    student = conn.execute("SELECT student_id FROM timetable WHERE id=?", (exclude_id,)).fetchone() if exclude_id else None
    return slot_conflict(conn, day, p["start_time"], p["end_time"], class_id, teacher_id,
                         student["student_id"] if student else None, room or "",
                         exclude_ids=(exclude_id,) if exclude_id else ())

def clean_choice(value, default, limit=40):
    """Free-text value from a 'type your own' dropdown (ticket category, subject…)."""
    value = " ".join((value or "").split())[:limit]
    return value or default

def teacher_overlaps(rows):
    """Slot ids that overlap another slot of the same teacher on the same day."""
    bad = set()
    for i, a in enumerate(rows):
        for b in rows[i + 1:]:
            if a["day"] == b["day"] and a["start_time"] and b["start_time"] \
                    and a["start_time"] < b["end_time"] and b["start_time"] < a["end_time"]:
                bad.update((a["id"], b["id"]))
    return bad

@app.get("/admin/teacher-timetable", response_class=HTMLResponse)
def admin_teacher_timetable(request: Request, teacher_id: str = "", view: str = "weekly", day: str = ""):
    """Every teacher's own timetable — weekly grid or one day's classes — with the
    student, course, date, start/end, duration, status and meeting link of each class."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    view = "daily" if view == "daily" else "weekly"
    day = _valid_date(day)
    with get_db() as conn:
        teachers = [dict(r) for r in conn.execute("SELECT id, full_name, subject FROM teachers WHERE status='active' ORDER BY full_name").fetchall()]
        chosen = [t for t in teachers if str(t["id"]) == teacher_id] or teachers
        boards = []
        for t in chosen:
            rows = teacher_timetable(conn, t["id"])
            overlaps = teacher_overlaps(rows)
            for r in rows:
                r["overlap"] = r["id"] in overlaps
            boards.append({"teacher": t, "week": {d: [r for r in rows if r["day"] == d] for d in WEEK_DAYS},
                           "total": len(rows), "overlaps": len(overlaps),
                           "weekly_hours": round(sum(r["duration_mins"] for r in rows) / 60, 1),
                           "sessions": sessions_for(conn, day, t["id"]) if view == "daily" else []})
    d = datetime.strptime(day, "%Y-%m-%d")
    return templates.TemplateResponse("admin_teacher_timetable.html", admin_ctx(request, a, "teacher_timetable",
        teachers=teachers, boards=boards, f_teacher=teacher_id, view=view, day=day, days=WEEK_DAYS,
        weekday=d.strftime("%A"), today=date.today().strftime("%Y-%m-%d"), today_name=datetime.now().strftime("%a"),
        prev_day=(d - timedelta(days=1)).strftime("%Y-%m-%d"), next_day=(d + timedelta(days=1)).strftime("%Y-%m-%d")))

@app.get("/admin/timetable", response_class=HTMLResponse)
def admin_timetable(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        rows = [dict(r) for r in conn.execute("""SELECT t.*, c.name as class_name, tc.full_name as teacher_name,
            p.start_time as start_time, p.end_time as end_time
            FROM timetable t LEFT JOIN classes c ON t.class_id = c.id
            LEFT JOIN teachers tc ON t.teacher_id = tc.id
            LEFT JOIN periods p ON t.period_id = p.id
            ORDER BY t.day, p.start_time""").fetchall()]
        classes = [dict(r) for r in conn.execute("SELECT * FROM classes ORDER BY name").fetchall()]
        teachers = [dict(r) for r in conn.execute("SELECT * FROM teachers ORDER BY full_name").fetchall()]
        class_students = defaultdict(list)
        for r in conn.execute("""SELECT cs.class_id, s.id as student_id, s.full_name
                FROM class_students cs JOIN students s ON cs.student_id = s.id ORDER BY s.full_name"""):
            class_students[r["class_id"]].append({"id": r["student_id"], "name": r["full_name"]})
    days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    rows_by_day = {d: [r for r in rows if r["day"] == d] for d in days}
    today_name = datetime.now().strftime("%a")
    return templates.TemplateResponse("admin_timetable.html", admin_ctx(request, a, "timetable",
        rows=rows, classes=classes, teachers=teachers,
        class_students=class_students, days=days, rows_by_day=rows_by_day, today_name=today_name,
        error=request.query_params.get("error"), success=request.query_params.get("success")))

@app.post("/admin/timetable/quick-course")
def admin_timetable_quick_course(request: Request, name: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    name = name.strip()
    created = False
    with get_db() as conn:
        if name and not conn.execute("SELECT id FROM classes WHERE name=?", (name,)).fetchone():
            conn.execute("INSERT INTO classes (name,subject) VALUES (?,?)", (name, name))
            created = True
    if created:
        log_activity("admin", a["id"], a["full_name"], "create_class", name)
    return RedirectResponse("/admin/timetable", status_code=303)

@app.post("/admin/timetable")
async def admin_timetable_create(request: Request):
    """Schedule a course on one or more days (e.g. Mon, Tue, Wed), each day with its
    own start/end time. Every student in the course and its teacher see each day."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    teacher_id = (form.get("teacher_id") or "").strip()
    tid = int(teacher_id) if teacher_id.isdigit() else None
    subject = (form.get("subject") or "").strip()
    meeting_link = (form.get("meeting_link") or "").strip()
    day_times, error = parse_day_times(form)
    if not error and not day_times:
        error = "Tick at least one day for the class."
    if error:
        return RedirectResponse(f"/admin/timetable?error={quote(error)}", status_code=303)
    with get_db() as conn:
        class_id = resolve_class_id(conn, form.get("class_id"))
        if not class_id:
            return RedirectResponse(f"/admin/timetable?error={quote('Please choose or type a course.')}", status_code=303)
        if not subject:
            cls_row = conn.execute("SELECT name, subject FROM classes WHERE id=?", (class_id,)).fetchone()
            subject = (cls_row["subject"] or cls_row["name"] or "").strip() if cls_row else ""
        if not subject:
            return RedirectResponse(f"/admin/timetable?error={quote('Please enter a subject.')}", status_code=303)
        slot_ids, conflict = schedule_class_days(conn, class_id, tid, day_times, subject, form.get("room", ""),
            bool(form.get("is_online")), form.get("color") or "#7B5EA7", meeting_link)
        if conflict:
            return RedirectResponse(f"/admin/timetable?error={quote(conflict)}", status_code=303)
        c = conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone()
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (tid,)).fetchone() if tid else None
        roster = conn.execute("SELECT student_id FROM class_students WHERE class_id=?", (class_id,)).fetchall()
        n_students = len(roster)
        when = describe_days(day_times)
        link_note = f" · {meeting_link}" if meeting_link else ""
        for row in roster:
            notify_user(conn, "student", row["student_id"], f"New class: {subject}",
                f"{c['name']} with {t['full_name'] if t else 'no teacher yet'} · {when}{link_note}", slot_ids[0])
        if tid:
            notify_user(conn, "teacher", tid, f"New class: {subject}",
                f"{c['name']} · {when} · {n_students} student(s){link_note}", slot_ids[0])
    with_teacher = f", visible to {t['full_name']}" if t else ""
    msg = f"{c['name']} scheduled on {when} for {n_students} student(s){with_teacher}."
    log_activity("admin", a["id"], a["full_name"], "schedule_class", f"{c['name']} · {when}")
    return RedirectResponse(f"/admin/timetable?success={quote(msg)}", status_code=303)

@app.post("/admin/timetable/{slot_id}/edit")
def admin_timetable_edit(request: Request, slot_id: int, class_id: str = Form(...), day: str = Form(...),
                          start_time: str = Form(...), end_time: str = Form(...),
                          teacher_id: str = Form(""), subject: str = Form(...),
                          room: str = Form(""), is_online: str = Form(""), color: str = Form("#7B5EA7"),
                          meeting_link: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    tid = int(teacher_id) if teacher_id.strip() else None
    with get_db() as conn:
        class_id = resolve_class_id(conn, class_id)
        if not class_id:
            return RedirectResponse(f"/admin/timetable?error={quote('Please choose or type a course.')}", status_code=303)
        subject = (subject or "").strip()
        if not subject:
            cls_row = conn.execute("SELECT name, subject FROM classes WHERE id=?", (class_id,)).fetchone()
            subject = (cls_row["subject"] or cls_row["name"] or "").strip() if cls_row else ""
        period_id = find_or_create_period(conn, start_time, end_time)
        conflict = timetable_conflict(conn, day, period_id, class_id, tid, room, exclude_id=slot_id)
        if conflict:
            return RedirectResponse(f"/admin/timetable?error={quote(conflict)}", status_code=303)
        conn.execute("""UPDATE timetable SET class_id=?, day=?, period_id=?, teacher_id=?, subject=?, room=?,
            is_online=?, color=?, meeting_link=? WHERE id=?""",
            (class_id, day, period_id, tid, subject, room, 1 if is_online else 0, color, meeting_link.strip(), slot_id))
        if tid:
            conn.execute("INSERT OR IGNORE INTO class_teachers (class_id,teacher_id) VALUES (?,?)", (class_id, tid))
        c = conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone()
        t = conn.execute("SELECT full_name FROM teachers WHERE id=?", (tid,)).fetchone() if tid else None
        roster = conn.execute("SELECT student_id FROM class_students WHERE class_id=?", (class_id,)).fetchall()
        n_students = len(roster)
        when = f"{day} {start_time}–{end_time}"
        for row in roster:
            notify_user(conn, "student", row["student_id"], f"Class updated: {subject}",
                f"{c['name']} with {t['full_name'] if t else 'no teacher yet'} · {when}"
                + (f" · {meeting_link.strip()}" if meeting_link.strip() else ""), slot_id)
        if tid:
            notify_user(conn, "teacher", tid, f"Class updated: {subject}",
                f"{c['name']} · {when} · {n_students} student(s)"
                + (f" · {meeting_link.strip()}" if meeting_link.strip() else ""), slot_id)
    who = f"{n_students} student(s) in {c['name']}"
    log_activity("admin", a["id"], a["full_name"], "update_class_slot", str(slot_id))
    return RedirectResponse(f"/admin/timetable?success={quote('Updated — now visible to ' + who + '.')}", status_code=303)

@app.post("/admin/timetable/{slot_id}/delete")
def admin_timetable_delete(request: Request, slot_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("DELETE FROM timetable WHERE id=?", (slot_id,))
    log_activity("admin", a["id"], a["full_name"], "cancel_class_slot", str(slot_id))
    return RedirectResponse("/admin/timetable", status_code=303)

# ── ADMIN: NOTIFICATIONS ─────────────────────────────────────
# A notice is one of: published (sent), scheduled (goes out by itself at scheduled_at,
# school time), draft, or cancelled (a scheduled one that was stopped). Only published
# notices are ever shown to students, teachers or parents.
NOTICE_AUDIENCES = {"all": "Everyone", "students": "Students", "teachers": "Teachers", "parents": "Parents"}
NOTICE_TONES = {"#8B5CF6": "General", "#3B82F6": "Information", "#06D6A0": "Good news", "#F59E0B": "Reminder", "#EF4444": "Important"}
LIVE_NOTICE_SQL = "COALESCE(status,'published')='published'"

def _school_now_str():
    return datetime.now().strftime("%Y-%m-%dT%H:%M")          # TZ is the school's (storage.py)

def publish_due_notices(conn):
    """Scheduled notices whose time has come become published (checked whenever notices are read)."""
    now = _school_now_str()
    due = conn.execute("SELECT id, scheduled_at FROM notices WHERE status='scheduled' AND scheduled_at<>'' AND scheduled_at<=?",
                       (now,)).fetchall()
    for r in due:
        conn.execute("UPDATE notices SET status='published', posted_on=? WHERE id=? AND status='scheduled'",
                     ((r["scheduled_at"] or now)[:10], r["id"]))

def live_notices(conn, audiences, limit=None):
    publish_due_notices(conn)
    sql = (f"SELECT * FROM notices WHERE {LIVE_NOTICE_SQL} AND audience IN ({','.join('?' * len(audiences))}) "
           "ORDER BY posted_on DESC, id DESC")
    if limit:
        sql += f" LIMIT {int(limit)}"
    return [dict(r) for r in conn.execute(sql, tuple(audiences)).fetchall()]

def recipient_notices(conn, audiences, role, uid, limit=None):
    notices = live_notices(conn, audiences, limit)
    sql = """SELECT title, body, created_at FROM class_notifications
             WHERE recipient_role=? AND recipient_id=? ORDER BY created_at DESC, id DESC"""
    if limit:
        sql += f" LIMIT {int(limit)}"
    personal = [{"title": r["title"], "body": r["body"], "posted_on": r["created_at"][:10]}
                for r in conn.execute(sql, (role, uid)).fetchall()]
    combined = sorted(personal + notices, key=lambda n: n.get("posted_on") or "", reverse=True)
    return [{k: strip_emoji(v) for k, v in n.items()} for n in combined[:limit]]


def _clean_schedule(value):
    """'2026-12-08T17:30' (school time) in the future, or None."""
    value = (value or "").strip()[:16]
    try:
        when = datetime.strptime(value, "%Y-%m-%dT%H:%M")
    except ValueError:
        return None
    return value if when > datetime.now() else None

def _notice_form_values(title, body, audience, color):
    title = (title or "").strip()[:140]
    body = (body or "").strip()[:2000]
    audience = audience if audience in NOTICE_AUDIENCES else "all"
    color = color if color in NOTICE_TONES else ("#8B5CF6" if not color else color[:9])
    return title, body, audience, color

def _notices_redirect(tab="all", msg="", extra=""):
    from urllib.parse import quote
    q = f"?tab={tab}" + (f"&msg={quote(msg)}" if msg else "") + extra
    return RedirectResponse("/admin/notifications" + q, status_code=303)

@app.get("/admin/notifications", response_class=HTMLResponse)
def admin_notifications(request: Request, tab: str = "all", q: str = "", audience: str = "", date_from: str = "",
                        date_to: str = "", edit: int = 0, msg: str = ""):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    tab = tab if tab in ("all", "sent", "scheduled", "drafts") else "all"
    with get_db() as conn:
        publish_due_notices(conn)
        rows = [dict(r) for r in conn.execute("SELECT * FROM notices ORDER BY id DESC").fetchall()]
        editing = dict(conn.execute("SELECT * FROM notices WHERE id=?", (edit,)).fetchone() or {}) if edit else {}
    for r in rows:
        r["status"] = r.get("status") or "published"
        r["when"] = (r.get("scheduled_at") or "") if r["status"] == "scheduled" else (r.get("posted_on") or "")
    counts = {"all": len(rows), "sent": sum(r["status"] == "published" for r in rows),
              "scheduled": sum(r["status"] == "scheduled" for r in rows),
              "drafts": sum(r["status"] in ("draft", "cancelled") for r in rows)}
    want = {"sent": ("published",), "scheduled": ("scheduled",), "drafts": ("draft", "cancelled")}.get(tab)
    shown = [r for r in rows if not want or r["status"] in want]
    needle = q.strip().lower()
    if needle:
        shown = [r for r in shown if needle in (r["title"] or "").lower() or needle in (r["body"] or "").lower()
                 or needle in (r.get("created_by") or "").lower()]
    if audience in NOTICE_AUDIENCES:
        shown = [r for r in shown if r["audience"] == audience]
    if date_from:
        shown = [r for r in shown if (r["when"] or "")[:10] >= date_from[:10]]
    if date_to:
        shown = [r for r in shown if (r["when"] or "")[:10] <= date_to[:10]]
    if tab == "scheduled":
        shown.sort(key=lambda r: r["when"])
    return templates.TemplateResponse("admin_notifications.html", admin_ctx(
        request, a, "notifications", notices=shown, counts=counts, tab=tab, q=q, audience=audience,
        date_from=date_from, date_to=date_to, editing=editing or None, msg=msg, audiences=NOTICE_AUDIENCES, tones=NOTICE_TONES,
        now_local=_school_now_str(), filtered=bool(needle or audience or date_from or date_to)))

@app.post("/admin/notifications")
def admin_notification_create(request: Request, title: str = Form(...), body: str = Form(""),
                               audience: str = Form("all"), color: str = Form("#8B5CF6"),
                               action: str = Form("send"), schedule_at: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    title, body, audience, color = _notice_form_values(title, body, audience, color)
    if not title:
        return _notices_redirect("all", "Give the notification a title.")
    status, when = "published", ""
    if action == "schedule":
        when = _clean_schedule(schedule_at)
        if not when:
            return _notices_redirect("all", "Pick a date and time in the future to schedule it.")
        status = "scheduled"
    elif action == "draft":
        status = "draft"
    with get_db() as conn:
        conn.execute("INSERT INTO notices (title,body,color,audience,created_by,status,scheduled_at,posted_on) VALUES (?,?,?,?,?,?,?,?)",
            (title, body, color, audience, a["full_name"], status, when, (when or _school_now_str())[:10]))
    log_activity("admin", a["id"], a["full_name"], {"published": "post_notification", "scheduled": "schedule_notification",
                 "draft": "draft_notification"}[status], f"{title} -> {audience}" + (f" at {when}" if when else ""))
    return _notices_redirect({"published": "sent", "scheduled": "scheduled", "draft": "drafts"}[status],
        {"published": f"Sent to {NOTICE_AUDIENCES[audience].lower()}.", "scheduled": f"Scheduled for {when.replace('T', ' ')}.",
         "draft": "Saved as a draft."}[status])

@app.post("/admin/notifications/{notice_id}/update")
def admin_notification_update(request: Request, notice_id: int, title: str = Form(...), body: str = Form(""),
                               audience: str = Form("all"), color: str = Form("#8B5CF6"),
                               action: str = Form("save"), schedule_at: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    title, body, audience, color = _notice_form_values(title, body, audience, color)
    if not title:
        return _notices_redirect("all", "Give the notification a title.", f"&edit={notice_id}")
    with get_db() as conn:
        n = conn.execute("SELECT * FROM notices WHERE id=?", (notice_id,)).fetchone()
        if not n:
            return _notices_redirect("all", "That notification no longer exists.")
        status, when, posted = (n["status"] or "published"), (n["scheduled_at"] or ""), n["posted_on"]
        if action == "send":
            status, when, posted = "published", "", _school_now_str()[:10]
        elif action == "schedule":
            when = _clean_schedule(schedule_at)
            if not when:
                return _notices_redirect("all", "Pick a date and time in the future to schedule it.", f"&edit={notice_id}")
            status, posted = "scheduled", when[:10]
        elif action == "draft":
            status, when = "draft", ""
        conn.execute("""UPDATE notices SET title=?, body=?, audience=?, color=?, status=?, scheduled_at=?, posted_on=?,
                        updated_on=?, updated_by=? WHERE id=?""",
                     (title, body, audience, color, status, when, posted, _school_now_str().replace("T", " "), a["full_name"], notice_id))
    log_activity("admin", a["id"], a["full_name"], "edit_notification", f"{title} ({status})")
    return _notices_redirect({"published": "sent", "scheduled": "scheduled"}.get(status, "drafts"), "Changes saved.")

@app.post("/admin/notifications/{notice_id}/duplicate")
def admin_notification_duplicate(request: Request, notice_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        n = conn.execute("SELECT * FROM notices WHERE id=?", (notice_id,)).fetchone()
        if not n:
            return _notices_redirect("all", "That notification no longer exists.")
        cur = conn.execute("INSERT INTO notices (title,body,color,audience,created_by,status,scheduled_at,posted_on) VALUES (?,?,?,?,?,'draft','',?)",
                           (("Copy of " + (n["title"] or ""))[:140], n["body"], n["color"], n["audience"], a["full_name"], _school_now_str()[:10]))
        new_id = cur.lastrowid
    log_activity("admin", a["id"], a["full_name"], "duplicate_notification", n["title"] or str(notice_id))
    return _notices_redirect("drafts", "Copied as a draft. Edit it, then send or schedule.", f"&edit={new_id}")

@app.post("/admin/notifications/{notice_id}/reschedule")
def admin_notification_reschedule(request: Request, notice_id: int, schedule_at: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    when = _clean_schedule(schedule_at)
    if not when:
        return _notices_redirect("scheduled", "Pick a date and time in the future.")
    with get_db() as conn:
        conn.execute("UPDATE notices SET status='scheduled', scheduled_at=?, posted_on=?, updated_on=?, updated_by=? WHERE id=? AND status IN ('scheduled','cancelled','draft')",
                     (when, when[:10], _school_now_str().replace("T", " "), a["full_name"], notice_id))
    log_activity("admin", a["id"], a["full_name"], "reschedule_notification", f"{notice_id} -> {when}")
    return _notices_redirect("scheduled", f"Rescheduled for {when.replace('T', ' ')}.")

@app.post("/admin/notifications/{notice_id}/cancel")
def admin_notification_cancel(request: Request, notice_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("UPDATE notices SET status='cancelled', updated_on=?, updated_by=? WHERE id=? AND status='scheduled'",
                     (_school_now_str().replace("T", " "), a["full_name"], notice_id))
    log_activity("admin", a["id"], a["full_name"], "cancel_notification", str(notice_id))
    return _notices_redirect("drafts", "Scheduled send cancelled. It is kept in Drafts.")

@app.post("/admin/notifications/{notice_id}/delete")
def admin_notification_delete(request: Request, notice_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        n = conn.execute("SELECT title FROM notices WHERE id=?", (notice_id,)).fetchone()
        conn.execute("DELETE FROM notices WHERE id=?", (notice_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_notification", n["title"] if n else str(notice_id))
    return _notices_redirect(request.query_params.get("tab", "all"), "Deleted.")

# ── ADMIN: TEACHER ATTENDANCE ────────────────────────────────
@app.get("/admin/teacher-attendance", response_class=HTMLResponse)
def admin_teacher_attendance(request: Request, att_date: str = "", teacher_id: str = "",
                             saved: str = "", error: str = ""):
    """Daily class-wise overview: every teacher's scheduled classes on the date, each
    marked, frozen and (Admin only) unlocked independently, with change history."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    att_date = _valid_date(att_date)
    tid = int(teacher_id) if teacher_id.isdigit() else None
    with get_db() as conn:
        sessions = sessions_for(conn, att_date, tid)
        history = {s["key"]: session_history(conn, s["timetable_id"], s["class_id"], att_date) for s in sessions}
        by_teacher = defaultdict(list)
        for s in sessions:
            by_teacher[s["teacher_name"]].append(s)
        teachers = [dict(r) for r in conn.execute("SELECT * FROM teachers ORDER BY full_name").fetchall()]
        existing = {r["teacher_id"]: dict(r) for r in conn.execute(
            "SELECT * FROM teacher_attendance WHERE att_date=?", (att_date,)).fetchall()}
        for t in teachers:
            e = existing.get(t["id"])
            t["att_status"] = e["status"] if e else "present"
            t["att_notes"] = e["notes"] if e else ""
        recent = [dict(r) for r in conn.execute(
            """SELECT ta.*, t.full_name FROM teacher_attendance ta
               JOIN teachers t ON ta.teacher_id=t.id ORDER BY ta.att_date DESC, t.full_name LIMIT 30""").fetchall()]
    day = datetime.strptime(att_date, "%Y-%m-%d")
    return templates.TemplateResponse("admin_teacher_attendance.html", admin_ctx(request, a, "teacher_attendance",
        teachers=teachers, att_date=att_date, recent=recent, sessions=sessions, by_teacher=dict(by_teacher),
        history=history, f_teacher=tid, weekday=day.strftime("%A"), saved=saved, error=error,
        prev_date=(day - timedelta(days=1)).strftime("%Y-%m-%d"), next_date=(day + timedelta(days=1)).strftime("%Y-%m-%d"),
        back_query=f"att_date={att_date}" + (f"&teacher_id={tid}" if tid else "")))

def _admin_session_back(form):
    back = form.get("back") or ""
    return "/admin/teacher-attendance?" + (back if all(ch.isalnum() or ch in "=&_-" for ch in back) else "")

@app.post("/admin/attendance/session")
async def admin_attendance_session(request: Request):
    """Admin marks/edits one class session (unless frozen), optionally freezing it."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    back = _admin_session_back(form)
    att_date = _valid_date(form.get("att_date"))
    tt, cid = form.get("timetable_id") or "0", form.get("class_id") or "0"
    with get_db() as conn:
        session, error = find_session(conn, int(tt) if tt.isdigit() else 0, int(cid) if cid.isdigit() else 0, att_date)
        if not error:
            error = save_session(conn, session, form, "admin", a["full_name"], form.get("action") == "freeze")
    if error:
        return RedirectResponse(f"{back}&error={quote(error)}", status_code=303)
    log_activity("admin", a["id"], a["full_name"], "mark_attendance", f"{session['subject']} {session['start_time']} on {att_date}")
    return RedirectResponse(f"{back}&saved=1#sess-{session['key']}", status_code=303)

@app.post("/admin/attendance/unlock")
async def admin_attendance_unlock(request: Request):
    """Admin-only: unfreeze one class session so its attendance can be corrected."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    back = _admin_session_back(form)
    att_date = _valid_date(form.get("att_date"))
    tt, cid = form.get("timetable_id") or "0", form.get("class_id") or "0"
    with get_db() as conn:
        session, error = find_session(conn, int(tt) if tt.isdigit() else 0, int(cid) if cid.isdigit() else 0, att_date)
        if not error:
            set_session_lock(conn, session, False, "admin", a["full_name"])
    if error:
        return RedirectResponse(f"{back}&error={quote(error)}", status_code=303)
    log_activity("admin", a["id"], a["full_name"], "unlock_attendance", f"{session['subject']} {session['start_time']} on {att_date}")
    return RedirectResponse(f"{back}&saved=1#sess-{session['key']}", status_code=303)

# ── ADMIN: STUDENT ATTENDANCE REPORTS ────────────────────────
# Analytics over the attendance that teachers (and admins) mark per class: rates per
# student, daily trend, low-attendance list, history of changes, CSV/Excel and PDF
# (print) downloads, and a one-click note to parents of students below the threshold.
def _attendance_report(conn, date_from, date_to, class_id=None, q="", status=""):
    where, args = ["a.att_date BETWEEN ? AND ?", "a.status <> 'cancelled'"], [date_from, date_to]
    if class_id:
        where.append("a.class_id=?"); args.append(class_id)
    if status in ("present", "late", "absent"):
        where.append("a.status=?"); args.append(status)
    rows = [dict(r) for r in conn.execute(f"""SELECT a.student_id, a.class_id, a.att_date, a.status, a.start_time, a.marked_by, a.notes,
            s.full_name, s.member_id, s.grade, c.name AS class_name
        FROM attendance a JOIN students s ON s.id=a.student_id LEFT JOIN classes c ON c.id=a.class_id
        WHERE {' AND '.join(where)} ORDER BY a.att_date DESC, s.full_name""", args).fetchall()]
    if q:
        needle = q.lower()
        rows = [r for r in rows if needle in (r["full_name"] or "").lower() or needle in (r["member_id"] or "").lower()]
    per = {}
    days = defaultdict(lambda: {"present": 0, "late": 0, "absent": 0})
    for r in rows:
        p = per.setdefault(r["student_id"], {"id": r["student_id"], "name": r["full_name"], "member_id": r["member_id"] or "",
                                            "grade": r["grade"] or "", "classes": set(), "present": 0, "late": 0, "absent": 0,
                                            "last_absent": ""})
        p["classes"].add(r["class_name"] or "—")
        p[r["status"]] = p.get(r["status"], 0) + 1
        if r["status"] == "absent" and r["att_date"] > p["last_absent"]:
            p["last_absent"] = r["att_date"]
        days[r["att_date"]][r["status"]] += 1
    students = []
    for p in per.values():
        total = p["present"] + p["late"] + p["absent"]
        p["total"] = total
        p["rate"] = round((p["present"] + p["late"]) / total * 100) if total else None
        p["classes"] = ", ".join(sorted(p["classes"]))
        students.append(p)
    students.sort(key=lambda p: (p["rate"] if p["rate"] is not None else 101, p["name"] or ""))
    trend = []
    for d in sorted(days):
        v = days[d]; t = v["present"] + v["late"] + v["absent"]
        trend.append({"date": d, "rate": round((v["present"] + v["late"]) / t * 100) if t else 0, "total": t, **v})
    marks = len(rows)
    attended = sum(1 for r in rows if r["status"] in ("present", "late"))
    summary = {"marks": marks, "rate": round(attended / marks * 100) if marks else None,
               "absent": sum(1 for r in rows if r["status"] == "absent"), "late": sum(1 for r in rows if r["status"] == "late"),
               "students": len(students)}
    return rows, students, trend, summary

def _report_params(date_from, date_to, class_id):
    today = date.today()
    try:
        d_to = datetime.strptime(date_to, "%Y-%m-%d").date() if date_to else today
    except ValueError:
        d_to = today
    try:
        d_from = datetime.strptime(date_from, "%Y-%m-%d").date() if date_from else d_to - timedelta(days=29)
    except ValueError:
        d_from = d_to - timedelta(days=29)
    if d_from > d_to:
        d_from, d_to = d_to, d_from
    cid = int(class_id) if str(class_id).isdigit() else None
    return d_from.isoformat(), d_to.isoformat(), cid

@app.get("/admin/attendance-report", response_class=HTMLResponse)
def admin_attendance_report(request: Request, date_from: str = "", date_to: str = "", class_id: str = "", q: str = "",
                            status: str = "", threshold: int = 75, msg: str = ""):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    date_from, date_to, cid = _report_params(date_from, date_to, class_id)
    threshold = max(1, min(100, threshold))
    with get_db() as conn:
        rows, students, trend, summary = _attendance_report(conn, date_from, date_to, cid, q.strip(), status)
        classes = [dict(r) for r in conn.execute("SELECT id, name FROM classes ORDER BY name").fetchall()]
        changes = [dict(r) for r in conn.execute("""SELECT au.*, s.full_name, c.name AS class_name FROM attendance_audit au
                LEFT JOIN students s ON s.id=au.student_id LEFT JOIN classes c ON c.id=au.class_id
                WHERE au.att_date BETWEEN ? AND ? ORDER BY au.id DESC LIMIT 25""", (date_from, date_to)).fetchall()]
    low = [p for p in students if p["rate"] is not None and p["rate"] < threshold]
    query = urlencode({k: v for k, v in {"date_from": date_from, "date_to": date_to, "class_id": cid or "", "q": q, "status": status}.items() if v})
    return templates.TemplateResponse("admin_attendance_report.html", admin_ctx(request, a, "attendance_report",
        students=students, trend=trend, summary=summary, classes=classes, changes=changes, low=low,
        date_from=date_from, date_to=date_to, f_class=cid, q=q, status=status, threshold=threshold, msg=msg,
        query=query, recent=rows[:200]))

@app.get("/admin/attendance-report/export")
def admin_attendance_export(request: Request, date_from: str = "", date_to: str = "", class_id: str = "", q: str = "",
                            status: str = "", kind: str = "students"):
    """CSV that opens directly in Excel (UTF-8 with BOM): per-student summary or every mark."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    date_from, date_to, cid = _report_params(date_from, date_to, class_id)
    with get_db() as conn:
        rows, students, trend, _ = _attendance_report(conn, date_from, date_to, cid, q.strip(), status)
    buf = io.StringIO()
    w = csv.writer(buf)
    if kind == "marks":
        w.writerow(["Date", "Time", "Student", "Student ID", "Class", "Status", "Marked by", "Remarks"])
        for r in rows:
            w.writerow([r["att_date"], r["start_time"] or "", r["full_name"], r["member_id"] or "", r["class_name"] or "",
                        r["status"].title(), r["marked_by"] or "", r["notes"] or ""])
    elif kind == "daily":
        w.writerow(["Date", "Present", "Late", "Absent", "Total Marked", "Attendance %"])
        for d in trend:
            total_d = (d.get("present") or 0) + (d.get("late") or 0) + (d.get("absent") or 0)
            w.writerow([d["date"], d.get("present", 0), d.get("late", 0), d.get("absent", 0), total_d, d.get("rate", "")])
    else:
        w.writerow(["Student", "Student ID", "Grade", "Classes", "Present", "Late", "Absent", "Classes marked", "Attendance %", "Standing", "Last absence"])
        for p in students:
            rate = p["rate"]
            standing = "No data" if rate is None else ("At Risk" if rate < 75 else ("Watch" if rate < 90 else "On Track"))
            w.writerow([p["name"], p["member_id"], p["grade"], p["classes"], p["present"], p["late"], p["absent"], p["total"],
                        "" if rate is None else rate, standing, p["last_absent"]])
    log_activity("admin", a["id"], a["full_name"], "export_attendance", f"{kind} {date_from}..{date_to}")
    name = f"attendance-{kind}-{date_from}-to-{date_to}.csv"
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})

@app.post("/admin/attendance-report/alert")
async def admin_attendance_alert(request: Request):
    """Send a note to the parents of the selected low-attendance students."""
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    ids = [int(x) for x in form.getlist("student_ids") if str(x).isdigit()]
    back = form.get("back") or ""
    back = back if all(ch.isalnum() or ch in "=&_-%.+" for ch in back) else ""
    sent = 0
    with get_db() as conn:
        for sid in ids[:200]:
            st = conn.execute("SELECT full_name FROM students WHERE id=?", (sid,)).fetchone()
            if not st:
                continue
            rate = form.get(f"rate_{sid}") or ""
            first = (st["full_name"] or "Your child").split(" ")[0]
            for r in conn.execute("SELECT parent_id FROM parent_students WHERE student_id=?", (sid,)).fetchall():
                notify_user(conn, "parent", r["parent_id"], f"{first}'s attendance needs attention",
                            (f"Attendance is {rate}% for the selected period. " if rate else "") +
                            "Regular attendance makes a big difference. Please talk to us on the Help Desk if anything is getting in the way.")
                sent += 1
    log_activity("admin", a["id"], a["full_name"], "attendance_parent_alert", f"{len(ids)} student(s), {sent} parent note(s)")
    return RedirectResponse(f"/admin/attendance-report?{back}&msg=" + quote(f"Sent {sent} note(s) to parents."), status_code=303)

@app.post("/admin/teacher-attendance")
async def admin_teacher_attendance_save(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    form = await request.form()
    att_date = form.get("att_date") or date.today().strftime("%Y-%m-%d")
    with get_db() as conn:
        teacher_ids = [r["id"] for r in conn.execute("SELECT id FROM teachers").fetchall()]
        for tid in teacher_ids:
            status = form.get(f"status_{tid}", "present")
            notes = form.get(f"notes_{tid}", "")
            conn.execute("""INSERT INTO teacher_attendance (teacher_id,att_date,status,notes,marked_by)
                VALUES (?,?,?,?,?)
                ON CONFLICT(teacher_id,att_date) DO UPDATE SET
                    status=excluded.status, notes=excluded.notes,
                    marked_by=excluded.marked_by, marked_at=datetime('now')""",
                (tid, att_date, status, notes, a["full_name"]))
    log_activity("admin", a["id"], a["full_name"], "mark_teacher_attendance", f"{att_date} ({len(teacher_ids)} teachers)")
    return RedirectResponse(f"/admin/teacher-attendance?att_date={att_date}", status_code=303)

# ── PARENT BILLS ─────────────────────────────────────────────
def bills_query(conn, where="", params=()):
    rows = [dict(r) for r in conn.execute(f"""SELECT b.*, p.full_name as parent_name, p.email as parent_email,
            s.full_name as student_name FROM parent_bills b
        LEFT JOIN parents p ON p.id=b.parent_id LEFT JOIN students s ON s.id=b.student_id
        {where} ORDER BY b.created_at DESC, b.id DESC""", params).fetchall()]
    today = date.today().strftime("%Y-%m-%d")
    for b in rows:
        b["overdue"] = b["status"] != "paid" and bool(b["due_date"]) and b["due_date"] < today
    return rows

@app.get("/admin/bills", response_class=HTMLResponse)
def admin_bills(request: Request, status: str = "", student_id: int = 0):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    conds, params = [], []
    if status in ("paid", "unpaid"): conds.append("b.status=?"); params.append(status)
    if student_id: conds.append("b.student_id=?"); params.append(student_id)
    with get_db() as conn:
        bills = bills_query(conn, ("WHERE " + " AND ".join(conds)) if conds else "", params)
        parents = [dict(r) for r in conn.execute("SELECT id, full_name, email FROM parents ORDER BY full_name").fetchall()]
        links = [dict(r) for r in conn.execute(
            """SELECT ps.parent_id, s.id as student_id, s.full_name FROM parent_students ps
               JOIN students s ON s.id=ps.student_id ORDER BY s.full_name""").fetchall()]
        totals = bill_totals(conn)
    return templates.TemplateResponse("admin_bills.html", admin_ctx(request, a, "bills",
        bills=bills, parents=parents, links=links, totals=totals, f_status=status, f_student=student_id,
        error=request.query_params.get("error"), success=request.query_params.get("success")))

@app.post("/admin/bills")
def admin_bill_create(request: Request, parent_id: int = Form(...), student_id: int = Form(...),
                      title: str = Form(...), amount: str = Form(...), due_date: str = Form(""), notes: str = Form("")):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    try:
        amt = round(float(amount), 2)
    except ValueError:
        amt = -1
    if amt <= 0 or not title.strip():
        return RedirectResponse(f"/admin/bills?error={quote('Enter a title and an amount greater than 0.')}", status_code=303)
    with get_db() as conn:
        if not conn.execute("SELECT 1 FROM parent_students WHERE parent_id=? AND student_id=?", (parent_id, student_id)).fetchone():
            return RedirectResponse(f"/admin/bills?error={quote('That student is not linked to the selected parent.')}", status_code=303)
        cur = conn.execute("""INSERT INTO parent_bills (parent_id,student_id,title,amount,due_date,notes,created_by)
            VALUES (?,?,?,?,?,?,?)""", (parent_id, student_id, title.strip(), amt, due_date, notes.strip(), a["full_name"]))
        bill_no = f"PB-{cur.lastrowid:05d}"
        conn.execute("UPDATE parent_bills SET bill_no=? WHERE id=?", (bill_no, cur.lastrowid))
        s = conn.execute("SELECT full_name FROM students WHERE id=?", (student_id,)).fetchone()
        notify_user(conn, "parent", parent_id, f"New Parent Bill {bill_no}: {title.strip()}",
            f"₹{amt:,.2f} for {s['full_name'] if s else 'your child'}" + (f" · due {due_date}" if due_date else ""))
    log_activity("admin", a["id"], a["full_name"], "create_parent_bill", f"{bill_no} ₹{amt:,.2f}")
    return RedirectResponse(f"/admin/bills?success={quote('Parent Bill ' + bill_no + ' created.')}", status_code=303)

@app.post("/admin/bills/{bill_id}/status")
def admin_bill_status(request: Request, bill_id: int, status: str = Form(...)):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    status = "paid" if status == "paid" else "unpaid"
    with get_db() as conn:
        conn.execute("UPDATE parent_bills SET status=?, paid_on=? WHERE id=?",
            (status, date.today().strftime("%Y-%m-%d") if status == "paid" else "", bill_id))
    log_activity("admin", a["id"], a["full_name"], "parent_bill_status", f"bill #{bill_id} -> {status}")
    return RedirectResponse(request.headers.get("referer") or "/admin/bills", status_code=303)

@app.post("/admin/bills/{bill_id}/delete")
def admin_bill_delete(request: Request, bill_id: int):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        conn.execute("DELETE FROM parent_bills WHERE id=?", (bill_id,))
    log_activity("admin", a["id"], a["full_name"], "delete_parent_bill", f"bill #{bill_id}")
    return RedirectResponse("/admin/bills", status_code=303)

@app.get("/parent/bills", response_class=HTMLResponse)
def parent_bills(request: Request, student_id: int = 0):
    pa = get_parent(request)
    if not pa: return RedirectResponse("/parent/login")
    children = get_parent_children(pa["id"])
    sel = next((c for c in children if c["id"] == student_id), None)
    with get_db() as conn:
        where, params = "WHERE b.parent_id=?", [pa["id"]]
        if sel: where += " AND b.student_id=?"; params.append(sel["id"])
        bills = bills_query(conn, where, params)
    totals = {"paid": sum(b["amount"] for b in bills if b["status"] == "paid"),
              "pending": sum(b["amount"] for b in bills if b["status"] != "paid")}
    return templates.TemplateResponse("parent_bills.html", {"request": request, "parent": pa, "page": "bills",
        "children": children, "sel": sel, "bills": bills, "totals": totals})

# ── ADMIN: ANALYTICS ─────────────────────────────────────────
@app.get("/admin/analytics", response_class=HTMLResponse)
def admin_analytics(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        teachers = [dict(r) for r in conn.execute("SELECT * FROM teachers WHERE status='active' ORDER BY full_name").fetchall()]
        for t in teachers:
            t["hours"] = teaching_hours(conn, t)
            t["n_students"] = len(teacher_students(conn, t["id"]))
            fb = conn.execute("SELECT COUNT(*) c, AVG(rating) r FROM teacher_feedback WHERE teacher_id=?", (t["id"],)).fetchone()
            t["rating"] = round(fb["r"], 1) if fb["r"] else None
        class_att = []
        for c in conn.execute("SELECT id, name FROM classes ORDER BY name").fetchall():
            rows = conn.execute("SELECT status FROM attendance WHERE class_id=?", (c["id"],)).fetchall()
            n = conn.execute("SELECT COUNT(*) c FROM class_students WHERE class_id=?", (c["id"],)).fetchone()["c"]
            sessions = conn.execute("SELECT COUNT(DISTINCT att_date) c FROM attendance WHERE class_id=?", (c["id"],)).fetchone()["c"]
            class_att.append({"name": c["name"], "students": n, "sessions": sessions, **attendance_summary(rows)})
        overall_att = attendance_summary(conn.execute("SELECT status FROM attendance").fetchall())
        hw = conn.execute("SELECT COUNT(*) n, SUM(CASE WHEN status='submitted' THEN 1 ELSE 0 END) d FROM homework").fetchone()
        revenue = bill_totals(conn)
        today = date.today()
        months = []
        for i in range(5, -1, -1):
            y, m = divmod(today.year * 12 + today.month - 1 - i, 12)
            months.append(f"{y}-{m + 1:02d}")
        by_month = {r["m"]: r["amt"] for r in conn.execute(
            """SELECT substr(paid_on,1,7) m, SUM(amount) amt FROM parent_bills
               WHERE status='paid' AND paid_on!='' GROUP BY m""").fetchall()}
        revenue_months = [{"label": datetime.strptime(m, "%Y-%m").strftime("%b %Y"), "amount": by_month.get(m, 0)} for m in months]
    max_rev = max([m["amount"] for m in revenue_months] + [1])
    return templates.TemplateResponse("admin_analytics.html", admin_ctx(request, a, "analytics",
        teachers=teachers, class_att=class_att, overall_att=overall_att, revenue=revenue,
        revenue_months=revenue_months, max_rev=max_rev,
        hw_total=hw["n"] or 0, hw_done=hw["d"] or 0,
        total_hours=round(sum(t["hours"]["taught_hours"] for t in teachers), 1)))

# ── ADMIN: ACTIVITY LOG ──────────────────────────────────────
@app.get("/admin/activity", response_class=HTMLResponse)
def admin_activity(request: Request):
    a = get_admin(request)
    if not a: return RedirectResponse("/admin/login")
    with get_db() as conn:
        log = [dict(r) for r in conn.execute("SELECT * FROM activity_log ORDER BY id DESC LIMIT 200").fetchall()]
    return templates.TemplateResponse("admin_activity.html", admin_ctx(request, a, "activity", log=log))

# ── TEACHER DASHBOARD DATA ───────────────────────────────────
AVATAR_PALETTE = [
    ("#7c3aed", "#a78bfa"), ("#2563eb", "#60a5fa"), ("#06b6d4", "#67e8f9"),
    ("#10b981", "#6ee7b7"), ("#f59e0b", "#fcd34d"), ("#8b5cf6", "#c4b5fd"),
    ("#ec4899", "#f9a8d4"), ("#14b8a6", "#5eead4"),
]
WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

def student_colors(sid):
    return list(AVATAR_PALETTE[sid % len(AVATAR_PALETTE)])

def display_name(row):
    name = (row["full_name"] or "").strip()
    if name: return name
    return row["email"] or f"Student #{row['id']}"

def initials(name):
    parts = [p for p in name.split() if p]
    return "".join(p[0] for p in parts[:2]).upper() if parts else "?"

def _placeholders(ids):
    return ",".join("?" * len(ids))

ATT_STATUSES = ("present", "absent", "late", "cancelled")
ATT_LABELS = {"present": "Present", "absent": "Absent", "late": "Late", "cancelled": "Cancelled"}
ENROL_STATUSES = ("active", "paused", "completed", "dropped")

def teacher_enrol_sql(alias="e"):
    """SQL condition: enrolment `alias` is taught by the teacher bound to the two `?`
    params — either assigned on the enrolment itself, or (when the enrolment names no
    teacher) via the class's teacher list."""
    return (f"({alias}.teacher_id=? OR ({alias}.teacher_id IS NULL AND {alias}.class_id IN "
            f"(SELECT class_id FROM class_teachers WHERE teacher_id=?)))")

def teacher_class_ids(conn, teacher_id):
    """Classes this teacher teaches: as a class teacher, or on any student's enrolment."""
    return list(request_memo(("teacher_class_ids", teacher_id), lambda: _teacher_class_ids(conn, teacher_id)))

def _teacher_class_ids(conn, teacher_id):
    return [r["class_id"] for r in conn.execute(
        """SELECT class_id FROM class_teachers WHERE teacher_id=?
           UNION SELECT class_id FROM class_students WHERE teacher_id=? AND status='active'""",
        (teacher_id, teacher_id)).fetchall()]

def teacher_students(conn, teacher_id):
    """Only students whose active enrolment is taught by this teacher — each student
    once, even if they take several of the teacher's courses."""
    return [dict(r) for r in conn.execute(
        f"""SELECT DISTINCT s.id,s.full_name,s.member_id,s.avatar_emoji,s.email,s.grade,s.dob,s.joined_on,
            s.total_points,s.coins,s.level,s.streak,s.mood FROM students s JOIN class_students e ON e.student_id=s.id
            WHERE {teacher_enrol_sql()} AND e.status='active' AND s.status='active'
            ORDER BY s.full_name""", (teacher_id, teacher_id)).fetchall()]

def teacher_owns_student(conn, teacher_id, student_id):
    return conn.execute(
        f"SELECT 1 FROM class_students e WHERE e.student_id=? AND e.status='active' AND {teacher_enrol_sql()}",
        (student_id, teacher_id, teacher_id)).fetchone() is not None

SLOT_SELECT = """SELECT t.*, p.start_time, p.end_time, p.start_time AS slot, p.end_time AS period_end,
        p.name AS period_name, c.name AS class_name, tc.full_name AS teacher_name,
        s.full_name AS student_name, e.start_date AS enrol_start
    FROM timetable t LEFT JOIN periods p ON p.id=t.period_id LEFT JOIN classes c ON c.id=t.class_id
    LEFT JOIN teachers tc ON tc.id=t.teacher_id LEFT JOIN students s ON s.id=t.student_id
    LEFT JOIN class_students e ON e.class_id=t.class_id AND e.student_id=t.student_id
    WHERE (t.student_id IS NULL OR (e.status='active' AND s.status='active'))"""

def slot_rows(conn, where="1=1", params=()):
    """Timetable slots with times, course, teacher and (for one-to-one enrolment
    slots) the student. Slots of paused/ended enrolments are left out."""
    rows = [dict(r) for r in conn.execute(f"{SLOT_SELECT} AND ({where}) ORDER BY p.start_time", params).fetchall()]
    for r in rows:
        # timetable.slot is an old column (usually empty) with the same name as the period's
        # start time; always show the period's real start time.
        r["slot"] = r.get("start_time") or (r.get("slot") if r.get("slot") not in (None, "None") else "") or ""
        r["period_end"] = r.get("end_time") or r.get("period_end") or ""
        r["duration_mins"] = _minutes_between(r["start_time"], r["end_time"])
        r["duration"] = fmt_duration(r["duration_mins"])
    return rows

def teacher_timetable(conn, teacher_id):
    """This teacher's own slots: assigned to them, or class-wide slots of their
    classes that don't name a teacher. Each row says who it's for (`who`)."""
    rows = slot_rows(conn, "t.teacher_id=? OR (t.teacher_id IS NULL AND t.class_id IN "
                     "(SELECT class_id FROM class_teachers WHERE teacher_id=?))", (teacher_id, teacher_id))
    rosters = {}   # the same class slot repeats on several weekdays: look its students up once
    for r in rows:
        if r["student_name"]:
            r["who"] = r["student_name"]
        else:
            k = (r["class_id"], r.get("teacher_id"))
            if k not in rosters:
                rosters[k] = [s["full_name"] for s in session_students(conn, r, None)]
            names = rosters[k]
            r["who"] = ", ".join(names) if 0 < len(names) <= 3 else f"Group · {len(names)} student(s)"
    return rows

def _minutes_between(start, end):
    try:
        sh, sm = map(int, (start or "").split(":")[:2]); eh, em = map(int, (end or "").split(":")[:2])
    except ValueError:
        return 60
    mins = (eh * 60 + em) - (sh * 60 + sm)
    return mins if mins > 0 else 60

def fmt_duration(mins):
    h, m = divmod(int(mins or 0), 60)
    if h and m: return f"{h}h {m}m"
    return f"{h}h" if h else f"{m}m"

def session_students(conn, slot, att_date):
    """Who a scheduled slot is for: its one student (one-to-one enrolment slot), or
    every active enrolment of the class taught by the slot's teacher. With a date,
    enrolments that haven't started yet are left out."""
    date_cond, params = "", []
    if att_date:
        date_cond = " AND (e.start_date IS NULL OR e.start_date='' OR e.start_date<=?)"
        params = [att_date]
    if slot.get("student_id"):
        return [dict(r) for r in conn.execute(
            f"""SELECT s.id, s.full_name, s.email FROM students s JOIN class_students e
                ON e.student_id=s.id AND e.class_id=? WHERE s.id=? AND e.status='active' AND s.status='active'{date_cond}""",
            [slot["class_id"], slot["student_id"], *params]).fetchall()]
    teacher_cond, tparams = "", []
    if slot.get("teacher_id"):
        teacher_cond = " AND (e.teacher_id IS NULL OR e.teacher_id=?)"
        tparams = [slot["teacher_id"]]
    # Students who have their own one-to-one slots in this class follow those instead.
    return [dict(r) for r in conn.execute(
        f"""SELECT s.id, s.full_name, s.email FROM students s JOIN class_students e ON e.student_id=s.id
            WHERE e.class_id=? AND e.status='active' AND s.status='active'{teacher_cond}{date_cond}
              AND NOT EXISTS (SELECT 1 FROM timetable x WHERE x.class_id=e.class_id AND x.student_id=s.id)
            ORDER BY s.full_name""", [slot["class_id"], *tparams, *params]).fetchall()]

def sessions_for(conn, att_date, teacher_id=None):
    """Every class scheduled on `att_date` (one card per timetable slot), with its
    students and their saved attendance — the basis of class-wise attendance."""
    weekday = datetime.strptime(att_date, "%Y-%m-%d").strftime("%a")
    where, params = "t.day=? AND t.class_id IS NOT NULL", [weekday]
    if teacher_id:
        where += (" AND (t.teacher_id=? OR (t.teacher_id IS NULL AND t.class_id IN "
                  "(SELECT class_id FROM class_teachers WHERE teacher_id=?)))")
        params += [teacher_id, teacher_id]
    out = []
    for slot in slot_rows(conn, where, params):
        if slot.get("enrol_start") and slot["enrol_start"] > att_date:
            continue
        out.append(build_session(conn, slot, slot["class_id"], att_date))
    out.sort(key=lambda s: (s["start_time"] or "", s["teacher_name"] or ""))
    return out

def build_session(conn, slot, class_id, att_date):
    """One class session = (timetable slot, date). `slot` is None for a class marked
    outside the timetable (timetable_id 0)."""
    tt_id = slot["id"] if slot else 0
    if slot:
        students = session_students(conn, slot, att_date)
        teacher_name = slot["teacher_name"] or request_memo(("class_teacher_names", class_id), lambda: ", ".join(
            r["full_name"] for r in conn.execute(
            """SELECT t.full_name FROM teachers t JOIN class_teachers ct ON ct.teacher_id=t.id
               WHERE ct.class_id=?""", (class_id,)).fetchall())) or "No teacher"
    else:
        students = [dict(r) for r in conn.execute(
            """SELECT s.id, s.full_name, s.email FROM students s JOIN class_students e ON e.student_id=s.id
               WHERE e.class_id=? AND e.status='active' AND s.status='active' ORDER BY s.full_name""", (class_id,)).fetchall()]
        teacher_name = ""
    recs = {r["student_id"]: dict(r) for r in conn.execute(
        "SELECT * FROM attendance WHERE timetable_id=? AND class_id=? AND att_date=?", (tt_id, class_id, att_date)).fetchall()}
    for s in students:
        r = recs.get(s["id"])
        s["record"] = r
        s["status"] = r["status"] if r else "present"
        s["rating"] = r["behavior_rating"] if r else 5
        s["notes"] = r["notes"] if r else ""
    locked = [r for r in recs.values() if r["locked"]]
    c = request_memo(("class_name", class_id), lambda: conn.execute("SELECT name FROM classes WHERE id=?", (class_id,)).fetchone())
    slot = slot or {}
    return {
        "timetable_id": tt_id, "class_id": class_id, "att_date": att_date,
        "class_name": c["name"] if c else "", "subject": slot.get("subject") or (c["name"] if c else ""),
        "start_time": slot.get("start_time") or "", "end_time": slot.get("end_time") or "",
        "duration": slot.get("duration") or "",
        "teacher_id": slot.get("teacher_id"), "teacher_name": teacher_name,
        "meeting_link": slot.get("meeting_link") or "", "is_online": slot.get("is_online"),
        "day": slot.get("day") or "", "one_to_one": bool(slot.get("student_id")),
        "students": students, "marked": len(recs), "locked": bool(locked),
        "locked_by": locked[0]["locked_by"] if locked else "", "locked_at": locked[0]["locked_at"] if locked else "",
        "key": f"{tt_id}-{class_id}-{att_date}",
    }

def audit_attendance(conn, action, rec_id, student_id, class_id, tt_id, att_date, old, new, actor_role, actor_name, detail=""):
    conn.execute("""INSERT INTO attendance_audit (attendance_id,student_id,class_id,timetable_id,att_date,action,
        old_status,new_status,detail,actor_role,actor_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (rec_id, student_id, class_id, tt_id, att_date, action, old or "", new or "", detail, actor_role, actor_name))

def save_session(conn, session, form, actor_role, actor_name, freeze=False):
    """Save status/remarks/rating for every student in ONE class session (only this
    slot on this date), recording each change in the audit history. Optionally
    freeze it afterwards. Returns an error message, or None."""
    if session["locked"]:
        return "Attendance for this class has already been submitted and is locked. Only an Admin can change it."
    if not session["students"]:
        return "No students are scheduled in this class."
    tt_id, cid, d = session["timetable_id"], session["class_id"], session["att_date"]
    corr_reason = (form.get("correction_reason") or "").strip()[:200]
    for s in session["students"]:
        sid = s["id"]
        status = form.get(f"status_{sid}") or form.get(f"status_{cid}_{sid}") or "present"
        if status not in ATT_STATUSES: status = "present"
        try: rating = max(1, min(5, int(form.get(f"rating_{sid}") or form.get(f"rating_{cid}_{sid}") or 5)))
        except ValueError: rating = 5
        notes = (form.get(f"notes_{sid}") or form.get(f"notes_{cid}_{sid}") or "").strip()[:300]
        old = s["record"]
        conn.execute("""INSERT INTO attendance (student_id,class_id,timetable_id,teacher_id,att_date,start_time,end_time,
                status,behavior_rating,notes,marked_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(student_id,class_id,att_date,timetable_id) DO UPDATE SET status=excluded.status,
                behavior_rating=excluded.behavior_rating, notes=excluded.notes, marked_by=excluded.marked_by,
                teacher_id=COALESCE(excluded.teacher_id, attendance.teacher_id), marked_at=datetime('now')""",
            (sid, cid, tt_id, session["teacher_id"], d, session["start_time"], session["end_time"],
             status, rating, notes, actor_name))
        rec_id = conn.execute("SELECT id FROM attendance WHERE student_id=? AND class_id=? AND att_date=? AND timetable_id=?",
            (sid, cid, d, tt_id)).fetchone()["id"]
        audit_detail = notes
        if old and corr_reason:
            audit_detail = f"{notes} [Reason: {corr_reason}]".strip() if notes else f"Reason: {corr_reason}"
        if not old:
            audit_attendance(conn, "marked", rec_id, sid, cid, tt_id, d, "", status, actor_role, actor_name, notes)
        elif old["status"] != status or (old["notes"] or "") != notes or old["behavior_rating"] != rating:
            audit_attendance(conn, "changed", rec_id, sid, cid, tt_id, d, old["status"], status, actor_role, actor_name, audit_detail)
        if status in ("absent", "late") and (not old or old["status"] != status):
            alert_parents_attendance(conn, sid, s.get("full_name") or "Your child", session, status, notes)
    if freeze:
        set_session_lock(conn, session, True, actor_role, actor_name)
    return None

def alert_parents_attendance(conn, student_id, student_name, session, status, remarks=""):
    """Automatic note (and email when SMTP is configured) to every parent linked to the
    student when they are marked absent or late."""
    when = session["att_date"]
    try:
        when = datetime.strptime(when, "%Y-%m-%d").strftime("%a %d %b")
    except ValueError:
        pass
    subject = session.get("subject") or session.get("class_name") or "class"
    first = (student_name or "Your child").split(" ")[0]
    title = f"{first} was {'absent from' if status == 'absent' else 'late to'} {subject}"
    time_part = f", {session.get('start_time')}" if session.get("start_time") else ""
    remark_part = f" Remark: {remarks}." if remarks else ""
    body = f"{when}{time_part}.{remark_part} If this is unexpected, please contact the school on the Help Desk."
    parents = conn.execute(
        """SELECT p.id, p.email, p.full_name FROM parent_students ps
           JOIN parents p ON p.id=ps.parent_id WHERE ps.student_id=?""",
        (student_id,),
    ).fetchall()
    for r in parents:
        notify_user(conn, "parent", r["id"], title, body)
        if email_configured() and r["email"]:
            try:
                send_email_notice(
                    r["email"],
                    f"TarvyX Attendance Alert: {title}",
                    f"Hi {r['full_name'] or 'Parent'},\n\n{title} ({when}{time_part}).{remark_part}\n"
                    "If this is unexpected, please contact the school via the Parent Portal Help Desk.\n\n— TarvyX Edu-Tech",
                )
            except Exception:
                pass

def set_session_lock(conn, session, lock, actor_role, actor_name):
    tt_id, cid, d = session["timetable_id"], session["class_id"], session["att_date"]
    conn.execute("""UPDATE attendance SET locked=?, locked_by=?, locked_at=CASE WHEN ?=1 THEN datetime('now') ELSE '' END
        WHERE timetable_id=? AND class_id=? AND att_date=?""",
        (1 if lock else 0, actor_name if lock else "", 1 if lock else 0, tt_id, cid, d))
    audit_attendance(conn, "frozen" if lock else "unlocked", None, None, cid, tt_id, d, "", "", actor_role, actor_name)

def session_history(conn, tt_id, class_id, att_date):
    return [dict(r) for r in conn.execute(
        """SELECT a.*, s.full_name FROM attendance_audit a LEFT JOIN students s ON s.id=a.student_id
           WHERE a.timetable_id=? AND a.class_id=? AND a.att_date=? ORDER BY a.id DESC""",
        (tt_id, class_id, att_date)).fetchall()]

def find_session(conn, tt_id, class_id, att_date):
    """Rebuild one session from form values, validating that the slot really is
    scheduled on that weekday. Returns (session, error)."""
    try: weekday = datetime.strptime(att_date, "%Y-%m-%d").strftime("%a")
    except ValueError: return None, "Invalid date."
    if tt_id:
        rows = slot_rows(conn, "t.id=?", (tt_id,))
        if not rows: return None, "That class slot no longer exists."
        slot = rows[0]
        if slot["day"] != weekday:
            return None, f"That class runs on {slot['day']}, not {weekday}."
        return build_session(conn, slot, slot["class_id"], att_date), None
    if not class_id: return None, "Choose a class."
    return build_session(conn, None, class_id, att_date), None

def teacher_may_mark(conn, teacher_id, session):
    if session["timetable_id"] and session["teacher_id"]:
        return session["teacher_id"] == teacher_id
    return session["class_id"] in teacher_class_ids(conn, teacher_id)

def teaching_hours(conn, teacher, tt_rows=None):
    """Scheduled hours per week (from the timetable) and hours actually taught —
    every class session this teacher has attendance for, except cancelled ones,
    timed by its own slot (or the class's usual slot length, else 1 hour)."""
    tt_rows = teacher_timetable(conn, teacher["id"]) if tt_rows is None else tt_rows
    weekly = sum(_minutes_between(r["slot"], r["period_end"]) for r in tt_rows)
    by_slot = {r["id"]: _minutes_between(r["slot"], r["period_end"]) for r in tt_rows}
    by_class = defaultdict(list)
    for r in tt_rows:
        if r["class_id"]: by_class[r["class_id"]].append(by_slot[r["id"]])
    sessions = conn.execute(
        """SELECT timetable_id, class_id, att_date, MAX(start_time) st, MAX(end_time) en,
                  SUM(CASE WHEN status!='cancelled' THEN 1 ELSE 0 END) held
           FROM attendance WHERE teacher_id=? OR (teacher_id IS NULL AND marked_by=?)
           GROUP BY timetable_id, class_id, att_date""", (teacher["id"], teacher["full_name"])).fetchall()
    taught, n = 0, 0
    for srow in sessions:
        if not srow["held"]:
            continue
        n += 1
        if srow["st"] and srow["en"]:
            taught += _minutes_between(srow["st"], srow["en"])
        elif srow["timetable_id"] in by_slot:
            taught += by_slot[srow["timetable_id"]]
        else:
            usual = by_class.get(srow["class_id"])
            taught += round(sum(usual) / len(usual)) if usual else 60
    return {"weekly_hours": round(weekly / 60, 1), "taught_hours": round(taught / 60, 1),
            "sessions": n, "weekly_slots": len(tt_rows)}

def bill_totals(conn, student_ids=None):
    """Parent Bill amounts: collected (paid) vs pending, optionally for some students."""
    totals = {"paid": 0.0, "pending": 0.0, "paid_count": 0, "pending_count": 0}
    sql, params = "SELECT status, COALESCE(SUM(amount),0) amt, COUNT(*) n FROM parent_bills", []
    if student_ids is not None:
        if not student_ids: return totals
        sql += f" WHERE student_id IN ({_placeholders(student_ids)})"
        params = list(student_ids)
    for r in conn.execute(sql + " GROUP BY status", params).fetchall():
        key = "paid" if r["status"] == "paid" else "pending"
        totals[key] += r["amt"]; totals[key + "_count"] += r["n"]
    return totals

def teacher_dashboard_data(conn, all_students, teacher):
    """Real, DB-backed data for every tab of the mentor dashboard
    (Overview / Students / Schedule / Analytics / Resources / Scorecard),
    scoped to `all_students` — the students in this teacher's own classes."""
    student_ids = [s["id"] for s in all_students]
    ph = _placeholders(student_ids)
    hw_rows = conn.execute(f"""SELECT student_id, subject, status, due_date FROM homework
        WHERE student_id IN ({ph}) AND (assigned_by=? OR COALESCE(assigned_by,'')='')""",
        [*student_ids, teacher["full_name"]]).fetchall() if student_ids else []
    hw_by_student = defaultdict(lambda: {"total": 0, "done": 0})
    for r in hw_rows:
        d = hw_by_student[r["student_id"]]
        d["total"] += 1
        if r["status"] == "submitted": d["done"] += 1

    total_homework = len(hw_rows)
    total_submitted = sum(1 for r in hw_rows if r["status"] == "submitted")
    completion_rate = round(total_submitted / total_homework * 100) if total_homework else 0
    open_doubts = conn.execute(f"SELECT COUNT(*) c FROM doubts WHERE status='open' AND student_id IN ({ph})",
        student_ids).fetchone()["c"] if student_ids else 0

    # weekday homework load: assigned vs submitted, by due_date's weekday
    load = {d: {"assigned": 0, "done": 0} for d in WEEK_DAYS}
    for r in hw_rows:
        if not r["due_date"]: continue
        try:
            wd = datetime.strptime(r["due_date"], "%Y-%m-%d").strftime("%a")
        except ValueError:
            continue
        if wd in load:
            load[wd]["assigned"] += 1
            if r["status"] == "submitted": load[wd]["done"] += 1
    week_order = WEEK_DAYS
    weekly_load = {"labels": week_order,
                   "assigned": [load[d]["assigned"] for d in week_order],
                   "done": [load[d]["done"] for d in week_order]}

    # monthly homework trend (assigned vs submitted), by due_date's month
    month_load = defaultdict(lambda: {"assigned": 0, "done": 0})
    for r in hw_rows:
        if not r["due_date"]: continue
        try:
            mk = datetime.strptime(r["due_date"], "%Y-%m-%d").strftime("%Y-%m")
        except ValueError:
            continue
        month_load[mk]["assigned"] += 1
        if r["status"] == "submitted": month_load[mk]["done"] += 1
    month_keys = sorted(month_load.keys())[-6:]
    monthly_load = {"labels": [datetime.strptime(k, "%Y-%m").strftime("%b %Y") for k in month_keys],
                    "assigned": [month_load[k]["assigned"] for k in month_keys],
                    "done": [month_load[k]["done"] for k in month_keys]}

    # subject distribution across all assigned homework
    subj_counts = defaultdict(int)
    for r in hw_rows: subj_counts[r["subject"] or "General"] += 1
    subject_dist = []
    if total_homework:
        for subj, c in sorted(subj_counts.items(), key=lambda kv: -kv[1]):
            subject_dist.append({"label": subj, "pct": round(c / total_homework * 100), "count": c})

    # per-student progress + On Track / Completed / At Risk buckets
    students_detail = []
    for s in all_students:
        st = hw_by_student.get(s["id"], {"total": 0, "done": 0})
        total, done = st["total"], st["done"]
        pct = round(done / total * 100) if total else 0
        if total == 0: bucket = "on-track"
        elif done == total: bucket = "completed"
        elif pct < 40: bucket = "at-risk"
        else: bucket = "on-track"
        name = display_name(s)
        students_detail.append({
            "id": s["id"], "name": name, "initials": initials(name),
            "grade": s["grade"] or "—", "pct": pct, "hw_done": done, "hw_total": total,
            "xp": s["total_points"], "level": s["level"], "coins": s["coins"],
            "status": bucket, "colors": student_colors(s["id"]),
        })
    bucket_counts = {"on-track": 0, "completed": 0, "at-risk": 0}
    for sd in students_detail: bucket_counts[sd["status"]] += 1
    overall_pct = round(sum(sd["pct"] for sd in students_detail) / len(students_detail)) if students_detail else 0

    leaderboard = sorted(students_detail, key=lambda x: x["xp"], reverse=True)
    for i, l in enumerate(leaderboard): l["rank"] = i + 1
    top_students = leaderboard[:5]

    # timetable — only this teacher's own slots (see teacher_timetable)
    tt_rows = teacher_timetable(conn, teacher["id"])
    today_name = datetime.now().strftime("%a")
    today_schedule = [r for r in tt_rows if r["day"] == today_name]
    week_grid = {d: [r for r in tt_rows if r["day"] == d] for d in WEEK_DAYS}

    # notices targeted at teachers (also shown live via the bell dropdown/api/notices)
    teacher_notices = live_notices(conn, ("all", "teachers"), 5)

    # resources — reuse the real `resources` table (subject/rtype/title/url)
    res_rows = [dict(r) for r in conn.execute(
        "SELECT r.*, c.name AS class_name FROM resources r LEFT JOIN classes c ON c.id=r.class_id "
        f"WHERE {TEACHER_RESOURCE_ACCESS} ORDER BY r.subject, r.id DESC",
        (teacher["id"], teacher["full_name"], teacher["full_name"])).fetchall()]
    res_subjects = sorted({r["subject"] for r in res_rows})
    # Teachers can type their own resource type; anything that isn't media is a document.
    res_media = [r for r in res_rows if r["rtype"] in ("Video", "Quiz")]
    res_docs = [r for r in res_rows if r["rtype"] not in ("Video", "Quiz")]

    # student feedback about this teacher
    feedback_list = [dict(r) for r in conn.execute(
        """SELECT tf.*, s.full_name, s.avatar_emoji FROM teacher_feedback tf
           JOIN students s ON tf.student_id=s.id
           WHERE tf.teacher_id=? ORDER BY tf.submitted_on DESC""", (teacher["id"],)).fetchall()]
    feedback_avg = round(sum(f["rating"] for f in feedback_list) / len(feedback_list), 1) if feedback_list else 0

    # this teacher's own attendance, as marked by Admin
    my_attendance = [dict(r) for r in conn.execute(
        "SELECT * FROM teacher_attendance WHERE teacher_id=? ORDER BY att_date DESC LIMIT 30", (teacher["id"],)).fetchall()]
    my_att_summary = {"present": 0, "absent": 0, "late": 0}
    for r in my_attendance:
        if r["status"] in my_att_summary: my_att_summary[r["status"]] += 1

    # payslips the Admin has uploaded for this teacher
    my_payslips = [dict(r) for r in conn.execute(
        "SELECT * FROM teacher_payslips WHERE teacher_id=? ORDER BY uploaded_on DESC", (teacher["id"],)).fetchall()]

    # classes taken per student — one attendance row = one class session recorded,
    # across every class this teacher is assigned to
    classes_per_student = [dict(r) for r in conn.execute(
        f"""SELECT s.id, s.full_name,
                  SUM(CASE WHEN a.status IN ('present','absent','late') THEN 1 ELSE 0 END) as sessions_taken,
                  SUM(CASE WHEN a.status='present' THEN 1 ELSE 0 END) as present_count,
                  SUM(CASE WHEN a.status='absent' THEN 1 ELSE 0 END) as absent_count,
                  SUM(CASE WHEN a.status='late' THEN 1 ELSE 0 END) as late_count,
                  SUM(CASE WHEN a.status='cancelled' THEN 1 ELSE 0 END) as cancelled_count
           FROM students s
           JOIN class_students e ON s.id=e.student_id AND e.status='active' AND {teacher_enrol_sql()}
           LEFT JOIN attendance a ON a.student_id=s.id AND a.class_id=e.class_id
           WHERE s.status='active'
           GROUP BY s.id ORDER BY s.full_name""", (teacher["id"], teacher["id"])).fetchall()]
    for c in classes_per_student:
        attended = (c["present_count"] or 0) + (c["late_count"] or 0)
        c["att_pct"] = round(attended / c["sessions_taken"] * 100) if c["sessions_taken"] else None

    # student attendance across all of this teacher's classes
    class_ids = teacher_class_ids(conn, teacher["id"])
    att_rows = conn.execute(f"SELECT status FROM attendance WHERE class_id IN ({_placeholders(class_ids)})",
        class_ids).fetchall() if class_ids else []
    student_att = attendance_summary(att_rows)

    hours = teaching_hours(conn, teacher, tt_rows)

    # this teacher's own classes, each with its enrolled-student roster —
    # surfaces "who's actually in my class" rather than the whole school
    my_classes = []
    for c in conn.execute(f"""SELECT c.id, c.name, c.subject FROM classes c
            WHERE c.id IN ({_placeholders(class_ids) or 'NULL'}) ORDER BY c.name""", class_ids):
        roster = [dict(r) for r in conn.execute(f"""SELECT s.id, s.full_name, s.avatar_emoji, s.grade FROM students s
                JOIN class_students e ON e.student_id=s.id WHERE e.class_id=? AND s.status='active'
                AND e.status='active' AND {teacher_enrol_sql()} ORDER BY s.full_name""",
                (c["id"], teacher["id"], teacher["id"]))]
        my_classes.append({"id": c["id"], "name": c["name"], "subject": c["subject"], "students": roster})

    return {
        "total_students": len(all_students), "total_homework": total_homework,
        "completion_rate": completion_rate, "open_doubts": open_doubts,
        "weekly_load": weekly_load, "monthly_load": monthly_load, "subject_dist": subject_dist,
        "overall_pct": overall_pct, "bucket_counts": bucket_counts,
        "top_students": top_students, "leaderboard": leaderboard,
        "today_schedule": today_schedule, "week_grid": week_grid, "week_days": WEEK_DAYS,
        "week_total": len(tt_rows), "today_name": today_name,
        "res_subjects": res_subjects, "res_docs": res_docs, "res_media": res_media,
        "students_detail": students_detail,
        "feedback_list": feedback_list, "feedback_avg": feedback_avg,
        "my_attendance": my_attendance, "my_att_summary": my_att_summary,
        "classes_per_student": classes_per_student, "teacher_notices": teacher_notices,
        "my_classes": my_classes, "my_payslips": my_payslips,
        "hours": hours, "student_att": student_att,
    }

# ── TEACHER PTM ──────────────────────────────────────────────
@app.get("/teacher/ptm", response_class=HTMLResponse)
def ptm(request: Request, student_id: int = 0, day: str = ""):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    # One teacher portal: Overview, Students and Timetable live in the main (Studio) screens.
    # This page still serves Analytics, Scorecard, Resources and a student's full review.
    tab = request.query_params.get("tab", "")
    if not student_id and not request.query_params.get("day") and tab in ("", "overview", "students", "schedule"):
        return RedirectResponse({"": "/teacher/studio", "overview": "/teacher/studio",
                                 "students": "/teacher/studio/students",
                                 "schedule": "/teacher/studio/schedule"}[tab], status_code=303)
    day = _valid_date(day)
    with get_db() as conn:
        day_sessions = sessions_for(conn, day, t["id"])
        # Teachers only ever see students enrolled in their own classes.
        all_students = teacher_students(conn, t["id"])
        sel = next((s for s in all_students if s["id"] == student_id), None) if student_id else None
        hw = proj = badges = doubts = sel_attendance = sel_classes = []
        if sel:
            hw    = [dict(r) for r in conn.execute("SELECT * FROM homework WHERE student_id=? ORDER BY due_date DESC", (student_id,)).fetchall()]
            proj  = [dict(r) for r in conn.execute("SELECT * FROM projects WHERE student_id=?", (student_id,)).fetchall()]
            badges= [dict(r) for r in conn.execute("SELECT * FROM badges WHERE student_id=?", (student_id,)).fetchall()]
            doubts= [dict(r) for r in conn.execute("SELECT * FROM doubts WHERE student_id=?", (student_id,)).fetchall()]
            class_ids = teacher_class_ids(conn, t["id"])
            sel_classes = [r["name"] for r in conn.execute(
                f"""SELECT DISTINCT c.name FROM classes c JOIN class_students cs ON cs.class_id=c.id
                    WHERE cs.student_id=? AND cs.status='active' AND c.id IN ({_placeholders(class_ids)})
                      AND {teacher_enrol_sql("cs")} ORDER BY c.name""",
                [student_id, *class_ids, t["id"], t["id"]]).fetchall()] if class_ids else []
            sel_attendance = [dict(r) for r in conn.execute(
                f"""SELECT a.*, c.name as class_name FROM attendance a LEFT JOIN classes c ON a.class_id=c.id
                    WHERE a.student_id=? AND a.class_id IN ({_placeholders(class_ids)})
                    ORDER BY a.att_date DESC LIMIT 15""", [student_id, *class_ids]).fetchall()] if class_ids else []
        dash = teacher_dashboard_data(conn, all_students, t)
    hw_done = sum(1 for h in hw if h["status"] == "submitted")
    proj_done = sum(1 for p in proj if p["status"] == "graded")
    ctx = {
        "request": request, "teacher": t, "all_students": all_students,
        "sel": sel, "hw": hw, "hw_done": hw_done, "hw_total": len(hw),
        "proj": proj, "proj_done": proj_done, "proj_total": len(proj),
        "badges": badges, "doubts": doubts, "sel_classes": sel_classes,
        "sel_attendance": sel_attendance, "sel_att": attendance_summary(sel_attendance),
        "day": day, "day_sessions": day_sessions, "today": date.today().strftime("%Y-%m-%d"),
        "day_label": datetime.strptime(day, "%Y-%m-%d").strftime("%A, %d %b %Y"),
    }
    ctx.update(dash)
    return templates.TemplateResponse("teacher_ptm.html", ctx)

def _assignment_target_ids(conn, teacher_id, student_id, target):
    """Resolve the 'target' field from an assign-homework/project/exam form: either
    just the one student being viewed, or every student in one of this teacher's own
    classes (verified via class_teachers so a crafted request can't target a class
    this teacher doesn't actually teach). A single student must also be one of
    this teacher's own students."""
    single = [student_id] if teacher_owns_student(conn, teacher_id, student_id) else []
    if target.startswith("class:"):
        try:
            class_id = int(target.split(":", 1)[1])
        except ValueError:
            return single
        return [r["student_id"] for r in conn.execute(
            f"""SELECT e.student_id FROM class_students e JOIN students s ON s.id=e.student_id
                WHERE e.class_id=? AND e.status='active' AND s.status='active' AND {teacher_enrol_sql()}""",
            (class_id, teacher_id, teacher_id)).fetchall()]
    return single

async def _save_assignment_pdf(file: UploadFile | None, upload_dir: str) -> str:
    """Optional PDF attachment a teacher adds when assigning homework/a project
    (e.g. a worksheet or instructions sheet). Returns the relative path to store,
    or '' if no file (or a non-PDF file) was given — never blocks the assignment."""
    if file is None or not file.filename:
        return ""
    ext = os.path.splitext(file.filename)[1].lower()
    if ext != ".pdf":
        return ""
    fname = f"{secrets.token_hex(8)}{ext}"
    fpath = os.path.join(upload_dir, fname)
    storage.save_upload(get_db, fpath, await file.read())
    return fpath.replace("\\", "/")

@app.post("/teacher/ptm/assign-homework")
async def ptm_assign_homework(request: Request, student_id: int = Form(...), target: str = Form("student"),
                               subject: str = Form(...), title: str = Form(...), description: str = Form(""),
                               due_date: str = Form(...), file: UploadFile | None = File(None)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    teacher_file_path = await _save_assignment_pdf(file, HOMEWORK_UPLOAD_DIR)
    with get_db() as conn:
        target_ids = _assignment_target_ids(conn, t["id"], student_id, target)
        for sid in target_ids:
            conn.execute("""INSERT INTO homework (student_id,subject,title,description,due_date,status,assigned_by,assigned_on,teacher_file_path)
                VALUES (?,?,?,?,?,'new',?,date('now'),?)""",
                (sid, subject.strip(), title.strip(), description.strip(), due_date, t["full_name"], teacher_file_path))
            notify_user(conn, "student", sid, f"New homework: {title.strip()}", f"{subject.strip()} · Due {due_date}")
    log_activity("teacher", t["id"], t["full_name"], "assign_homework", f"{title.strip()} -> {len(target_ids)} student(s)")
    return RedirectResponse(f"/teacher/ptm?student_id={student_id}", status_code=303)

@app.post("/teacher/ptm/assign-project")
async def ptm_assign_project(request: Request, student_id: int = Form(...), target: str = Form("student"),
                              title: str = Form(...), subject: str = Form(...), description: str = Form(""),
                              file: UploadFile | None = File(None)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    teacher_file_path = await _save_assignment_pdf(file, PROJECT_UPLOAD_DIR)
    with get_db() as conn:
        target_ids = _assignment_target_ids(conn, t["id"], student_id, target)
        for sid in target_ids:
            conn.execute("""INSERT INTO projects (student_id,title,subject,description,progress,status,assigned_by,assigned_on,teacher_file_path)
                VALUES (?,?,?,?,0,'assigned',?,date('now'),?)""",
                (sid, title.strip(), subject.strip(), description.strip(), t["full_name"], teacher_file_path))
            notify_user(conn, "student", sid, f"New project: {title.strip()}", subject.strip())
    log_activity("teacher", t["id"], t["full_name"], "assign_project", f"{title.strip()} -> {len(target_ids)} student(s)")
    return RedirectResponse(f"/teacher/ptm?student_id={student_id}", status_code=303)

@app.post("/teacher/ptm/assign-exam")
def ptm_assign_exam(request: Request, student_id: int = Form(...), target: str = Form("student"),
                     title: str = Form(...), subject: str = Form(...),
                     duration_mins: str = Form("20"), questions_json: str = Form("[]"),
                     max_attempts: int = Form(1, ge=1), allow_retake: bool = Form(False)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    try: duration = max(1, int(duration_mins))
    except ValueError: duration = 20
    try:
        questions = json.loads(questions_json)
    except ValueError:
        questions = []
    questions = exam_questions(questions)
    if not title.strip() or not subject.strip() or not questions or (allow_retake and max_attempts < 2):
        return RedirectResponse(f"/teacher/ptm?student_id={student_id}", status_code=303)
    with get_db() as conn:
        cur = conn.execute("""INSERT INTO exams (title,subject,duration_mins,questions_json,created_by_teacher_id,created_by_name,max_attempts)
            VALUES (?,?,?,?,?,?,?)""",
            (title.strip(), subject.strip(), duration, json.dumps(questions), t["id"], t["full_name"], max_attempts if allow_retake else 1))
        exam_id = cur.lastrowid
        target_ids = _assignment_target_ids(conn, t["id"], student_id, target)
        for sid in target_ids:
            conn.execute("INSERT OR IGNORE INTO exam_assignments (exam_id,student_id) VALUES (?,?)", (exam_id, sid))
            notify_user(conn, "student", sid, f"New exam: {title.strip()}",
                f"{subject.strip()} · {duration} min — check your Exams tab.")
    log_activity("teacher", t["id"], t["full_name"], "assign_exam", f"{title.strip()} -> {len(target_ids)} student(s)")
    return RedirectResponse(f"/teacher/ptm?student_id={student_id}", status_code=303)

@app.get("/teacher/profile", response_class=HTMLResponse)
def teacher_profile(request: Request):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    return templates.TemplateResponse("teacher_profile.html", _teacher_profile_ctx(request, t))

@app.post("/teacher/profile")
def teacher_profile_update(request: Request, phone: str = Form("")):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        conn.execute("UPDATE teachers SET phone=? WHERE id=?", (phone.strip(), t["id"]))
    return RedirectResponse("/teacher/profile", status_code=303)

def _render_teacher_profile(request, t, **kw):
    return templates.TemplateResponse("teacher_profile.html", _teacher_profile_ctx(request, t, **kw))

def _latest_otp(conn, role, user_id, purpose):
    row = conn.execute("SELECT * FROM otp_codes WHERE role=? AND user_id=? AND purpose=? ORDER BY id DESC LIMIT 1",
        (role, user_id, purpose)).fetchone()
    return dict(row) if row else None

@app.post("/teacher/profile/password", response_class=HTMLResponse)
def teacher_profile_password(request: Request, current_password: str = Form(...),
                              new_password: str = Form(...), confirm_password: str = Form(None)):
    """Step 1 of a two-step password change: check the current password, then email
    a code. The new password (already hashed) waits on that code — nothing changes
    until the code is confirmed."""
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    if not verify_password(current_password, t["password_hash"]):
        return _render_teacher_profile(request, t, error="Current password is incorrect.")
    if len(new_password) < 8:
        return _render_teacher_profile(request, t, error="New password must be at least 8 characters.")
    if confirm_password is not None and new_password != confirm_password:
        return _render_teacher_profile(request, t, error="The new passwords don't match.")
    if verify_password(new_password, t["password_hash"]):
        return _render_teacher_profile(request, t, error="The new password must be different from the current one.")
    issue_otp("teacher", t, "pwchange", payload=hash_password(new_password))
    return _render_teacher_profile(request, t, pending="password", masked_email=mask_email(t["email"]),
        success="Code sent — check your email to confirm the change.")

@app.post("/teacher/profile/password/confirm", response_class=HTMLResponse)
def teacher_profile_password_confirm(request: Request, code: str = Form("")):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        otp = _latest_otp(conn, "teacher", t["id"], "pwchange")
    error = check_otp(otp, code)
    if error:
        return _render_teacher_profile(request, t, error=error, pending="password" if otp and not otp["used"] else None,
            masked_email=mask_email(t["email"]))
    with get_db() as conn:
        conn.execute("UPDATE teachers SET password_hash=? WHERE id=?", (otp["payload"], t["id"]))
    log_activity("teacher", t["id"], t["full_name"], "change_password", "Verified by emailed code")
    notify_password_changed("teacher", t, "changed in your profile, confirmed with an emailed code")
    # Other devices are signed out by the password change; keep this one signed in.
    resp = _render_teacher_profile(request, t, success="Password updated successfully.")
    set_session(resp, "teacher", t["id"])
    return resp

@app.post("/teacher/profile/email", response_class=HTMLResponse)
def teacher_profile_email(request: Request, new_email: str = Form(""), current_password: str = Form("")):
    """Step 1 of a login-email change: confirm the password, then send a code to the
    NEW address (proving the teacher owns it). The email only changes after step 2."""
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    new_email = new_email.strip().lower()
    if not verify_password(current_password, t["password_hash"]):
        return _render_teacher_profile(request, t, error="Current password is incorrect.")
    if "@" not in new_email or "." not in new_email.rsplit("@", 1)[-1]:
        return _render_teacher_profile(request, t, error="Enter a valid email address.")
    if new_email == t["email"].lower():
        return _render_teacher_profile(request, t, error="That's already your login email.")
    with get_db() as conn:
        if email_in_use(conn, new_email):
            return _render_teacher_profile(request, t, error="Another account already uses that email.")
    issue_otp("teacher", dict(t, email=new_email), "emailchange", payload=new_email)
    return _render_teacher_profile(request, t, pending="email", masked_email=mask_email(new_email),
        success="Code sent to your new email address.")

@app.post("/teacher/profile/email/confirm", response_class=HTMLResponse)
def teacher_profile_email_confirm(request: Request, code: str = Form("")):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        otp = _latest_otp(conn, "teacher", t["id"], "emailchange")
    error = check_otp(otp, code)
    if error:
        return _render_teacher_profile(request, t, error=error, pending="email" if otp and not otp["used"] else None,
            masked_email=mask_email(otp["payload"]) if otp else "")
    new_email = otp["payload"]
    with get_db() as conn:
        if email_in_use(conn, new_email, exclude=("teachers", t["id"])):
            return _render_teacher_profile(request, t, error="Another account already uses that email.")
        conn.execute("UPDATE teachers SET email=? WHERE id=?", (new_email, t["id"]))
    log_activity("teacher", t["id"], t["full_name"], "change_email", f"{t['email']} -> {new_email}")
    send_email_notice(t["email"], "Your TarvyX Edutech login email was changed",
        f"Hi {t['full_name']},\n\nYour Teacher Portal login email was changed to {new_email}.\n"
        "If this wasn't you, contact your Admin immediately.\n\n— TarvyX Edutech")
    return _render_teacher_profile(request, get_teacher(request), success=f"Login email changed to {new_email}.")

def _teacher_profile_ctx(request, t, error=None, success=None, pending=None, masked_email=""):
    with get_db() as conn:
        my_classes = teacher_attendance_classes(conn, t["id"])
        total_students = len(teacher_students(conn, t["id"]))
        feedback = conn.execute(
            "SELECT COUNT(*) c, AVG(rating) avg_r FROM teacher_feedback WHERE teacher_id=?", (t["id"],)).fetchone()
        att = conn.execute(
            """SELECT COUNT(*) c, SUM(CASE WHEN status='present' THEN 1 ELSE 0 END) present
               FROM teacher_attendance WHERE teacher_id=?""", (t["id"],)).fetchone()
    return {
        "request": request, "teacher": t, "my_classes": my_classes, "total_students": total_students,
        "feedback_count": feedback["c"], "feedback_avg": round(feedback["avg_r"], 1) if feedback["avg_r"] else 0,
        "att_total": att["c"], "att_present": att["present"] or 0, "error": error, "success": success,
        "pending": pending, "masked_email": masked_email, "email_simulated": not email_configured()}

RESOURCE_UPLOAD_DIR = os.path.join("static", "uploads", "resources")
RESOURCE_ICONS = {"PDF": "file", "Note": "notebook", "Video": "video", "Quiz": "clipboard"}
ALLOWED_UPLOAD_EXT = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".png", ".jpg", ".jpeg", ".mp4", ".txt"}

@app.post("/teacher/resources")
async def teacher_resource_upload(request: Request, subject: str = Form(...), title: str = Form(...),
                                   rtype: str = Form("PDF"), url: str = Form(""), class_id: int | None = Form(None),
                                   file: UploadFile | None = File(None)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    subject = subject.strip()
    with get_db() as conn:
        assigned = teacher_class_ids(conn, t["id"])
    # Keep subject-based sharing for teachers without a class assignment.
    if class_id is None and len(assigned) == 1:
        class_id = assigned[0]
    if not subject or (class_id is not None and class_id not in assigned) or (class_id is None and len(assigned) > 1):
        return RedirectResponse("/teacher/ptm?tab=resources&error=class", status_code=303)
    resource_url = url.strip()
    if resource_url and not _re.match(r"^https?://", resource_url, _re.I):
        resource_url = ""
    rtype = clean_choice(rtype, "PDF", 20)
    if file is not None and file.filename:
        ext = os.path.splitext(file.filename)[1].lower()
        if ext not in ALLOWED_UPLOAD_EXT:
            return RedirectResponse("/teacher/ptm?tab=resources&error=filetype", status_code=303)
        data = await file.read()
        if not data:
            return RedirectResponse("/teacher/ptm?tab=resources&error=emptyfile", status_code=303)
        safe_name = f"{secrets.token_hex(8)}{ext}"
        storage.save_upload(get_db, os.path.join(RESOURCE_UPLOAD_DIR, safe_name), data)
        resource_url = f"/static/uploads/resources/{safe_name}"
    if not resource_url:
        return RedirectResponse("/teacher/ptm?tab=resources&error=nofile", status_code=303)
    with get_db() as conn:
        conn.execute("INSERT INTO resources (subject,title,rtype,url,icon,uploaded_by,class_id,teacher_id) VALUES (?,?,?,?,?,?,?,?)",
            (subject, title, rtype, resource_url, RESOURCE_ICONS.get(rtype, "file"), t["full_name"], class_id, t["id"]))
    log_activity("teacher", t["id"], t["full_name"], "upload_resource", f"{title} ({subject})")
    return RedirectResponse("/teacher/ptm?tab=resources", status_code=303)

@app.post("/teacher/resources/{resource_id}/delete")
def teacher_resource_delete(request: Request, resource_id: int):
    """A teacher can remove a resource they uploaded themselves."""
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        r = conn.execute(f"SELECT * FROM resources r WHERE r.id=? AND {TEACHER_RESOURCE_ACCESS}",
                         (resource_id, t["id"], t["full_name"], t["full_name"])).fetchone()
        if not r:
            return RedirectResponse("/teacher/ptm?tab=resources&error=notyours", status_code=303)
        conn.execute("DELETE FROM bookmarks WHERE resource_id=?", (resource_id,))
        conn.execute("DELETE FROM resources WHERE id=?", (resource_id,))
    if (r["url"] or "").startswith("/static/uploads/resources/"):
        storage.delete_upload(get_db, r["url"])
    log_activity("teacher", t["id"], t["full_name"], "delete_resource", r["title"] or str(resource_id))
    return RedirectResponse("/teacher/ptm?tab=resources&msg=deleted", status_code=303)

# ── TEACHER: ATTENDANCE ──────────────────────────────────────
def teacher_attendance_classes(conn, teacher_id):
    """This teacher's classes with their active-student counts and weekly days."""
    ids = teacher_class_ids(conn, teacher_id)
    if not ids:
        return []
    classes = [dict(r) for r in conn.execute(
        f"""SELECT c.*, (SELECT COUNT(*) FROM class_students cs JOIN students s ON s.id=cs.student_id
                         WHERE cs.class_id=c.id AND cs.status='active' AND s.status='active') AS n_students
            FROM classes c WHERE c.id IN ({_placeholders(ids)}) ORDER BY c.name""", ids).fetchall()]
    for c in classes:
        c["days"] = sorted({r["day"] for r in conn.execute("SELECT day FROM timetable WHERE class_id=?", (c["id"],)).fetchall()},
                           key=lambda d: WEEK_DAYS.index(d) if d in WEEK_DAYS else 9)
    return classes

def _valid_date(value):
    try:
        datetime.strptime(value or "", "%Y-%m-%d"); return value
    except ValueError:
        return date.today().strftime("%Y-%m-%d")

@app.get("/teacher/attendance", response_class=HTMLResponse)
def teacher_attendance(request: Request, att_date: str = "", extra: str = "", saved: str = "", error: str = "",
                       class_id: str = ""):
    """Daily, class-wise attendance: every class this teacher has on the chosen date
    is its own card, marked and frozen independently."""
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    att_date = _valid_date(att_date)
    with get_db() as conn:
        sessions = sessions_for(conn, att_date, t["id"])
        my_classes = teacher_attendance_classes(conn, t["id"])
        extra_session = None
        extra_id = extra or (class_id if class_id.isdigit() else "")
        if extra_id.isdigit() and int(extra_id) in [c["id"] for c in my_classes]:
            extra_session = build_session(conn, None, int(extra_id), att_date)
        history = {s["key"]: session_history(conn, s["timetable_id"], s["class_id"], att_date)
                   for s in sessions + ([extra_session] if extra_session else [])}
        ids = [c["id"] for c in my_classes]
        recent = [dict(r) for r in conn.execute(
            f"""SELECT a.att_date, a.start_time, a.end_time, a.status, a.notes, a.marked_by, a.locked,
                       s.full_name, c.name AS class_name
                FROM attendance a JOIN students s ON s.id=a.student_id LEFT JOIN classes c ON c.id=a.class_id
                WHERE a.class_id IN ({_placeholders(ids)})
                ORDER BY a.att_date DESC, a.start_time DESC, s.full_name LIMIT 60""", ids).fetchall()] if ids else []
    day = datetime.strptime(att_date, "%Y-%m-%d")
    summary = {k: 0 for k in ATT_STATUSES}
    for s in sessions:
        for st in s["students"]:
            if st["record"]: summary[st["status"]] += 1
    return templates.TemplateResponse("teacher_attendance.html", {
        "request": request, "teacher": t, "att_date": att_date, "weekday": day.strftime("%A"),
        "prev_date": (day - timedelta(days=1)).strftime("%Y-%m-%d"), "next_date": (day + timedelta(days=1)).strftime("%Y-%m-%d"),
        "today": date.today().strftime("%Y-%m-%d"), "sessions": sessions, "extra_session": extra_session,
        "my_classes": my_classes, "history": history, "recent": recent, "summary": summary,
        "saved": saved, "error": error,
        "marked_sessions": sum(1 for s in sessions if s["marked"]), "frozen_sessions": sum(1 for s in sessions if s["locked"])})

@app.post("/teacher/attendance")
async def teacher_attendance_save(request: Request):
    """Save ONE class session (timetable slot + date) — or, for older forms without a
    slot, the chosen class(es) as an extra class. Freezing applies to that session only."""
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    form = await request.form()
    att_date = _valid_date(form.get("att_date"))
    # Teachers submit attendance once: it locks straight away and only an Admin
    # can unlock or correct it (Admin -> Attendance).
    freeze = True
    back = f"/teacher/attendance?att_date={att_date}"
    with get_db() as conn:
        if form.get("timetable_id") is not None:
            tt = form.get("timetable_id") or "0"
            cid = form.get("class_id") or ""
            session, error = find_session(conn, int(tt) if tt.isdigit() else 0, int(cid) if cid.isdigit() else 0, att_date)
            if not error and not teacher_may_mark(conn, t["id"], session):
                error = "You can only mark attendance for your own classes."
            if not error:
                error = save_session(conn, session, form, "teacher", t["full_name"], freeze)
            if error:
                return RedirectResponse(f"{back}&error={quote(error)}", status_code=303)
            single = session
        else:
            # Older form: class_id = one class or "all" → marked as an extra (non-timetable) class.
            single = None
            my_ids = teacher_class_ids(conn, t["id"])
            cid = (form.get("class_id") or "").strip()
            chosen = my_ids if cid == "all" else ([int(cid)] if cid.isdigit() and int(cid) in my_ids else [])
            if not chosen:
                return RedirectResponse("/teacher/attendance", status_code=303)
            for c in chosen:
                error = save_session(conn, build_session(conn, None, c, att_date), form, "teacher", t["full_name"], freeze)
                if error and "No students" not in error:
                    return RedirectResponse(f"{back}&error={quote(error)}", status_code=303)
    # Logged after the save's own transaction has closed (a second open writer would lock SQLite).
    if single:
        log_activity("teacher", t["id"], t["full_name"], "mark_attendance",
            f"{single['subject']} {single['start_time'] or 'extra'} on {att_date} (submitted and locked)")
        extra = f"&extra={single['class_id']}" if not single["timetable_id"] else ""
        return RedirectResponse(f"{back}{extra}&saved={quote(single['key'])}#sess-{single['key']}", status_code=303)
    log_activity("teacher", t["id"], t["full_name"], "mark_attendance", f"{len(chosen)} class(es) on {att_date}")
    return RedirectResponse(f"{back}&class_id={cid}&saved=1", status_code=303)

@app.post("/teacher/ptm/answer")
def answer_doubt(request: Request, doubt_id: int = Form(...), answer: str = Form(...)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        d = conn.execute("SELECT student_id FROM doubts WHERE id=?", (doubt_id,)).fetchone()
        if d and teacher_owns_student(conn, t["id"], d["student_id"]):
            conn.execute("UPDATE doubts SET answer=?,status='answered' WHERE id=?", (answer,doubt_id))
    return RedirectResponse(request.headers.get("referer","/teacher/ptm"), status_code=303)

@app.post("/teacher/ptm/wof")
def pin_wof(request: Request, student_id: int = Form(...), project_id: int = Form(...)):
    t = get_teacher(request)
    if not t: return RedirectResponse("/teacher/login")
    with get_db() as conn:
        if not teacher_owns_student(conn, t["id"], student_id) or not conn.execute(
                "SELECT 1 FROM projects WHERE id=? AND student_id=?", (project_id, student_id)).fetchone():
            return RedirectResponse("/teacher/ptm", status_code=303)
        conn.execute("DELETE FROM wall_of_fame")
        conn.execute("INSERT INTO wall_of_fame (student_id,project_id,pinned_by) VALUES (?,?,?)",
            (student_id, project_id, t["full_name"]))
    return RedirectResponse(f"/teacher/ptm?student_id={student_id}", status_code=303)

# ═══════════════════════════════════════════════════
# AI VIRTUAL TEACHER — Prof. TarvyX
# ═══════════════════════════════════════════════════
import json, httpx
from datetime import datetime

SUBJECTS = [
    "Python Programming", "Data Science", "Machine Learning",
    "Deep Learning & Neural Networks", "NLP", "LLMs & Generative AI",
    "EDA & Data Visualization", "Quantum Computing"
]

PROF_SYSTEM = """You are Prof. TarvyX, an expert AI tutor specializing in:
- Python Programming, Data Science, Machine Learning, Deep Learning
- Neural Networks, NLP, Large Language Models (LLMs), Generative AI
- EDA (Exploratory Data Analysis), Data Visualization
- Quantum Computing fundamentals

Your teaching style:
1. Explain concepts clearly with real-world examples
2. Always include short Python code snippets when relevant
3. After explaining, offer to quiz the student or suggest the next topic
4. Be encouraging and enthusiastic — make AI/ML feel exciting
5. If asked something outside your domain, gently redirect to AI/ML topics
6. Track what was discussed and suggest logical next steps
7. Format responses clearly — use bullet points, code blocks, and emojis where helpful

Start responses with a brief friendly greeting. End with either:
- A quick quiz question to test understanding, OR
- A "Next up: [topic]" suggestion, OR
- "Want to try a coding challenge on this?"

Keep responses concise but complete — 150-300 words max unless the student asks for more detail."""


# ── CHAT HISTORY IN DB ────────────────────────────
def ensure_chat_table():
    with get_db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS chat_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            subject TEXT DEFAULT 'General',
            source TEXT DEFAULT 'tutor',
            created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS topics_covered (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER NOT NULL,
            topic TEXT NOT NULL,
            covered_on TEXT DEFAULT (date('now')))""")

ensure_chat_table()


# The AI Tutor is shown as "Coming soon" until AI_TUTOR_ENABLED=1 is set in the
# environment. Nothing about the tutor itself is removed.
AI_TUTOR_ENABLED = os.environ.get("AI_TUTOR_ENABLED", "0").strip() == "1"
templates.env.globals["ai_tutor_on"] = AI_TUTOR_ENABLED

@app.get("/aitutor", response_class=HTMLResponse)
def aitutor_page(request: Request, subject: str = ""):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    if not AI_TUTOR_ENABLED:
        return templates.TemplateResponse("aitutor_soon.html", ctx(s, request=request, page="aitutor"))
    with get_db() as conn:
        history = [dict(r) for r in conn.execute(
            "SELECT * FROM chat_history WHERE student_id=? ORDER BY created_at DESC, id DESC LIMIT 50",
            (s["id"],)).fetchall()]
        history.reverse()
        topics = [dict(r) for r in conn.execute(
            "SELECT topic FROM topics_covered WHERE student_id=? GROUP BY topic ORDER BY MAX(covered_on) DESC LIMIT 10",
            (s["id"],)).fetchall()]
    xp_need = s["level"] * 100
    xp_pct = min(100, int((s["total_points"] % xp_need) / xp_need * 100))
    return templates.TemplateResponse("aitutor.html", {
        "request": request, "student": s,
        "xp_pct": xp_pct, "xp_needed": xp_need,
        "page": "aitutor", "history": history,
        "subjects": SUBJECTS, "active_subject": subject,
        "topics_covered": topics,
        "show_intro": not s.get("ai_intro_seen"),
        "live_ready": ai_tutor.live_ready(),
        "chat_provider": ai_tutor.chat_provider(),
        "mode": request.query_params.get("mode", ""),
    })


@app.post("/aitutor/intro-seen")
def aitutor_intro_seen(request: Request):
    s = get_student(request)
    if not s: return JSONResponse({"error": "not logged in"}, 401)
    with get_db() as conn:
        conn.execute("UPDATE students SET ai_intro_seen=1 WHERE id=?", (s["id"],))
    return JSONResponse({"ok": True})


# Fixed script for the first-visit story in /aitutor — each line is spoken by
# either Headmaster Fox or Prof. TarvyX via a free local neural TTS voice, with
# {name} filled in per-student. Order/voice here must match the JS `beats`
# array in aitutor.html exactly (same 9 lines, same fox/owl sequence).
INTRO_VOICES = {"fox": "en-US-GuyNeural", "owl": "en-GB-ThomasNeural"}
INTRO_BEAT_LINES = [
    ("fox", "Hey {name}! I'm Headmaster Fox, welcome to TarvyX Edutech! Ready for something exciting?"),
    ("fox", "There's someone very special waiting inside just for you. Grab my paw!"),
    ("fox", "Come on in, let's walk down to Classroom AI together."),
    ("fox", "Here we are, Classroom AI! Let's go on in."),
    ("fox", "{name}, meet the teacher who'll be guiding you every single day."),
    ("owl", "Hello {name}! I'm Professor TarvyX. Yes, the very same friend you'll be chatting with right here on this page, every single day!"),
    ("owl", "I'm here twenty four seven. Ask me to explain any topic, quiz you, give code examples, or help debug your work. Think of me as your personal study buddy who never gets tired!"),
    ("owl", "Whenever you're stuck, curious, or just want to learn something new, walk right back into this room and ask me anything. No question is ever too small!"),
    ("fox", "I'll leave you in great hands. Well, wings! Have an amazing time learning, {name}!"),
]
# Generated voice clips are a cache; on Vercel only /tmp is writable.
INTRO_AUDIO_DIR = "/tmp/tarvyx_intro_cache" if storage.ON_VERCEL else os.path.join(_STATIC_DIR, "audio", "intro_cache")

@app.get("/aitutor/intro-audio/{beat}")
async def aitutor_intro_audio(request: Request, beat: int):
    s = get_student(request)
    if not s: return JSONResponse({"error": "not logged in"}, 401)
    if beat < 0 or beat >= len(INTRO_BEAT_LINES):
        return JSONResponse({"error": "bad beat"}, 400)
    voice_key, template = INTRO_BEAT_LINES[beat]
    first_name = s["full_name"].split(" ")[0]
    text = template.format(name=first_name)
    os.makedirs(INTRO_AUDIO_DIR, exist_ok=True)
    cache_key = hashlib.sha1(f"{voice_key}:{text}".encode()).hexdigest()[:20]
    path = os.path.join(INTRO_AUDIO_DIR, f"{cache_key}.mp3")
    if not os.path.exists(path):
        try:
            import edge_tts
            rate, pitch = ("+8%", "+15Hz") if voice_key == "fox" else ("-4%", "-10Hz")
            communicate = edge_tts.Communicate(text, INTRO_VOICES[voice_key], rate=rate, pitch=pitch)
            await communicate.save(path)
        except Exception:
            return JSONResponse({"error": "tts unavailable"}, 503)
    return FileResponse(path, media_type="audio/mpeg")


@app.post("/aitutor/chat")
async def aitutor_chat(request: Request,
                       message: str = Form(...),
                       subject: str = Form("General"),
                       history_json: str = Form("[]")):
    s = get_student(request)
    if not s: return JSONResponse({"error": "not logged in"}, 401)
    if not AI_TUTOR_ENABLED:
        return JSONResponse({"error": "Prof. TarvyX is coming soon. Until then, ask your teacher on the Help Desk."}, 503)

    try:
        history = json.loads(history_json)
    except Exception:
        history = []

    # Last few turns for context (from the page), then the new question.
    messages = [{"role": m.get("role"), "content": str(m.get("content", ""))[:4000]}
                for m in history[-10:] if isinstance(m, dict) and m.get("role") in ("user", "assistant")]
    messages.append({"role": "user", "content": f"[Topic: {subject}]\n{message[:4000]}"})

    # Groq when GROQ_API_KEY is set (works on Vercel), otherwise local Ollama.
    reply, source = await ai_tutor.chat(PROF_SYSTEM, messages)
    if not reply:
        return JSONResponse({
            "error": ("Prof. TarvyX can't answer right now. Please try again in a minute."
                      if ai_tutor.chat_provider() == "groq" else
                      "The AI tutor isn't available. On a PC, start Ollama (<strong>ollama serve</strong>); "
                      "on the live site, the admin adds a GROQ_API_KEY."),
            "reply": None, "source": "error"})

    # Save to DB
    with get_db() as conn:
        conn.execute("INSERT INTO chat_history (student_id,role,content,subject,source) VALUES (?,?,?,?,?)",
                     (s["id"], "user", message, subject, "user"))
        conn.execute("INSERT INTO chat_history (student_id,role,content,subject,source) VALUES (?,?,?,?,?)",
                     (s["id"], "assistant", reply, subject, source))
        # Track topic
        conn.execute("INSERT OR IGNORE INTO topics_covered (student_id,topic) VALUES (?,?)",
                     (s["id"], subject))
        # Award XP for asking questions
        add_xp(conn, s["id"], 5)

    return JSONResponse({
        "reply": reply,
        "source": source,
        "xp_earned": 5
    })




@app.get("/aitutor/health")
async def aitutor_health(request: Request):
    """Is the chat AI available? (signed-in users only; reveals no keys or models)."""
    if not any(session_user_id(request, role) for role in SESSION_COOKIES):
        return JSONResponse({"error": "Not signed in"}, status_code=401)
    h = await ai_tutor.chat_health()
    return JSONResponse({"ok": h["ok"], "ollama": h["ok"], "provider": h["provider"]})


# ── LIVE CLASS WITH AGGIE (3D voice teacher) ─────────────────
LIVE_DAILY_XP_CAP = 100      # XP a student can earn from live-class questions per day
LIVE_DAILY_LOG_CAP = 400     # saved exchanges per student per day (abuse guard)


@app.get("/aitutor/live/wake")
async def aitutor_live_wake(request: Request):
    """Wake the Aggie server early. Free hosts (Render) sleep when idle and take about a
    minute to start; the AI Tutor page calls this on open so the teacher is ready sooner."""
    if not get_student(request):
        return JSONResponse({"ready": False}, status_code=401)
    if not ai_tutor.live_ready():
        return JSONResponse({"ready": False}, headers={"Cache-Control": "no-store"})
    h = await ai_tutor.live_health(timeout=4)
    return JSONResponse({"ready": bool(h.get("ok"))}, headers={"Cache-Control": "no-store"})


@app.get("/aitutor/live/session")
def aitutor_live_session(request: Request, subject: str = ""):
    """The pass the live class uses to open a connection to the Aggie server."""
    s = get_student(request)
    if not s:
        return JSONResponse({"error": "Please sign in again."}, status_code=401)
    if not ai_tutor.live_ready():
        return JSONResponse({"error": "The live class is not switched on yet. Please use the chat, "
                                      "or ask your school admin to turn it on."}, status_code=503)
    subject = subject if subject in SUBJECTS or subject == "" else ""
    resp = JSONResponse(ai_tutor.live_ticket(s, subject))
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/aitutor/live/log")
def aitutor_live_log(request: Request, question: str = Form(...), answer: str = Form(...),
                     subject: str = Form("General")):
    """Save one live-class exchange to the student's AI Tutor history (+ topic, XP)."""
    s = get_student(request)
    if not s:
        return JSONResponse({"error": "not logged in"}, status_code=401)
    question, answer = question.strip()[:2000], answer.strip()[:6000]
    if not question or not answer:
        return JSONResponse({"ok": False})
    subject = subject if subject in SUBJECTS else "General"
    xp = 0
    with get_db() as conn:
        today_rows = conn.execute(
            "SELECT COUNT(*) FROM chat_history WHERE student_id=? AND source='aggie' AND role='user' "
            "AND date(created_at)=date('now')", (s["id"],)).fetchone()[0]
        if today_rows >= LIVE_DAILY_LOG_CAP:
            return JSONResponse({"ok": False, "reason": "daily limit"})
        conn.execute("INSERT INTO chat_history (student_id,role,content,subject,source) VALUES (?,?,?,?,?)",
                     (s["id"], "user", question, subject, "aggie"))
        conn.execute("INSERT INTO chat_history (student_id,role,content,subject,source) VALUES (?,?,?,?,?)",
                     (s["id"], "assistant", answer, subject, "aggie"))
        if subject != "General":
            conn.execute("INSERT OR IGNORE INTO topics_covered (student_id,topic) VALUES (?,?)", (s["id"], subject))
        if today_rows * 5 < LIVE_DAILY_XP_CAP:
            xp = 5
            add_xp(conn, s["id"], xp)
    return JSONResponse({"ok": True, "xp_earned": xp})

@app.post("/aitutor/clear")
def clear_chat(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        conn.execute("DELETE FROM chat_history WHERE student_id=?", (s["id"],))
    return RedirectResponse("/aitutor", status_code=303)

# ═══════════════════════════════════════════════════
# AI EXAM PROCTOR + VOICE TEACHER
# ═══════════════════════════════════════════════════

def ensure_exam_tables():
    with get_db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT, subject TEXT, duration_mins INTEGER DEFAULT 30,
            questions_json TEXT DEFAULT '[]',
            created_on TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS exam_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER,
            started_at TEXT DEFAULT (datetime('now')),
            submitted_at TEXT, score INTEGER DEFAULT 0,
            status TEXT DEFAULT 'active',
            answers_json TEXT DEFAULT '{}',
            violations_json TEXT DEFAULT '[]')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS violations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, session_id INTEGER,
            vtype TEXT, detail TEXT,
            occurred_at TEXT DEFAULT (datetime('now')))""")

ensure_exam_tables()


# The original /exam pages were replaced by /exams (which also handles exams a
# teacher assigns); old links are redirected there instead of erroring.
@app.get("/exam")
def legacy_exam_list():
    return RedirectResponse("/exams")


@app.get("/exam/{exam_id}/start")
def legacy_start_exam(exam_id: int):
    return RedirectResponse(f"/exams/{exam_id}")


@app.post("/exam/violation")
async def log_violation(request: Request):
    s = get_student(request)
    if not s: return JSONResponse({"ok":False})
    data = await request.json()
    with get_db() as conn:
        conn.execute("INSERT INTO violations (student_id,session_id,vtype,detail) VALUES (?,?,?,?)",
            (s["id"], data.get("session_id",0), data.get("type","unknown"), data.get("detail","")))
        # Count violations for this session
        count = conn.execute(
            "SELECT COUNT(*) c FROM violations WHERE session_id=?",
            (data.get("session_id",0),)).fetchone()["c"]
    return JSONResponse({"ok":True,"count":count,"auto_submit":count>=3})


@app.post("/exam/submit")
async def submit_exam(request: Request):
    s = get_student(request)
    if not s: return JSONResponse({"ok":False})
    import json as _json
    data = await request.json()
    session_id = data.get("session_id")
    answers = data.get("answers", {})
    forced = data.get("forced", False)

    with get_db() as conn:
        session = conn.execute("SELECT * FROM exam_sessions WHERE id=?", (session_id,)).fetchone()
        if not session: return JSONResponse({"ok":False})
        exam = conn.execute("SELECT * FROM exams WHERE id=?", (session["exam_id"],)).fetchone()
        questions = _json.loads(exam["questions_json"])

        # Calculate score
        score = 0
        for q in questions:
            user_ans = answers.get(str(q["id"]))
            if user_ans is not None and int(user_ans) == q["ans"]:
                score += 1
        pct = int(score/len(questions)*100)

        conn.execute("""UPDATE exam_sessions SET status='submitted',submitted_at=datetime('now'),
                       score=?,answers_json=? WHERE id=?""",
                    (pct, _json.dumps(answers), session_id))
        # Award XP
        xp = pct // 2
        add_xp(conn, s["id"], xp)

    return JSONResponse({"ok":True,"score":pct,"xp":xp,"forced":forced,
                        "correct":score,"total":len(questions)})


@app.get("/exam/result/{session_id}", response_class=HTMLResponse)
def exam_result(request: Request, session_id: int):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    import json as _json
    with get_db() as conn:
        session = conn.execute("SELECT * FROM exam_sessions WHERE id=? AND student_id=?",
                              (session_id, s["id"])).fetchone()
        if not session: return RedirectResponse("/exam")
        exam = conn.execute("SELECT * FROM exams WHERE id=?", (session["exam_id"],)).fetchone()
        violations = conn.execute(
            "SELECT * FROM violations WHERE session_id=?", (session_id,)).fetchall()
    session = dict(session)
    exam = dict(exam)
    exam["questions"] = _json.loads(exam["questions_json"])
    answers = _json.loads(session["answers_json"])
    xp_need = s["level"]*100
    xp_pct = min(100,int((s["total_points"]%xp_need)/xp_need*100))
    return templates.TemplateResponse("exam_result.html", {
        "request":request,"student":s,"session":session,
        "exam":exam,"answers":answers,
        "violations":[dict(v) for v in violations],
        "page":"exam","xp_pct":xp_pct,"xp_needed":xp_need
    })

# ═══════════════════════════════════════════════════
# AI PROCTOR EXAM MODE
# ═══════════════════════════════════════════════════

def ensure_exam_table():
    with get_db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS exams (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT, subject TEXT, duration_mins INTEGER DEFAULT 30,
            questions_json TEXT DEFAULT '[]',
            created_on TEXT DEFAULT (date('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS exam_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, exam_id INTEGER,
            answers_json TEXT DEFAULT '{}',
            score INTEGER DEFAULT 0,
            violations INTEGER DEFAULT 0,
            status TEXT DEFAULT 'in-progress',
            started_at TEXT DEFAULT (datetime('now')),
            ended_at TEXT)""")
        exam_cols = [r["name"] for r in conn.execute("PRAGMA table_info(exams)").fetchall()]
        if "max_attempts" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN max_attempts INTEGER NOT NULL DEFAULT 1")
        if "violation_counts" not in {r["name"] for r in conn.execute("PRAGMA table_info(exam_attempts)").fetchall()}:
            conn.execute("ALTER TABLE exam_attempts ADD COLUMN violation_counts TEXT DEFAULT '{}'")
        if "marks_json" not in {r["name"] for r in conn.execute("PRAGMA table_info(exam_attempts)").fetchall()}:
            conn.execute("ALTER TABLE exam_attempts ADD COLUMN marks_json TEXT DEFAULT '{}'")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_exam_history ON exam_attempts(student_id,exam_id,status)")
        if "created_by_teacher_id" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN created_by_teacher_id INTEGER")
        if "created_by_name" not in exam_cols:
            conn.execute("ALTER TABLE exams ADD COLUMN created_by_name TEXT DEFAULT ''")
        conn.execute("""CREATE TABLE IF NOT EXISTS exam_assignments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exam_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
            assigned_on TEXT DEFAULT (datetime('now')),
            UNIQUE(exam_id, student_id))""")

ensure_exam_table()

def exam_questions(items):
    questions = []
    if not isinstance(items, list):
        return []
    for item in items:
        if not isinstance(item, dict):
            return []
        text = str(item.get("q") or "").strip()[:500]
        marks = item.get("marks", 1)
        if not text or type(marks) is not int or marks not in (1, 2, 5):
            return []
        q = {"q": text, "marks": marks}
        if marks == 1:
            options = item.get("options")
            answer = item.get("ans")
            if not isinstance(options, list) or len(options) != 4 or type(answer) is not int or answer not in range(4):
                return []
            q["options"] = [str(o or "").strip()[:200] for o in options]
            if not all(q["options"]):
                return []
            q["ans"] = answer
        questions.append(q)
    return questions


def exam_score(questions, answers, grades):
    earned = total = 0
    for i, question in enumerate(questions):
        key = str(i)
        marks = question.get("marks", 1)
        total += marks
        if marks == 1:
            earned += int(answers.get(key) == question["ans"])
        elif key in answers:
            grade = grades.get(key)
            if type(grade) is not int or not 0 <= grade <= marks:
                raise ValueError(f"Enter a whole mark between 0 and {marks} for question {i + 1}.")
            earned += grade
    return earned, (earned * 100 // total if total else 0)


def violation_summary(row):
    counts = json.loads(row["violation_counts"] or "{}")
    labels = {"tab": "Tab switch", "focus": "Focus lost", "copy": "Copy attempt", "right": "Right-click"}
    details = [f"{label}: {counts[k]}" for k, label in labels.items() if counts.get(k)]
    return ", ".join(details) or (f"{row['violations']} recorded (type unavailable)" if row["violations"] else "None recorded")


@app.get("/exams", response_class=HTMLResponse)
def exam_list(request: Request):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        exams = [dict(r) for r in conn.execute(
            """SELECT e.id,e.title,e.subject,e.duration_mins,e.created_by_name,e.max_attempts,e.questions_json
               FROM exams e JOIN exam_assignments ea ON ea.exam_id=e.id
               WHERE ea.student_id=? ORDER BY e.id DESC""", (s["id"],))]
        for exam in exams:
            exam["question_count"] = len(json.loads(exam.pop("questions_json")))
        attempts = {}
        for r in conn.execute("""SELECT exam_id,score,status,violations,ended_at FROM exam_attempts
                WHERE student_id=? AND status IN ('completed','pending') ORDER BY id""", (s["id"],)):
            attempts[r["exam_id"]] = dict(r, count=attempts.get(r["exam_id"], {}).get("count", 0) + 1)
    xp_need = s["level"] * 100
    xp_pct = min(100, int((s["total_points"] % xp_need) / xp_need * 100))
    return templates.TemplateResponse("exam_list.html", {
        "request": request, "student": s,
        "xp_pct": xp_pct, "xp_needed": xp_need,
        "page": "exams", "exams": exams, "attempts": attempts
    })


@app.get("/exams/{exam_id}", response_class=HTMLResponse)
def exam_take(request: Request, exam_id: int):
    s = get_student(request)
    if not s: return RedirectResponse("/login")
    with get_db() as conn:
        exam = conn.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
        if not exam: return RedirectResponse("/exams")
        if not conn.execute(
                "SELECT 1 FROM exam_assignments WHERE exam_id=? AND student_id=?", (exam_id, s["id"])).fetchone():
            return RedirectResponse("/exams")
        if conn.execute("SELECT COUNT(*) AS n FROM exam_attempts WHERE student_id=? AND exam_id=? AND status IN ('completed','pending')",
                        (s["id"], exam_id)).fetchone()["n"] >= exam["max_attempts"]:
            return RedirectResponse("/exams?done=1")
        exam = dict(exam)
        exam["questions"] = [{"q": q["q"], "options": q.get("options", []), "marks": q.get("marks", 1)} for q in json.loads(exam.pop("questions_json"))]
        # Create attempt
        existing = conn.execute(
            "SELECT * FROM exam_attempts WHERE student_id=? AND exam_id=? AND status='in-progress'",
            (s["id"], exam_id)).fetchone()
        if existing:
            attempt_id = existing["id"]
        else:
            cur = conn.execute(
                "INSERT INTO exam_attempts (student_id,exam_id) VALUES (?,?)", (s["id"], exam_id))
            attempt_id = cur.lastrowid
    xp_need = s["level"] * 100
    xp_pct = min(100, int((s["total_points"] % xp_need) / xp_need * 100))
    return templates.TemplateResponse("exam_take.html", {
        "request": request, "student": s,
        "xp_pct": xp_pct, "xp_needed": xp_need,
        "page": "exams", "exam": exam, "attempt_id": attempt_id
    })


@app.post("/exams/{exam_id}/submit")
async def exam_submit(request: Request, exam_id: int):
    s = get_student(request)
    if not s: return JSONResponse({"error": "not logged in"}, 401)
    body = await request.json()
    answers = body.get("answers", {})
    counts = body.get("violation_counts", {})
    if not isinstance(counts, dict) or not isinstance(answers, dict):
        return JSONResponse({"error": "Invalid submission."}, 400)
    counts = {k: v for k, v in counts.items() if k in ("tab", "focus", "copy", "right") and type(v) is int and 0 < v < 100000}
    violations = sum(counts.values()) or (body.get("violations") if type(body.get("violations")) is int else 0)
    with get_db() as conn:
        # Serialize submissions for this assignment, including simultaneous tabs.
        conn.execute("UPDATE exam_assignments SET student_id=student_id WHERE exam_id=? AND student_id=?", (exam_id, s["id"]))
        exam = conn.execute("""SELECT e.* FROM exams e JOIN exam_assignments a ON a.exam_id=e.id
            WHERE e.id=? AND a.student_id=?""", (exam_id, s["id"])).fetchone()
        if not exam:
            return JSONResponse({"error": "Exam not assigned."}, 403)
        used = conn.execute("""SELECT COUNT(*) AS n FROM exam_attempts
            WHERE student_id=? AND exam_id=? AND status IN ('completed','pending')""", (s["id"], exam_id)).fetchone()["n"]
        if used >= exam["max_attempts"]:
            return JSONResponse({"error": "Attempt limit reached."}, 409)
        questions = json.loads(exam["questions_json"])
        clean = {}
        pending = False
        for i, q in enumerate(questions):
            value = answers.get(str(i))
            if q.get("marks", 1) > 1:
                if isinstance(value, str) and value.strip():
                    clean[str(i)] = value.strip()[:5000]
                    pending = True
            elif type(value) is int and value in range(4):
                clean[str(i)] = value
        answers = clean
        score, pct = (None, None) if pending else exam_score(questions, answers, {})
        updated = conn.execute("""UPDATE exam_attempts SET answers_json=?,score=?,violations=?,violation_counts=?,
            status=?,ended_at=datetime('now') WHERE id=? AND student_id=? AND exam_id=? AND status='in-progress'""",
            (json.dumps(answers), pct, violations, json.dumps(counts), "pending" if pending else "completed", body.get("attempt_id"), s["id"], exam_id))
        if not updated.rowcount:
            return JSONResponse({"error": "This attempt is no longer open."}, 409)
        xp_earned = pct or 0
        if not pending:
            add_xp(conn, s["id"], xp_earned)
    return JSONResponse({"pending": pending, "score": pct, "correct": score, "total": sum(q.get("marks", 1) for q in questions), "xp": xp_earned, "violations": violations})

# ── UPLOADS STORED IN THE DATABASE (Vercel) ──────────────────
@app.middleware("http")
async def serve_db_uploads(request: Request, call_next):
    """On Vercel, uploaded files live in the database rather than static/uploads/.
    Access control has already run in SecurityMiddleware (the outer layer)."""
    path = request.url.path
    if storage.UPLOADS_REMOTE and path.startswith("/static/uploads/") and request.method in ("GET", "HEAD"):
        found = storage.load_upload(get_db, path)
        if found is None:
            return Response("Not found", status_code=404, media_type="text/plain")
        data, ctype = found
        return Response(data, media_type=ctype, headers={"Content-Disposition": "inline",
                                                         "X-Content-Type-Options": "nosniff"})
    return await call_next(request)


# ── HEALTH CHECK ─────────────────────────────────────────────
@app.get("/healthz")
def healthz():
    """Quick check that the app is up and can reach its database. Shows counts only."""
    try:
        with get_db() as conn:
            counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                      for t in ("students", "teachers", "parents", "admins")}
            files = conn.execute("SELECT COUNT(*) FROM uploaded_files").fetchone()[0] if storage.UPLOADS_IN_DB else None
        body = {"status": "ok", "database": storage.describe(), "accounts": counts,
                "uploads": storage.upload_mode(),
                "email_sign_in_codes": LOGIN_OTP_ENABLED}
        if files is not None:
            body["files_in_database"] = files
        return JSONResponse(body)
    except Exception as e:
        return JSONResponse({"status": "error", "database": storage.describe(),
                             "error": type(e).__name__}, status_code=503)


# ── SYSTEM: DATABASE, EMAIL AND BACKUPS (Master Admin) ───────
import backup as _backup


def _db_size_mb():
    try:
        if storage.USE_PG:
            with get_db() as conn:
                return round(conn.execute("SELECT pg_database_size(current_database())").fetchone()[0] / 1048576, 1)
        if not storage.CLOUD_DB:
            from database import DB_PATH
            return round(os.path.getsize(DB_PATH) / 1048576, 2)
    except Exception:
        pass
    return None


def _system_ctx(request, a, **extra):
    with get_db() as conn:
        counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
                  for t in ("students", "teachers", "parents", "admins")}
        changes, change_total = [], None
        if storage.USE_PG:
            try:
                change_total = conn.execute("SELECT COUNT(*) FROM change_log").fetchone()[0]
                changes = [dict(r) for r in conn.execute(
                    "SELECT changed_at, table_name, operation, row_id FROM change_log ORDER BY id DESC LIMIT 12").fetchall()]
            except Exception:
                pass
        downloads = [dict(r) for r in conn.execute(
            "SELECT created_at, actor_name, action, detail FROM activity_log "
            "WHERE action IN ('download_backup','download_backup_failed','restore_database','restore_database_failed') "
            "ORDER BY id DESC LIMIT 10").fetchall()]
        version = conn.execute("SELECT value FROM app_settings WHERE key='schema_version'").fetchone()
    from database import SCHEMA_VERSION
    import email_utils as _eu
    return admin_ctx(request, a, "system", downloads=downloads,
        db={"name": storage.describe(), "size_mb": _db_size_mb(), "counts": counts, "uploads": storage.upload_mode(),
            "schema": version[0] if version else "", "schema_ok": bool(version and version[0] == SCHEMA_VERSION),
            "engine": "PostgreSQL" if storage.USE_PG else ("libSQL" if storage.USE_LIBSQL else "SQLite")},
        mail={"ready": email_configured(), "sender": _eu.SMTP_FROM_EMAIL, "host": f"{_eu.SMTP_HOST}:{_eu.SMTP_PORT}",
              "site": _eu.site_url(), "codes": LOGIN_OTP_ENABLED},
        targets=_backup.describe_targets(), runs=_backup.last_runs(get_db, 10),
        schedule=("Every night at about 02:00 IST (Vercel Cron)" if storage.ON_VERCEL else
                  f"Every {os.environ.get('BACKUP_INTERVAL_HOURS', '24')} hours while the server is running"),
        cron_ready=bool(os.environ.get("CRON_SECRET")) or not storage.ON_VERCEL,
        changes=changes, change_total=change_total,
        portal_links=({r: portals.url_for(r) for r in portals.ROLES} if portals.enabled() else None),
        **extra)


@app.get("/admin/system", response_class=HTMLResponse)
def admin_system(request: Request):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin")
    return templates.TemplateResponse("admin_system.html", _system_ctx(request, a))


@app.post("/admin/system/backup", response_class=HTMLResponse)
def admin_system_backup(request: Request):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin", status_code=303)
    results = _backup.run(get_db, "manual")
    ok = all(r["status"] == "ok" for r in results)
    log_activity("admin", a["id"], a["full_name"], "run_backup",
                 "; ".join(f"{r['target']}: {r['status']}" for r in results))
    msg = " ".join(f"{r['target'].upper()}: {r['detail']}" for r in results)
    return templates.TemplateResponse("admin_system.html", _system_ctx(
        request, a, success=("Backup finished. " + msg) if ok else None, error=None if ok else msg))


def _client_ip(request):
    return _security_client_ip(request)


def _human_size(n):
    for unit in ("bytes", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return f"{n:.0f} {unit}" if unit == "bytes" else f"{n:.1f} {unit}"
        n /= 1024


@app.post("/admin/system/download-backup")
def admin_system_download_backup(request: Request, files: str = Form("1")):
    """Master Admins download the whole database (+ uploaded files) as one .zip.
    Every download is written to the Activity log: who, when, what and from where."""
    import shutil
    from starlette.background import BackgroundTask
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin", status_code=303)
    try:
        zip_path, info = _backup.export_snapshot(get_db, include_files=(files == "1"))
    except Exception as e:
        log_activity("admin", a["id"], a["full_name"], "download_backup_failed", str(e)[:300])
        return templates.TemplateResponse("admin_system.html", _system_ctx(
            request, a, error=f"The backup couldn't be prepared: {str(e)[:200]}"))
    what = "database + uploaded files" if files == "1" else "database only"
    log_activity("admin", a["id"], a["full_name"], "download_backup",
                 f"{what}: {info['tables']} tables, {info['rows']} rows, {info['files']} files, "
                 f"{_human_size(info['bytes'])} · from {_client_ip(request)}")
    name = os.path.basename(zip_path)

    def chunks():
        with open(zip_path, "rb") as fh:
            while True:
                part = fh.read(1024 * 1024)
                if not part:
                    break
                yield part

    return StreamingResponse(
        chunks(), media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{name}"',
                 "Content-Length": str(info["bytes"]), "Cache-Control": "no-store"},
        background=BackgroundTask(shutil.rmtree, os.path.dirname(zip_path), True))


@app.post("/admin/system/restore")
async def admin_system_restore(request: Request, backup: UploadFile = File(None), confirm_text: str = Form(""),
                               have_copy: str = Form("")):
    """Master Admins replace the whole live database with a backup (.zip from "Download a
    backup", or a tarvyx.db). All-or-nothing; logged with who did it and from where."""
    import restore as _restore
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin", status_code=303)

    def fail(msg):
        log_activity("admin", a["id"], a["full_name"], "restore_database_failed", msg[:300])
        return templates.TemplateResponse("admin_system.html", _system_ctx(request, a, error=msg))

    if confirm_text.strip().upper() != "RESTORE":
        return fail("Type RESTORE in the box to confirm. Nothing was changed.")
    if have_copy != "1":
        return fail("Tick the box confirming you have downloaded a backup of the current data. Nothing was changed.")
    if not backup or not backup.filename:
        return fail("Choose the backup file (.zip or .db). Nothing was changed.")
    data = await backup.read()
    if not data:
        return fail("That file is empty. Nothing was changed.")
    who, where, fname = a["full_name"], _client_ip(request), backup.filename[:120]
    try:
        summary = _restore.restore_bytes(data, get_db, master_emails=MASTER_ADMIN_EMAILS)
    except _restore.RestoreError as e:
        return fail(f"{e} Nothing was changed.")
    except Exception as e:
        return fail(f"The restore stopped and was undone, so nothing was changed. ({str(e).splitlines()[0][:200]})")
    c = summary["counts"]
    log_activity("admin", a["id"], who, "restore_database",
                 f"from {fname}: {summary['tables']} tables, {summary['rows']} rows, {summary['files']} files "
                 f"({c.get('students', 0)} students, {c.get('teachers', 0)} teachers, {c.get('admins', 0)} admins) · from {where}")
    # Accounts now come from the backup, so everyone signs in again with those passwords.
    resp = RedirectResponse("/admin/login?restored=1", status_code=303)
    for cookie in SESSION_COOKIES.values():
        resp.delete_cookie(cookie, path="/")
    return resp


@app.get("/admin/system/ai-status")
async def admin_system_ai_status(request: Request):
    """Live class (Aggie server) and chat AI status, for the System page."""
    a = require_master_admin(request)
    if not a:
        return JSONResponse({"error": "forbidden"}, status_code=403)
    live = await ai_tutor.live_health()
    chat = await ai_tutor.chat_health()
    return JSONResponse({"live": live, "chat": chat})


@app.post("/admin/system/test-email", response_class=HTMLResponse)
def admin_system_test_email(request: Request):
    a = require_master_admin(request)
    if not a:
        return RedirectResponse("/admin", status_code=303)
    ok, err = send_notice(a["email"], "TarvyX test email", "Email is working",
                          [f"Hi {a['full_name'].split()[0]},",
                           "This test message confirms that TarvyX can send emails: welcome emails, password resets "
                           "and verification codes will reach your users.",
                           "No action is needed."])
    return templates.TemplateResponse("admin_system.html", _system_ctx(
        request, a, success=f"Test email sent to {a['email']}." if ok else None, error=None if ok else err))


@app.get("/internal/backup")
def internal_backup(request: Request):
    """Called by Vercel Cron every night (see vercel.json). Vercel sends
    'Authorization: Bearer <CRON_SECRET>'; anything else is refused."""
    secret = os.environ.get("CRON_SECRET", "")
    given = request.headers.get("authorization", "")
    if not secret or not hmac.compare_digest(given, f"Bearer {secret}"):
        return JSONResponse({"error": "forbidden"}, status_code=403)
    results = _backup.run(get_db, "cron")
    return JSONResponse({"results": results}, status_code=200 if all(r["status"] != "failed" for r in results) else 500)


@app.on_event("startup")
def _start_backup_scheduler():
    try:
        if _backup.start_scheduler(get_db):
            print("[backup] automatic backups on: " + ", ".join(t.upper() for t in _backup.targets()))
    except Exception as e:
        print(f"[backup] scheduler not started: {e}")


# ── FIRST SIGN-IN: CHOOSE YOUR OWN PASSWORD ──────────────────
# Accounts created or reset by an admin carry must_change_password=1. Until the
# person picks their own password, every page of their portal sends them here.
ROLE_HOME = {"student": "/dashboard", "teacher": "/teacher/studio", "parent": "/parent/dashboard", "admin": "/admin"}
ROLE_LOGOUT = {"student": "/logout", "teacher": "/teacher/logout", "parent": "/parent/logout", "admin": "/admin/logout"}
_SETPW_OPEN = ("/account/set-password", "/static/", "/healthz", "/internal/", "/login", "/logout", "/verify-otp", "/forgot-password",
               "/teacher/login", "/teacher/logout", "/parent/login", "/parent/logout", "/admin/login", "/admin/logout")


def _role_for_path(path):
    for prefix, role in (("/admin", "admin"), ("/teacher", "teacher"), ("/parent", "parent")):
        if path == prefix or path.startswith(prefix + "/"):
            return role
    return "student"


def _needs_new_password(role, uid):
    state = _account_state(role, uid)          # same lookup the session check just made
    return bool(state and state[1])


@app.middleware("http")
async def admin_permission_guard(request: Request, call_next):
    """Sub-admins only reach the Admin Console areas a Master Admin gave them
    (see admin_perms.py). Master Admins are never restricted."""
    path = request.url.path
    if path.startswith("/admin") and not admin_perms.ALWAYS_OPEN.match(path):
        a = await run_in_threadpool(get_admin, request)
        if a:  # not signed in -> the page itself sends them to sign in
            denied = admin_perms.guard(path, request.method, a, is_master_admin(a))
            if denied:
                status, area, reason = denied
                accept = request.headers.get("accept", "")
                if "text/html" in accept or (request.method in ("GET", "HEAD") and "application/json" not in accept):
                    return templates.TemplateResponse(
                        "admin_denied.html",
                        admin_ctx(request, a, "denied", reason=reason, area_label=admin_perms.AREA_LABELS.get(area, "")),
                        status_code=status,
                    )
                return JSONResponse({"error": reason}, status_code=status)
    return await call_next(request)


@app.middleware("http")
async def force_password_change(request: Request, call_next):
    path = request.url.path
    if not path.startswith(_SETPW_OPEN):
        role = _role_for_path(path)
        uid = await run_in_threadpool(session_user_id, request, role)
        if uid and await run_in_threadpool(_needs_new_password, role, uid):
            if request.method == "GET" and "text/html" in request.headers.get("accept", "text/html"):
                return RedirectResponse(f"/account/set-password?role={role}", status_code=303)
            return JSONResponse({"error": "Please choose a new password first.", "password_required": True}, status_code=403)
    return await call_next(request)


def _set_password_page(request, role, user, error=None):
    return templates.TemplateResponse("set_password.html", {
        "request": request, "role": role, "role_label": PORTAL_LOGIN_HINTS[role][0],
        "user": user, "error": error, "logout_url": ROLE_LOGOUT[role]})


def _setpw_user(request, role):
    if role not in ROLE_TABLES:
        return None
    uid = session_user_id(request, role)
    if not uid:
        return None
    with get_db() as conn:
        row = conn.execute(f"SELECT id, full_name, email, member_id, password_hash, must_change_password "
                           f"FROM {ROLE_TABLES[role]} WHERE id=?", (uid,)).fetchone()
    return dict(row) if row else None


@app.get("/account/set-password", response_class=HTMLResponse)
def set_password_get(request: Request, role: str = "student"):
    user = _setpw_user(request, role)
    if not user:
        return RedirectResponse(PORTAL_LOGIN_HINTS.get(role, PORTAL_LOGIN_HINTS["student"])[1], status_code=303)
    if not user["must_change_password"]:
        return RedirectResponse(ROLE_HOME[role], status_code=303)
    return _set_password_page(request, role, user)


@app.post("/account/set-password", response_class=HTMLResponse)
def set_password_post(request: Request, role: str = Form("student"), new_password: str = Form(""),
                      confirm_password: str = Form("")):
    user = _setpw_user(request, role)
    if not user:
        return RedirectResponse(PORTAL_LOGIN_HINTS.get(role, PORTAL_LOGIN_HINTS["student"])[1], status_code=303)
    problem = password_problem(new_password)
    if problem:
        return _set_password_page(request, role, user, problem)
    if new_password != confirm_password:
        return _set_password_page(request, role, user, "The two passwords don't match.")
    if verify_password(new_password, user["password_hash"]):
        return _set_password_page(request, role, user, "Please choose a new password, not the temporary one.")
    with get_db() as conn:
        conn.execute(f"UPDATE {ROLE_TABLES[role]} SET password_hash=?, must_change_password=0 WHERE id=?",
                     (hash_password(new_password), user["id"]))
    log_activity(role, user["id"], user["full_name"], "set_own_password", "Chose a new password after first sign-in / reset")
    notify_password_changed(role, user, "chosen at sign-in, replacing the temporary password")
    resp = RedirectResponse(ROLE_HOME[role], status_code=303)
    set_session(resp, role, user["id"])   # the password changed, so issue a fresh session
    return resp


# ── Teaching Studio (/teacher/studio): the teacher's modern dashboard + its JSON API ──
import teacher_studio as _teacher_studio
from database import notify_user as _notify_user
_teacher_studio.register(app, {
    "get_db": get_db, "get_teacher": get_teacher, "log_activity": log_activity, "notify_user": _notify_user,
    "_placeholders": _placeholders, "teacher_class_ids": teacher_class_ids, "teacher_enrol_sql": teacher_enrol_sql,
    "teacher_timetable": teacher_timetable, "sessions_for": sessions_for, "find_session": find_session,
    "teacher_may_mark": teacher_may_mark, "save_session": save_session, "memo": request_memo,
    "teacher_owns_student": teacher_owns_student, "violation_summary": violation_summary, "exam_questions": exam_questions, "exam_score": exam_score, "add_xp": add_xp,
    "save_assignment_pdf": _save_assignment_pdf, "live_notices": live_notices, "ensure_exam_table": ensure_exam_table, "homework_dir": HOMEWORK_UPLOAD_DIR, "project_dir": PROJECT_UPLOAD_DIR,
    "spa_templates": templates,
})

# Outermost layer: security headers, CSRF, throttling, private uploads (see security.py).
kyro.register(app, get_db, {"student": get_student, "teacher": get_teacher,
                            "parent": get_parent, "admin": get_admin},
              student_week, teacher_timetable, is_master_admin)

class _SelectiveGZipMiddleware:
    """Gzip JSON/HTML/CSS/JS responses >= 500 bytes while bypassing live streams & binary media."""
    _SKIP_PREFIXES = ("/static/img/", "/static/audio/", "/static/videos/", "/static/models/", "/static/uploads/")

    def __init__(self, app, minimum_size: int = 500):
        self.app = app
        self.gzip = GZipMiddleware(app, minimum_size=minimum_size)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope.get("path", "")
        if path.endswith("/ask-stream") or path.startswith(self._SKIP_PREFIXES):
            return await self.app(scope, receive, send)
        return await self.gzip(scope, receive, send)


# Compress SPA JSON, HTML, CSS and JS (70-85% smaller over the wire).
app.add_middleware(_SelectiveGZipMiddleware, minimum_size=500)
app.add_middleware(SecurityMiddleware, upload_access=upload_access)
# Outermost: send each request to its portal address (student./teacher./parent./admin.)
# when PORTAL_BASE_DOMAIN is set; does nothing otherwise.
app.add_middleware(portals.PortalHostMiddleware)
# Outermost of all: a fresh per-request memo (see RequestMemoMiddleware).
app.add_middleware(RequestMemoMiddleware)
