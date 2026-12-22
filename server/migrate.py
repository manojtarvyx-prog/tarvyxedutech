"""Database migrations for TarvyX.

    python migrate.py                 # bring the database up to date (backs up tarvyx.db first)
    python migrate.py --status        # which database, schema version, row counts
    python migrate.py --backup        # just make a timestamped copy of tarvyx.db in backups/
    python migrate.py --to-postgres --url "postgresql://postgres:PASSWORD@127.0.0.1:5432/tarvyx"
                                      # copy tarvyx.db into PostgreSQL on this PC (creates the database)
    python migrate.py --to-cloud --url "postgresql://..." [--blob-token vercel_blob_rw_...] [--replace]
                                      # copy tarvyx.db + uploaded files to Neon (+ Vercel Blob)

The app also migrates automatically every time it starts (locally and on Vercel), so this
script is for doing it by hand, checking, or moving data. Safe to run any number of times:
it only adds what is missing (tables, columns, user IDs, indexes) and never deletes data.
Works on the local tarvyx.db, or on Neon when DATABASE_URL is set (terminal or .env).
"""
import argparse
import contextlib
import io

import manage
from manage import ROLES, connect, database, storage

KEY_TABLES = list(ROLES.values()) + ["classes", "class_students", "parent_students", "homework_assignments",
                                      "projects", "attendance", "helpdesk_tickets", "parent_bills",
                                      "payslips", "uploaded_files"]


def version(conn):
    try:
        r = conn.execute("SELECT value FROM app_settings WHERE key='schema_version'").fetchone()
        return r[0] if r else "(none)"
    except Exception:
        return "(no tables yet)"


def status():
    conn = connect()
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    print(f"Database        : {storage.describe()}")
    print(f"Uploaded files  : {storage.upload_mode()}")
    v = version(conn)
    print(f"Schema version  : {v}  (code expects {database.SCHEMA_VERSION})"
          + ("  - up to date" if v == database.SCHEMA_VERSION else "  - run: python migrate.py"))
    print(f"Tables          : {len(tables)}")
    for t in KEY_TABLES:
        if t in tables:
            print(f"  {t:<22} {conn.execute(f'SELECT COUNT(*) FROM {t}').fetchone()[0]:>6}")


def main():
    ap = argparse.ArgumentParser(description="TarvyX database migrations")
    ap.add_argument("--status", action="store_true")
    ap.add_argument("--backup", action="store_true")
    ap.add_argument("--to-cloud", action="store_true")
    ap.add_argument("--to-postgres", action="store_true", help="same as --to-cloud, for any PostgreSQL server")
    ap.add_argument("--url")
    ap.add_argument("--blob-token")
    ap.add_argument("--replace", action="store_true")
    a = ap.parse_args()

    if a.status:
        return status()
    if a.backup:
        return manage.cmd_backup(a)
    if a.to_cloud or a.to_postgres:
        return manage.cmd_push(a)

    if not storage.CLOUD_DB:
        print(f"Backup saved to {manage.backup_db()}")
    before = version(connect())
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        database.init_db(force=True)
    for line in out.getvalue().splitlines():
        if line.strip():
            print(" ", line.strip())
    print(f"Migrated {storage.describe()}: {before} -> {database.SCHEMA_VERSION}")
    status()


if __name__ == "__main__":
    main()
