"""TarvyX management commands — run from this folder with your virtual environment active.

    python manage.py list                         # every account in every portal
    python manage.py list students                # just one portal (students/teachers/parents/admins)
    python manage.py create-user teacher --name "Priya Rao" --email priya@school.com
    python manage.py create-user admin --name "Ravi" --email ravi@tms.com --grant
    python manage.py set-password student aji@example.com        # asks for the new password
    python manage.py set-password student STU-2026-0002          # user ID works too
    python manage.py set-password student aji@example.com --generate
    python manage.py disable teacher priya@school.com
    python manage.py enable  teacher priya@school.com
    python manage.py grant-admin ravi@tms.com     # give an admin account Admin Portal access
    python manage.py revoke-admin ravi@tms.com
    python manage.py backup                       # timestamped copy of tarvyx.db in backups/
    python manage.py check                        # database integrity + summary
    python manage.py logout-all                   # sign everybody out (restart the server after)
    python manage.py --db other.db list           # work on a different database file
    python manage.py push-to-cloud --url "postgresql://..." --blob-token vercel_blob_rw_...
    python manage.py restore tarvyx-backup-....zip --yes   (replace ALL data; DATABASE_URL picks the database)
                                                  # copy everything to Neon + Vercel Blob

With DATABASE_URL set (e.g. in .env), every command works on that PostgreSQL database.

Passwords are never printed unless you use --generate (then shown once so you can pass it on).
"""
import argparse
import getpass
import os
import re
import secrets
import shutil
import sqlite3
import string
import sys
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
sys.path.insert(0, HERE)


def _load_env(path=os.path.join(HERE, ".env")):
    """Read .env (without overriding variables already set in the terminal), so a
    DATABASE_URL kept in .env makes every command work on the cloud database."""
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, _, v = line.partition("=")
                    os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_env()

import database  # noqa: E402  (needs the chdir above for its relative DB path)
import storage   # noqa: E402

ROLES = {  # role -> table
    "student": "students", "teacher": "teachers", "parent": "parents", "admin": "admins",
}
ALIASES = {**{r: r for r in ROLES}, **{t: r for r, t in ROLES.items()}}
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
MIN_PASSWORD = 8


# ── helpers ────────────────────────────────────────────────────────────
def die(msg):
    print(f"Error: {msg}", file=sys.stderr)
    sys.exit(1)


def connect():
    if not storage.CLOUD_DB and not os.path.exists(database.DB_PATH):
        die(f"database file not found: {database.DB_PATH}")
    return storage.connect(database.DB_PATH)


def role_of(value):
    role = ALIASES.get((value or "").lower())
    if not role:
        die(f"unknown portal '{value}'. Use one of: student, teacher, parent, admin")
    return role


def cols(conn, table):
    return {r[1] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}


def find(conn, role, email):
    column = "email" if "@" in email else "member_id"
    row = conn.execute(f"SELECT * FROM {ROLES[role]} WHERE lower({column})=lower(?)",
                       (email.strip(),)).fetchone()
    if not row:
        die(f"no {role} account with email {email}")
    return row


def email_taken(conn, email):
    for role, table in ROLES.items():
        if conn.execute(f"SELECT 1 FROM {table} WHERE lower(email)=lower(?)", (email,)).fetchone():
            return role
    return None


def generate_password(length=14):
    alphabet = string.ascii_letters + string.digits + "!@#$%&*?"
    while True:
        pw = "".join(secrets.choice(alphabet) for _ in range(length))
        if (any(c.islower() for c in pw) and any(c.isupper() for c in pw)
                and any(c.isdigit() for c in pw)):
            return pw


def password_problem(pw):
    if len(pw) < MIN_PASSWORD:
        return f"must be at least {MIN_PASSWORD} characters"
    if not (re.search(r"[A-Za-z]", pw) and re.search(r"\d", pw)):
        return "must contain at least one letter and one number"
    return None


def ask_password(generate):
    if generate:
        return generate_password(), True
    if not sys.stdin.isatty():
        die("no terminal to type a password in — add --generate")
    while True:
        pw = getpass.getpass("New password: ")
        problem = password_problem(pw)
        if problem:
            print(f"  Password {problem}. Try again.")
            continue
        if getpass.getpass("Repeat password: ") != pw:
            print("  Passwords don't match. Try again.")
            continue
        return pw, False


def log(conn, action, detail):
    try:
        conn.execute("INSERT INTO activity_log (actor_role,actor_id,actor_name,action,detail) VALUES (?,?,?,?,?)",
                     ("system", 0, "manage.py", action, detail))
    except sqlite3.Error:
        pass


PORTALS = {"student": ("Student Portal", "/login"), "teacher": ("Teacher Portal", "/teacher/login"),
           "parent": ("Parent Portal", "/parent/login"), "admin": ("Admin Console", "/admin/login")}


def email_credentials(role, row, password, kind="created", enabled=True):
    """Email the sign-in details automatically when SMTP is set up. Returns a status line."""
    if not enabled:
        return "not emailed (--no-email)"
    import email_utils
    if not email_utils.email_configured():
        return "not emailed (email isn't set up: add SMTP_* settings to .env)"
    label, path = PORTALS[role]
    if kind == "created":
        ok, err = email_utils.send_welcome_email(label, path, row["full_name"], row["email"], row["member_id"], password)
    else:
        ok, err = email_utils.send_password_change_email(label, path, row["full_name"], row["email"], password,
                                                         member_id=row["member_id"] or "")
    return f"emailed to {row['email']}" if ok else f"email failed: {err}"


# ── commands ───────────────────────────────────────────────────────────
def cmd_list(args):
    conn = connect()
    roles = [role_of(args.portal)] if args.portal else list(ROLES)
    for role in roles:
        table = ROLES[role]
        c = cols(conn, table)
        extra = "admin_access" if role == "admin" else "status"
        rows = conn.execute(f"SELECT * FROM {table} ORDER BY id").fetchall()
        print(f"\n{table.upper()} ({len(rows)})")
        if not rows:
            print("  (none)")
            continue
        print(f"  {'USER ID':<14} {'NAME':<26} {'EMAIL':<40} STATE")
        for r in rows:
            if role == "admin":
                state = ("master" if r["email"].lower() in database.MASTER_ADMIN_EMAILS else
                         "access" if ("admin_access" in c and r["admin_access"]) else "no access")
            else:
                state = r["status"] if "status" in c else "active"
            uid = r["member_id"] if "member_id" in c and r["member_id"] else f"#{r['id']}"
            print(f"  {uid:<14} {r['full_name'][:26]:<26} {r['email'][:40]:<40} {state}")
    print()


def cmd_create(args):
    role = role_of(args.portal)
    email = args.email.strip().lower()
    if not EMAIL_RE.match(email):
        die("that doesn't look like a valid email address")
    database.init_db()  # make sure the schema is current
    conn = connect()
    taken = email_taken(conn, email)
    if taken:
        die(f"{email} is already used by a {taken} account")
    pw, generated = ask_password(args.generate)
    table, c = ROLES[role], cols(conn, ROLES[role])
    values = {"full_name": args.name.strip(), "email": email, "password_hash": database.hash_password(pw)}
    if role == "teacher" and args.subject:
        values["subject"] = args.subject
    if role == "student" and args.grade:
        values["grade"] = args.grade
    if role == "admin":
        values["designation"] = args.designation or "Administrator"
        if "admin_access" in c:
            values["admin_access"] = 1 if args.grant else 0
    values["must_change_password"] = 1
    values = {k: v for k, v in values.items() if k in c}
    conn.execute(f"INSERT INTO {table} ({','.join(values)}) VALUES ({','.join('?' * len(values))})",
                 tuple(values.values()))
    log(conn, f"create_{role}", email)
    conn.commit()
    new_id = conn.execute(f"SELECT member_id FROM {table} WHERE lower(email)=lower(?)", (email,)).fetchone()[0]
    print(f"Created {role} account: {email}  (user ID {new_id})")
    print("They will be asked to choose their own password at first sign-in.")
    if generated:
        print(f"Temporary password (shown once): {pw}")
    print("Email: " + email_credentials(role, {"full_name": args.name.strip(), "email": email, "member_id": new_id},
                                         pw, "created", not args.no_email))
    if role == "admin" and not args.grant:
        print("Admin Portal access is OFF. Turn it on with:  python manage.py grant-admin " + email)


def cmd_set_password(args):
    role = role_of(args.portal)
    conn = connect()
    row = find(conn, role, args.email)
    pw, generated = ask_password(args.generate)
    must_change = 1 if (generated or args.temporary) else 0
    conn.execute(f"UPDATE {ROLES[role]} SET password_hash=?, must_change_password=? WHERE id=?",
                 (database.hash_password(pw), must_change, row["id"]))
    log(conn, f"reset_{role}_password", row["email"])
    conn.commit()
    print(f"Password updated for {row['email']} (user ID {row['member_id']}). Other devices are now signed out.")
    if must_change:
        print("They will be asked to choose their own password at next sign-in.")
    if generated:
        print(f"New password (shown once): {pw}")
    if must_change:
        print("Email: " + email_credentials(role, row, pw, "reset", not args.no_email))


def _set_status(args, status):
    role = role_of(args.portal)
    if role == "admin":
        die("admins use grant-admin / revoke-admin instead")
    conn = connect()
    row = find(conn, role, args.email)
    if "status" not in cols(conn, ROLES[role]):
        die(f"{ROLES[role]} table has no status column")
    conn.execute(f"UPDATE {ROLES[role]} SET status=? WHERE id=?", (status, row["id"]))
    log(conn, f"{status}_{role}", row["email"])
    conn.commit()
    print(f"{row['email']} is now {status}.")


def cmd_enable(args):
    _set_status(args, "active")


def cmd_disable(args):
    _set_status(args, "disabled")


def _admin_access(args, value):
    conn = connect()
    row = find(conn, "admin", args.email)
    if not value and row["email"].lower() in database.MASTER_ADMIN_EMAILS:
        die("Master Admin access can't be revoked")
    if "admin_access" not in cols(conn, "admins"):
        conn.execute("ALTER TABLE admins ADD COLUMN admin_access INTEGER NOT NULL DEFAULT 0")
    conn.execute("UPDATE admins SET admin_access=? WHERE id=?", (value, row["id"]))
    log(conn, "grant_admin" if value else "revoke_admin", row["email"])
    conn.commit()
    print(f"Admin Portal access {'granted to' if value else 'removed from'} {row['email']}.")


def cmd_grant(args):
    _admin_access(args, 1)


def cmd_revoke(args):
    _admin_access(args, 0)


def backup_db(path=None, label="manual"):
    backups_dir = os.path.join(HERE, "backups")
    os.makedirs(backups_dir, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = os.path.join(backups_dir, f"{os.path.splitext(os.path.basename(path or database.DB_PATH))[0]}_{label}_{stamp}.db")
    src = sqlite3.connect(path or database.DB_PATH)
    dst = sqlite3.connect(dest)
    with dst:
        src.backup(dst)  # safe even while the server is running
    src.close()
    dst.close()
    return dest


def cmd_backup(args):
    if storage.CLOUD_DB:
        die("backup works on the local SQLite file. For Neon, use its dashboard (Branches / point-in-time restore).")
    connect().close()
    print(f"Backup saved to {backup_db()}")


def cmd_check(args):
    conn = connect()
    result = conn.execute("PRAGMA integrity_check").fetchone()[0]
    print(f"Integrity: {result}")
    try:
        fk = conn.execute("PRAGMA foreign_key_check").fetchall()
        print(f"Foreign-key problems: {len(fk)}")
    except Exception:
        pass
    if storage.CLOUD_DB:
        print(f"Database: {storage.describe()}")
    else:
        print(f"Database: {os.path.abspath(database.DB_PATH)}  "
              f"({os.path.getsize(database.DB_PATH) / 1024:.0f} KB)")
    for role, table in ROLES.items():
        n = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        print(f"  {table:<10} {n}")
    if result != "ok":
        sys.exit(1)


def cmd_logout_all(args):
    conn = connect()
    conn.execute("INSERT INTO app_settings (key,value) VALUES ('session_secret',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                 (secrets.token_hex(32),))
    log(conn, "logout_all", "session secret rotated")
    conn.commit()
    print("Everyone has been signed out. Restart the server for this to take effect.")


def cmd_push(args):
    """Copy the local tarvyx.db (and every uploaded file) into a PostgreSQL database
    such as Neon, and the files into Vercel Blob when a Blob token is given."""
    import glob, mimetypes, contextlib, io
    url = (args.url or storage.PG_URL or "").strip()
    if not url.startswith(("postgres://", "postgresql://")):
        die("give the Neon connection string with --url \"postgresql://...\" (or set DATABASE_URL)")
    if not os.path.exists(database.DB_PATH):
        die(f"local database not found: {database.DB_PATH}")
    try:
        import psycopg  # noqa: F401
        import pgcompat
    except ImportError:
        die("the PostgreSQL driver is not installed. Run:  pip install \"psycopg[binary]\"")

    try:
        if pgcompat.ensure_database(url):
            print("Created the database (it didn't exist yet).")
    except Exception as e:
        die(f"can't reach PostgreSQL: {str(e).splitlines()[0]}")

    # 1. bring the local SQLite file up to date, using SQLite
    use_pg, pg_url = storage.USE_PG, storage.PG_URL
    storage.USE_PG, storage.PG_URL = False, ""
    with contextlib.redirect_stdout(io.StringIO()):
        database.init_db(force=True)
    src = sqlite3.connect(database.DB_PATH)
    src.row_factory = sqlite3.Row

    # 2. create / migrate the tables in PostgreSQL with the app's own schema code
    storage.USE_PG, storage.PG_URL = True, url
    dst = pgcompat.Connection(url)
    existing = {r[0] for r in dst.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    has_rows = [t for t in ("students", "teachers", "parents", "admins") if t in existing
                and dst.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]]
    if has_rows and not args.replace:
        die("the cloud database already has accounts. Add --replace to wipe it and copy again.")
    host = url.split("@")[-1].split("/")[0]
    print(f"Copying {database.DB_PATH} -> {host}")
    with contextlib.redirect_stdout(io.StringIO()):
        database.init_db(force=True)
    pg_tables = {r[0] for r in dst.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}

    # 3. rows, table by table (COPY = one round trip per table)
    total = 0
    tables = [r[0] for r in src.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    for t in tables:
        if t not in pg_tables:          # a table only older code created: copy its definition
            ddl = src.execute("SELECT sql FROM sqlite_master WHERE name=?", (t,)).fetchone()[0]
            dst.execute(ddl.replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS ", 1)
                        if "IF NOT EXISTS" not in ddl else ddl)
        src_cols = [r[1] for r in src.execute(f'PRAGMA table_info("{t}")')]
        pg_types = {r["name"]: r["type"] for r in dst.execute(f"PRAGMA table_info({t})").fetchall()}
        for c in src_cols:
            if c not in pg_types:
                ctype = src.execute(f'SELECT type FROM pragma_table_info("{t}") WHERE name=?', (c,)).fetchone()[0] or "TEXT"
                dst.execute(f"ALTER TABLE {t} ADD COLUMN {c} {ctype}")
        pg_types = {r["name"]: r["type"] for r in dst.execute(f"PRAGMA table_info({t})").fetchall()}
        cols = [c for c in src_cols if c in pg_types]
        numeric = {c for c in cols if pg_types[c] in ("bigint", "integer", "smallint", "double precision", "numeric", "real")}
        binary = {c for c in cols if pg_types[c] == "bytea"}

        def clean(c, v):
            if v is None:
                return None
            if c in numeric:
                if isinstance(v, (int, float)):
                    return v
                v = str(v).strip()
                try:
                    return int(v)
                except ValueError:
                    try:
                        return float(v)
                    except ValueError:
                        return None          # e.g. '' in a number column
            if c in binary:
                return bytes(v) if not isinstance(v, str) else v.encode()
            return v if isinstance(v, str) else str(v)

        rows = src.execute(f'SELECT {",".join(chr(34)+c+chr(34) for c in cols)} FROM "{t}"').fetchall()
        dst.raw.execute(f'TRUNCATE "{t}"')
        if rows:
            with dst.raw.cursor().copy(f'COPY "{t}" ({",".join(chr(34)+c+chr(34) for c in cols)}) FROM STDIN') as cp:
                for r in rows:
                    cp.write_row([clean(c, v) for c, v in zip(cols, r)])
        total += len(rows)
        print(f"  {t:<24} {len(rows):>6} rows")
    dst.forget_tables()
    pgcompat.fix_sequences(dst)

    # 4. uploaded files -> Vercel Blob (when a token is given) or the uploaded_files table
    client_dir = os.path.join(os.path.dirname(HERE), "client")
    files = [f for f in glob.glob(os.path.join(client_dir, "static", "uploads", "**", "*"), recursive=True) if os.path.isfile(f)]
    blob_token = (args.blob_token or storage.BLOB_TOKEN or "").strip()
    where = "Vercel Blob" if blob_token else "the database"
    if blob_token:
        os.environ["BLOB_READ_WRITE_TOKEN"] = blob_token
        try:
            from vercel.blob import sync as blob
        except ImportError:
            die("the Vercel Blob SDK is not installed. Run:  pip install vercel-blob")
    for f in files:
        key = os.path.relpath(f, client_dir).replace("\\", "/")
        ctype = mimetypes.guess_type(f)[0] or "application/octet-stream"
        with open(f, "rb") as fh:
            data = fh.read()
        if blob_token:
            blob.put_blob(key, data, access="private", content_type=ctype, allow_overwrite=True)
        else:
            dst.execute("INSERT INTO uploaded_files (path, data, content_type, size) VALUES (?,?,?,?) "
                        "ON CONFLICT(path) DO UPDATE SET data=excluded.data, content_type=excluded.content_type, "
                        "size=excluded.size", (key, data, ctype, len(data)))
    print(f"  {'uploaded files':<24} {len(files):>6} files -> {where}")
    storage.USE_PG, storage.PG_URL = use_pg, pg_url
    print(f"Done: {total} rows and {len(files)} files copied into {host}.")


MASTER_EMAILS = ("sahera.s.admin@tarvyxmindsystems.com", "manoj.s.admin@tarvyxmindsystems.com")


def cmd_restore(args):
    """Replace ALL data in the active database (DATABASE_URL, else tarvyx.db) with a backup."""
    import restore
    if not args.yes:
        die("this replaces ALL data. Run again with --yes if you are sure.")
    with open(args.file, "rb") as fh:
        data = fh.read()
    try:
        summary = restore.restore_bytes(data, database.get_db, master_emails=MASTER_EMAILS)
    except restore.RestoreError as e:
        die(str(e))
    print(f"Restored {summary['tables']} tables, {summary['rows']} rows, {summary['files']} files into {storage.describe()}.")


# ── CLI ────────────────────────────────────────────────────────────────
def main():
    p = argparse.ArgumentParser(description="TarvyX management commands",
                                formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    p.add_argument("--db", help="database file (default: tarvyx.db)")
    sub = p.add_subparsers(dest="cmd", required=True, metavar="command")

    s = sub.add_parser("list", help="list accounts")
    s.add_argument("portal", nargs="?")
    s.set_defaults(fn=cmd_list)

    s = sub.add_parser("create-user", help="create an account")
    s.add_argument("portal")
    s.add_argument("--name", required=True)
    s.add_argument("--email", required=True)
    s.add_argument("--generate", action="store_true", help="generate a strong password")
    s.add_argument("--no-email", action="store_true", help="don't email the sign-in details")
    s.add_argument("--subject", help="teacher's subject")
    s.add_argument("--grade", help="student's grade / cohort")
    s.add_argument("--designation", help="admin's job title")
    s.add_argument("--grant", action="store_true", help="admin: turn on Admin Portal access")
    s.set_defaults(fn=cmd_create)

    s = sub.add_parser("set-password", help="set or reset a password")
    s.add_argument("portal")
    s.add_argument("email", help="email or user ID")
    s.add_argument("--generate", action="store_true", help="generate one (user must change it at sign-in)")
    s.add_argument("--temporary", action="store_true", help="make the user change it at next sign-in")
    s.add_argument("--no-email", action="store_true", help="don't email the new password")
    s.set_defaults(fn=cmd_set_password)

    for name, fn, h in (("enable", cmd_enable, "re-enable an account"),
                        ("disable", cmd_disable, "block an account from signing in")):
        s = sub.add_parser(name, help=h)
        s.add_argument("portal")
        s.add_argument("email")
        s.set_defaults(fn=fn)

    for name, fn, h in (("grant-admin", cmd_grant, "give Admin Portal access"),
                        ("revoke-admin", cmd_revoke, "remove Admin Portal access")):
        s = sub.add_parser(name, help=h)
        s.add_argument("email")
        s.set_defaults(fn=fn)

    sub.add_parser("backup", help="back up the database").set_defaults(fn=cmd_backup)
    sub.add_parser("check", help="integrity check + summary").set_defaults(fn=cmd_check)
    sub.add_parser("logout-all", help="sign everybody out").set_defaults(fn=cmd_logout_all)

    s = sub.add_parser("push-to-cloud", help="copy the local database + uploads into Neon (and Vercel Blob)")
    s.add_argument("--url", help="Neon connection string postgresql://...  (or DATABASE_URL)")
    s.add_argument("--blob-token", help="Vercel Blob read-write token (or BLOB_READ_WRITE_TOKEN); "
                                        "without it files go into the database")
    s.add_argument("--replace", action="store_true", help="wipe the cloud database first if it has accounts")
    s.set_defaults(fn=cmd_push)

    s = sub.add_parser("restore", help="replace ALL data with a backup .zip / tarvyx.db (uses DATABASE_URL if set)")
    s.add_argument("file")
    s.add_argument("--yes", action="store_true", help="confirm: this replaces all data")
    s.set_defaults(fn=cmd_restore)

    args = p.parse_args()
    if args.db:
        database.DB_PATH = args.db
    if args.fn is cmd_push:
        return args.fn(args)
    if storage.CLOUD_DB or os.path.exists(database.DB_PATH):
        import contextlib, io
        with contextlib.redirect_stdout(io.StringIO()):
            database.init_db()      # bring the schema up to date (adds user IDs etc.)
    args.fn(args)


if __name__ == "__main__":
    main()
