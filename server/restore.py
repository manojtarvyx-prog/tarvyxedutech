"""Restore a TarvyX backup into the app's live database (Admin > System & Backups > Restore).

Accepts what "Download a backup" produces: a .zip holding tarvyx.db (+ static/uploads/...),
or a bare tarvyx.db SQLite file. Also used by: python manage.py restore <file>.

Safety:
  * all-or-nothing: on PostgreSQL every table is replaced inside ONE transaction, so if
    anything goes wrong the live database is left exactly as it was;
  * the backup is checked first (it must be a TarvyX database with at least one admin);
  * kept from the live site: its signing key (so nobody is signed out by the key changing)
    and the "first-time admin password already used" markers (so INITIAL_ADMIN_PASSWORD
    can never overwrite the restored admins' passwords);
  * tables the backup doesn't have (e.g. newer features) are left untouched;
  * afterwards the app's own schema upgrade runs, so an older backup works with this version.
"""
from __future__ import annotations

import io
import os
import sqlite3
import tempfile
import zipfile
import mimetypes

import storage

KEEP_SETTING_KEYS = ("session_secret",)
KEEP_SETTING_PREFIXES = ("initial_admin_password_used:",)
SKIP_TABLES = {"otp_codes"}                 # one-time codes: never restored
MAX_FILES_BYTES = 200 * 1024 * 1024


class RestoreError(Exception):
    pass


def _open_backup(data: bytes, work: str):
    """-> (path of the SQLite file, [(upload path, bytes), ...])"""
    files = []
    db_path = os.path.join(work, "restore.db")
    if data[:4] == b"PK\x03\x04":
        try:
            z = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile:
            raise RestoreError("That .zip file is damaged. Download the backup again.")
        names = z.namelist()
        db_name = next((n for n in names if n.rsplit("/", 1)[-1] == "tarvyx.db"), None) \
            or next((n for n in names if n.endswith(".db")), None)
        if not db_name:
            raise RestoreError("No tarvyx.db inside this .zip. Use a file made by “Download a backup”.")
        with open(db_path, "wb") as fh:
            fh.write(z.read(db_name))
        total = 0
        for n in names:
            norm = n.replace("\\", "/")
            if "static/uploads/" in norm and not norm.endswith("/") and not norm.endswith("_DOWNLOAD-NOTE.txt"):
                key = norm[norm.index("static/uploads/"):]
                if ".." in key.split("/"):
                    continue
                blob = z.read(n)
                total += len(blob)
                if total > MAX_FILES_BYTES:
                    raise RestoreError("The uploaded files in this backup are too large to restore in one go.")
                files.append((key, blob))
    elif data[:16] == b"SQLite format 3\x00":
        with open(db_path, "wb") as fh:
            fh.write(data)
    else:
        raise RestoreError("This isn't a TarvyX backup. Choose the .zip (or tarvyx.db) from “Download a backup”.")
    return db_path, files


def inspect(db_path):
    """Basic facts about a backup file, and a check that it's really a TarvyX database."""
    try:
        src = sqlite3.connect(db_path)
        tables = [r[0] for r in src.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    except sqlite3.DatabaseError:
        raise RestoreError("The database inside the backup can't be read (damaged file?).")
    for needed in ("admins", "students", "teachers", "classes"):
        if needed not in tables:
            raise RestoreError(f"This doesn't look like a TarvyX database (no “{needed}” table).")
    counts = {t: src.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tables}
    if not counts.get("admins"):
        raise RestoreError("This backup has no admin accounts, so nobody could sign in after restoring it.")
    src.close()
    return {"tables": tables, "counts": counts}


def _check_restorable(src):
    try:
        src.execute("SELECT key FROM app_settings LIMIT 1")
    except sqlite3.Error:
        raise RestoreError("This backup is missing the app_settings table.")


def _kept_settings(conn):
    keep = {}
    try:
        for r in conn.execute("SELECT key, value FROM app_settings").fetchall():
            k = r[0]
            if k in KEEP_SETTING_KEYS or k.startswith(KEEP_SETTING_PREFIXES):
                keep[k] = r[1]
    except Exception:
        pass
    return keep


def restore_bytes(data: bytes, get_db, master_emails=()):
    """Replace the live database with the backup. Returns a summary dict."""
    work = tempfile.mkdtemp(prefix="tarvyx-restore-")
    db_path, files = _open_backup(data, work)
    info = inspect(db_path)
    src = sqlite3.connect(db_path)
    src.row_factory = sqlite3.Row
    _check_restorable(src)
    with get_db() as conn:
        keep = _kept_settings(conn)
    for e in master_emails:                                  # never let INITIAL_ADMIN_PASSWORD
        keep.setdefault(f"initial_admin_password_used:{e.lower()}", "restore")   # touch restored admins
    if storage.USE_PG:
        rows = _restore_pg(src, info["tables"], keep)
    elif storage.USE_LIBSQL:
        raise RestoreError("Restoring into Turso isn't supported. Use a Neon (PostgreSQL) database.")
    else:
        rows = _restore_sqlite(src, info["tables"], keep)
    src.close()
    for key, blob in files:
        storage.save_upload(get_db, key, blob)
    # Bring an OLDER backup up to this version's schema. A backup already on the current
    # schema is left exactly as it was (no upgrade writes, so it matches byte for byte).
    import database, contextlib
    try:
        ver = sqlite3.connect(db_path).execute("SELECT value FROM app_settings WHERE key='schema_version'").fetchone()
    except sqlite3.Error:
        ver = None
    if not ver or ver[0] != database.SCHEMA_VERSION:
        with contextlib.redirect_stdout(io.StringIO()):
            database.init_db(force=True)
    try:
        os.remove(db_path)
        os.rmdir(work)
    except OSError:
        pass
    return {"rows": rows, "tables": len([t for t in info["tables"] if t not in SKIP_TABLES]),
            "files": len(files), "counts": info["counts"]}


def _restore_pg(src, tables, keep):
    import psycopg
    import pgcompat
    probe = pgcompat.Connection(storage.PG_URL)             # schema facts (autocommit)
    live = {r[0] for r in probe.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    plans = []
    for t in tables:
        if t in SKIP_TABLES:
            continue
        if t not in live:                                    # a table only the backup has: create it
            ddl = src.execute("SELECT sql FROM sqlite_master WHERE name=?", (t,)).fetchone()[0]
            probe.execute(ddl.replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1) if "IF NOT EXISTS" not in ddl else ddl)
        src_cols = [r[1] for r in src.execute(f'PRAGMA table_info("{t}")')]
        pg_types = {r["name"]: r["type"] for r in probe.execute(f"PRAGMA table_info({t})").fetchall()}
        for c in src_cols:
            if c not in pg_types:
                ctype = src.execute(f'SELECT type FROM pragma_table_info("{t}") WHERE name=?', (c,)).fetchone()[0] or "TEXT"
                probe.execute(f'ALTER TABLE {t} ADD COLUMN "{c}" {ctype}')
        pg_types = {r["name"]: r["type"] for r in probe.execute(f"PRAGMA table_info({t})").fetchall()}
        plans.append((t, [c for c in src_cols if c in pg_types], pg_types))
    probe.forget_tables()
    # The database's own triggers write a row to change_log for every insert. Restore
    # change_log LAST, so it ends up exactly as in the backup (not with restore noise).
    plans.sort(key=lambda p: p[0] == "change_log")

    def clean(kind, v):
        if v is None:
            return None
        if kind == "num":
            if isinstance(v, (int, float)):
                return v
            v = str(v).strip()
            try:
                return int(v)
            except ValueError:
                try:
                    return float(v)
                except ValueError:
                    return None
        if kind == "bin":
            return bytes(v) if not isinstance(v, str) else v.encode()
        return v if isinstance(v, str) else str(v)

    total = 0
    raw = psycopg.connect(storage.PG_URL, autocommit=False, prepare_threshold=None, connect_timeout=20)
    try:
        with raw.transaction():                              # all-or-nothing
            for t, cols, pg_types in plans:
                kinds = ["num" if pg_types[c] in ("bigint", "integer", "smallint", "double precision", "numeric", "real")
                         else "bin" if pg_types[c] == "bytea" else "txt" for c in cols]
                q = ",".join(f'"{c}"' for c in cols)
                data = src.execute(f'SELECT {q} FROM "{t}"').fetchall()
                if t == "app_settings":
                    data = [r for r in data if r["key"] not in keep]
                raw.execute(f'TRUNCATE "{t}"')
                if data:
                    with raw.cursor().copy(f'COPY "{t}" ({q}) FROM STDIN') as cp:
                        for r in data:
                            cp.write_row([clean(k, v) for k, v in zip(kinds, r)])
                total += len(data)
            raw.execute("DELETE FROM otp_codes")
            for k, v in keep.items():
                raw.execute("INSERT INTO app_settings (key, value) VALUES (%s, %s) "
                            "ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", (k, v))
    finally:
        raw.close()
    pgcompat.fix_sequences(probe)
    return total


def _restore_sqlite(src, tables, keep):
    import database
    dst = sqlite3.connect(database.DB_PATH, timeout=30)
    dst.row_factory = None
    total = 0
    try:
        dst.execute("BEGIN")
        live = {r[0] for r in dst.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for t in sorted(tables, key=lambda x: x == "change_log"):
            if t in SKIP_TABLES:
                continue
            if t not in live:
                dst.execute(src.execute("SELECT sql FROM sqlite_master WHERE name=?", (t,)).fetchone()[0])
            src_cols = [r[1] for r in src.execute(f'PRAGMA table_info("{t}")')]
            have = {r[1] for r in dst.execute(f'PRAGMA table_info("{t}")')}
            for c in src_cols:
                if c not in have:
                    dst.execute(f'ALTER TABLE "{t}" ADD COLUMN "{c}"')
            q = ",".join(f'"{c}"' for c in src_cols)
            data = src.execute(f'SELECT {q} FROM "{t}"').fetchall()
            if t == "app_settings":
                data = [r for r in data if r["key"] not in keep]
            dst.execute(f'DELETE FROM "{t}"')
            dst.executemany(f'INSERT INTO "{t}" ({q}) VALUES ({",".join("?" * len(src_cols))})', [tuple(r) for r in data])
            total += len(data)
        dst.execute("DELETE FROM otp_codes")
        for k, v in keep.items():
            dst.execute("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (k, v))
        dst.commit()
    except Exception:
        dst.rollback()
        raise
    finally:
        dst.close()
    return total
