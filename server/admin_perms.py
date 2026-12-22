"""Sub-admin permissions for the Admin Console.

Two Master Admins (Manoj and Sahera, see MASTER_ADMIN_EMAILS in main.py) can do
everything and are the only ones who can create admins or change permissions.
Every other admin (a "sub-admin") gets a level for each area:

    none    the area is hidden and blocked
    view    pages open read-only (nothing can be changed)
    manage  full access to that area

Levels are stored as JSON in admins.permissions, e.g. {"students": "manage", "bills": "view"}.
The check runs centrally (see guard() below) for every /admin/... request, so a
new admin page is covered as soon as its path is listed in AREAS.
"""
import json
import re

NONE, VIEW, MANAGE = "none", "view", "manage"
LEVELS = (NONE, VIEW, MANAGE)

# key, label, what it covers, path patterns, allowed levels
AREAS = [
    ("students", "Students", "Student accounts, enrolments, schedules and passwords",
     [r"/admin/students(/|$)"], LEVELS),
    ("teachers", "Teachers", "Teacher accounts, status and passwords",
     [r"/admin/teachers(/|$)"], LEVELS),
    ("payroll", "Teacher payslips", "Upload, view and delete teacher payslips",
     [r"/admin/teachers/\d+/payslip(/|$)"], LEVELS),
    ("parents", "Parents", "Parent accounts and which children they are linked to",
     [r"/admin/parents(/|$)"], LEVELS),
    ("classes", "Classes & periods", "Classes, teacher assignments and period timings",
     [r"/admin/classes(/|$)", r"/admin/periods(/|$)"], LEVELS),
    ("timetable", "Timetables", "Class timetable and teacher timetable",
     [r"/admin/timetable(/|$)", r"/admin/teacher-timetable(/|$)"], LEVELS),
    ("attendance", "Attendance", "Class attendance, including unlocking and correcting submitted attendance",
     [r"/admin/teacher-attendance(/|$)", r"/admin/attendance(/|$)", r"/admin/attendance-report(/|$)"], LEVELS),
    ("bills", "Parent bills", "Fee bills and payment status",
     [r"/admin/bills(/|$)"], LEVELS),
    ("notifications", "Notifications", "Announcements sent to students, teachers and parents",
     [r"/admin/notifications(/|$)"], LEVELS),
    ("tickets", "Support tickets", "Help-desk tickets: replies, assignment and status",
     [r"/admin/tickets(/|$)"], LEVELS),
    ("analytics", "Analytics", "Reports and charts (read-only area)",
     [r"/admin/analytics(/|$)"], (NONE, VIEW)),
    ("activity", "Activity log", "Who did what, and when (read-only area)",
     [r"/admin/activity(/|$)"], (NONE, VIEW)),
]
AREA_KEYS = [a[0] for a in AREAS]
AREA_LABELS = {a[0]: a[1] for a in AREAS}
_ALLOWED = {a[0]: a[4] for a in AREAS}
# Most specific patterns first (payslips live under /admin/teachers/...).
_ROUTES = sorted(
    ((re.compile("^" + p), a[0]) for a in AREAS for p in a[3]),
    key=lambda x: -len(x[0].pattern),
)

# Open to every signed-in admin.
ALWAYS_OPEN = re.compile(r"^/admin(/?$|/login|/logout|/change-password|/forgot|/reset)")
# Master Admins only, never grantable: admin accounts, and System & Backups
# (a backup is a full copy of the database).
MASTER_ONLY = re.compile(r"^/admin/(admins|system)(/|$)")

# Ready-made starting points shown on the create form.
PRESETS = {
    "full": ("Full access", {k: MANAGE if MANAGE in _ALLOWED[k] else VIEW for k in AREA_KEYS}),
    "academic": ("Academic coordinator", {"students": MANAGE, "teachers": VIEW, "parents": VIEW, "classes": MANAGE,
                                          "timetable": MANAGE, "attendance": MANAGE, "notifications": MANAGE,
                                          "analytics": VIEW}),
    "accounts": ("Accounts", {"students": VIEW, "parents": VIEW, "bills": MANAGE, "payroll": MANAGE,
                              "teachers": VIEW, "analytics": VIEW}),
    "support": ("Support desk", {"tickets": MANAGE, "students": VIEW, "teachers": VIEW, "parents": VIEW,
                                 "notifications": VIEW}),
    "viewer": ("View only", {k: VIEW for k in AREA_KEYS}),
}


def area_for_path(path):
    for rx, key in _ROUTES:
        if rx.match(path):
            return key
    return None


def parse(raw):
    """Stored JSON -> {area: level} with only known areas and allowed levels."""
    try:
        data = json.loads(raw or "{}")
    except (TypeError, ValueError):
        data = {}
    if not isinstance(data, dict):  # old rows stored "[]"
        data = {}
    out = {}
    for k in AREA_KEYS:
        lv = data.get(k, NONE)
        out[k] = lv if lv in _ALLOWED[k] else NONE
    return out


def from_form(form):
    """Read perm_<area> fields from a submitted form."""
    out = {}
    for k in AREA_KEYS:
        lv = (form.get(f"perm_{k}") or NONE).strip().lower()
        out[k] = lv if lv in _ALLOWED[k] else NONE
    return out


def dump(perms):
    return json.dumps({k: v for k, v in perms.items() if v != NONE}, sort_keys=True)


def level(admin, area, is_master):
    if is_master:
        return MANAGE
    return parse(admin.get("permissions")).get(area, NONE)


def can(admin, area, is_master, need=VIEW):
    lv = level(admin, area, is_master)
    return lv == MANAGE or (need == VIEW and lv == VIEW)


def summary(perms):
    """Short text such as 'Full: Students, Bills · View: Parents'."""
    full = [AREA_LABELS[k] for k in AREA_KEYS if perms.get(k) == MANAGE]
    view = [AREA_LABELS[k] for k in AREA_KEYS if perms.get(k) == VIEW]
    return full, view


def guard(path, method, admin, is_master):
    """Decide one /admin request. Returns None to allow, or (status, area_key, reason)."""
    if is_master or ALWAYS_OPEN.match(path):
        return None
    if MASTER_ONLY.match(path):
        return (403, None, "Only the Master Admins can manage admin accounts, permissions and System & Backups.")
    area = area_for_path(path)
    if area is None:
        # Unknown admin page: Master Admins only until it is added to AREAS.
        return (403, None, "This page is only available to the Master Admins.")
    lv = level(admin, area, False)
    if lv == NONE:
        return (403, area, f"You don't have access to {AREA_LABELS[area]}.")
    if method not in ("GET", "HEAD") and lv != MANAGE:
        return (403, area, f"You have view-only access to {AREA_LABELS[area]}, so changes can't be saved.")
    return None
