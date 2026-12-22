"""Where TarvyX keeps its data — chosen by environment variables.

Database
  * default ............... the local SQLite file tarvyx.db (your PC)
  * DATABASE_URL / POSTGRES_URL (postgres://…) — a PostgreSQL database such as Neon.
                            Use this on Vercel (Storage → Neon adds it for you). The tables
                            are created and migrated automatically on start.
  * TURSO_DATABASE_URL .... (optional alternative) a Turso / libsql database.

Uploaded files (homework, projects, helpdesk, resources, payslips)
  * default ............... files in static/uploads/
  * BLOB_READ_WRITE_TOKEN . a private Vercel Blob store (Storage → Blob adds it). The
                            database keeps only the file's path; the app streams it to
                            signed-in users after its usual access checks.
  * UPLOAD_STORAGE=db ..... inside the database (fallback when there is no Blob store).

School time zone
  * SCHOOL_TIMEZONE ....... e.g. Asia/Kolkata (the default). "Today", attendance dates,
                            "class is live now" and every new timestamp follow the school's
                            clock, not the server's (Vercel's servers run on UTC, which is
                            5½ hours behind India: before 5:30 am IST the site thought it was
                            still yesterday). Visitors in other countries also see their own
                            local time next to each class.

The rest of the app keeps using `with get_db() as conn:` and sqlite3-style rows
(`row["email"]`, `dict(row)`) whichever database is active.
"""
import mimetypes
import os
import re
import sqlite3
import time


def _env(*names):
    for n in names:
        v = os.environ.get(n, "").strip()
        if v:
            return v
    return ""


# ── School time zone: the whole app runs on the school's clock ─────────────────
def _school_tz():
    name = _env("SCHOOL_TIMEZONE", "APP_TIMEZONE") or "Asia/Kolkata"
    try:
        from zoneinfo import ZoneInfo
        ZoneInfo(name)
        return name
    except Exception:
        return "Asia/Kolkata"


SCHOOL_TZ = _school_tz()
if hasattr(time, "tzset"):            # Linux/macOS (Vercel). Windows PCs already use their own clock.
    os.environ["TZ"] = SCHOOL_TZ
    time.tzset()


ON_VERCEL = bool(os.environ.get("VERCEL"))
PG_URL = _env("DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING")
if PG_URL and not PG_URL.startswith(("postgres://", "postgresql://")):
    PG_URL = ""
USE_PG = bool(PG_URL)
TURSO_URL = "" if USE_PG else _env("TURSO_DATABASE_URL")
TURSO_TOKEN = _env("TURSO_AUTH_TOKEN")
LIBSQL_LOCAL = "" if USE_PG else _env("TARVYX_LIBSQL_LOCAL")   # test hook
USE_LIBSQL = bool(TURSO_URL or LIBSQL_LOCAL)
CLOUD_DB = USE_PG or USE_LIBSQL

BLOB_TOKEN = _env("BLOB_READ_WRITE_TOKEN", "VERCEL_BLOB_READ_WRITE_TOKEN")
UPLOADS_IN_BLOB = bool(BLOB_TOKEN) or (ON_VERCEL and bool(_env("BLOB_STORE_ID")))
UPLOADS_IN_DB = not UPLOADS_IN_BLOB and (os.environ.get("UPLOAD_STORAGE", "").lower() == "db" or ON_VERCEL)
UPLOADS_REMOTE = UPLOADS_IN_BLOB or UPLOADS_IN_DB      # served by the app, not from disk

if ON_VERCEL and not CLOUD_DB:
    raise RuntimeError(
        "TarvyX on Vercel needs a cloud database. In the Vercel project open Storage → "
        "Create Database → Neon, connect it to this project, then redeploy. "
        "(It adds DATABASE_URL automatically.)")


def upload_mode():
    return "vercel-blob" if UPLOADS_IN_BLOB else ("database" if UPLOADS_IN_DB else "disk")


def describe():
    if USE_PG:
        host = PG_URL.split("@")[-1].split("/")[0].split(":")[0]
        return "PostgreSQL (" + ("Neon" if "neon.tech" in host else host) + ")"
    return ("Turso (" + TURSO_URL.split("//")[-1].split(".")[0] + ")") if TURSO_URL else (
        "libsql local test file" if LIBSQL_LOCAL else "SQLite file")


# ── sqlite3-compatible wrapper around the libsql driver ─────────────────────
class Row:
    """Behaves like sqlite3.Row: row[0], row["name"], row.keys(), dict(row)."""
    __slots__ = ("_values", "_index")

    def __init__(self, values, index):
        self._values = tuple(values)
        self._index = index

    def keys(self):
        return list(self._index)

    def __getitem__(self, key):
        if isinstance(key, (int, slice)):
            return self._values[key]
        try:
            return self._values[self._index[key]]
        except KeyError:
            lowered = {k.lower(): v for k, v in self._index.items()}
            if isinstance(key, str) and key.lower() in lowered:
                return self._values[lowered[key.lower()]]
            raise IndexError(f"No item with that key: {key}")

    def __iter__(self):
        return iter(self._values)

    def __len__(self):
        return len(self._values)

    def __eq__(self, other):
        return isinstance(other, Row) and self._values == other._values and self.keys() == other.keys()

    def __hash__(self):
        return hash(self._values)

    def __repr__(self):
        return f"<Row {dict(zip(self._index, self._values))}>"


class Cursor:
    def __init__(self, cur):
        self._cur = cur
        self._index = None

    def _make(self, values):
        if values is None:
            return None
        if self._index is None:
            desc = self._cur.description or ()
            self._index = {d[0]: i for i, d in enumerate(desc)}
        return Row(values, self._index)

    def execute(self, sql, params=()):
        self._index = None
        self._cur.execute(sql, tuple(params) if params is not None else ())
        return self

    def fetchone(self):
        return self._make(self._cur.fetchone())

    def fetchall(self):
        return [self._make(r) for r in self._cur.fetchall()]

    def fetchmany(self, size=None):
        rows = self._cur.fetchmany(size) if size else self._cur.fetchmany()
        return [self._make(r) for r in rows]

    def __iter__(self):
        return iter(self.fetchall())

    @property
    def lastrowid(self):
        return self._cur.lastrowid

    @property
    def rowcount(self):
        return self._cur.rowcount

    @property
    def description(self):
        return self._cur.description

    def close(self):
        try:
            self._cur.close()
        except Exception:
            pass


class Connection:
    def __init__(self, raw):
        self._raw = raw
        self.row_factory = None          # accepted and ignored (rows are always Row)

    def cursor(self):
        return Cursor(self._raw.cursor())

    def execute(self, sql, params=()):
        return self.cursor().execute(sql, params)

    def executemany(self, sql, seq):
        for params in seq:
            self.execute(sql, params)

    def executescript(self, script):
        self._raw.executescript(script)

    def commit(self):
        self._raw.commit()

    def rollback(self):
        self._raw.rollback()

    def close(self):
        self._raw.close()

    def __enter__(self):
        return self

    def __exit__(self, exc_type, *_):
        if exc_type is None:
            self.commit()
        else:
            self.rollback()


def connect(sqlite_path, *, migration=False):
    """Open the active database. `sqlite_path` is used only for the local SQLite file."""
    if USE_PG:
        import pgcompat
        dsn = _env('DATABASE_URL_UNPOOLED') if migration else ''
        return pgcompat.Connection(dsn or PG_URL)
    if USE_LIBSQL:
        import libsql
        if TURSO_URL:
            raw = libsql.connect(database=TURSO_URL, auth_token=TURSO_TOKEN)
        else:
            raw = libsql.connect(LIBSQL_LOCAL)
        return Connection(raw)
    conn = sqlite3.connect(sqlite_path, timeout=15, factory=_SchoolClockConnection)
    conn.row_factory = sqlite3.Row
    return conn


# SQLite's date('now') / datetime('now') are UTC. Add 'localtime' so they follow the
# school's clock (the process time zone set above), like every other date in the app.
_NOW_RE = re.compile(r"'now'(?=\s*[,)])", re.I)


def _school_clock(sql):
    return _NOW_RE.sub("'now','localtime'", sql) if "'now'" in sql.lower() else sql


class _SchoolClockConnection(sqlite3.Connection):
    def execute(self, sql, *args):
        return super().execute(_school_clock(sql), *args)

    def executemany(self, sql, *args):
        return super().executemany(_school_clock(sql), *args)


# ── uploaded files ─────────────────────────────────────────────────────────
_SERVER_DIR = os.path.dirname(os.path.abspath(__file__))
_CLIENT_DIR = os.path.join(os.path.dirname(_SERVER_DIR), "client")


def _key(path):
    """Normalise '/static/uploads/x/y.pdf' and 'static/uploads/x/y.pdf' to one key."""
    return path.replace("\\", "/").lstrip("/")


def _disk_path(path):
    """Map a logical upload key ('static/uploads/...') to its file under client/."""
    key = _key(path)
    return os.path.join(_CLIENT_DIR, *key.split("/"))


def _blob():
    from vercel.blob import sync as blob   # pip package "vercel-blob" (>= 0.5)
    return blob


def save_upload(get_db, path, data):
    """Store an uploaded file at `path` (e.g. 'static/uploads/homework/abc.pdf')."""
    ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
    if UPLOADS_IN_BLOB:
        _blob().put_blob(_key(path), bytes(data), access="private", content_type=ctype, allow_overwrite=True)
        return
    if UPLOADS_IN_DB:
        with get_db() as conn:
            conn.execute("INSERT INTO uploaded_files (path, data, content_type, size) VALUES (?,?,?,?) "
                         "ON CONFLICT(path) DO UPDATE SET data=excluded.data, content_type=excluded.content_type, "
                         "size=excluded.size", (_key(path), data, ctype, len(data)))
        return
    dest = _disk_path(path)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)


def delete_upload(get_db, path):
    if not path:
        return
    if UPLOADS_IN_BLOB:
        try:
            _blob().delete_blob(_key(path))
        except Exception:
            pass
        return
    if UPLOADS_IN_DB:
        with get_db() as conn:
            conn.execute("DELETE FROM uploaded_files WHERE path=?", (_key(path),))
        return
    try:
        os.remove(_disk_path(path))
    except OSError:
        pass


def load_upload(get_db, url_path):
    """(bytes, content_type) for a /static/uploads/... file kept in Blob or the database, or None."""
    if UPLOADS_IN_BLOB:
        blob = _blob()
        try:
            got = blob.get_blob(_key(url_path), access="private")
        except Exception as e:
            if type(e).__name__ != "BlobNotFoundError":
                raise
            got = None
        if got is not None:
            return got.body, (got.metadata.content_type or "application/octet-stream")
        # fall through: files copied into the database before Blob was connected
    with get_db() as conn:
        row = conn.execute("SELECT data, content_type FROM uploaded_files WHERE path=?", (_key(url_path),)).fetchone()
    if not row:
        return None
    data = row["data"]
    return (bytes(data) if data is not None else b""), (row["content_type"] or "application/octet-stream")
