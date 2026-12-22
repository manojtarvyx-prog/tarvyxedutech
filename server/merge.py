"""Merge another TarvyX database into this one.

    python merge.py SOURCE.db                       # preview only — nothing is changed
    python merge.py SOURCE.db --apply               # merge into tarvyx.db (a backup is made first)
    python merge.py SOURCE.db --into other.db --apply
    python merge.py SOURCE.db --apply --uploads-from uploads_backup_before_wipe_20261107_001406

What it does
  * People (students, teachers, parents, admins) are matched by email. Someone who
    already exists keeps their current account and password; new people are added.
  * Everything else (classes, homework, timetable, attendance, tickets, exams, bills …)
    is copied with fresh IDs, and every link (student_id, class_id, …) is rewritten to
    point at the right row in the target database.
  * Rows that already exist with identical content are skipped, so running the same
    merge twice does not create duplicates.
  * One-time login codes and app settings (including the session secret) are never copied.
  * --uploads-from copies uploaded files that the merged rows refer to but that are
    missing from static/uploads.
"""
import argparse
import os
import shutil
import sqlite3
import sys
from collections import defaultdict
from datetime import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
sys.path.insert(0, HERE)

PEOPLE = {"students": "student", "teachers": "teacher", "parents": "parent", "admins": "admin"}
ROLE_TABLE = {v: k for k, v in PEOPLE.items()}
SKIP = {"sqlite_sequence", "otp_codes", "app_settings"}

# Order matters: a table is copied after every table it points at.
ORDER = [
    "students", "teachers", "parents", "admins",
    "periods", "classes", "resources", "exams", "notices",
    "class_teachers", "class_students", "parent_students",
    "timetable", "homework", "projects", "tickets",
    "ticket_messages", "attendance", "attendance_audit", "class_notifications",
    "exam_sessions", "exam_attempts", "exam_assignments", "violations",
    "teacher_attendance", "teacher_feedback", "teacher_payslips", "parent_bills",
    "badges", "moods", "doubts", "forum_posts", "wall_of_fame", "game_scores",
    "bookmarks", "daily_goals", "chat_history", "topics_covered", "activity_log",
]

# column -> table it refers to (applies to every table that has that column)
FK = {
    "student_id": "students", "teacher_id": "teachers", "parent_id": "parents",
    "admin_id": "admins", "assigned_admin_id": "admins", "created_by_teacher_id": "teachers",
    "class_id": "classes", "period_id": "periods", "timetable_id": "timetable",
    "exam_id": "exams", "ticket_id": "tickets", "project_id": "projects",
    "resource_id": "resources", "attendance_id": "attendance",
}
FK_PER_TABLE = {"violations": {"session_id": "exam_sessions"}}
# (role column, id column) pairs whose target table depends on the role value
POLY = {
    "activity_log": ("actor_role", "actor_id"),
    "tickets": ("user_role", "user_id"),
    "class_notifications": ("recipient_role", "recipient_id"),
}
# Rows in these tables are the "same" if these columns match.
NATURAL_KEYS = {"classes": ["name"], "periods": ["name", "start_time", "end_time"]}


def tables(conn):
    return [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")]


def columns(conn, table):
    return [r[1] for r in conn.execute(f'PRAGMA table_info("{table}")')]


def pk_cols(conn, table):
    return [r[1] for r in sorted(conn.execute(f'PRAGMA table_info("{table}")'), key=lambda r: r[5]) if r[5]]


def backup(path):
    backups_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "backups")
    os.makedirs(backups_dir, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    dest = os.path.join(backups_dir, f"{os.path.splitext(os.path.basename(path))[0]}_before_merge_{stamp}.db")
    src, dst = sqlite3.connect(path), sqlite3.connect(dest)
    with dst:
        src.backup(dst)
    src.close()
    dst.close()
    return dest


def merge(src_path, dst_path, apply, uploads_from):
    src = sqlite3.connect(src_path)
    src.row_factory = sqlite3.Row
    dst = sqlite3.connect(dst_path)
    dst.row_factory = sqlite3.Row

    src_tables, dst_tables = set(tables(src)), set(tables(dst))
    order = [t for t in ORDER if t in src_tables] + sorted(src_tables - set(ORDER) - SKIP)
    idmap = defaultdict(dict)          # table -> {source id: target id}
    stats = defaultdict(lambda: [0, 0, 0])  # table -> [added, matched/skipped, dropped]
    files = set()
    warnings = []

    def remap(table, col, value, row):
        if value is None or value == 0 or value == "":   # 0 / '' mean "no link" in this schema
            return value, True
        target = FK_PER_TABLE.get(table, {}).get(col) or FK.get(col)
        if table in POLY and col == POLY[table][1]:
            target = ROLE_TABLE.get((row[POLY[table][0]] or "").lower())
            if target is None:  # e.g. 'system' actor — keep the id as-is
                return value, True
        if not target or target not in idmap and target not in src_tables:
            return value, True
        new = idmap[target].get(value)
        return (new, new is not None)

    for table in order:
        if table in SKIP:
            continue
        if table not in dst_tables:
            warnings.append(f"{table}: not in target database — skipped")
            continue
        dcols = set(columns(dst, table))
        scols = [c for c in columns(src, table) if c in dcols]
        missing = [c for c in columns(src, table) if c not in dcols]
        if missing:
            warnings.append(f"{table}: target has no column(s) {', '.join(missing)} — those values dropped")
        pks = pk_cols(dst, table)
        has_id = pks == ["id"]
        # member_id is re-numbered by the target database (it contains the row id)
        copy_cols = [c for c in scols if not (has_id and c == "id") and c != "member_id"]

        for row in src.execute(f'SELECT * FROM "{table}"'):
            row = dict(row)
            old_id = row.get("id")

            # People: match by email
            if table in PEOPLE:
                hit = dst.execute(f"SELECT id FROM {table} WHERE lower(email)=lower(?)", (row["email"],)).fetchone()
                if hit:
                    idmap[table][old_id] = hit["id"]
                    stats[table][1] += 1
                    continue
                clash = next((t for t in PEOPLE if t != table and dst.execute(
                    f"SELECT 1 FROM {t} WHERE lower(email)=lower(?)", (row["email"],)).fetchone()), None)
                if clash:
                    warnings.append(f"{table}: {row['email']} already belongs to a {PEOPLE[clash]} — not added")
                    stats[table][2] += 1
                    continue

            # Rewrite links
            values, ok = {}, True
            for c in copy_cols:
                v, good = remap(table, c, row[c], row)
                if not good:
                    ok = False
                    break
                values[c] = v
            if not ok:
                stats[table][2] += 1   # points at something that wasn't copied
                continue

            # Already there?
            keys = NATURAL_KEYS.get(table) or [c for c in copy_cols if c not in ("created_at",)]
            keys = [k for k in keys if k in values]
            if keys:
                where = " AND ".join(f'"{k}" IS ?' for k in keys)
                hit = dst.execute(f'SELECT {"id" if has_id else "1"} FROM "{table}" WHERE {where} LIMIT 1',
                                  tuple(values[k] for k in keys)).fetchone()
                if hit:
                    if has_id:
                        idmap[table][old_id] = hit[0]
                    stats[table][1] += 1
                    continue

            cur = dst.execute(
                f'INSERT OR IGNORE INTO "{table}" ({",".join(chr(34) + c + chr(34) for c in values)}) '
                f'VALUES ({",".join("?" * len(values))})', tuple(values.values()))
            if cur.rowcount:
                stats[table][0] += 1
                if has_id:
                    idmap[table][old_id] = cur.lastrowid
                for v in values.values():
                    if isinstance(v, str) and "uploads/" in v:
                        files.add(v)
            else:
                stats[table][1] += 1

    # Report
    print(f"\n{'TABLE':<22}{'ADDED':>8}{'ALREADY THERE':>16}{'SKIPPED':>10}")
    for table in order:
        if table in stats:
            a, m, d = stats[table]
            print(f"{table:<22}{a:>8}{m:>16}{d:>10}")
    total = sum(s[0] for s in stats.values())
    print(f"\n{total} row(s) {'added' if apply else 'would be added'}.")
    for w in warnings:
        print(f"  note: {w}")

    copied = 0
    if uploads_from and files:
        for ref in sorted(files):
            rel = ref.lstrip("/").split("uploads/", 1)[1]        # e.g. homework/abc.pdf
            src_file = os.path.join(uploads_from, rel)
            dst_file = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "client", "static", "uploads", rel)
            if os.path.exists(src_file) and not os.path.exists(dst_file):
                if apply:
                    os.makedirs(os.path.dirname(dst_file), exist_ok=True)
                    shutil.copy2(src_file, dst_file)
                copied += 1
        print(f"{copied} uploaded file(s) {'copied' if apply else 'would be copied'} from {uploads_from}.")

    if apply:
        dst.commit()
        print("Merge complete.")
    else:
        dst.rollback()
        print("\nThis was a preview. Run again with --apply to make the changes.")
    src.close()
    dst.close()


def main():
    p = argparse.ArgumentParser(description="Merge one TarvyX database into another",
                                formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    p.add_argument("source", help="database to copy FROM (it is never modified)")
    p.add_argument("--into", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "tarvyx.db"), help="database to copy INTO (default: server/tarvyx.db)")
    p.add_argument("--apply", action="store_true", help="actually write the changes")
    p.add_argument("--uploads-from", help="folder with uploaded files that belong to SOURCE")
    a = p.parse_args()

    if not os.path.exists(a.source):
        sys.exit(f"Source not found: {a.source}")
    if not os.path.exists(a.into):
        sys.exit(f"Target not found: {a.into}")
    if os.path.samefile(a.source, a.into):
        sys.exit("Source and target are the same file.")

    # Bring the target's schema up to date first so every column exists.
    import database
    database.DB_PATH = a.into
    database.init_db()

    print(f"Source: {a.source}\nTarget: {a.into}")
    if a.apply:
        print(f"Backup of target: {backup(a.into)}")
        print("Tip: stop the server while merging, then start it again.")
    merge(a.source, a.into, a.apply, a.uploads_from)


if __name__ == "__main__":
    main()
