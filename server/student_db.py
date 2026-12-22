"""TarvyX student database tool: bulk import, export, and report.

    python student_db.py template                    # writes students_template.csv to fill in (Excel works)
    python student_db.py import students.csv         # creates every student (+ parent, + class)
    python student_db.py import students.csv --dry-run          # check the file, change nothing
    python student_db.py import students.csv --no-email      # don't email (default: email when set up)
    python student_db.py export                      # all students -> students_export_<date>.csv
    python student_db.py report                      # counts by grade, status, class

CSV columns (only full_name and email are required):
    full_name, email, grade, dob (YYYY-MM-DD), parent_name, parent_email, parent_phone, class

What import does for each row:
  * creates the student with a user ID (STU-YYYY-NNNN) and a strong temporary password;
  * if parent_email is given, creates that parent (or reuses an existing one) and links them;
  * if class is given and a class with that name exists, enrols the student in it;
  * skips rows whose email already has an account (nothing is overwritten);
  * writes new_accounts_<date>.csv with every new user ID + temporary password
    (hand them out, then delete that file). When email is set up, each person is emailed automatically.
Everyone must choose their own password at first sign-in.

Works on the local tarvyx.db, or on Neon when DATABASE_URL is set (terminal or .env).
"""
import argparse
import csv
import os
import sys
from collections import Counter
from datetime import date, datetime

import manage
from manage import EMAIL_RE, connect, database, die, email_taken, generate_password, log, storage

FIELDS = ["full_name", "email", "grade", "dob", "parent_name", "parent_email", "parent_phone", "class"]


def norm(row):
    out = {}
    for k, v in row.items():
        if k is None:
            continue
        key = k.strip().lower().replace(" ", "_").lstrip("﻿")
        key = {"name": "full_name", "student_name": "full_name", "student_email": "email",
               "class_name": "class", "date_of_birth": "dob"}.get(key, key)
        out[key] = (v or "").strip()
    return out


def cmd_template(a):
    path = a.out or "students_template.csv"
    with open(path, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(FIELDS)
        w.writerow(["Riya Sharma", "riya.sharma@example.com", "8", "2013-04-12",
                    "Anil Sharma", "anil.sharma@example.com", "9876543210", "python"])
    print(f"Template written: {path}  (open in Excel, fill one student per row, save as CSV)")


def insert(conn, table, values):
    c = manage.cols(conn, table)
    values = {k: v for k, v in values.items() if k in c}
    cur = conn.execute(f"INSERT INTO {table} ({','.join(values)}) VALUES ({','.join('?' * len(values))})",
                       tuple(values.values()))
    rid = cur.lastrowid or conn.execute(f"SELECT id FROM {table} WHERE lower(email)=lower(?)",
                                        (values["email"],)).fetchone()[0]
    return rid, conn.execute(f"SELECT member_id FROM {table} WHERE id=?", (rid,)).fetchone()[0]


def cmd_import(a):
    if not os.path.exists(a.file):
        die(f"file not found: {a.file}")
    with open(a.file, newline="", encoding="utf-8-sig") as f:
        rows = [norm(r) for r in csv.DictReader(f)]
    if not rows:
        die("the file has no rows")
    database.init_db()
    conn = connect()
    classes = {r["name"].strip().lower(): r["id"] for r in conn.execute("SELECT id, name FROM classes").fetchall()}
    today = date.today().isoformat()
    created, skipped, problems, seen = [], [], [], set()

    for n, r in enumerate(rows, start=2):           # row 1 is the header
        name, email = r.get("full_name", ""), r.get("email", "").lower()
        if not name and not email:
            continue
        if not name or not EMAIL_RE.match(email):
            problems.append(f"row {n}: needs full_name and a valid email"); continue
        if email in seen:
            problems.append(f"row {n}: {email} appears twice in the file"); continue
        seen.add(email)
        taken = email_taken(conn, email)
        if taken:
            skipped.append(f"row {n}: {email} already has a {taken} account"); continue
        dob = r.get("dob", "")
        if dob:
            try:
                dob = datetime.strptime(dob, "%Y-%m-%d").date().isoformat()
            except ValueError:
                try:
                    dob = datetime.strptime(dob, "%d-%m-%Y").date().isoformat()
                except ValueError:
                    problems.append(f"row {n}: dob '{dob}' should be YYYY-MM-DD (left empty)"); dob = ""
        cls = r.get("class", "")
        if cls and cls.lower() not in classes:
            problems.append(f"row {n}: class '{cls}' doesn't exist yet (student created, not enrolled)")
        pemail = r.get("parent_email", "").lower()
        if pemail and not EMAIL_RE.match(pemail):
            problems.append(f"row {n}: parent_email '{pemail}' is not valid (no parent linked)"); pemail = ""
        if pemail and email_taken(conn, pemail) not in (None, "parent"):
            problems.append(f"row {n}: {pemail} belongs to a non-parent account (no parent linked)"); pemail = ""
        if a.dry_run:
            created.append({"portal": "student", "name": name, "email": email}); continue

        pw = generate_password()
        sid, suid = insert(conn, "students", {
            "full_name": name, "email": email, "password_hash": database.hash_password(pw),
            "grade": r.get("grade", ""), "dob": dob or None, "joined_on": today, "status": "active",
            "must_change_password": 1})
        created.append({"portal": "student", "user_id": suid, "name": name, "email": email, "password": pw})
        log(conn, "create_student", f"{email} (bulk import)")

        if pemail:
            prow = conn.execute("SELECT id FROM parents WHERE lower(email)=?", (pemail,)).fetchone()
            if prow:
                pid = prow["id"]
            else:
                ppw = generate_password()
                pid, puid = insert(conn, "parents", {
                    "full_name": r.get("parent_name") or f"Parent of {name}", "email": pemail,
                    "password_hash": database.hash_password(ppw), "phone": r.get("parent_phone", ""),
                    "status": "active", "must_change_password": 1})
                created.append({"portal": "parent", "user_id": puid, "name": r.get("parent_name") or f"Parent of {name}",
                                "email": pemail, "password": ppw})
                log(conn, "create_parent", f"{pemail} (bulk import)")
            if not conn.execute("SELECT 1 FROM parent_students WHERE parent_id=? AND student_id=?", (pid, sid)).fetchone():
                conn.execute("INSERT INTO parent_students (parent_id, student_id) VALUES (?,?)", (pid, sid))
        if cls and cls.lower() in classes:
            conn.execute("INSERT INTO class_students (class_id, student_id, start_date, status, enrolled_on) "
                         "VALUES (?,?,?,?,?)", (classes[cls.lower()], sid, today, "active", today))
    conn.commit()

    print(f"Database: {storage.describe()}")
    for p in problems:
        print("  note:", p)
    for s in skipped:
        print("  skip:", s)
    if a.dry_run:
        print(f"Dry run: {len(created)} student(s) would be created, {len(skipped)} skipped. Nothing was changed.")
        return
    if not created:
        print("No new accounts created."); return

    out = f"new_accounts_{datetime.now():%Y%m%d_%H%M%S}.csv"
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=["portal", "user_id", "name", "email", "password", "emailed"])
        w.writeheader()
        for c in created:
            if a.site:
                os.environ.setdefault("SITE_URL", a.site)
            c["emailed"] = manage.email_credentials(c["portal"], {"full_name": c["name"], "email": c["email"],
                                                                   "member_id": c["user_id"]},
                                                     c["password"], "created", not a.no_email)
            w.writerow(c)
    ns = sum(1 for c in created if c["portal"] == "student")
    print(f"Created {ns} student(s) and {len(created) - ns} parent(s); {len(skipped)} skipped.")
    print(f"User IDs and temporary passwords: {out}   <- hand them out, then DELETE this file")


def cmd_export(a):
    conn = connect()
    rows = conn.execute("SELECT * FROM students ORDER BY id").fetchall()
    parents, classes = {}, {}
    for r in conn.execute("SELECT ps.student_id, p.full_name, p.email, p.phone FROM parent_students ps "
                          "JOIN parents p ON p.id = ps.parent_id").fetchall():
        parents.setdefault(r["student_id"], []).append(r)
    for r in conn.execute("SELECT cs.student_id, c.name FROM class_students cs JOIN classes c ON c.id = cs.class_id").fetchall():
        classes.setdefault(r["student_id"], []).append(r["name"])
    out = a.out or f"students_export_{datetime.now():%Y%m%d}.csv"
    cols = ["user_id", "full_name", "email", "grade", "dob", "status", "joined_on", "points", "streak",
            "parent_name", "parent_email", "parent_phone", "classes"]
    with open(out, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for s in rows:
            ps = parents.get(s["id"], [])
            w.writerow([s["member_id"], s["full_name"], s["email"], s["grade"] or "", s["dob"] or "",
                        s["status"] or "active", s["joined_on"] or "", s["total_points"] or 0, s["streak"] or 0,
                        "; ".join(p["full_name"] or "" for p in ps), "; ".join(p["email"] for p in ps),
                        "; ".join(p["phone"] or "" for p in ps), "; ".join(classes.get(s["id"], []))])
    print(f"Exported {len(rows)} students from {storage.describe()} -> {out}  (no passwords included)")


def cmd_report(a):
    conn = connect()
    rows = conn.execute("SELECT id, grade, status FROM students").fetchall()
    print(f"Database: {storage.describe()}\nStudents: {len(rows)}")
    for title, counter in (("By status", Counter((r["status"] or "active") for r in rows)),
                           ("By grade", Counter((r["grade"] or "(not set)") for r in rows))):
        print(f"\n{title}:")
        for k, v in sorted(counter.items(), key=lambda x: str(x[0])):
            print(f"  {str(k):<16} {v}")
    print("\nBy class:")
    for r in conn.execute("SELECT c.name, COUNT(cs.student_id) AS n FROM classes c LEFT JOIN class_students cs "
                          "ON cs.class_id = c.id GROUP BY c.id, c.name ORDER BY c.name").fetchall():
        print(f"  {r['name'][:30]:<30} {r['n']}")
    linked = conn.execute("SELECT COUNT(DISTINCT student_id) FROM parent_students").fetchone()[0]
    print(f"\nWith a linked parent: {linked} of {len(rows)}")


def main():
    ap = argparse.ArgumentParser(description="TarvyX student database tool")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("template"); s.add_argument("--out"); s.set_defaults(fn=cmd_template)
    s = sub.add_parser("import"); s.add_argument("file")
    s.add_argument("--dry-run", action="store_true")
    s.add_argument("--send-email", action="store_true", help="(default when email is set up) email each new person")
    s.add_argument("--no-email", action="store_true", help="don't email anyone; just write the CSV")
    s.add_argument("--site", default=os.environ.get("SITE_URL", ""), help="public site address used in email links")
    s.set_defaults(fn=cmd_import)
    s = sub.add_parser("export"); s.add_argument("--out"); s.set_defaults(fn=cmd_export)
    s = sub.add_parser("report"); s.set_defaults(fn=cmd_report)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
