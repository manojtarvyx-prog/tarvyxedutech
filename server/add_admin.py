"""Add a TarvyX admin — simple, safe replacement for the old Addadmin.py.

    python add_admin.py                                   # asks for name, email, role
    python add_admin.py --name "Ravi Kumar" --email ravi@tarvyxmindsystems.com --grant
    python add_admin.py --email ravi@tarvyxmindsystems.com --grant-only   # turn access on for an existing admin
    python add_admin.py --list                            # show all admins

* No passwords are written in this file. A strong temporary password is generated,
  shown ONCE, and the admin must choose their own at first sign-in.
* Works on the local tarvyx.db, or on the Neon cloud database when DATABASE_URL is set
  (in the terminal or in .env).
* Master admins (full control) are fixed in database.py → MASTER_ADMIN_EMAILS.
"""
import argparse
import sys

import manage
from manage import ROLES, EMAIL_RE, connect, database, die, email_taken, generate_password, log, storage


def ask(prompt, default=""):
    v = input(f"{prompt}{f' [{default}]' if default else ''}: ").strip()
    return v or default


def list_admins():
    manage.cmd_list(argparse.Namespace(portal="admin"))


def set_access(email, on):
    conn = connect()
    row = manage.find(conn, "admin", email)
    conn.execute("UPDATE admins SET admin_access=? WHERE id=?", (1 if on else 0, row["id"]))
    log(conn, "grant_admin" if on else "revoke_admin", row["email"])
    conn.commit()
    print(f"Admin Portal access {'ON' if on else 'OFF'} for {row['email']} ({row['member_id']}).")


def main():
    ap = argparse.ArgumentParser(description="Add a TarvyX admin account")
    ap.add_argument("--name")
    ap.add_argument("--email")
    ap.add_argument("--designation", default="")
    ap.add_argument("--grant", action="store_true", help="give Admin Portal access now")
    ap.add_argument("--grant-only", action="store_true", help="only turn access on for an existing admin")
    ap.add_argument("--list", action="store_true", help="list all admins")
    ap.add_argument("--no-email", action="store_true", help="don't email the sign-in details")
    a = ap.parse_args()

    print(f"Database: {storage.describe()}")
    database.init_db()
    if a.list:
        return list_admins()
    if a.grant_only:
        if not a.email:
            die("give --email")
        return set_access(a.email, True)

    interactive = not (a.name and a.email)
    name = a.name or ask("Full name")
    email = (a.email or ask("Email")).strip().lower()
    designation = a.designation or (ask("Designation", "Administrator") if interactive else "Administrator")
    grant = a.grant or (interactive and ask("Give Admin Portal access now? (y/n)", "y").lower().startswith("y"))
    if not name or not EMAIL_RE.match(email):
        die("a name and a valid email are required")

    conn = connect()
    taken = email_taken(conn, email)
    if taken == "admin":
        print(f"{email} is already an admin.")
        if grant:
            set_access(email, True)
        return
    if taken:
        die(f"{email} is already used by a {taken} account")

    pw = generate_password()
    cols = manage.cols(conn, "admins")
    values = {"full_name": name, "email": email, "password_hash": database.hash_password(pw),
              "designation": designation, "admin_access": 1 if grant else 0, "must_change_password": 1}
    values = {k: v for k, v in values.items() if k in cols}
    conn.execute(f"INSERT INTO admins ({','.join(values)}) VALUES ({','.join('?' * len(values))})",
                 tuple(values.values()))
    log(conn, "create_admin", email)
    conn.commit()
    uid = conn.execute("SELECT member_id FROM admins WHERE lower(email)=?", (email,)).fetchone()[0]
    print()
    print(f"  Admin created : {name}")
    print(f"  User ID       : {uid}")
    print(f"  Email         : {email}")
    print(f"  Temp password : {pw}      (shown once - they choose their own at first sign-in)")
    print(f"  Portal access : {'ON' if grant else 'OFF  ->  python add_admin.py --email ' + email + ' --grant-only'}")
    print(f"  Sign in at    : /admin/login")
    print(f"  Email         : " + manage.email_credentials("admin", {"full_name": name, "email": email, "member_id": uid},
                                                         pw, "created", not a.no_email))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(1)
