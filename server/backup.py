"""Automatic backups for TarvyX: Google Cloud SQL + AWS S3 (queryable in Athena).

What gets backed up, every run:
  * Google Cloud SQL (PostgreSQL): a full mirror of every table, refreshed each run, plus
    the change log appended (so Cloud SQL holds every event ever recorded).
  * AWS S3 + Athena: a dated snapshot of every table as compressed JSON
    (s3://BUCKET/PREFIX/tables/<table>/dt=YYYY-MM-DD/data.json.gz), the change log as
    incremental files, and every uploaded file. Athena tables are created for you
    (database BACKUP_ATHENA_DATABASE), so you can run SQL over any day's data.
  * The change log (PostgreSQL): a trigger records every insert/update/delete in the app
    with time, table, row and data (passwords removed). It is shipped with every backup and
    trimmed locally after CHANGE_LOG_KEEP_DAYS once it is safely backed up.

When it runs:
  * On Vercel: every night via Vercel Cron (vercel.json -> /internal/backup, protected by CRON_SECRET).
  * On a PC/server (python server.py): every BACKUP_INTERVAL_HOURS (default 24) in the background.
  * Any time: Admin > System > "Back up now", or `python backup.py`.

Settings (environment variables / .env); a destination is skipped when its settings are missing:
  BACKUP_GCP_SQL_URL      postgresql://USER:PASSWORD@CLOUD_SQL_IP:5432/tarvyx_backup?sslmode=require
  BACKUP_S3_BUCKET        your-bucket-name
  AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION (e.g. ap-south-1)
  BACKUP_S3_PREFIX        folder inside the bucket (default: tarvyx)
  BACKUP_ATHENA_DATABASE  Athena/Glue database name (default: tarvyx_backup)
  BACKUP_ATHENA_OUTPUT    where Athena writes query results (default: s3://BUCKET/athena-results/)
  BACKUP_ATHENA_WORKGROUP (default: primary)
  CHANGE_LOG_KEEP_DAYS    days of change log kept in the main database after backup (default 90)

Command line:
  python backup.py            # back up now to every configured destination
  python backup.py --status   # what is configured + the last runs
  python backup.py --only gcp | --only aws
"""
import datetime as dt
import gzip
import hashlib
import io
import json
import os
import sqlite3
import threading
import time

import storage

LOCK = threading.Lock()
SKIP_TABLES = {"otp_codes", "backup_runs"}            # short-lived codes; the backup log itself
SECRET_COLS = {"code_hash", "token_hash"}


def _env(name, default=""):
    return (os.environ.get(name) or default).strip()


def gcp_url():
    return _env("BACKUP_GCP_SQL_URL")


def aws_ready():
    return bool(_env("BACKUP_S3_BUCKET") and (_env("AWS_ACCESS_KEY_ID") or _env("AWS_PROFILE")
                                                or _env("AWS_ENDPOINT_URL")))


def targets():
    out = []
    if gcp_url():
        out.append("gcp")
    if aws_ready():
        out.append("aws")
    return out


def describe_targets():
    """For the admin page: what is set up, without revealing secrets."""
    g = gcp_url()
    host = g.split("@")[-1].split("/")[0] if g else ""
    return {
        "gcp": {"ready": bool(g), "where": f"Cloud SQL at {host}" if g else "",
                "need": "BACKUP_GCP_SQL_URL"},
        "aws": {"ready": aws_ready(),
                "where": (f"s3://{_env('BACKUP_S3_BUCKET')}/{_env('BACKUP_S3_PREFIX', 'tarvyx')}/ "
                          f"+ Athena database {_env('BACKUP_ATHENA_DATABASE', 'tarvyx_backup')}") if aws_ready() else "",
                "need": "BACKUP_S3_BUCKET, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION"},
    }


# ── reading the app database ───────────────────────────────────────────────
def _tables(conn):
    names = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    return sorted(n for n in names if not n.startswith("sqlite_") and n not in SKIP_TABLES)


def _columns(conn, table):
    """[(name, kind)] with kind in int/float/bytes/json/text."""
    out = []
    for r in conn.execute(f"PRAGMA table_info({table})").fetchall():
        t = (r[2] or "").lower()
        kind = ("int" if ("int" in t and "point" not in t) else
                "float" if any(k in t for k in ("double", "real", "float", "numeric")) else
                "bytes" if ("blob" in t or "bytea" in t) else
                "json" if "json" in t else
                "time" if "timestamp" in t else "text")
        out.append((r[1], kind))
    return out


def _clean(kind, v):
    """Normalise SQLite's loose values (e.g. '' in a number column) for strict destinations."""
    if v is None:
        return None
    if kind == "int":
        if isinstance(v, bool):
            return int(v)
        if isinstance(v, int):
            return v
        try:
            return int(float(str(v).strip()))
        except ValueError:
            return None
    if kind == "float":
        try:
            return float(v)
        except (TypeError, ValueError):
            return None
    if kind == "bytes":
        return bytes(v) if not isinstance(v, str) else v.encode()
    if kind == "json":
        return v if isinstance(v, (dict, list)) else json.loads(v) if isinstance(v, str) and v else v
    if kind == "time":
        return v.isoformat() if hasattr(v, "isoformat") else str(v)
    return v if isinstance(v, str) else str(v)


def _rows(conn, table, cols, where="", params=()):
    names = ",".join(f'"{c}"' for c, _ in cols)
    for r in conn.execute(f'SELECT {names} FROM {table} {where}', params).fetchall():
        yield [_clean(k, v) for (_, k), v in zip(cols, r)]


def _hide(table, cols):
    return [(c, k) for c, k in cols if c not in SECRET_COLS]


# ── Google Cloud SQL (PostgreSQL mirror) ───────────────────────────────────
PG_TYPES = {"int": "BIGINT", "float": "DOUBLE PRECISION", "bytes": "BYTEA", "json": "JSONB",
            "time": "TIMESTAMPTZ", "text": "TEXT"}


def backup_gcp(conn, log):
    import psycopg
    url = gcp_url()
    dst = psycopg.connect(url, autocommit=True, connect_timeout=20, prepare_threshold=None)
    n_tables = n_rows = 0
    try:
        dst.execute("CREATE TABLE IF NOT EXISTS _tarvyx_backup (key TEXT PRIMARY KEY, value TEXT)")
        for t in _tables(conn):
            cols = _hide(t, _columns(conn, t))
            if not cols:
                continue
            have = {r[0]: r[1] for r in dst.execute(
                "SELECT column_name, data_type FROM information_schema.columns WHERE table_schema=current_schema() "
                "AND table_name=%s", (t,)).fetchall()}
            if not have:
                pk = " PRIMARY KEY" if any(c == "id" for c, _ in cols) else ""
                body = ", ".join(f'"{c}" {PG_TYPES[k]}{pk if c == "id" else ""}' for c, k in cols)
                dst.execute(f'CREATE TABLE "{t}" ({body})')
            else:
                for c, k in cols:
                    if c not in have:
                        dst.execute(f'ALTER TABLE "{t}" ADD COLUMN "{c}" {PG_TYPES[k]}')
            names = ",".join(f'"{c}"' for c, _ in cols)
            if t == "change_log":                     # append-only: copy only the new events
                last = dst.execute('SELECT COALESCE(MAX(id), 0) FROM "change_log"').fetchone()[0]
                rows = list(_rows(conn, t, cols, "WHERE id > ? ORDER BY id", (last,)))
            else:                                     # full refresh of the mirror
                rows = list(_rows(conn, t, cols))
                dst.execute(f'TRUNCATE "{t}"')
            if rows:
                jcols = {i for i, (_, k) in enumerate(cols) if k == "json"}
                with dst.cursor().copy(f'COPY "{t}" ({names}) FROM STDIN') as cp:
                    for r in rows:
                        cp.write_row([json.dumps(v) if i in jcols and v is not None else v for i, v in enumerate(r)])
            n_tables += 1
            n_rows += len(rows)
        dst.execute("INSERT INTO _tarvyx_backup (key, value) VALUES ('last_backup', %s) "
                    "ON CONFLICT (key) DO UPDATE SET value = excluded.value", (dt.datetime.now(dt.timezone.utc).isoformat(),))
    finally:
        dst.close()
    log(f"{n_tables} tables mirrored, {n_rows} rows written")
    return n_tables, n_rows, 0


# ── AWS S3 + Athena ────────────────────────────────────────────────────────
ATHENA_TYPES = {"int": "bigint", "float": "double", "json": "string", "time": "string", "text": "string"}


def _jsonl_gz(cols, rows):
    buf = io.BytesIO()
    with gzip.GzipFile(fileobj=buf, mode="wb", mtime=0) as gz:
        for r in rows:
            rec = {c: (json.dumps(v) if k == "json" and v is not None and not isinstance(v, str) else v)
                   for (c, k), v in zip(cols, r) if k != "bytes"}
            gz.write((json.dumps(rec, default=str, ensure_ascii=False) + "\n").encode())
    return buf.getvalue()


def _athena(client, sql, db=None, output="", workgroup="primary", wait=60):
    kw = {"QueryString": sql, "WorkGroup": workgroup, "ResultConfiguration": {"OutputLocation": output}}
    if db:
        kw["QueryExecutionContext"] = {"Database": db}
    qid = client.start_query_execution(**kw)["QueryExecutionId"]
    end = time.time() + wait
    while time.time() < end:
        st = client.get_query_execution(QueryExecutionId=qid)["QueryExecution"]["Status"]
        if st["State"] in ("SUCCEEDED", "FAILED", "CANCELLED"):
            if st["State"] != "SUCCEEDED":
                raise RuntimeError(f"Athena: {st.get('StateChangeReason', st['State'])}")
            return
        time.sleep(0.6)


def backup_aws(conn, log):
    import boto3
    bucket, prefix = _env("BACKUP_S3_BUCKET"), _env("BACKUP_S3_PREFIX", "tarvyx").strip("/")
    region = _env("AWS_REGION", _env("AWS_DEFAULT_REGION", "ap-south-1"))
    adb = _env("BACKUP_ATHENA_DATABASE", "tarvyx_backup").lower().replace("-", "_")
    output = _env("BACKUP_ATHENA_OUTPUT", f"s3://{bucket}/athena-results/")
    workgroup = _env("BACKUP_ATHENA_WORKGROUP", "primary")
    s3 = boto3.client("s3", region_name=region)
    athena = boto3.client("athena", region_name=region)
    today = dt.datetime.now(dt.timezone.utc).date().isoformat()        # partitions are by UTC date
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%H%M%S")
    put = lambda key, body, ctype="application/gzip": s3.put_object(
        Bucket=bucket, Key=key, Body=body, ContentType=ctype, ServerSideEncryption="AES256")

    _athena(athena, f"CREATE DATABASE IF NOT EXISTS `{adb}`", output=output, workgroup=workgroup)
    n_tables = n_rows = 0
    for t in _tables(conn):
        cols = _hide(t, _columns(conn, t))
        cols = [(c, k) for c, k in cols if k != "bytes"]
        if not cols:
            continue
        incremental = t == "change_log"
        base = f"{prefix}/tables/{t}"
        if incremental:
            try:
                state = json.loads(s3.get_object(Bucket=bucket, Key=f"{prefix}/_state/change_log.json")["Body"].read())
            except Exception:
                state = {"last_id": 0}
            rows = list(_rows(conn, t, cols, "WHERE id > ? ORDER BY id", (state["last_id"],)))
            if rows:
                last = rows[-1][[c for c, _ in cols].index("id")]
                put(f"{base}/dt={today}/events-{stamp}-{last}.json.gz", _jsonl_gz(cols, rows))
                put(f"{prefix}/_state/change_log.json", json.dumps({"last_id": last}).encode(), "application/json")
        else:
            rows = list(_rows(conn, t, cols))
            put(f"{base}/dt={today}/data.json.gz", _jsonl_gz(cols, rows))
        # Athena table (re-created only when the columns change; data is never touched)
        sig = hashlib.sha1(json.dumps(cols).encode()).hexdigest()[:12]
        skey = f"{prefix}/_state/schema-{t}.txt"
        try:
            old = s3.get_object(Bucket=bucket, Key=skey)["Body"].read().decode()
        except Exception:
            old = ""
        if old != sig:
            colsql = ", ".join(f"`{c.lower()}` {ATHENA_TYPES[k]}" for c, k in cols if c.lower() != "dt")
            loc = f"s3://{bucket}/{base}/"
            _athena(athena, f"DROP TABLE IF EXISTS `{adb}`.`{t}`", output=output, workgroup=workgroup)
            _athena(athena, f"""CREATE EXTERNAL TABLE `{adb}`.`{t}` ({colsql})
                PARTITIONED BY (`dt` string)
                ROW FORMAT SERDE 'org.openx.data.jsonserde.JsonSerDe'
                WITH SERDEPROPERTIES ('ignore.malformed.json'='true')
                LOCATION '{loc}'
                TBLPROPERTIES ('projection.enabled'='true', 'projection.dt.type'='date',
                  'projection.dt.format'='yyyy-MM-dd', 'projection.dt.range'='2026-01-01,NOW',
                  'projection.dt.interval'='1', 'projection.dt.interval.unit'='DAYS',
                  'storage.location.template'='{loc}dt=${{dt}}/', 'compressionType'='gzip')""",
                    output=output, workgroup=workgroup)
            put(skey, sig.encode(), "text/plain")
        n_tables += 1
        n_rows += len(rows)

    # uploaded files (homework, projects, payslips, ...) - each copied once
    n_files = 0
    for path, data in _uploads(conn):
        key = f"{prefix}/files/{path}"
        try:
            if s3.head_object(Bucket=bucket, Key=key)["ContentLength"] == len(data):
                continue
        except Exception:
            pass
        put(key, data, "application/octet-stream")
        n_files += 1
    log(f"{n_tables} tables to s3://{bucket}/{prefix}/ (Athena: {adb}), {n_rows} rows, {n_files} new files")
    return n_tables, n_rows, n_files


def _uploads(conn):
    """(path, bytes) for every uploaded file, wherever the app keeps them."""
    if storage.UPLOADS_IN_BLOB:
        try:
            from vercel.blob import sync as blob
            for item in blob.list_objects(prefix="static/uploads/").blobs:
                got = blob.get_blob(item.pathname, access="private")
                yield item.pathname, got.body
        except Exception:
            pass
    try:
        for r in conn.execute("SELECT path, data FROM uploaded_files").fetchall():
            if r[1] is not None:
                yield r[0], bytes(r[1])
    except Exception:
        pass
    _client_dir = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "client")
    _uploads_dir = os.path.join(_client_dir, "static", "uploads")
    if not storage.UPLOADS_REMOTE and os.path.isdir(_uploads_dir):
        for root, _, files in os.walk(_uploads_dir):
            for f in files:
                p = os.path.join(root, f)
                with open(p, "rb") as fh:
                    yield os.path.relpath(p, _client_dir).replace("\\", "/"), fh.read()


# ── running ────────────────────────────────────────────────────────────────
def run(get_db, trigger="manual", only=None):
    """Back up to every configured destination. Returns [{target, status, detail, ...}]."""
    wanted = [t for t in targets() if not only or t == only]
    if not wanted:
        return [{"target": "none", "status": "skipped",
                 "detail": "No backup destination is set up (see Admin > System > Backups)."}]
    if not LOCK.acquire(blocking=False):
        return [{"target": "all", "status": "skipped", "detail": "A backup is already running."}]
    results = []
    try:
        for target in wanted:
            with get_db() as conn:
                rid = conn.execute("INSERT INTO backup_runs (trigger, target, status) VALUES (?,?,?)",
                                   (trigger, target, "running")).lastrowid
            notes = []
            started = time.time()
            try:
                with get_db() as conn:
                    try:
                        import database
                        database.ensure_change_log(conn)     # cover tables added since the last start
                    except Exception:
                        pass
                    fn = backup_gcp if target == "gcp" else backup_aws
                    n_t, n_r, n_f = fn(conn, notes.append)
                status, detail = "ok", "; ".join(notes)
            except Exception as e:
                n_t = n_r = n_f = 0
                status, detail = "failed", f"{type(e).__name__}: {str(e).splitlines()[0][:300]}"
            detail += f" ({time.time() - started:.1f}s)"
            with get_db() as conn:
                conn.execute("UPDATE backup_runs SET finished_at=datetime('now'), status=?, tables=?, row_count=?, "
                             "files=?, detail=? WHERE id=?", (status, n_t, n_r, n_f, detail, rid))
            results.append({"target": target, "status": status, "detail": detail,
                            "tables": n_t, "rows": n_r, "files": n_f})
        if all(r["status"] == "ok" for r in results):
            _trim_change_log(get_db)
    finally:
        LOCK.release()
    return results


def _trim_change_log(get_db):
    """Keep the main database small: events older than CHANGE_LOG_KEEP_DAYS are deleted
    once every configured destination has them."""
    if not storage.USE_PG:
        return
    days = int(_env("CHANGE_LOG_KEEP_DAYS", "90") or "90")
    with get_db() as conn:
        try:
            conn.execute(f"DELETE FROM change_log WHERE changed_at < now() - interval '{max(days, 1)} days'")
        except Exception:
            pass


def last_runs(get_db, limit=12):
    with get_db() as conn:
        try:
            return [dict(r) for r in conn.execute(
                "SELECT * FROM backup_runs ORDER BY id DESC LIMIT ?", (limit,)).fetchall()]
        except (sqlite3.Error, Exception):
            return []


def start_scheduler(get_db):
    """Local/server runs: back up every BACKUP_INTERVAL_HOURS in a background thread.
    (On Vercel there are no background threads; Vercel Cron calls /internal/backup.)"""
    if storage.ON_VERCEL or not targets() or os.environ.get("BACKUP_SCHEDULER", "on").lower() in ("off", "0"):
        return False
    hours = max(1.0, float(_env("BACKUP_INTERVAL_HOURS", "24") or 24))

    def loop():
        time.sleep(120)                                 # let the server start first
        while True:
            try:
                runs = last_runs(get_db, 1)
                due = True
                if runs and runs[0].get("started_at"):
                    last = dt.datetime.fromisoformat(str(runs[0]["started_at"])[:19])
                    due = (dt.datetime.now(dt.timezone.utc).replace(tzinfo=None) - last).total_seconds() >= hours * 3600
                if due:
                    run(get_db, "schedule")
            except Exception as e:
                print(f"[backup] scheduler error: {e}")
            time.sleep(1800)

    threading.Thread(target=loop, name="tarvyx-backup", daemon=True).start()
    return True


if __name__ == "__main__":
    import argparse
    import manage                                       # loads .env, sets the working folder
    from database import get_db
    ap = argparse.ArgumentParser(description="TarvyX backups (Google Cloud SQL + AWS S3/Athena)")
    ap.add_argument("--status", action="store_true")
    ap.add_argument("--only", choices=["gcp", "aws"])
    a = ap.parse_args()
    print(f"Database: {storage.describe()}")
    for k, v in describe_targets().items():
        print(f"  {k.upper():<4} {'ready  -> ' + v['where'] if v['ready'] else 'not set up (needs ' + v['need'] + ')'}")
    if a.status:
        for r in last_runs(get_db):
            print(f"  #{r['id']:<4} {r['started_at']}  {r['target']:<4} {r['status']:<8} {r['detail']}")
    else:
        import database
        database.init_db()
        for r in run(get_db, "cli", a.only):
            print(f"  {r['target'].upper():<4} {r['status'].upper():<8} {r['detail']}")


# ── Download a full copy (Admin > System & Backups > Download backup) ──────
# One .zip with:
#   tarvyx.db                 every table as one SQLite file (opens in "DB Browser for SQLite"),
#                             built with the app's own schema so it can also run the app locally
#   static/uploads/...        every uploaded file kept in Vercel Blob (files kept inside the
#                             database are already in tarvyx.db, table uploaded_files)
#   RESTORE.txt               how to load it back:  python manage.py push-to-cloud --url ... --replace
# Left out on purpose: one-time sign-in codes (otp_codes) and the app's internal signing key.
EXPORT_SKIP_TABLES = {"otp_codes"}
EXPORT_SKIP_SETTINGS = ("session_secret",)
APP_DIR = os.path.dirname(os.path.abspath(__file__))


def _export_schema(path):
    """Create an empty SQLite file with exactly the app's tables (runs the app's own schema
    code in a separate process so the live database connection is never touched)."""
    import subprocess, sys
    env = {k: v for k, v in os.environ.items()
           if k not in ("DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING",
                        "TURSO_DATABASE_URL", "TARVYX_LIBSQL_LOCAL", "VERCEL", "INITIAL_ADMIN_PASSWORD")}
    env["PYTHONPATH"] = APP_DIR + os.pathsep + env.get("PYTHONPATH", "")
    code = "import database, contextlib, io\nwith contextlib.redirect_stdout(io.StringIO()):\n    database.init_db(force=True)\n"
    try:
        subprocess.run([sys.executable, "-c", code], cwd=os.path.dirname(path), env=env,
                       check=True, timeout=40, capture_output=True)
        made = os.path.join(os.path.dirname(path), "tarvyx.db")
        if made != path:
            os.replace(made, path)
        return True
    except Exception:
        return False   # fall back to plain tables built from the live columns


def _sqlite_value(v):
    import decimal
    if v is None or isinstance(v, (int, float, str, bytes)):
        return v
    if isinstance(v, bool):
        return int(v)
    if isinstance(v, (memoryview, bytearray)):
        return bytes(v)
    if isinstance(v, decimal.Decimal):
        return float(v)
    if isinstance(v, (dict, list)):
        return json.dumps(v)
    if hasattr(v, "isoformat"):
        return v.isoformat(sep=" ") if isinstance(v, dt.datetime) else v.isoformat()
    return str(v)


def export_snapshot(get_db, include_files=True):
    """Build the backup .zip in a temporary folder. Returns (zip_path, summary)."""
    import tempfile, zipfile
    work = tempfile.mkdtemp(prefix="tarvyx-export-")
    db_path = os.path.join(work, "tarvyx.db")
    exact_schema = _export_schema(db_path)
    out = sqlite3.connect(db_path)
    out_tables = {r[0] for r in out.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    rows_total, per_table = 0, {}
    with get_db() as conn:
        live = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
        for t in sorted(live):
            if t.startswith("sqlite_") or t in EXPORT_SKIP_TABLES:
                continue
            cols = [r[1] for r in conn.execute(f"PRAGMA table_info({t})").fetchall()]
            if not cols:
                continue
            if t not in out_tables:
                out.execute(f'CREATE TABLE "{t}" ({", ".join(chr(34) + c + chr(34) for c in cols)})')
                out_cols = cols
            else:
                out_cols = [r[1] for r in out.execute(f'PRAGMA table_info("{t}")')]
                for c in cols:
                    if c not in out_cols:
                        out.execute(f'ALTER TABLE "{t}" ADD COLUMN "{c}"')
                        out_cols.append(c)
            use = [c for c in cols if c in out_cols]
            out.execute(f'DELETE FROM "{t}"')    # schema code may have added starter rows
            names = ",".join(f'"{c}"' for c in use)
            data = conn.execute(f"SELECT {names} FROM {t}").fetchall()
            if t == "app_settings" and "key" in use:
                k = use.index("key")
                data = [r for r in data if r[k] not in EXPORT_SKIP_SETTINGS]
            out.executemany(f'INSERT INTO "{t}" ({names}) VALUES ({",".join("?" * len(use))})',
                            [[_sqlite_value(v) for v in r] for r in data])
            per_table[t] = len(data)
            rows_total += len(data)
    out.commit()
    out.execute("VACUUM")
    out.close()

    files = []
    if include_files and storage.UPLOADS_IN_BLOB:
        try:
            from vercel.blob import sync as blob
            for item in blob.query_blobs(prefix="static/uploads/"):
                got = blob.get_blob(item.pathname, access="private")
                files.append((item.pathname, bytes(got.body)))
        except Exception as e:
            files.append(("static/uploads/_DOWNLOAD-NOTE.txt",
                          f"Uploaded files in Vercel Blob could not be read: {e}".encode()))

    stamp = dt.datetime.now().strftime("%Y-%m-%d_%H%M")
    zip_path = os.path.join(work, f"tarvyx-backup-{stamp}.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(db_path, "tarvyx.db")
        for name, data in files:
            z.writestr(name, data)
        z.writestr("RESTORE.txt", RESTORE_TEXT.format(
            when=dt.datetime.now().strftime("%d %b %Y %H:%M"), rows=rows_total, tables=len(per_table),
            files=len(files), exact="the app's own schema" if exact_schema else "plain tables"))
    os.remove(db_path)
    return zip_path, {"rows": rows_total, "tables": len(per_table), "files": len(files),
                      "bytes": os.path.getsize(zip_path), "per_table": per_table}


RESTORE_TEXT = """TarvyX Edu-Tech backup
======================
Made: {when}   Tables: {tables}   Rows: {rows}   Uploaded files (from Vercel Blob): {files}
Database file built with {exact}.

KEEP THIS FILE PRIVATE: it holds every student, teacher, parent and admin record.

What's inside
  tarvyx.db          the whole database as one SQLite file. Open it with the free
                     "DB Browser for SQLite" to look through any table.
  static/uploads/    uploaded files that were stored in Vercel Blob. (Files stored inside the
                     database are already in tarvyx.db, table "uploaded_files".)

Restore into a cloud database (e.g. a new Neon database)
  1. Unzip into the TarvyX_edu project folder (tarvyx.db and static/uploads land in place).
  2. In a terminal in that folder:
       python manage.py push-to-cloud --url "postgresql://...new database address..." --replace
     Add  --blob-token vercel_blob_rw_...  to put the files into a Vercel Blob store.

Run it on your own computer instead
  Unzip into the project folder and start the app with  python server.py

Not included on purpose: one-time sign-in codes and the app's internal signing key.
"""
