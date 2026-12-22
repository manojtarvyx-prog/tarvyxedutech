"""Teaching Studio: the teacher's modern dashboard (React app in studio/web, built into
public/teacher/studio) and the JSON API behind it.

Every endpoint here:
  * needs a signed-in teacher (the Teacher Portal's own session cookie),
  * only ever touches that teacher's own classes and students,
  * reuses the Teacher Portal's rules (attendance locks on submit; only an Admin can
    unlock), so the Studio and the classic portal always agree.

The helpers are passed in from main.py (register(app, h)) so nothing is duplicated.
"""
from __future__ import annotations

import json
import os
import re
import secrets
from collections import defaultdict
from datetime import date, datetime, timedelta

from fastapi import Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response

_CLIENT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "client")
API = "/teacher/api/studio"
SHELL = os.path.join(_CLIENT_DIR, "studio", "shell.html")
STUDIO_PUBLIC_DIR = os.path.join(_CLIENT_DIR, "public", "teacher", "studio")
PALETTE = ["#7C3AED", "#2563EB", "#0891B2", "#059669", "#D97706", "#DB2777", "#4F46E5", "#0D9488", "#C2410C", "#9333EA"]
DAY_NO = {"Mon": 1, "Tue": 2, "Wed": 3, "Thu": 4, "Fri": 5, "Sat": 6, "Sun": 7}
MAX_SCENE_BYTES = 3_500_000          # one board (drawing + pasted pictures); Vercel's request limit is 4.5 MB
MAX_BOARDS = 60


MAX_PDF_BYTES = 4 * 1024 * 1024   # Vercel accepts request bodies up to ~4.5 MB


def _err(message, status=400):
    return JSONResponse({"error": message}, status_code=status)


def _pct(part, whole):
    return round(part * 100 / whole) if whole else None


def _valid_iso(value):
    try:
        return datetime.strptime(str(value or ""), "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        return None


def register(app, h):
    """h: a dict of helpers from main.py (get_db, get_teacher, log_activity, ...)."""
    get_db, get_teacher, log_activity = h["get_db"], h["get_teacher"], h["log_activity"]
    notify_user, ph = h["notify_user"], h["_placeholders"]

    # ── board storage table (created once, on first use) ────────────────────
    ready = {"boards": False}

    def ensure_boards(conn):
        if ready["boards"]:
            return
        conn.execute("""CREATE TABLE IF NOT EXISTS teacher_boards (
            id TEXT PRIMARY KEY, teacher_id INTEGER NOT NULL, name TEXT NOT NULL,
            class_id INTEGER, scene TEXT DEFAULT '', size INTEGER DEFAULT 0,
            created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_teacher_boards_teacher_id ON teacher_boards (teacher_id)")
        cols = {r[1] for r in conn.execute("PRAGMA table_info(teacher_boards)").fetchall()}
        if "student_id" not in cols:
            conn.execute("ALTER TABLE teacher_boards ADD COLUMN student_id INTEGER")
        if "theme" not in cols:
            conn.execute("ALTER TABLE teacher_boards ADD COLUMN theme TEXT DEFAULT ''")
        ready["boards"] = True

    def ensure_notes(conn):
        if ready.get("notes"):
            return
        conn.execute("""CREATE TABLE IF NOT EXISTS teacher_student_notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT, teacher_id INTEGER NOT NULL, student_id INTEGER NOT NULL,
            kind TEXT DEFAULT 'note', body TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')))""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_teacher_student_notes_pair ON teacher_student_notes (teacher_id, student_id)")
        ready["notes"] = True

    def teacher_or_401(request):
        t = get_teacher(request)
        if not t:
            return None, _err("Your session has ended. Please sign in again.", 401)
        return t, None

    # ── shared data builders ─────────────────────────────────────────────────
    def my_classes(conn, tid):
        ids = h["teacher_class_ids"](conn, tid)
        if not ids:
            return []
        rows = [dict(r) for r in conn.execute(
            f"SELECT id, name, subject, grade FROM classes WHERE id IN ({ph(ids)}) ORDER BY name", ids).fetchall()]
        rooms = defaultdict(list)
        for r in conn.execute(f"SELECT class_id, room, is_online FROM timetable WHERE class_id IN ({ph(ids)})", ids).fetchall():
            rooms[r["class_id"]].append("Online" if r["is_online"] else (r["room"] or "").strip())
        for i, c in enumerate(rows):
            places = [p for p in rooms.get(c["id"], []) if p]
            c["room"] = max(set(places), key=places.count) if places else "—"
            c["color"] = PALETTE[i % len(PALETTE)]
            c["subject"] = (c.get("subject") or "").strip() or c["name"]
            c["term"] = f"Grade {c['grade']}" if c.get("grade") else ""
            c.pop("grade", None)
        return rows

    def enrolments(conn, tid, class_id=None):
        """(student, class) pairs this teacher teaches, active only (looked up once per request)."""
        rows = h["memo"](("studio_enrolments", tid), lambda: _enrolments(conn, tid))
        return [dict(r) for r in rows if not class_id or r["class_id"] == class_id]

    def _enrolments(conn, tid, class_id=None):
        sql = (f"""SELECT e.class_id, s.id, s.full_name, s.email FROM class_students e JOIN students s ON s.id=e.student_id
                   WHERE e.status='active' AND s.status='active' AND {h['teacher_enrol_sql']()}""")
        params = [tid, tid]
        if class_id:
            sql += " AND e.class_id=?"
            params.append(class_id)
        return [dict(r) for r in conn.execute(sql + " ORDER BY s.full_name", params).fetchall()]

    def my_work_filter(t):
        # Work this teacher set (or older work with no setter recorded).
        return "(assigned_by=? OR assigned_by IS NULL OR assigned_by='')", [t["full_name"]]

    def student_rows(conn, t, class_id=None):
        tid = t["id"]
        pairs = enrolments(conn, tid, class_id)
        if not pairs:
            return []
        sids = sorted({p["id"] for p in pairs})
        cids = sorted({p["class_id"] for p in pairs})
        # attendance per (student, class)
        att = defaultdict(lambda: [0, 0])
        for r in conn.execute(
                f"""SELECT student_id, class_id, SUM(CASE WHEN status IN ('present','late') THEN 1 ELSE 0 END) ok,
                           SUM(CASE WHEN status!='cancelled' THEN 1 ELSE 0 END) n
                    FROM attendance WHERE student_id IN ({ph(sids)}) AND class_id IN ({ph(cids)})
                    AND (teacher_id=? OR teacher_id IS NULL) AND att_date<=?
                    GROUP BY student_id, class_id""", sids + cids + [tid, date.today().isoformat()]).fetchall():
            att[(r["student_id"], r["class_id"])] = [r["ok"] or 0, r["n"] or 0]
        # test scores (%) on this teacher's own exams, oldest first
        scores = defaultdict(list)
        for r in conn.execute(
                f"""SELECT x.student_id, x.score, x.taken_at FROM (
                        SELECT es.student_id, es.score, es.submitted_at AS taken_at, es.exam_id FROM exam_sessions es WHERE es.status='submitted'
                        UNION ALL
                        SELECT ea.student_id, ea.score, ea.ended_at AS taken_at, ea.exam_id FROM exam_attempts ea WHERE ea.status='completed'
                    ) x JOIN exams e ON e.id=x.exam_id
                    WHERE e.created_by_teacher_id=? AND x.student_id IN ({ph(sids)}) AND x.score IS NOT NULL
                    ORDER BY x.taken_at""", [tid] + sids).fetchall():
            scores[r["student_id"]].append(int(r["score"] or 0))
        # homework done (this teacher's work)
        wf, wp = my_work_filter(t)
        hw = defaultdict(lambda: [0, 0])
        for r in conn.execute(
                f"""SELECT student_id, SUM(CASE WHEN status='submitted' THEN 1 ELSE 0 END) d, COUNT(*) n
                    FROM homework WHERE student_id IN ({ph(sids)}) AND {wf} GROUP BY student_id""", sids + wp).fetchall():
            hw[r["student_id"]] = [r["d"] or 0, r["n"] or 0]
        out, roll = [], defaultdict(int)
        for p in pairs:
            sid, cid = p["id"], p["class_id"]
            roll[cid] += 1
            ok, n = att[(sid, cid)]
            sc = scores.get(sid, [])
            trend = 0
            if len(sc) >= 2:
                trend = round(sc[-1] - sum(sc[:-1]) / len(sc[:-1]))
            d, hn = hw[sid]
            out.append({
                "id": sid, "key": f"{sid}-{cid}", "rollNo": roll[cid], "name": p["full_name"], "email": p["email"],
                "classId": cid, "attendance": _pct(ok, n), "sessions": n,
                "avgScore": round(sum(sc) / len(sc)) if sc else None, "tests": len(sc), "trend": trend,
                "homework": _pct(d, hn), "homeworkDone": d, "homeworkTotal": hn,
            })
        return out

    def assignment_groups(conn, t, class_id=None):
        """Homework and projects this teacher set, one row per piece of work (all the
        students who got it), placed in the class most of them belong to."""
        tid = t["id"]
        pairs = enrolments(conn, tid)
        if not pairs:
            return []
        class_of = defaultdict(set)
        for p in pairs:
            class_of[p["id"]].add(p["class_id"])
        sids = sorted(class_of)
        wf, wp = my_work_filter(t)
        groups = {}
        for r in conn.execute(
                f"""SELECT id, student_id, subject, title, description, due_date, status, assigned_on, assigned_by, teacher_file_path
                    FROM homework WHERE student_id IN ({ph(sids)}) AND {wf}""", sids + wp).fetchall():
            k = ("hw", r["title"], r["subject"], r["due_date"], r["assigned_on"])
            g = groups.setdefault(k, {"type": "Homework", "ids": [], "students": [], "anchor": r["id"], "row": dict(r),
                                      "submitted": 0, "graded": 0})
            g["ids"].append(r["id"]); g["students"].append(r["student_id"])
            g["anchor"] = min(g["anchor"], r["id"])
            if r["status"] == "submitted":
                g["submitted"] += 1; g["graded"] += 1        # homework has no separate review step
        for r in conn.execute(
                f"""SELECT id, student_id, subject, title, description, status, assigned_on, assigned_by, teacher_file_path
                    FROM projects WHERE student_id IN ({ph(sids)}) AND {wf}""", sids + wp).fetchall():
            k = ("pr", r["title"], r["subject"], None, r["assigned_on"])
            g = groups.setdefault(k, {"type": "Project", "ids": [], "students": [], "anchor": r["id"], "row": dict(r),
                                      "submitted": 0, "graded": 0})
            g["ids"].append(r["id"]); g["students"].append(r["student_id"])
            g["anchor"] = min(g["anchor"], r["id"])
            if r["status"] in ("submitted", "graded"):
                g["submitted"] += 1
            if r["status"] == "graded":
                g["graded"] += 1
        out = []
        for (kind, *_), g in groups.items():
            votes = defaultdict(int)
            for s in g["students"]:
                for c in class_of.get(s, ()):
                    votes[c] += 1
            cid = max(votes, key=lambda c: (votes[c], -c)) if votes else None
            if class_id and cid != class_id:
                continue
            row = g["row"]
            out.append({
                "id": f"{'hw' if kind == 'hw' else 'pr'}-{g['anchor']}", "type": g["type"],
                "title": row["title"] or "Untitled", "subject": row["subject"] or "", "description": row.get("description") or "",
                "classId": cid, "dueDate": row.get("due_date") or None, "assignedOn": row.get("assigned_on") or None,
                "total": len(g["ids"]), "submitted": g["submitted"], "graded": g["graded"],
                "attachment": ("/" + row["teacher_file_path"].lstrip("/")) if row.get("teacher_file_path") else "",
            })
        out.sort(key=lambda a: (a["dueDate"] or a["assignedOn"] or ""), reverse=True)
        return out

    def resolve_group(conn, t, assignment_id):
        """'hw-12' / 'pr-7' -> (table, rows of that piece of work for this teacher's students)."""
        m = re.fullmatch(r"(hw|pr)-(\d+)", assignment_id or "")
        if not m:
            return None, []
        table = "homework" if m.group(1) == "hw" else "projects"
        anchor = conn.execute(f"SELECT * FROM {table} WHERE id=?", (int(m.group(2)),)).fetchone()
        if not anchor:
            return table, []
        sids = sorted({p["id"] for p in enrolments(conn, t["id"])})
        if not sids or anchor["student_id"] not in sids:
            return table, []
        wf, wp = my_work_filter(t)
        if table == "homework":
            rows = conn.execute(
                f"""SELECT * FROM homework WHERE COALESCE(title,'')=? AND COALESCE(subject,'')=? AND COALESCE(due_date,'')=? AND COALESCE(assigned_on,'')=?
                    AND student_id IN ({ph(sids)}) AND {wf}""",
                [anchor["title"] or "", anchor["subject"] or "", anchor["due_date"] or "", str(anchor["assigned_on"] or ""), *sids, *wp]).fetchall()
        else:
            rows = conn.execute(
                f"""SELECT * FROM projects WHERE COALESCE(title,'')=? AND COALESCE(subject,'')=? AND COALESCE(assigned_on,'')=?
                    AND student_id IN ({ph(sids)}) AND {wf}""",
                [anchor["title"] or "", anchor["subject"] or "", str(anchor["assigned_on"] or ""), *sids, *wp]).fetchall()
        return table, [dict(r) for r in rows]

    def schedule_rows(conn, tid):
        out = []
        for r in h["teacher_timetable"](conn, tid):
            out.append({
                "id": r["id"], "day": DAY_NO.get(r["day"], 0), "start": (r["start_time"] or r["slot"] or "")[:5],
                "end": (r["end_time"] or r["period_end"] or "")[:5], "classId": r["class_id"],
                "subject": r["subject"] or r["class_name"] or "", "className": r["class_name"] or "",
                "room": "Online" if r["is_online"] else (r["room"] or ""), "online": bool(r["is_online"]),
                "meetingLink": r["meeting_link"] or "", "who": r.get("who") or "", "period": r["period_name"] or "",
                "studentId": r.get("student_id"),
            })
        return [s for s in out if s["start"] and s["end"]]

    def announcements(conn):
        rows = h["live_notices"](conn, ("all", "teachers"), 12)
        hi = {"#ef4444", "#e11d48", "#dc2626", "red", "coral"}
        return [{"id": r["id"], "title": r["title"], "body": r["body"], "date": (str(r["posted_on"] or "")[:10]) or None,
                 "priority": "high" if (r["color"] or "").lower() in hi else "normal", "color": r.get("color") or "",
                 "audience": r.get("audience") or "all", "by": r.get("created_by") or ""} for r in rows]

    def performance(conn, t):
        """Last 8 weeks (Mon-Sun): attendance in this teacher's classes, and homework done
        on time for this teacher's work due that week."""
        ids = h["teacher_class_ids"](conn, t["id"])
        today = date.today()
        start = today - timedelta(days=today.weekday()) - timedelta(weeks=7)
        weeks = [start + timedelta(weeks=i) for i in range(8)]
        att = defaultdict(lambda: [0, 0])
        if ids:
            for r in conn.execute(
                    f"""SELECT att_date, status FROM attendance WHERE class_id IN ({ph(ids)}) AND att_date BETWEEN ? AND ? AND (teacher_id=? OR teacher_id IS NULL)""",
                    ids + [start.isoformat(), today.isoformat(), t["id"]]).fetchall():
                try:
                    d = datetime.strptime(str(r["att_date"])[:10], "%Y-%m-%d").date()
                except ValueError:
                    continue
                wk = d - timedelta(days=d.weekday())
                if r["status"] != "cancelled":
                    att[wk][1] += 1
                    if r["status"] in ("present", "late"):
                        att[wk][0] += 1
        hw = defaultdict(lambda: [0, 0])
        sids = sorted({p["id"] for p in enrolments(conn, t["id"])})
        if sids:
            wf, wp = my_work_filter(t)
            for r in conn.execute(
                    f"""SELECT due_date, status FROM homework WHERE student_id IN ({ph(sids)}) AND {wf} AND due_date BETWEEN ? AND ?""",
                    sids + wp + [start.isoformat(), today.isoformat()]).fetchall():
                try:
                    d = datetime.strptime(str(r["due_date"])[:10], "%Y-%m-%d").date()
                except ValueError:
                    continue
                wk = d - timedelta(days=d.weekday())
                hw[wk][1] += 1
                if r["status"] == "submitted":
                    hw[wk][0] += 1
        return [{"week": wk.strftime("%d %b"), "attendance": _pct(*att[wk]), "score": _pct(*hw[wk])} for wk in weeks]

    def class_summaries(conn, t, classes, students):
        by = defaultdict(list)
        for s in students:
            by[s["classId"]].append(s)
        for c in classes:
            rows = by.get(c["id"], [])
            c["studentCount"] = len(rows)
            a = [s["attendance"] for s in rows if s["attendance"] is not None]
            sc = [s["avgScore"] for s in rows if s["avgScore"] is not None]
            hwv = [s["homework"] for s in rows if s["homework"] is not None]
            c["avgAttendance"] = round(sum(a) / len(a)) if a else None
            c["avgScore"] = round(sum(sc) / len(sc)) if sc else None
            c["avgHomework"] = round(sum(hwv) / len(hwv)) if hwv else None
        return classes

    def teacher_json(t):
        return {"id": t["id"], "name": t["full_name"], "email": t["email"], "phone": t.get("phone") or "",
                "subject": t.get("subject") or "", "role": f"{t.get('subject') or 'Subject'} Teacher",
                "school": "TarvyX Edu-Tech", "joinedOn": str(t.get("joined_on") or "")[:10]}

    # ── pages ─────────────────────────────────────────────────────────────────
    @app.get("/teacher/studio", response_class=HTMLResponse)
    @app.get("/teacher/studio/{rest:path}", response_class=HTMLResponse)
    def studio_page(request: Request, rest: str = ""):
        if rest.startswith("assets/") or rest.startswith("fonts/"):
            return local_asset(rest)
        if not get_teacher(request):
            return RedirectResponse("/teacher/login", status_code=303)
        spa_tpl = h.get("spa_templates")
        if spa_tpl is not None and request.headers.get("x-tarvyx-spa") == "1":
            return JSONResponse({
                "template": "__studio__",
                "path": request.url.path,
                "query": str(request.url.query),
                "context": {},
                "globals": spa_tpl._extract_globals(),
            }, headers={"Cache-Control": "no-store"})
        if spa_tpl is not None and request.query_params.get("ssr") != "1":
            shell_resp = spa_tpl.serve_spa_shell(payload={
                "template": "__studio__",
                "path": request.url.path,
                "query": str(request.url.query),
                "context": {},
                "globals": spa_tpl._extract_globals(),
            })
            if shell_resp is not None:
                return shell_resp
        if not os.path.exists(SHELL):
            return HTMLResponse("<h1>Teaching Studio is not built yet</h1><p>Run <code>npm run build</code> in client.</p>", 503)
        # The shell's two small inline scripts get this request's CSP nonce (see security.py).
        from security import csp_nonce
        with open(SHELL, encoding="utf-8") as fh:
            html = fh.read().replace("<script>", f'<script nonce="{csp_nonce()}">')
        return HTMLResponse(html, headers={"Cache-Control": "no-store"})

    def local_asset(rest):
        # On Vercel these files come straight from the CDN (public/teacher/studio); this is for a PC or server.
        base = os.path.realpath(STUDIO_PUBLIC_DIR)
        path = os.path.realpath(os.path.join(base, rest))
        if not path.startswith(base + os.sep) or not os.path.isfile(path):
            return Response("Not found", status_code=404)
        return FileResponse(path, headers={"Cache-Control": "public, max-age=31536000, immutable"})

    # ── one call per screen (fewer round trips = faster) ─────────────────────
    @app.get(f"{API}/bootstrap")
    def api_bootstrap(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            classes = my_classes(conn, t["id"])
            students = student_rows(conn, t)
            notes = announcements(conn)
        import storage
        return {"teacher": teacher_json(t), "classes": class_summaries(conn, t, classes, students), "announcements": notes,
                "schoolTz": storage.SCHOOL_TZ}

    @app.get(f"{API}/overview")
    def api_overview(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            classes = my_classes(conn, t["id"])
            students = student_rows(conn, t)
            data = {"classes": class_summaries(conn, t, classes, students), "students": students,
                    "assignments": assignment_groups(conn, t), "schedule": schedule_rows(conn, t["id"]),
                    "performance": performance(conn, t), "announcements": announcements(conn)}
            today = date.today().isoformat()
            sess = h["sessions_for"](conn, today, t["id"])
            data["todaySlotIds"] = [s["timetable_id"] for s in sess]
            data["todayAttendance"] = {"total": len(sess), "submitted": sum(1 for s in sess if s["locked"])}
        return data

    @app.get(f"{API}/students")
    def api_students(request: Request, class_id: int = 0):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            return student_rows(conn, t, class_id or None)

    @app.get(f"{API}/schedule")
    def api_schedule(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            return schedule_rows(conn, t["id"])

    @app.get(f"{API}/announcements")
    def api_announcements(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            return announcements(conn)

    # ── profile ──────────────────────────────────────────────────────────────
    @app.patch(f"{API}/me")
    async def api_me(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        body = await request.json()
        phone = re.sub(r"[^\d+\-\s()]", "", str(body.get("phone", "")))[:20].strip()
        with get_db() as conn:
            conn.execute("UPDATE teachers SET phone=? WHERE id=?", (phone, t["id"]))
        log_activity("teacher", t["id"], t["full_name"], "update_profile", "phone (Teaching Studio)")
        t["phone"] = phone
        return teacher_json(t)

    # ── assignments ──────────────────────────────────────────────────────────
    @app.get(f"{API}/assignments")
    def api_assignments(request: Request, class_id: int = 0):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            return assignment_groups(conn, t, class_id or None)

    @app.post(f"{API}/assignments")
    async def api_assignment_create(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        upload = None
        if request.headers.get("content-type", "").startswith("multipart/form-data"):
            # Sent with a PDF worksheet: the fields travel as JSON in "data", the file in "file".
            form = await request.form()
            try:
                b = json.loads(form.get("data") or "{}")
            except ValueError:
                return _err("The form could not be read. Please try again.")
            upload = form.get("file")
            if upload is not None and getattr(upload, "filename", ""):
                if not upload.filename.lower().endswith(".pdf") or (upload.content_type or "").split(";")[0] not in ("application/pdf", "application/x-pdf", "application/octet-stream", ""):
                    return _err("Only PDF files can be attached.")
                head = await upload.read(5)
                await upload.seek(0)
                if head != b"%PDF-":
                    return _err("That file isn't a valid PDF.")
                if (upload.size or 0) > MAX_PDF_BYTES:
                    return _err("The PDF is too large. Please keep it under 4 MB.")
            else:
                upload = None
        else:
            b = await request.json()
        title = str(b.get("title", "")).strip()[:160]
        kind = "Project" if b.get("type") == "Project" else "Homework"
        desc = str(b.get("description", "")).strip()[:4000]
        due = _valid_iso(b.get("dueDate")) if kind == "Homework" else None
        try:
            cid = int(b.get("classId") or 0)
        except (TypeError, ValueError):
            cid = 0
        if len(title) < 3:
            return _err("Give the work a title (at least 3 characters).")
        if kind == "Homework" and (not due or due < date.today().isoformat()):
            return _err("Pick a due date from today onwards.")
        with get_db() as conn:
            if cid not in h["teacher_class_ids"](conn, t["id"]):
                return _err("You can only set work for your own classes.", 403)
            cls = conn.execute("SELECT name, subject FROM classes WHERE id=?", (cid,)).fetchone()
            subject = str(b.get("subject") or "").strip()[:80] or (cls["subject"] if cls and cls["subject"] else (cls["name"] if cls else ""))
            sids = [p["id"] for p in enrolments(conn, t["id"], cid)]
            one = b.get("studentId")
            if one not in (None, "", "all"):
                one = valid_student(conn, t, one)
                if one is None or one not in sids:
                    return _err("That student isn't in this class.", 403)
                sids = [one]
            if not sids:
                return _err("This class has no active students yet.")
        pdf_path = ""
        if upload is not None:
            pdf_path = await h["save_assignment_pdf"](upload, h["homework_dir"] if kind == "Homework" else h["project_dir"])
        with get_db() as conn:
            for sid in sids:
                if kind == "Homework":
                    conn.execute("""INSERT INTO homework (student_id,subject,title,description,due_date,status,assigned_by,assigned_on,teacher_file_path)
                        VALUES (?,?,?,?,?,'new',?,date('now'),?)""", (sid, subject, title, desc, due, t["full_name"], pdf_path))
                    notify_user(conn, "student", sid, f"New homework: {title}", f"{subject} · Due {due}")
                else:
                    conn.execute("""INSERT INTO projects (student_id,title,subject,description,progress,status,assigned_by,assigned_on,teacher_file_path)
                        VALUES (?,?,?,?,0,'assigned',?,date('now'),?)""", (sid, title, subject, desc, t["full_name"], pdf_path))
                    notify_user(conn, "student", sid, f"New project: {title}", subject)
        log_activity("teacher", t["id"], t["full_name"], "assign_homework" if kind == "Homework" else "assign_project",
                     f"{title} -> {len(sids)} student(s) (Teaching Studio)")
        return {"ok": True, "students": len(sids)}

    @app.get(f"{API}/assignments/{{assignment_id}}")
    def api_assignment_detail(request: Request, assignment_id: str):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            table, rows = resolve_group(conn, t, assignment_id)
            if not rows:
                return _err("That work was not found.", 404)
            names = {r["id"]: (r["full_name"], r["email"]) for r in conn.execute(
                f"SELECT id, full_name, email FROM students WHERE id IN ({ph([x['student_id'] for x in rows])})",
                [x["student_id"] for x in rows]).fetchall()}
        out = []
        for r in rows:
            n = names.get(r["student_id"], ("Student", ""))
            item = {"rowId": r["id"], "studentId": r["student_id"], "name": n[0], "email": n[1], "status": r["status"]}
            if table == "homework":
                item.update({"doneOn": r.get("completed_on") or "", "answer": (r.get("answer_text") or "")[:2000],
                             "file": ("/" + r["file_path"].lstrip("/")) if r.get("file_path") else ""})
            else:
                item.update({"doneOn": r.get("submitted_on") or "", "progress": r.get("progress") or 0,
                             "stars": r.get("stars") or 0, "feedback": r.get("feedback") or "", "fileName": r.get("file_name") or "",
                             "file": ("/" + r["file_path"].lstrip("/")) if r.get("file_path") else ""})
            out.append(item)
        order = {"submitted": 0, "graded": 1, "in-progress": 2}
        out.sort(key=lambda x: (order.get(x["status"], 3), x["name"]))
        return {"type": "Homework" if table == "homework" else "Project", "students": out}

    @app.post(f"{API}/assignments/{{assignment_id}}/review")
    async def api_assignment_review(request: Request, assignment_id: str):
        """Projects: give stars and written feedback; the student and parent see it."""
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        try:
            row_id = int(b.get("rowId")); stars = max(1, min(5, int(b.get("stars") or 0)))
        except (TypeError, ValueError):
            return _err("Choose 1 to 5 stars.")
        feedback = str(b.get("feedback", "")).strip()[:1500]
        with get_db() as conn:
            table, rows = resolve_group(conn, t, assignment_id)
            row = next((r for r in rows if r["id"] == row_id), None)
            if table != "projects" or not row:
                return _err("That project was not found.", 404)
            if row["status"] not in ("submitted", "graded"):
                return _err("The student hasn't submitted this project yet.")
            conn.execute("UPDATE projects SET status='graded', stars=?, feedback=? WHERE id=?", (stars, feedback, row_id))
            notify_user(conn, "student", row["student_id"], f"Project reviewed: {row['title']}",
                        f"{stars} star{'s' if stars != 1 else ''}" + (f" · {feedback[:120]}" if feedback else ""))
        log_activity("teacher", t["id"], t["full_name"], "review_project", f"{row['title']} · student #{row['student_id']} · {stars}/5")
        return {"ok": True}

    # ── Exams (multiple-choice tests the student takes in the Exams tab) ──────────
    def exam_rows(conn, t):
        exams = [dict(r) for r in conn.execute(
            "SELECT id, title, subject, duration_mins, questions_json, created_on FROM exams WHERE created_by_teacher_id=? ORDER BY id DESC",
            (t["id"],)).fetchall()]
        if not exams:
            return []
        ids = [e["id"] for e in exams]
        assigned = defaultdict(list)
        for r in conn.execute(f"SELECT exam_id, student_id FROM exam_assignments WHERE exam_id IN ({ph(ids)})", ids).fetchall():
            assigned[r["exam_id"]].append(r["student_id"])
        done = defaultdict(dict)
        for r in conn.execute(f"""SELECT exam_id, student_id, MAX(score) AS score FROM exam_attempts
                                  WHERE status IN ('pending','completed') AND exam_id IN ({ph(ids)}) GROUP BY exam_id, student_id""", ids).fetchall():
            done[r["exam_id"]][r["student_id"]] = r["score"]
        out = []
        for e in exams:
            try:
                qn = len(json.loads(e["questions_json"] or "[]"))
            except ValueError:
                qn = 0
            scores = [v for v in done[e["id"]].values() if v is not None]
            out.append({"id": e["id"], "title": e["title"], "subject": e["subject"] or "", "durationMins": e["duration_mins"],
                        "questions": qn, "createdOn": e["created_on"], "assigned": len(assigned[e["id"]]),
                        "completed": len(done[e["id"]]), "average": round(sum(scores) / len(scores)) if scores else None})
        return out

    @app.get(f"{API}/exams")
    def api_exams(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            return exam_rows(conn, t)

    @app.get(f"{API}/exams/{{exam_id}}")
    def api_exam_detail(request: Request, exam_id: int):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ex = conn.execute("SELECT * FROM exams WHERE id=? AND created_by_teacher_id=?", (exam_id, t["id"])).fetchone()
            if not ex:
                return _err("Exam not found.", 404)
            rows = conn.execute("""SELECT s.id,s.full_name,s.member_id FROM exam_assignments ea
                JOIN students s ON s.id=ea.student_id WHERE ea.exam_id=? ORDER BY s.full_name""", (exam_id,)).fetchall()
            history = defaultdict(list)
            started = set()
            for a in conn.execute("SELECT * FROM exam_attempts WHERE exam_id=? ORDER BY id DESC", (exam_id,)):
                if a["status"] in ("completed", "pending"):
                    history[a["student_id"]].append({"id": a["id"], "pending": a["status"] == "pending",
                        "grades": json.loads(a["marks_json"] or "{}"), "answers": json.loads(a["answers_json"] or "{}"),
                        "score": a["score"], "ended": a["ended_at"], "violations": h["violation_summary"](a)})
                else:
                    started.add(a["student_id"])
            try:
                questions = json.loads(ex["questions_json"] or "[]")
            except ValueError:
                questions = []
        students = []
        for r in rows:
            attempts = history[r["id"]]
            latest = attempts[0] if attempts else {}
            students.append({"id": r["id"], "name": r["full_name"], "memberId": r["member_id"] or "",
                "score": latest.get("score"), "finishedAt": latest.get("ended"), "attempts": attempts,
                "status": "started" if r["id"] in started else "done" if attempts else "not-started"})
        return {"id": ex["id"], "title": ex["title"], "subject": ex["subject"], "durationMins": ex["duration_mins"],
                "questions": questions, "students": students, "maxAttempts": ex["max_attempts"]}

    @app.post(f"{API}/exams/{{exam_id}}/attempts/{{attempt_id}}/grade")
    async def grade_exam(request: Request, exam_id: int, attempt_id: int):
        teacher, error = teacher_or_401(request)
        if error: return error
        grades = await request.json()
        if not isinstance(grades, dict):
            return _err("Enter a mark for each written response.")
        with get_db() as conn:
            attempt = conn.execute("""SELECT a.student_id,a.answers_json,e.questions_json
                FROM exam_attempts a JOIN exams e ON e.id=a.exam_id
                WHERE a.id=? AND e.id=? AND e.created_by_teacher_id=? AND a.status='pending'""",
                (attempt_id, exam_id, teacher["id"])).fetchone()
            if not attempt:
                return _err("No pending attempt found.", 404)
            questions = json.loads(attempt["questions_json"])
            answers = json.loads(attempt["answers_json"])
            grades = {str(i): grades.get(str(i)) for i,q in enumerate(questions)
                      if q.get("marks", 1) > 1 and str(i) in answers}
            try:
                earned, pct = h["exam_score"](questions, answers, grades)
            except ValueError as problem:
                return _err(str(problem))
            changed = conn.execute("""UPDATE exam_attempts SET status='completed',score=?,marks_json=?
                WHERE id=? AND status='pending'""", (pct, json.dumps(grades), attempt_id))
            if not changed.rowcount:
                return _err("Already graded.", 409)
            h["add_xp"](conn, attempt["student_id"], pct)
            notify_user(conn, "student", attempt["student_id"], "Exam graded", f"You scored {pct}% and earned {pct} XP.")
        return {"score": pct, "earned": earned}

    @app.post(f"{API}/exams")
    async def api_exam_create(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        title = str(b.get("title", "")).strip()[:160]
        subject = str(b.get("subject", "")).strip()[:80]
        try:
            max_attempts = int(b.get("maxAttempts", 1)) if b.get("allowRetake") is True else 1
            if b.get("allowRetake") is True and max_attempts < 2:
                return _err("Retakes require at least two attempts.")
            duration = max(1, min(240, int(b.get("durationMins") or 20)))
            cid = int(b.get("classId") or 0)
        except (TypeError, ValueError):
            return _err("Check the duration and class.")
        questions = h["exam_questions"](b.get("questions"))
        if len(title) < 3:
            return _err("Give the exam a title (at least 3 characters).")
        if not questions:
            return _err("Complete each question and include four options for multiple choice.")
        with get_db() as conn:
            if cid not in h["teacher_class_ids"](conn, t["id"]):
                return _err("You can only set exams for your own classes.", 403)
            cls = conn.execute("SELECT name, subject FROM classes WHERE id=?", (cid,)).fetchone()
            subject = subject or (cls["subject"] if cls and cls["subject"] else (cls["name"] if cls else ""))
            sids = [p["id"] for p in enrolments(conn, t["id"], cid)]
            one = b.get("studentId")
            if one not in (None, "", "all"):
                one = valid_student(conn, t, one)
                if one is None or one not in sids:
                    return _err("That student isn't in this class.", 403)
                sids = [one]
            if not sids:
                return _err("This class has no active students yet.")
            cur = conn.execute("""INSERT INTO exams (title,subject,duration_mins,questions_json,created_by_teacher_id,created_by_name,max_attempts)
                                  VALUES (?,?,?,?,?,?,?)""", (title, subject, duration, json.dumps(questions), t["id"], t["full_name"], max_attempts))
            exam_id = cur.lastrowid
            for sid in sids:
                conn.execute("INSERT OR IGNORE INTO exam_assignments (exam_id,student_id) VALUES (?,?)", (exam_id, sid))
                notify_user(conn, "student", sid, f"New exam: {title}", f"{subject} · {duration} min. Open the Exams tab to start it.")
        log_activity("teacher", t["id"], t["full_name"], "assign_exam", f"{title} -> {len(sids)} student(s) (Teacher Portal)")
        return {"ok": True, "id": exam_id, "students": len(sids)}

    @app.delete(f"{API}/exams/{{exam_id}}")
    def api_exam_delete(request: Request, exam_id: int):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ex = conn.execute("SELECT title FROM exams WHERE id=? AND created_by_teacher_id=?", (exam_id, t["id"])).fetchone()
            if not ex:
                return _err("Exam not found.", 404)
            conn.execute("DELETE FROM exam_assignments WHERE exam_id=?", (exam_id,))
            conn.execute("DELETE FROM exam_attempts WHERE exam_id=?", (exam_id,))
            conn.execute("DELETE FROM exams WHERE id=?", (exam_id,))
        log_activity("teacher", t["id"], t["full_name"], "delete_exam", ex["title"] or str(exam_id))
        return {"ok": True}

    @app.delete(f"{API}/assignments/{{assignment_id}}")
    def api_assignment_delete(request: Request, assignment_id: str):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            table, rows = resolve_group(conn, t, assignment_id)
            if not rows:
                return _err("That work was not found.", 404)
            done = sum(1 for r in rows if r["status"] in ("submitted", "graded"))
            if done:
                return _err(f"{done} student(s) have already handed this in, so it can't be deleted.", 409)
            ids = [r["id"] for r in rows]
            conn.execute(f"DELETE FROM {table} WHERE id IN ({ph(ids)})", ids)
        log_activity("teacher", t["id"], t["full_name"], "delete_work", f"{rows[0]['title']} ({len(ids)} student(s), Teaching Studio)")
        return Response(status_code=204)

    # ── attendance (same rules as the portal: submit = locked; only Admin unlocks) ─
    def session_json(s):
        return {"key": s["key"], "timetableId": s["timetable_id"], "classId": s["class_id"], "className": s["class_name"],
                "subject": s["subject"], "start": (s["start_time"] or "")[:5], "end": (s["end_time"] or "")[:5],
                "oneToOne": s["one_to_one"] or len(s["students"]) == 1, "locked": s["locked"], "lockedBy": s["locked_by"],
                "lockedAt": str(s["locked_at"] or ""), "marked": s["marked"], "online": bool(s.get("is_online")),
                "students": [{"id": st["id"], "name": st["full_name"], "status": st["status"], "notes": st["notes"] or "",
                              "recorded": bool(st["record"])} for st in s["students"]]}

    @app.get(f"{API}/attendance")
    def api_attendance(request: Request, d: str = ""):
        t, e = teacher_or_401(request)
        if e: return e
        day = _valid_iso(d) or date.today().isoformat()
        with get_db() as conn:
            sessions = h["sessions_for"](conn, day, t["id"])
        return {"date": day, "sessions": [session_json(s) for s in sessions]}

    @app.post(f"{API}/attendance")
    async def api_attendance_submit(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        day = _valid_iso(b.get("date"))
        if not day:
            return _err("Invalid date.")
        if day > date.today().isoformat():
            return _err("You can't submit attendance for a future date.")
        try:
            tt, cid = int(b.get("timetableId") or 0), int(b.get("classId") or 0)
        except (TypeError, ValueError):
            return _err("Choose a class.")
        records = b.get("records") or {}
        form = {}
        for sid, rec in records.items():
            rec = rec if isinstance(rec, dict) else {"status": rec}
            form[f"status_{sid}"] = str(rec.get("status") or "present")
            form[f"notes_{sid}"] = str(rec.get("notes") or "")[:300]
        with get_db() as conn:
            session, error = h["find_session"](conn, tt, cid, day)
            if not error and not h["teacher_may_mark"](conn, t["id"], session):
                error = "You can only mark attendance for your own classes."
            if not error:
                error = h["save_session"](conn, session, form, "teacher", t["full_name"], True)
            if error:
                return _err(error, 409 if "locked" in error else 400)
            fresh, _ = h["find_session"](conn, tt, cid, day)
        log_activity("teacher", t["id"], t["full_name"], "mark_attendance",
                     f"{session['subject']} {session['start_time'] or 'extra'} on {day} (submitted and locked, Teaching Studio)")
        return session_json(fresh)

    def valid_student(conn, t, value):
        """A student id this teacher actually teaches, else None."""
        try:
            sid = int(value)
        except (TypeError, ValueError):
            return None
        return sid if h["teacher_owns_student"](conn, t["id"], sid) else None

    # ── One-to-one monitoring: everything about ONE of my students ──────────
    @app.get(f"{API}/students/{{student_id}}")
    def api_student_detail(request: Request, student_id: int):
        t, e = teacher_or_401(request)
        if e: return e
        tid = t["id"]
        with get_db() as conn:
            if not h["teacher_owns_student"](conn, tid, student_id):
                return _err("This student isn't one of yours.", 404)
            ensure_notes(conn)
            st = dict(conn.execute("""SELECT id, full_name, email, grade, dob, joined_on, streak, total_points, level, coins, mood
                                      FROM students WHERE id=?""", (student_id,)).fetchone())
            rows = [r for r in student_rows(conn, t) if r["id"] == student_id]
            my_ids = h["teacher_class_ids"](conn, tid)
            courses = [dict(r) for r in conn.execute(
                f"""SELECT c.id, c.name, c.subject, e.start_date, e.enrolled_on FROM class_students e JOIN classes c ON c.id=e.class_id
                    WHERE e.student_id=? AND e.status='active' AND {h['teacher_enrol_sql']()}""",
                (student_id, tid, tid)).fetchall()]
            cids = [c["id"] for c in courses] or [0]
            att = [dict(r) for r in conn.execute(
                f"""SELECT a.att_date, a.start_time, a.end_time, a.status, a.notes, a.behavior_rating, a.locked, c.name AS class_name
                    FROM attendance a LEFT JOIN classes c ON c.id=a.class_id
                    WHERE a.student_id=? AND a.class_id IN ({ph(cids)}) ORDER BY a.att_date DESC, a.start_time DESC LIMIT 60""",
                [student_id, *cids]).fetchall()]
            wf, wp = my_work_filter(t)
            homework = [dict(r) for r in conn.execute(
                f"""SELECT id, title, subject, due_date, status, completed_on, assigned_on, answer_text, file_path FROM homework
                    WHERE student_id=? AND {wf} ORDER BY COALESCE(due_date,'') DESC LIMIT 40""", [student_id, *wp]).fetchall()]
            projects = [dict(r) for r in conn.execute(
                f"""SELECT id, title, subject, status, progress, stars, feedback, submitted_on, assigned_on FROM projects
                    WHERE student_id=? AND {wf} ORDER BY id DESC LIMIT 20""", [student_id, *wp]).fetchall()]
            tests = [dict(r) for r in conn.execute(
                """SELECT x.score, x.taken_at, e.title, e.subject FROM (
                        SELECT es.score, es.submitted_at AS taken_at, es.exam_id FROM exam_sessions es WHERE es.student_id=? AND es.status='submitted'
                        UNION ALL
                        SELECT ea.score, ea.ended_at AS taken_at, ea.exam_id FROM exam_attempts ea WHERE ea.student_id=? AND ea.status='completed'
                    ) x JOIN exams e ON e.id=x.exam_id WHERE e.created_by_teacher_id=? ORDER BY x.taken_at""",
                (student_id, student_id, tid)).fetchall()]
            doubts = [dict(r) for r in conn.execute(
                "SELECT id, question, subject, answer, status, asked_on FROM doubts WHERE student_id=? ORDER BY id DESC LIMIT 15",
                (student_id,)).fetchall()]
            notes = [dict(r) for r in conn.execute(
                """SELECT id, kind, body, created_at FROM teacher_student_notes WHERE teacher_id=? AND student_id=?
                   ORDER BY id DESC LIMIT 50""", (tid, student_id)).fetchall()]
            moods = [dict(r) for r in conn.execute(
                "SELECT mood, logged_on FROM moods WHERE student_id=? ORDER BY logged_on DESC, id DESC LIMIT 7", (student_id,)).fetchall()]
            name = st["full_name"]
            # This student's lessons: their own one-to-one slots if they have any (then they
            # don't sit the group slots, same rule as attendance), else their class's group slots.
            mine = [x for x in schedule_rows(conn, tid) if x["classId"] in cids]
            own = [x for x in mine if x["studentId"] == student_id]
            sched = own or [x for x in mine if not x["studentId"]]
            feedback = conn.execute("SELECT rating, comment, submitted_on FROM teacher_feedback WHERE teacher_id=? AND student_id=? ORDER BY id DESC LIMIT 1",
                                    (tid, student_id)).fetchone()
        held = [a for a in att if a["status"] != "cancelled"]
        ratings = [a["behavior_rating"] for a in held if a["behavior_rating"]]
        out = {
            "student": {"id": st["id"], "name": st["full_name"], "email": st["email"], "grade": st["grade"] or "",
                        "dob": str(st["dob"] or "")[:10], "joinedOn": str(st["joined_on"] or "")[:10], "streak": st["streak"] or 0,
                        "xp": st["total_points"] or 0, "level": st["level"] or 1, "mood": st["mood"] or ""},
            "summary": rows[0] if rows else None, "courses": courses,
            "attendance": [{**a, "att_date": str(a["att_date"])[:10], "start_time": (a["start_time"] or "")[:5],
                            "end_time": (a["end_time"] or "")[:5]} for a in att],
            "attendanceCounts": {k: sum(1 for a in att if a["status"] == k) for k in ("present", "late", "absent", "cancelled")},
            "behaviour": round(sum(ratings) / len(ratings), 1) if ratings else None,
            "homework": [{"id": r["id"], "title": r["title"], "subject": r["subject"], "dueDate": r["due_date"] or None,
                          "status": r["status"], "doneOn": r["completed_on"] or "", "answer": r["answer_text"] or "",
                          "file": ("/" + r["file_path"].lstrip("/")) if r.get("file_path") else ""} for r in homework],
            "projects": [{"id": r["id"], "title": r["title"], "subject": r["subject"], "status": r["status"], "progress": r["progress"] or 0,
                          "stars": r["stars"] or 0, "feedback": r["feedback"] or "", "doneOn": r["submitted_on"] or ""} for r in projects],
            "tests": [{"title": r["title"], "subject": r["subject"], "score": int(r["score"] or 0), "date": str(r["taken_at"] or "")[:10]} for r in tests],
            "doubts": doubts, "notes": notes, "moods": [{"mood": m["mood"], "date": str(m["logged_on"] or "")[:10]} for m in moods],
            "schedule": sched,
            "feedback": dict(feedback) if feedback else None,
        }
        return out

    @app.post(f"{API}/students/{{student_id}}/award")
    async def award_student(request: Request, student_id: int):
        teacher, error = teacher_or_401(request)
        if error: return error
        data = await request.json()
        badge = str(data.get("badge") or "").strip()
        coins = data.get("coins", 0)
        if len(badge) > 60 or type(coins) is not int or not 0 <= coins <= 1000000 or not (coins or badge):
            return _err("Enter a badge name or a positive whole number of coins (up to 1,000,000).")
        with get_db() as conn:
            if not h["teacher_owns_student"](conn, teacher["id"], student_id):
                return _err("Student not assigned to you.", 403)
            if badge:
                conn.execute("INSERT INTO badges(student_id,badge_name,badge_icon) VALUES (?,?,?)",
                             (student_id, badge, "award"))
            if coins:
                conn.execute("UPDATE students SET coins=COALESCE(coins,0)+? WHERE id=?", (coins, student_id))
            description = " · ".join(x for x in (badge, f"{coins} Tarvyx Coins" if coins else "") if x)
            notify_user(conn, "student", student_id, "Award from " + teacher["full_name"], description)
        log_activity("teacher", teacher["id"], teacher["full_name"], "student_award", f"{student_id}: {description}")
        return {"ok": True, "description": description}

    @app.post(f"{API}/students/{{student_id}}/notes")
    async def api_student_note(request: Request, student_id: int):
        """Private notes: only this teacher sees them (progress, concerns, parent calls)."""
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        body = str(b.get("body", "")).strip()[:2000]
        kind = b.get("kind") if b.get("kind") in ("note", "progress", "concern", "parent-call") else "note"
        if len(body) < 2:
            return _err("Write a note first.")
        with get_db() as conn:
            if not h["teacher_owns_student"](conn, t["id"], student_id):
                return _err("This student isn't one of yours.", 404)
            ensure_notes(conn)
            conn.execute("INSERT INTO teacher_student_notes (teacher_id, student_id, kind, body) VALUES (?,?,?,?)",
                         (t["id"], student_id, kind, body))
            r = conn.execute("""SELECT id, kind, body, created_at FROM teacher_student_notes WHERE teacher_id=? AND student_id=?
                                ORDER BY id DESC LIMIT 1""", (t["id"], student_id)).fetchone()
        return dict(r)

    @app.delete(f"{API}/students/{{student_id}}/notes/{{note_id}}")
    def api_student_note_delete(request: Request, student_id: int, note_id: int):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ensure_notes(conn)
            conn.execute("DELETE FROM teacher_student_notes WHERE id=? AND teacher_id=? AND student_id=?", (note_id, t["id"], student_id))
        return Response(status_code=204)

    @app.post(f"{API}/doubts/{{doubt_id}}/answer")
    async def api_doubt_answer(request: Request, doubt_id: int):
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        answer = str(b.get("answer", "")).strip()[:3000]
        if len(answer) < 2:
            return _err("Write an answer first.")
        with get_db() as conn:
            d = conn.execute("SELECT student_id, question FROM doubts WHERE id=?", (doubt_id,)).fetchone()
            if not d or not h["teacher_owns_student"](conn, t["id"], d["student_id"]):
                return _err("That question was not found.", 404)
            conn.execute("UPDATE doubts SET answer=?, status='answered' WHERE id=?", (answer, doubt_id))
            notify_user(conn, "student", d["student_id"], "Your question was answered", (d["question"] or "")[:120])
        log_activity("teacher", t["id"], t["full_name"], "answer_doubt", f"doubt #{doubt_id} (Teaching Studio)")
        return {"ok": True}

    # ── TarvyxBoard: whiteboards saved to the teacher's account ─────────────
    def board_json(r, with_scene=False):
        keys = r.keys() if hasattr(r, "keys") else []
        d = {"id": r["id"], "name": r["name"], "classId": r["class_id"], "size": r["size"] or 0,
             "studentId": r["student_id"] if "student_id" in keys else None,
             "theme": (r["theme"] if "theme" in keys else "") or "",
             "createdAt": str(r["created_at"] or ""), "updatedAt": str(r["updated_at"] or "")}
        if with_scene:
            d["scene"] = r["scene"] or ""
        return d

    @app.get(f"{API}/boards")
    def api_boards(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ensure_boards(conn)
            rows = conn.execute("""SELECT id, name, class_id, student_id, theme, size, created_at, updated_at FROM teacher_boards
                                   WHERE teacher_id=? ORDER BY updated_at DESC""", (t["id"],)).fetchall()
        return [board_json(r) for r in rows]

    @app.post(f"{API}/boards")
    async def api_board_create(request: Request):
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        name = str(b.get("name") or "").strip()[:80] or "Untitled board"
        cid = b.get("classId")
        with get_db() as conn:
            ensure_boards(conn)
            if cid not in (None, ""):
                try:
                    cid = int(cid)
                except (TypeError, ValueError):
                    cid = None
                if cid not in h["teacher_class_ids"](conn, t["id"]):
                    cid = None
            else:
                cid = None
            sid = valid_student(conn, t, b.get("studentId"))
            n = conn.execute("SELECT COUNT(*) FROM teacher_boards WHERE teacher_id=?", (t["id"],)).fetchone()[0]
            if n >= MAX_BOARDS:
                return _err(f"You can keep up to {MAX_BOARDS} boards. Delete an old one first.", 409)
            bid = secrets.token_urlsafe(9)
            conn.execute("INSERT INTO teacher_boards (id, teacher_id, name, class_id, student_id) VALUES (?,?,?,?,?)",
                         (bid, t["id"], name, cid, sid))
            r = conn.execute("SELECT * FROM teacher_boards WHERE id=?", (bid,)).fetchone()
        return board_json(r)

    @app.get(f"{API}/boards/{{board_id}}")
    def api_board_get(request: Request, board_id: str):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ensure_boards(conn)
            r = conn.execute("SELECT * FROM teacher_boards WHERE id=? AND teacher_id=?", (board_id, t["id"])).fetchone()
        return board_json(r, True) if r else _err("Board not found.", 404)

    @app.patch(f"{API}/boards/{{board_id}}")
    async def api_board_update(request: Request, board_id: str):
        t, e = teacher_or_401(request)
        if e: return e
        b = await request.json()
        with get_db() as conn:
            ensure_boards(conn)
            r = conn.execute("SELECT * FROM teacher_boards WHERE id=? AND teacher_id=?", (board_id, t["id"])).fetchone()
            if not r:
                return _err("Board not found.", 404)
            name = str(b["name"]).strip()[:80] or "Untitled board" if "name" in b else r["name"]
            cid = r["class_id"]
            if "classId" in b:
                try:
                    cid = int(b["classId"]) if b["classId"] not in (None, "") else None
                except (TypeError, ValueError):
                    cid = None
                if cid is not None and cid not in h["teacher_class_ids"](conn, t["id"]):
                    cid = None
            if "studentId" in b:
                conn.execute("UPDATE teacher_boards SET student_id=? WHERE id=?", (valid_student(conn, t, b["studentId"]), board_id))
            if b.get("theme") in ("light", "dark", ""):
                conn.execute("UPDATE teacher_boards SET theme=? WHERE id=?", (b["theme"], board_id))
            if "scene" in b:
                scene = b["scene"] if isinstance(b["scene"], str) else json.dumps(b["scene"], separators=(",", ":"))
                size = len(scene.encode("utf-8"))
                if size > MAX_SCENE_BYTES:
                    return _err("This board is too large to save (very big pictures?). Remove some pictures and try again.", 413)
                conn.execute("""UPDATE teacher_boards SET name=?, class_id=?, scene=?, size=?, updated_at=datetime('now')
                                WHERE id=?""", (name, cid, scene, size, board_id))
            else:
                conn.execute("UPDATE teacher_boards SET name=?, class_id=?, updated_at=datetime('now') WHERE id=?",
                             (name, cid, board_id))
            r = conn.execute("SELECT * FROM teacher_boards WHERE id=?", (board_id,)).fetchone()
        return board_json(r)

    @app.delete(f"{API}/boards/{{board_id}}")
    def api_board_delete(request: Request, board_id: str):
        t, e = teacher_or_401(request)
        if e: return e
        with get_db() as conn:
            ensure_boards(conn)
            conn.execute("DELETE FROM teacher_boards WHERE id=? AND teacher_id=?", (board_id, t["id"]))
        return Response(status_code=204)
