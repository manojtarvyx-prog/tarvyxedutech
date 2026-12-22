import os, re, sqlite3, hashlib, secrets, json
from datetime import date, datetime, timedelta
from contextlib import contextmanager
import storage

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tarvyx.db")
_EMOJI = re.compile("[\U0001F000-\U0001FAFF\u2600-\u27BF\u2B00-\u2BFF\u23E9-\u23FA\uFE0F\u200D]+ ?")

PBKDF2_ITERATIONS = 260000

# Built-in Master Admins.
# Normal admins can be granted/revoked by a Master Admin.
MASTER_ADMIN_EMAILS = {
    "manoj.s.admin@tarvyxmindsystems.com",
    "sahera.s.admin@tarvyxmindsystems.com",
}

# Optional local SQLite master email, kept outside source control.
_local_master = os.path.join(os.path.dirname(DB_PATH), ".env.master")
if not storage.CLOUD_DB and not storage.ON_VERCEL and os.path.isfile(_local_master):
    with open(_local_master, encoding="utf8") as config:
        email = config.read().strip().lower()
        if email:
            MASTER_ADMIN_EMAILS.add(email)

# Permissions available to normal admins.
ADMIN_PERMISSIONS = [
    "dashboard",
    "students",
    "teachers",
    "parents",
    "classes",
    "attendance",
    "homework",
    "projects",
    "resources",
    "timetable",
    "doubts",
    "forum",
    "notices",
    "tickets",
    "reports",
]

def is_master_admin_email(email):
    return (email or "").strip().lower() in MASTER_ADMIN_EMAILS

def get_admin_permissions(admin_row):
    """Return the saved permission list for an admin row."""
    try:
        value = admin_row["permissions"]
        if not value:
            return []
        data = json.loads(value)
        return data if isinstance(data, list) else []
    except (KeyError, TypeError, ValueError):
        return []

def admin_has_permission(admin_row, permission):
    """Master admins have every permission; normal admins use saved permissions."""
    if not admin_row:
        return False
    if int(admin_row["is_master"] or 0) == 1:
        return True
    return permission in get_admin_permissions(admin_row)

def admin_is_active(admin_row):
    """Deleted/missing/disabled admins must not be allowed to log in."""
    return bool(admin_row) and (admin_row["status"] or "").lower() == "active"

def hash_password(plain):
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", plain.encode(), bytes.fromhex(salt), PBKDF2_ITERATIONS).hex()
    return f"pbkdf2${PBKDF2_ITERATIONS}${salt}${digest}"

def verify_password(plain, hashed):
    try:
        scheme, iterations, salt, digest = hashed.split("$")
        if scheme != "pbkdf2": return False
        test = hashlib.pbkdf2_hmac("sha256", plain.encode(), bytes.fromhex(salt), int(iterations)).hex()
        return secrets.compare_digest(test, digest)
    except (ValueError, AttributeError):
        return False

@contextmanager
def get_db(*, migration=False):
    conn = storage.connect(DB_PATH, migration=True) if migration else storage.connect(DB_PATH)   # local SQLite file, or Neon PostgreSQL (see storage.py)
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()

# Bump when the schema or migrations change. On start-up, a database already at this
# version skips the (many) migration checks — important on Vercel, where every cold
# start would otherwise make dozens of round trips to the cloud database.
SCHEMA_VERSION = "2026.12.22-kyro"


def _schema_is_current():
    try:
        with get_db() as conn:
            row = conn.execute("SELECT value FROM app_settings WHERE key='schema_version'").fetchone()
        return bool(row) and row[0] == SCHEMA_VERSION
    except Exception:
        return False


def apply_initial_admin_password():
    """First sign-in for the two Master Admins on a new database.

    If INITIAL_ADMIN_PASSWORD is set (Vercel > Settings > Environment Variables),
    each Master Admin account gets that password ONCE and must choose its own
    password at the first sign-in. After that the setting is ignored for that
    account, so leaving it in place can't reset a password later. Remove it once
    both admins have signed in.
    """
    pw = (os.environ.get("INITIAL_ADMIN_PASSWORD") or "").strip()
    if not pw:
        return
    if len(pw) < 8:
        print("  [setup] INITIAL_ADMIN_PASSWORD is shorter than 8 characters; ignored.")
        return
    with get_db() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)")
        for email in sorted(MASTER_ADMIN_EMAILS):
            key = "initial_admin_password_used:" + email
            if conn.execute("SELECT 1 FROM app_settings WHERE key=?", (key,)).fetchone():
                continue
            row = conn.execute("SELECT id FROM admins WHERE lower(email)=lower(?)", (email,)).fetchone()
            if not row:
                continue
            conn.execute("UPDATE admins SET password_hash=?, must_change_password=1, status='active' WHERE id=?",
                         (hash_password(pw), row["id"]))
            conn.execute("INSERT INTO app_settings (key, value) VALUES (?, datetime('now'))", (key,))
            print(f"  [setup] First-sign-in password set for {email} (from INITIAL_ADMIN_PASSWORD).")


def init_db(force=False):
    if not force and _schema_is_current():
        return
    _init_db_full()
    with get_db() as conn:
        conn.execute("CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)")
        conn.execute("INSERT INTO app_settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", (SCHEMA_VERSION,))


def _init_db_full():
    with get_db(migration=True) as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS students (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
            avatar_emoji TEXT DEFAULT 'fox', dob TEXT, grade TEXT,
            joined_on TEXT DEFAULT (date('now')), streak INTEGER DEFAULT 0,
            total_points INTEGER DEFAULT 0, level INTEGER DEFAULT 1,
            coins INTEGER DEFAULT 0, mood TEXT DEFAULT '',
            gender TEXT DEFAULT '', blood_group TEXT DEFAULT '', nationality TEXT DEFAULT '',
            phone TEXT DEFAULT '', alternate_phone TEXT DEFAULT '', previous_school TEXT DEFAULT '',
            address TEXT DEFAULT '', city TEXT DEFAULT '', state TEXT DEFAULT '', pincode TEXT DEFAULT '',
            father_name TEXT DEFAULT '', mother_name TEXT DEFAULT '',
            guardian_phone TEXT DEFAULT '', guardian_email TEXT DEFAULT '',
            emergency_contact_name TEXT DEFAULT '', emergency_contact_phone TEXT DEFAULT '',
            medical_notes TEXT DEFAULT '', bio_notes TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS teachers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL, subject TEXT DEFAULT 'General',
            phone TEXT DEFAULT '', joined_on TEXT DEFAULT (date('now')),
            dob TEXT DEFAULT '', gender TEXT DEFAULT '', blood_group TEXT DEFAULT '',
            nationality TEXT DEFAULT '', qualification TEXT DEFAULT '',
            experience_years TEXT DEFAULT '', specialization TEXT DEFAULT '',
            department TEXT DEFAULT '', employee_code TEXT DEFAULT '',
            alternate_phone TEXT DEFAULT '',
            address TEXT DEFAULT '', city TEXT DEFAULT '', state TEXT DEFAULT '', pincode TEXT DEFAULT '',
            emergency_contact_name TEXT DEFAULT '', emergency_contact_phone TEXT DEFAULT '',
            bio_notes TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS admins (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            designation TEXT DEFAULT 'Administrator',
            status TEXT DEFAULT 'active',
            is_master INTEGER DEFAULT 0,
            permissions TEXT DEFAULT '[]',
            phone TEXT DEFAULT '', alternate_phone TEXT DEFAULT '',
            dob TEXT DEFAULT '', gender TEXT DEFAULT '', blood_group TEXT DEFAULT '',
            nationality TEXT DEFAULT '', department TEXT DEFAULT '',
            qualification TEXT DEFAULT '', employee_code TEXT DEFAULT '',
            address TEXT DEFAULT '', city TEXT DEFAULT '', state TEXT DEFAULT '', pincode TEXT DEFAULT '',
            emergency_contact_name TEXT DEFAULT '', emergency_contact_phone TEXT DEFAULT '',
            bio_notes TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS activity_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_role TEXT, actor_id INTEGER, actor_name TEXT,
            action TEXT, detail TEXT,
            created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS homework (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, subject TEXT, title TEXT, description TEXT,
            due_date TEXT, status TEXT DEFAULT 'new', color TEXT DEFAULT '#FF6B4A')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, title TEXT, subject TEXT, description TEXT,
            progress INTEGER DEFAULT 0, status TEXT DEFAULT 'assigned',
            feedback TEXT DEFAULT '', stars INTEGER DEFAULT 0,
            submitted_on TEXT, file_name TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS resources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            subject TEXT, title TEXT, rtype TEXT DEFAULT 'PDF',
            url TEXT DEFAULT '#', icon TEXT DEFAULT '📄', uploaded_by TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS bookmarks (
            student_id INTEGER, resource_id INTEGER,
            PRIMARY KEY (student_id, resource_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS periods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS timetable (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            day TEXT, slot TEXT, period_id INTEGER, subject TEXT, room TEXT,
            color TEXT DEFAULT '#FF6B4A', is_online INTEGER DEFAULT 0,
            meeting_link TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS moods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, mood TEXT, logged_on TEXT DEFAULT (date('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS badges (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, badge_name TEXT, badge_icon TEXT,
            earned_on TEXT DEFAULT (date('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS doubts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, question TEXT, subject TEXT,
            answer TEXT DEFAULT '', status TEXT DEFAULT 'open',
            asked_on TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS forum_posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, body TEXT, subject TEXT DEFAULT 'General',
            posted_on TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS wall_of_fame (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, project_id INTEGER, pinned_by TEXT,
            pinned_on TEXT DEFAULT (date('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS notices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT, body TEXT, color TEXT DEFAULT '#06D6A0',
            audience TEXT DEFAULT 'all', created_by TEXT DEFAULT '',
            posted_on TEXT DEFAULT (date('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS game_scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, game_name TEXT, score INTEGER,
            played_on TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS classes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL, subject TEXT DEFAULT 'General', grade TEXT,
            created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS class_teachers (
            class_id INTEGER, teacher_id INTEGER,
            PRIMARY KEY (class_id, teacher_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS class_students (
            class_id INTEGER, student_id INTEGER,
            PRIMARY KEY (class_id, student_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS parents (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL, status TEXT DEFAULT 'active',
            relationship TEXT DEFAULT '', dob TEXT DEFAULT '', gender TEXT DEFAULT '',
            blood_group TEXT DEFAULT '', nationality TEXT DEFAULT '',
            occupation TEXT DEFAULT '', organization TEXT DEFAULT '',
            alternate_phone TEXT DEFAULT '',
            address TEXT DEFAULT '', city TEXT DEFAULT '', state TEXT DEFAULT '', pincode TEXT DEFAULT '',
            emergency_contact_name TEXT DEFAULT '', emergency_contact_phone TEXT DEFAULT '',
            bio_notes TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS parent_students (
            parent_id INTEGER, student_id INTEGER,
            PRIMARY KEY (parent_id, student_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, class_id INTEGER,
            att_date TEXT DEFAULT (date('now')),
            status TEXT DEFAULT 'present',
            behavior_rating INTEGER DEFAULT 5,
            notes TEXT DEFAULT '',
            marked_by TEXT DEFAULT '',
            marked_at TEXT DEFAULT (datetime('now')),
            UNIQUE(student_id, class_id, att_date))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS teacher_attendance (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER,
            att_date TEXT DEFAULT (date('now')),
            status TEXT DEFAULT 'present',
            notes TEXT DEFAULT '',
            marked_by TEXT DEFAULT '',
            marked_at TEXT DEFAULT (datetime('now')),
            UNIQUE(teacher_id, att_date))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS teacher_feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER, student_id INTEGER,
            rating INTEGER DEFAULT 5,
            comment TEXT DEFAULT '',
            submitted_on TEXT DEFAULT (datetime('now')),
            UNIQUE(teacher_id, student_id))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS daily_goals (
            student_id INTEGER PRIMARY KEY,
            target_xp INTEGER DEFAULT 50,
            streak INTEGER DEFAULT 0,
            last_met_date TEXT DEFAULT '')""")
        conn.execute("""CREATE TABLE IF NOT EXISTS tickets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_no TEXT UNIQUE,
            user_role TEXT NOT NULL, user_id INTEGER NOT NULL,
            user_name TEXT NOT NULL, user_email TEXT NOT NULL,
            subject TEXT NOT NULL, category TEXT DEFAULT 'Other',
            priority TEXT DEFAULT 'Low', status TEXT DEFAULT 'Open',
            assigned_admin_id INTEGER, assigned_admin_name TEXT DEFAULT '',
            user_unread INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')),
            updated_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS ticket_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ticket_id INTEGER NOT NULL,
            sender_role TEXT NOT NULL, sender_name TEXT NOT NULL,
            message TEXT DEFAULT '',
            attachment_path TEXT DEFAULT '', attachment_name TEXT DEFAULT '',
            is_internal INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS class_notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            recipient_role TEXT NOT NULL, recipient_id INTEGER NOT NULL,
            title TEXT, body TEXT, timetable_id INTEGER,
            is_read INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')))""")
        # One-time codes for login verification and Forgot Password. Only hashes
        # are stored; `token_hash` ties a pending login to the browser that started it.
        conn.execute("""CREATE TABLE IF NOT EXISTS otp_codes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role TEXT NOT NULL, user_id INTEGER NOT NULL, email TEXT NOT NULL,
            purpose TEXT NOT NULL, code_hash TEXT NOT NULL, token_hash TEXT DEFAULT '',
            attempts INTEGER DEFAULT 0, used INTEGER DEFAULT 0,
            expires_at TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')))""")
        # Parent Bills — fees billed to a parent for one of their linked children.
        conn.execute("""CREATE TABLE IF NOT EXISTS parent_bills (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_no TEXT UNIQUE,
            parent_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
            title TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0,
            due_date TEXT DEFAULT '', status TEXT DEFAULT 'unpaid',
            paid_on TEXT DEFAULT '', notes TEXT DEFAULT '',
            created_by TEXT DEFAULT '',
            created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("""CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY, value TEXT NOT NULL)""")
        conn.execute("""CREATE TABLE IF NOT EXISTS kyro_memory (
            id INTEGER PRIMARY KEY AUTOINCREMENT, portal TEXT NOT NULL, owner_id INTEGER NOT NULL,
            kind TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("CREATE INDEX IF NOT EXISTS kyro_owner ON kyro_memory(portal,owner_id,kind,id)")
    migrate_db()
    with get_db() as conn:
        ensure_member_ids(conn)
        # Uploaded files kept inside the database (used on Vercel; see storage.py)
        conn.execute("""CREATE TABLE IF NOT EXISTS uploaded_files (
            path TEXT PRIMARY KEY, data BLOB, content_type TEXT, size INTEGER,
            created_at TEXT DEFAULT (datetime('now')))""")
        # One row per backup destination per run (see backup.py and Admin > System)
        conn.execute("""CREATE TABLE IF NOT EXISTS backup_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT, started_at TEXT DEFAULT (datetime('now')),
            finished_at TEXT DEFAULT '', trigger TEXT DEFAULT '', target TEXT DEFAULT '',
            status TEXT DEFAULT 'running', tables INTEGER DEFAULT 0, row_count INTEGER DEFAULT 0,
            files INTEGER DEFAULT 0, detail TEXT DEFAULT '')""")
        ensure_change_log(conn)
        remove_empty_resources(conn)


def remove_empty_resources(conn):
    """Resources with nothing to open (no file and no link, or a 0-byte file) are removed:
    students and teachers would otherwise see them as empty files."""
    conn.execute("DELETE FROM resources WHERE COALESCE(TRIM(url),'') IN ('', '#')")
    empty = [r["path"] for r in conn.execute(
        "SELECT path FROM uploaded_files WHERE path LIKE 'static/uploads/resources/%' AND COALESCE(size, 0)=0").fetchall()]
    for path in empty:
        conn.execute("DELETE FROM resources WHERE url=? OR url=?", ("/" + path, path))
        conn.execute("DELETE FROM uploaded_files WHERE path=?", (path,))


# Tables whose every insert/update/delete is recorded in change_log. Secrets and bulky
# data are left out: sign-in codes, the session secret, file bytes, and the logs themselves.
CHANGE_LOG_SKIP = {"change_log", "backup_runs", "otp_codes", "app_settings", "uploaded_files", "activity_log"}
CHANGE_LOG_HIDE = ("password_hash", "code_hash", "token_hash", "payload")


def ensure_change_log(conn):
    """PostgreSQL only: a trigger on every table writes each change (who/what/when, the row
    as JSON, passwords removed) to change_log. backup.py ships it to Cloud SQL and S3/Athena,
    so every event in the app is preserved, not just the nightly snapshot."""
    if not storage.USE_PG:
        return
    conn.execute("""CREATE TABLE IF NOT EXISTS change_log (
        id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
        changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        table_name TEXT NOT NULL, operation TEXT NOT NULL, row_id TEXT, data JSONB)""")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_change_log_time ON change_log (changed_at)")
    hide = " - ".join(f"'{c}'" for c in CHANGE_LOG_HIDE)
    conn.execute(f"""CREATE OR REPLACE FUNCTION tarvyx_log_change() RETURNS trigger
        LANGUAGE plpgsql AS $$
        DECLARE r JSONB;
        BEGIN
          IF TG_OP = 'DELETE' THEN r := to_jsonb(OLD); ELSE r := to_jsonb(NEW); END IF;
          r := r - {hide};
          INSERT INTO change_log (table_name, operation, row_id, data)
          VALUES (TG_TABLE_NAME, TG_OP, COALESCE(r->>'id', r->>'key', r->>'path'), r);
          IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
          RETURN NEW;
        END $$""")
    tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    have = {r[0] for r in conn.execute(
        "SELECT event_object_table FROM information_schema.triggers WHERE trigger_name='trg_change_log'").fetchall()}
    for t in tables:
        if t not in CHANGE_LOG_SKIP and t not in have:
            conn.execute(f"CREATE TRIGGER trg_change_log AFTER INSERT OR UPDATE OR DELETE ON {t} "
                         f"FOR EACH ROW EXECUTE FUNCTION tarvyx_log_change()")

def log_activity(actor_role, actor_id, actor_name, action, detail=""):
    with get_db() as conn:
        conn.execute("INSERT INTO activity_log (actor_role,actor_id,actor_name,action,detail) VALUES (?,?,?,?,?)",
            (actor_role, actor_id, actor_name, action, detail))

def notify_user(conn, role, user_id, title, body, timetable_id=None):
    """Personal, single-recipient notification (as opposed to `notices`, which are
    broadcast by audience). Reuses the same connection/transaction as the caller —
    call this inside the caller's own `with get_db() as conn:` block, not on its own."""
    title = _EMOJI.sub("", title or "").strip()
    body = _EMOJI.sub("", body or "").strip()
    conn.execute("INSERT INTO class_notifications (recipient_role,recipient_id,title,body,timetable_id) VALUES (?,?,?,?,?)",
        (role, user_id, title, body, timetable_id))

# ── User IDs (STU-2026-0001 …) ─────────────────────────────────────────
# Every person gets a readable, permanent ID they can sign in with. The number is
# the row id, so it is unique per table; the year is when the account was created.
MEMBER_PREFIX = {"students": "STU", "teachers": "TCH", "parents": "PAR", "admins": "ADM"}


def ensure_member_ids(conn):
    """Add the member_id / must_change_password columns, a unique index, an insert
    trigger that numbers every new account automatically, and fill in old rows."""
    for table, prefix in MEMBER_PREFIX.items():
        cols = {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}
        if not cols:
            continue
        if "member_id" not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN member_id TEXT")
        if "must_change_password" not in cols:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0")
        conn.execute(f"CREATE UNIQUE INDEX IF NOT EXISTS ux_{table}_member_id ON {table}(member_id)")
        if storage.USE_PG:
            conn.execute(f"""CREATE OR REPLACE FUNCTION trg_{table}_member_id() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                  IF NEW.member_id IS NULL OR NEW.member_id = '' THEN
                    NEW.member_id := '{prefix}-' || to_char(now(), 'YYYY') || '-' || lpad(NEW.id::text, 4, '0');
                  END IF;
                  RETURN NEW;
                END $$""")
            conn.execute(f"DROP TRIGGER IF EXISTS trg_{table}_member_id ON {table}")
            conn.execute(f"CREATE TRIGGER trg_{table}_member_id BEFORE INSERT ON {table} "
                         f"FOR EACH ROW EXECUTE FUNCTION trg_{table}_member_id()")
        else:
            conn.execute(f"""CREATE TRIGGER IF NOT EXISTS trg_{table}_member_id AFTER INSERT ON {table}
            WHEN NEW.member_id IS NULL OR NEW.member_id = ''
            BEGIN
              UPDATE {table} SET member_id = '{prefix}-' || strftime('%Y','now') || '-' || printf('%04d', NEW.id)
              WHERE id = NEW.id;
            END""")
        year_col = "joined_on" if "joined_on" in cols else None
        for row in conn.execute(f"SELECT id{', ' + year_col if year_col else ''} FROM {table} "
                                f"WHERE member_id IS NULL OR member_id = ''").fetchall():
            year = (str(row[1])[:4] if year_col and row[1] and str(row[1])[:4].isdigit()
                    else datetime.now().strftime("%Y"))
            conn.execute(f"UPDATE {table} SET member_id=? WHERE id=?", (f"{prefix}-{year}-{row[0]:04d}", row[0]))


def migrate_db():
    """Bring an older tarvyx.db (plaintext 'password' column, no admins/activity_log,
    no account status, no class scoping) up to the current schema without losing
    existing rows."""
    with get_db() as conn:
        for table in ("students", "teachers"):
            cols = [r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()]
            if "password_hash" not in cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN password_hash TEXT")
            if "password" in cols:
                for row in conn.execute(f"SELECT id, password FROM {table} WHERE password_hash IS NULL").fetchall():
                    conn.execute(f"UPDATE {table} SET password_hash=? WHERE id=?",
                        (hash_password(row["password"]), row["id"]))
                # Drop the legacy plaintext column entirely (SQLite 3.35+) — its NOT NULL
                # constraint otherwise breaks every fresh INSERT that only sets password_hash.
                conn.execute(f"ALTER TABLE {table} DROP COLUMN password")
            if "status" not in cols:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN status TEXT DEFAULT 'active'")
                conn.execute(f"UPDATE {table} SET status='active' WHERE status IS NULL")

        # ── Upgrade the admins table without losing existing accounts ──
        admin_cols = [r["name"] for r in conn.execute("PRAGMA table_info(admins)").fetchall()]

        if "designation" not in admin_cols:
            conn.execute("ALTER TABLE admins ADD COLUMN designation TEXT DEFAULT 'Administrator'")
            print("  [migrate] Added designation column to admins")

        if "status" not in admin_cols:
            conn.execute("ALTER TABLE admins ADD COLUMN status TEXT DEFAULT 'active'")
            conn.execute("UPDATE admins SET status='active' WHERE status IS NULL OR status=''")
            print("  [migrate] Added admin status column")

        if "is_master" not in admin_cols:
            conn.execute("ALTER TABLE admins ADD COLUMN is_master INTEGER DEFAULT 0")
            print("  [migrate] Added admin master flag")

        if "permissions" not in admin_cols:
            conn.execute("ALTER TABLE admins ADD COLUMN permissions TEXT DEFAULT '[]'")
            print("  [migrate] Added admin permissions column")

        # Never trust the database to keep the two Master Admin accounts
        # correctly classified. Re-apply their protected status on every start.
        for master_email in MASTER_ADMIN_EMAILS:
            conn.execute(
                """UPDATE admins
                   SET is_master=1, status='active'
                   WHERE lower(email)=lower(?)""",
                (master_email,)
            )

        # Any account that is not one of the two Master Admins is a normal
        # admin. It may only log in when status='active' and permissions exist.
        conn.execute(
            f"""UPDATE admins
               SET is_master=0
               WHERE lower(email) NOT IN ({",".join("?" for _ in MASTER_ADMIN_EMAILS)})""",
            tuple(MASTER_ADMIN_EMAILS)
        )

        student_cols = [r["name"] for r in conn.execute("PRAGMA table_info(students)").fetchall()]
        if "ai_intro_seen" not in student_cols:
            conn.execute("ALTER TABLE students ADD COLUMN ai_intro_seen INTEGER DEFAULT 0")
        for _bio_col in (
            "gender", "blood_group", "nationality", "phone", "alternate_phone", "previous_school",
            "address", "city", "state", "pincode",
            "father_name", "mother_name", "guardian_phone", "guardian_email",
            "emergency_contact_name", "emergency_contact_phone",
            "medical_notes", "bio_notes",
        ):
            if _bio_col not in student_cols:
                conn.execute(f"ALTER TABLE students ADD COLUMN {_bio_col} TEXT DEFAULT ''")
        _teacher_cols_bio = [r["name"] for r in conn.execute("PRAGMA table_info(teachers)").fetchall()]
        for _bio_col in (
            "dob", "gender", "blood_group", "nationality",
            "qualification", "experience_years", "specialization", "department", "employee_code",
            "alternate_phone", "address", "city", "state", "pincode",
            "emergency_contact_name", "emergency_contact_phone", "bio_notes",
        ):
            if _bio_col not in _teacher_cols_bio:
                conn.execute(f"ALTER TABLE teachers ADD COLUMN {_bio_col} TEXT DEFAULT ''")
        _parent_cols_bio = [r["name"] for r in conn.execute("PRAGMA table_info(parents)").fetchall()]
        for _bio_col in (
            "relationship", "dob", "gender", "blood_group", "nationality",
            "occupation", "organization", "alternate_phone",
            "address", "city", "state", "pincode",
            "emergency_contact_name", "emergency_contact_phone", "bio_notes",
        ):
            if _bio_col not in _parent_cols_bio:
                conn.execute(f"ALTER TABLE parents ADD COLUMN {_bio_col} TEXT DEFAULT ''")
        _admin_cols_bio = [r["name"] for r in conn.execute("PRAGMA table_info(admins)").fetchall()]
        for _bio_col in (
            "phone", "alternate_phone", "dob", "gender", "blood_group", "nationality",
            "department", "qualification", "employee_code",
            "address", "city", "state", "pincode",
            "emergency_contact_name", "emergency_contact_phone", "bio_notes",
        ):
            if _bio_col not in _admin_cols_bio:
                conn.execute(f"ALTER TABLE admins ADD COLUMN {_bio_col} TEXT DEFAULT ''")
        if "submitted_at" not in _cols(conn, "homework"):
            conn.execute("ALTER TABLE homework ADD COLUMN submitted_at TEXT")
        conn.execute("""CREATE TABLE IF NOT EXISTS xp_history (
            student_id INTEGER NOT NULL, recorded_on TEXT NOT NULL, points INTEGER NOT NULL,
            PRIMARY KEY(student_id,recorded_on))""")
        conn.execute("""INSERT OR IGNORE INTO xp_history(student_id,recorded_on,points)
            SELECT id,date('now'),total_points FROM students WHERE total_points IS NOT NULL""")
        conn.execute("""CREATE TABLE IF NOT EXISTS student_wishes (
            sender_id INTEGER NOT NULL, recipient_id INTEGER NOT NULL, message TEXT NOT NULL,
            sent_on TEXT NOT NULL, PRIMARY KEY(sender_id, recipient_id, sent_on))""")
        for table, fields in (("class_notifications","recipient_role,recipient_id,created_at"),
                              ("homework","student_id,status"), ("class_students","student_id,class_id"),
                              ("moods","student_id,logged_on"), ("doubts","student_id,asked_on"),
                              ("attendance","student_id,att_date"), ("student_wishes","recipient_id,sent_on")):
            conn.execute(f"CREATE INDEX IF NOT EXISTS idx_portal_{table} ON {table} ({fields})")
        resource_cols = {r["name"] for r in conn.execute("PRAGMA table_info(resources)").fetchall()}
        for column in ("class_id", "teacher_id"):
            if column not in resource_cols:
                conn.execute(f"ALTER TABLE resources ADD COLUMN {column} INTEGER")
        tt_cols = [r["name"] for r in conn.execute("PRAGMA table_info(timetable)").fetchall()]
        if "class_id" not in tt_cols:
            conn.execute("ALTER TABLE timetable ADD COLUMN class_id INTEGER")
        if "teacher_id" not in tt_cols:
            conn.execute("ALTER TABLE timetable ADD COLUMN teacher_id INTEGER")
        if "meeting_link" not in tt_cols:
            conn.execute("ALTER TABLE timetable ADD COLUMN meeting_link TEXT DEFAULT ''")
        if "period_id" not in tt_cols:
            conn.execute("ALTER TABLE timetable ADD COLUMN period_id INTEGER")
        if conn.execute("SELECT COUNT(*) c FROM periods").fetchone()["c"] == 0:
            for name, st, et in [("Period 1", "08:00", "09:00"), ("Period 2", "09:00", "10:00"),
                                  ("Period 3", "10:00", "11:00"), ("Period 4", "11:00", "12:00")]:
                conn.execute("INSERT INTO periods (name,start_time,end_time) VALUES (?,?,?)", (name, st, et))
        # Backfill period_id on rows created before periods existed, by matching the
        # legacy free-text `slot` (e.g. "08:00") to a period's start_time.
        for row in conn.execute("SELECT id, slot FROM timetable WHERE period_id IS NULL AND slot IS NOT NULL AND slot!=''").fetchall():
            p = conn.execute("SELECT id FROM periods WHERE start_time=?", (row["slot"],)).fetchone()
            if p:
                conn.execute("UPDATE timetable SET period_id=? WHERE id=?", (p["id"], row["id"]))
        notice_cols = [r["name"] for r in conn.execute("PRAGMA table_info(notices)").fetchall()]
        if "audience" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN audience TEXT DEFAULT 'all'")
            conn.execute("UPDATE notices SET audience='all' WHERE audience IS NULL")
        if "created_by" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN created_by TEXT DEFAULT ''")
        res_cols = [r["name"] for r in conn.execute("PRAGMA table_info(resources)").fetchall()]
        if "uploaded_by" not in res_cols:
            conn.execute("ALTER TABLE resources ADD COLUMN uploaded_by TEXT DEFAULT ''")
        teacher_cols = [r["name"] for r in conn.execute("PRAGMA table_info(teachers)").fetchall()]
        if "phone" not in teacher_cols:
            conn.execute("ALTER TABLE teachers ADD COLUMN phone TEXT DEFAULT ''")
        if "joined_on" not in teacher_cols:
            conn.execute("ALTER TABLE teachers ADD COLUMN joined_on TEXT DEFAULT ''")
            conn.execute("UPDATE teachers SET joined_on=date('now') WHERE joined_on=''")
        hw_cols = [r["name"] for r in conn.execute("PRAGMA table_info(homework)").fetchall()]
        if "file_path" not in hw_cols:
            conn.execute("ALTER TABLE homework ADD COLUMN file_path TEXT DEFAULT ''")
        if "completed_on" not in hw_cols:
            conn.execute("ALTER TABLE homework ADD COLUMN completed_on TEXT")
        if "assigned_by" not in hw_cols:
            conn.execute("ALTER TABLE homework ADD COLUMN assigned_by TEXT DEFAULT ''")
        if "assigned_on" not in hw_cols:
            conn.execute("ALTER TABLE homework ADD COLUMN assigned_on TEXT DEFAULT ''")
        if "teacher_file_path" not in hw_cols:
            # The teacher's own attachment (e.g. a worksheet PDF) made at assignment
            # time — kept separate from `file_path`, which is the student's submission.
            conn.execute("ALTER TABLE homework ADD COLUMN teacher_file_path TEXT DEFAULT ''")
        if "answer_text" not in hw_cols:
            # The student's written work, saved from the homework workspace.
            conn.execute("ALTER TABLE homework ADD COLUMN answer_text TEXT DEFAULT ''")
        if "started_on" not in hw_cols:
            conn.execute("ALTER TABLE homework ADD COLUMN started_on TEXT")
        notice_cols = [r["name"] for r in conn.execute("PRAGMA table_info(notices)").fetchall()]
        # Notifications module: drafts, scheduled sends, edits.
        if "status" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN status TEXT DEFAULT 'published'")
        if "scheduled_at" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN scheduled_at TEXT DEFAULT ''")
        if "updated_on" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN updated_on TEXT DEFAULT ''")
        if "updated_by" not in notice_cols:
            conn.execute("ALTER TABLE notices ADD COLUMN updated_by TEXT DEFAULT ''")
        proj_cols = [r["name"] for r in conn.execute("PRAGMA table_info(projects)").fetchall()]
        if "file_path" not in proj_cols:
            conn.execute("ALTER TABLE projects ADD COLUMN file_path TEXT DEFAULT ''")
        if "assigned_by" not in proj_cols:
            conn.execute("ALTER TABLE projects ADD COLUMN assigned_by TEXT DEFAULT ''")
        if "assigned_on" not in proj_cols:
            conn.execute("ALTER TABLE projects ADD COLUMN assigned_on TEXT DEFAULT ''")
        if "teacher_file_path" not in proj_cols:
            conn.execute("ALTER TABLE projects ADD COLUMN teacher_file_path TEXT DEFAULT ''")
        conn.execute("""CREATE TABLE IF NOT EXISTS teacher_payslips (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            teacher_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            file_path TEXT NOT NULL,
            uploaded_by TEXT DEFAULT '',
            uploaded_on TEXT DEFAULT (datetime('now')))""")
        for name, subj in [("Machine Learning", "Machine Learning"), ("Deep Learning", "Deep Learning")]:
            if demo_seed_disabled(conn):
                break
            if not conn.execute("SELECT id FROM classes WHERE name=?", (name,)).fetchone():
                conn.execute("INSERT INTO classes (name,subject) VALUES (?,?)", (name, subj))
        # ── Ensure only the two permanent Master Admin accounts exist ──
        # Create the two built-in Master Admins.
        # Other people must be explicitly granted admin access from the
        # Admin Management screen before they can log in as an admin.
        master_admins = [
            ("Sahera Tazeen", "sahera.s.admin@tarvyxmindsystems.com", "Founder & Managing Director"),
            ("Manoj Kumar", "manoj.s.admin@tarvyxmindsystems.com", "Founder & Chief Executive Officer"),
        ]

        for full_name, email, designation in master_admins:
            existing = conn.execute(
                "SELECT id FROM admins WHERE lower(email)=lower(?)", (email,)
            ).fetchone()

            if existing:
                # Keep the account active and protected as a Master Admin. The password
                # is NEVER touched here — it used to be reset to a value written in
                # this file on every start-up, which let anyone who had seen the
                # source code sign in as a Master Admin.
                conn.execute(
                    """UPDATE admins SET status='active', is_master=1
                       WHERE lower(email)=lower(?)""", (email,))
            else:
                # Brand-new database: create the account with a random password and
                # show it once in the console. Change it with
                #   python manage.py set-password admin <email>
                password = secrets.token_urlsafe(12)
                conn.execute(
                    """INSERT INTO admins
                       (full_name,email,password_hash,designation,status,is_master,permissions)
                       VALUES (?,?,?,?,?,?,?)""",
                    (full_name, email, hash_password(password), designation,
                     "active", 1, json.dumps(ADMIN_PERMISSIONS))
                )
                print(f"  [setup] Master Admin created -> {email}  temporary password: {password}")

        # Accounts that were previously seeded by the old five-account
        # implementation must NOT retain admin access automatically.
        # A Master Admin can explicitly re-enable them later.
        legacy_non_master_emails = [
            "ajishan.j.admin@tarvyxmindsystems.com",
            "meenakshi.r.admin@tarvyxmindsystems.com",
            "saharika.t.admin@tarvyxmindsystems.com",
            "admin@tarvyx.com",
        ]

        for email in legacy_non_master_emails:
            conn.execute(
                """UPDATE admins
                   SET status='disabled', is_master=0, permissions='[]'
                   WHERE lower(email)=lower(?)""",
                (email,)
            )

        # Existing non-master admins remain normal admins. They do not receive
        # any permission automatically unless a Master Admin grants it.
        conn.execute(
            """UPDATE admins
               SET permissions='[]'
               WHERE is_master=0
                 AND (permissions IS NULL OR permissions='')"""
        )

        merge_duplicate_people(conn)
        migrate_enrolments_and_attendance(conn)

        for name, cols in [("homework", "student_id"), ("projects", "student_id"),
                           ("badges", "student_id"), ("attendance", "student_id"),
                           ("attendance", "class_id, att_date"), ("class_students", "student_id"),
                           ("class_teachers", "teacher_id"), ("timetable", "teacher_id"),
                           ("timetable", "class_id"), ("parent_students", "student_id"),
                           ("parent_bills", "parent_id"), ("parent_bills", "student_id"),
                           ("class_notifications", "recipient_role, recipient_id"),
                           ("otp_codes", "role, email, purpose")]:
            idx = f"idx_{name}_{cols.replace(', ', '_')}"
            conn.execute(f"CREATE INDEX IF NOT EXISTS {idx} ON {name} ({cols})")

def _cols(conn, table):
    return {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}

def migrate_enrolments_and_attendance(conn):
    """Course enrolments, per-enrolment timetables, class-wise attendance with
    freeze/audit, parent contact numbers and teacher login-security fields.
    Every step checks before acting, so this is safe to run on every start."""
    # One student profile, many course enrolments: each class_students row is an
    # enrolment with its own teacher, start date and status.
    cs = _cols(conn, "class_students")
    if "teacher_id" not in cs:
        conn.execute("ALTER TABLE class_students ADD COLUMN teacher_id INTEGER")
        # Backfill from the class's teacher when the class has exactly one.
        conn.execute("""UPDATE class_students SET teacher_id=(
                SELECT MIN(ct.teacher_id) FROM class_teachers ct WHERE ct.class_id=class_students.class_id)
            WHERE (SELECT COUNT(*) FROM class_teachers ct WHERE ct.class_id=class_students.class_id)=1""")
    if "start_date" not in cs:
        conn.execute("ALTER TABLE class_students ADD COLUMN start_date TEXT DEFAULT ''")
    if "status" not in cs:
        conn.execute("ALTER TABLE class_students ADD COLUMN status TEXT DEFAULT 'active'")
        conn.execute("UPDATE class_students SET status='active' WHERE status IS NULL OR status=''")
    if "enrolled_on" not in cs:
        conn.execute("ALTER TABLE class_students ADD COLUMN enrolled_on TEXT DEFAULT ''")
        conn.execute("UPDATE class_students SET enrolled_on=date('now') WHERE enrolled_on IS NULL OR enrolled_on=''")

    # A timetable slot either belongs to the whole class (student_id NULL) or to one
    # student's enrolment — so two students on the same course can have different timings.
    if "student_id" not in _cols(conn, "timetable"):
        conn.execute("ALTER TABLE timetable ADD COLUMN student_id INTEGER")

    if "phone" not in _cols(conn, "parents"):
        conn.execute("ALTER TABLE parents ADD COLUMN phone TEXT DEFAULT ''")
    t_cols = _cols(conn, "teachers")
    if "last_login_at" not in t_cols:
        conn.execute("ALTER TABLE teachers ADD COLUMN last_login_at TEXT DEFAULT ''")
    if "payload" not in _cols(conn, "otp_codes"):
        # Pending value confirmed by a code (e.g. a new password hash or new email).
        conn.execute("ALTER TABLE otp_codes ADD COLUMN payload TEXT DEFAULT ''")

    # Attendance per scheduled class: the old UNIQUE(student, class, date) allowed only
    # one record per student per day per course. Rebuild with the timetable slot in the
    # key (0 = a class marked outside the timetable), plus teacher and freeze fields.
    if "timetable_id" not in _cols(conn, "attendance"):
        conn.execute("""CREATE TABLE attendance_new (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id INTEGER, class_id INTEGER,
            timetable_id INTEGER NOT NULL DEFAULT 0,
            teacher_id INTEGER,
            att_date TEXT DEFAULT (date('now')),
            start_time TEXT DEFAULT '', end_time TEXT DEFAULT '',
            status TEXT DEFAULT 'present',
            behavior_rating INTEGER DEFAULT 5,
            notes TEXT DEFAULT '',
            marked_by TEXT DEFAULT '',
            marked_at TEXT DEFAULT (datetime('now')),
            locked INTEGER DEFAULT 0, locked_by TEXT DEFAULT '', locked_at TEXT DEFAULT '',
            UNIQUE(student_id, class_id, att_date, timetable_id))""")
        conn.execute("""INSERT INTO attendance_new (id,student_id,class_id,timetable_id,att_date,status,
                behavior_rating,notes,marked_by,marked_at)
            SELECT id,student_id,class_id,0,att_date,status,behavior_rating,notes,marked_by,marked_at FROM attendance""")
        conn.execute("DROP TABLE attendance")
        conn.execute("ALTER TABLE attendance_new RENAME TO attendance")
        print("  [migrate] attendance is now per scheduled class (with freeze/lock)")
    conn.execute("""CREATE TABLE IF NOT EXISTS attendance_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        attendance_id INTEGER, student_id INTEGER, class_id INTEGER, timetable_id INTEGER,
        att_date TEXT, action TEXT, old_status TEXT DEFAULT '', new_status TEXT DEFAULT '',
        detail TEXT DEFAULT '', actor_role TEXT, actor_name TEXT,
        changed_at TEXT DEFAULT (datetime('now')))""")
    for name, cols in [("attendance", "timetable_id, att_date"), ("attendance_audit", "timetable_id, att_date"),
                       ("timetable", "student_id")]:
        conn.execute(f"CREATE INDEX IF NOT EXISTS idx_{name}_{cols.replace(', ', '_')} ON {name} ({cols})")

# Every table that points at a student/teacher/parent row, so a duplicate account
# can be merged into the one being kept instead of leaving orphaned records.
PERSON_REFERENCES = {
    "students": [("xp_history", "student_id"), ("student_wishes", "sender_id"), ("student_wishes", "recipient_id"), ("homework", "student_id"), ("projects", "student_id"), ("badges", "student_id"),
                 ("moods", "student_id"), ("doubts", "student_id"), ("forum_posts", "student_id"),
                 ("game_scores", "student_id"), ("wall_of_fame", "student_id"),
                 ("attendance", "student_id"), ("teacher_feedback", "student_id"),
                 ("daily_goals", "student_id"), ("bookmarks", "student_id"),
                 ("class_students", "student_id"), ("parent_students", "student_id"),
                 ("parent_bills", "student_id"), ("chat_history", "student_id"),
                 ("topics_covered", "student_id"), ("exam_attempts", "student_id"),
                 ("exam_assignments", "student_id"), ("exam_sessions", "student_id"),
                 ("timetable", "student_id"), ("attendance_audit", "student_id")],
    "teachers": [("class_teachers", "teacher_id"), ("timetable", "teacher_id"),
                 ("teacher_attendance", "teacher_id"), ("teacher_feedback", "teacher_id"),
                 ("teacher_payslips", "teacher_id"), ("exams", "created_by_teacher_id")],
    "parents": [("parent_students", "parent_id"), ("parent_bills", "parent_id")],
}

def merge_duplicate_people(conn):
    """Students, teachers and parents must each appear once. Accounts are matched
    on their email (ignoring case/spaces); the oldest row is kept, every reference
    to a duplicate is moved onto it, then the duplicate is deleted. Emails are then
    stored lower-cased so the same address can't be entered twice in a new casing."""
    existing = {r["name"] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
    for table, refs in PERSON_REFERENCES.items():
        groups = conn.execute(f"""SELECT lower(trim(email)) e, MIN(id) keep_id, COUNT(*) n
            FROM {table} GROUP BY lower(trim(email)) HAVING COUNT(*) > 1""").fetchall()
        for g in groups:
            dup_ids = [r["id"] for r in conn.execute(
                f"SELECT id FROM {table} WHERE lower(trim(email))=? AND id!=?", (g["e"], g["keep_id"])).fetchall()]
            for dup in dup_ids:
                for ref_table, col in refs:
                    if ref_table not in existing:
                        continue
                    # OR IGNORE + DELETE handles link tables with a UNIQUE/PK constraint:
                    # rows the kept account already has are simply dropped.
                    conn.execute(f"UPDATE OR IGNORE {ref_table} SET {col}=? WHERE {col}=?", (g["keep_id"], dup))
                    conn.execute(f"DELETE FROM {ref_table} WHERE {col}=?", (dup,))
                conn.execute(f"DELETE FROM {table} WHERE id=?", (dup,))
            print(f"  [migrate] Merged {len(dup_ids)} duplicate {table} row(s) for {g['e']}")
        conn.execute(f"UPDATE {table} SET email=lower(trim(email)) WHERE email!=lower(trim(email))")

def demo_seed_disabled(conn):
    """True once the data has been cleared on purpose — empty tables must then stay
    empty instead of being refilled with demo students, teachers and exams."""
    return conn.execute("SELECT 1 FROM app_settings WHERE key='demo_seed_disabled' AND value='1'").fetchone() is not None

def seed_demo_data():
    # Demo accounts have publicly known passwords, so they are only created when
    # explicitly requested (SEED_DEMO_DATA=1) — never by accident on a real server.
    if os.environ.get("SEED_DEMO_DATA", "0").strip() != "1":
        return
    with get_db() as conn:
        if demo_seed_disabled(conn):
            return
        if conn.execute("SELECT COUNT(*) c FROM students").fetchone()["c"] > 0:
            return
        students = [
            ("Aarav Sharma","aarav@example.com","demo123","🦁","2008-07-10","AI Cohort 2024",520,6,120),
            ("Diya Menon","diya@example.com","demo123","🐼","2009-03-15","AI Cohort 2025",380,4,80),
            ("Kabir Iyer","kabir@example.com","demo123","🦊","2008-11-02","AI Cohort 2024",610,7,200),
            ("Sneha Reddy","sneha@example.com","demo123","🐯","2009-07-10","AI Cohort 2025",290,3,60),
        ]
        for n,e,p,em,dob,gr,pts,lvl,coins in students:
            conn.execute("INSERT INTO students (full_name,email,password_hash,avatar_emoji,dob,grade,total_points,level,coins) VALUES (?,?,?,?,?,?,?,?,?)",
                (n,e,hash_password(p),em,dob,gr,pts,lvl,coins))
        conn.execute("INSERT OR IGNORE INTO teachers (full_name,email,password_hash,subject) VALUES (?,?,?,?)",
            ("Mrs. Lakshmi","teacher@tarvyx.com",hash_password("teach123"),"Mathematics"))
        today = date.today()
        def d(n): return (today+timedelta(days=n)).strftime("%Y-%m-%d")
        for sid,sub,title,desc,due,st,clr in [
            (1,"Python Programming","Python Loops & Functions","Complete ex 4.1-4.5",d(2),"new","#7B5EA7"),
            (1,"Machine Learning","EDA with Pandas","Write titration experiment",d(1),"in-progress","#06D6A0"),
            (1,"Data Science","Build a Classifier","500-word opinion piece",d(-1),"submitted","#FF6B4A"),
            (1,"NLP","Neural Network Basics","Summarise chapter 7",d(3),"new","#4ECDC4"),
            (2,"Python Programming","NumPy Array Operations","Page 88 Q1-Q10",d(1),"new","#7B5EA7"),
        ]:
            conn.execute("INSERT INTO homework (student_id,subject,title,description,due_date,status,color) VALUES (?,?,?,?,?,?,?)",
                (sid,sub,title,desc,due,st,clr))
        for sid,title,sub,desc,prog,st,fb,stars in [
            (1,"ML Pipeline Project","Machine Learning","Build a scale model",75,"in-progress","Great concept!",4),
            (1,"NLP Sentiment Analyzer","Data Science","Creative writing piece",100,"graded","Excellent work!",5),
            (2,"EDA Report on Dataset","Machine Learning","Illustrated poster",40,"in-progress","Add more detail.",3),
        ]:
            conn.execute("INSERT INTO projects (student_id,title,subject,description,progress,status,feedback,stars) VALUES (?,?,?,?,?,?,?,?)",
                (sid,title,sub,desc,prog,st,fb,stars))
        for sub,title,rt,icon in [
            ("Python Programming","Python Crash Course — Video","Video","▶️"),
            ("Python Programming","Pandas Cheat Sheet","PDF","📄"),
            ("Python Programming","ML Quiz — Supervised Learning","Quiz","📝"),
            ("Machine Learning","Deep Learning Notes","Note","📒"),
            ("Machine Learning","NLP Tutorial — Video","Video","▶️"),
            ("Data Science","LLM Prompt Engineering Guide","PDF","📄"),
            ("NLP","Quantum Computing Intro Notes","Note","📒"),
        ]:
            conn.execute("INSERT INTO resources (subject,title,rtype,icon) VALUES (?,?,?,?)",(sub,title,rt,icon))
        period_by_start = {r["start_time"]: r["id"] for r in conn.execute("SELECT id,start_time FROM periods").fetchall()}
        for day,slot,sub,room,clr,online in [
            ("Mon","08:00","Mathematics","Lab A","#7B5EA7",0),
            ("Mon","09:00","Data Science","Lab B","#FF6B4A",0),
            ("Mon","10:00","Machine Learning","Lab C","#06D6A0",0),
            ("Mon","11:00","NLP","Lab D","#4ECDC4",0),
            ("Tue","08:00","Machine Learning","Lab C","#06D6A0",0),
            ("Tue","09:00","Mathematics","Lab A","#7B5EA7",0),
            ("Tue","10:00","Neural Networks","Lab E","#FFD23F",0),
            ("Tue","11:00","Data Science","Lab B","#FF6B4A",1),
            ("Wed","08:00","NLP","Lab D","#4ECDC4",0),
            ("Wed","09:00","Machine Learning","Lab C","#06D6A0",0),
            ("Wed","10:00","Mathematics","Lab A","#7B5EA7",1),
            ("Wed","11:00","LLMs","Lab F","#EF476F",0),
            ("Thu","08:00","Data Science","Lab B","#FF6B4A",0),
            ("Thu","09:00","NLP","Lab D","#4ECDC4",0),
            ("Thu","10:00","Neural Networks","Lab E","#FFD23F",0),
            ("Thu","11:00","Mathematics","Lab A","#7B5EA7",0),
            ("Fri","08:00","Machine Learning","Lab C","#06D6A0",0),
            ("Fri","09:00","LLMs","Lab F","#EF476F",0),
            ("Fri","10:00","Data Science","Lab B","#FF6B4A",0),
            ("Fri","11:00","NLP","Lab D","#4ECDC4",0),
        ]:
            conn.execute("INSERT INTO timetable (day,slot,period_id,subject,room,color,is_online) VALUES (?,?,?,?,?,?,?)",
                (day,slot,period_by_start.get(slot),sub,room,clr,online))
        for title,body,clr in [
            ("📢 Mid-term Exams","Mid-term exams scheduled for next week.","#EF476F"),
            ("🎉 Science Fair","Annual Science Fair registrations open!","#06D6A0"),
            ("🏖️ Holiday","School closed on Monday for public holiday.","#FFD23F"),
        ]:
            conn.execute("INSERT INTO notices (title,body,color) VALUES (?,?,?)",(title,body,clr))
        for sid,name,icon in [(1,"Consistency King","👑"),(1,"Early Bird","🐦"),(1,"Top Scorer","🏆"),(2,"Early Bird","🐦")]:
            conn.execute("INSERT INTO badges (student_id,badge_name,badge_icon) VALUES (?,?,?)",(sid,name,icon))
        conn.execute("INSERT INTO doubts (student_id,question,subject,answer,status) VALUES (?,?,?,?,?)",
            (1,"How do I solve quadratic equations?","Python Programming","Start by moving the constant to the right side...","answered"))
        conn.execute("INSERT INTO doubts (student_id,question,subject,answer,status) VALUES (?,?,?,?,?)",
            (2,"What is the difference between mitosis and meiosis?","Machine Learning","","open"))
        conn.execute("INSERT INTO wall_of_fame (student_id,project_id,pinned_by) VALUES (?,?,?)",(1,2,"Mrs. Lakshmi"))
        conn.execute("INSERT INTO forum_posts (student_id,body,subject) VALUES (?,?,?)",
            (2,"Has anyone finished the algebra worksheet? Stuck on Q3!","Python Programming"))
        conn.execute("INSERT INTO moods (student_id,mood) VALUES (?,?)",(1,"😊"))