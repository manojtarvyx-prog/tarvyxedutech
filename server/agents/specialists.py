"""18 specialized LangGraph / LangChain agents for TarvyX Edu-Tech."""
from __future__ import annotations

from datetime import date
from typing import Any

from .state import AgentState

# ── Registry of all 18 specialized agents ─────────────────────────────────────
AGENT_CATALOG = {
    "router": {
        "name": "RouterAgent",
        "label": "Intent Router",
        "detail": "Classifying request & selecting specialist agents…",
    },
    "homework_monitor": {
        "name": "HomeworkMonitorAgent",
        "label": "Homework Monitor",
        "detail": "Checking daily homework, due dates & submissions…",
    },
    "project_tracker": {
        "name": "ProjectTrackerAgent",
        "label": "Project Tracker",
        "detail": "Reviewing active projects, milestones & star ratings…",
    },
    "exam_prep": {
        "name": "ExamPrepAgent",
        "label": "Exam Prep Analyst",
        "detail": "Scanning assigned exams, timers & past scores…",
    },
    "quiz_generator": {
        "name": "QuizGeneratorAgent",
        "label": "Quiz Generator",
        "detail": "Preparing targeted practice questions from your courses…",
    },
    "interest_profiler": {
        "name": "InterestProfilerAgent",
        "label": "Interest Profiler",
        "detail": "Analyzing study focus, favorite subjects & engagement…",
    },
    "timetable_analyst": {
        "name": "TimetableAnalystAgent",
        "label": "Timetable Analyst",
        "detail": "Analyzing weekly schedule, live slots & free blocks…",
    },
    "class_join": {
        "name": "ClassJoinAgent",
        "label": "Class Join Scout",
        "detail": "Checking live or upcoming classes & meeting links…",
    },
    "attendance_analyst": {
        "name": "AttendanceAnalystAgent",
        "label": "Attendance Analyst",
        "detail": "Checking attendance metrics & punctuality records…",
    },
    "progress_coach": {
        "name": "ProgressCoachAgent",
        "label": "Progress Coach",
        "detail": "Reviewing XP, level, coins, badges & daily goal streak…",
    },
    "study_planner": {
        "name": "StudyPlannerAgent",
        "label": "Study Planner",
        "detail": "Building a time-blocked study plan around your classes…",
    },
    "resource_curator": {
        "name": "ResourceCuratorAgent",
        "label": "Resource Curator",
        "detail": "Finding study materials & bookmarks for enrolled courses…",
    },
    "doubt_solver": {
        "name": "DoubtSolverAgent",
        "label": "Doubt & Concept Tutor",
        "detail": "Checking recent doubts & preparing step-by-step help…",
    },
    "mood_wellness": {
        "name": "MoodWellnessAgent",
        "label": "Mood & Wellness Coach",
        "detail": "Checking today's mood check-in for pacing & support…",
    },
    "parent_briefing": {
        "name": "ParentBriefingAgent",
        "label": "Parent Briefing Agent",
        "detail": "Compiling child progress, attendance & fee summary…",
    },
    "teacher_insight": {
        "name": "TeacherInsightAgent",
        "label": "Teacher Insight Agent",
        "detail": "Analyzing class roster, student doubts & grading queue…",
    },
    "admin_ops": {
        "name": "AdminOpsAgent",
        "label": "Admin Operations Agent",
        "detail": "Checking school metrics, tickets, bills & system logs…",
    },
    "memory_sync": {
        "name": "MemorySyncAgent",
        "label": "Response Synthesizer",
        "detail": "Synthesizing specialist insights into a clear answer…",
    },
}


def classify_intent(question: str, role: str) -> tuple[list[str], bool]:
    """RouterAgent logic: selects specialist agents and determines if it's a long multi-agent task."""
    q = (question or "").lower().strip()
    if len(q) <= 18 and any(g in q for g in ("hi", "hello", "hey", "thanks", "thank you", "bye", "ok")):
        return [], False

    selected: list[str] = []
    if any(k in q for k in ("join", "meeting", "live class", "enter class", "start class", "link")):
        selected.extend(["class_join", "timetable_analyst"])
    if any(k in q for k in ("homework", "assignment", "hw", "due", "pending", "task")):
        selected.append("homework_monitor")
    if any(k in q for k in ("project", "portfolio", "submission", "star")):
        selected.append("project_tracker")
    if any(k in q for k in ("exam", "test", "assessment", "score", "marks", "result")):
        selected.append("exam_prep")
    if any(k in q for k in ("quiz", "practice", "mcq", "question")):
        selected.extend(["quiz_generator", "interest_profiler"])
    if any(k in q for k in ("interest", "focus", "favorite", "like", "recommend", "career", "topic")):
        selected.extend(["interest_profiler", "resource_curator"])
    if any(k in q for k in ("timetable", "schedule", "class", "today", "tomorrow", "week", "slot")):
        selected.append("timetable_analyst")
    if any(k in q for k in ("plan", "routine", "study plan", "organize", "my day")):
        selected.extend(["study_planner", "timetable_analyst", "homework_monitor"])
    if any(k in q for k in ("xp", "level", "streak", "goal", "badge", "coin", "progress")):
        selected.append("progress_coach")
    if any(k in q for k in ("resource", "material", "pdf", "notes", "video", "bookmark")):
        selected.append("resource_curator")
    if any(k in q for k in ("mood", "tired", "stress", "happy", "feel", "motivate")):
        selected.append("mood_wellness")
    if any(k in q for k in ("doubt", "explain", "what is", "how to", "why", "python", "ml", "ai", "code")):
        selected.append("doubt_solver")
    if any(k in q for k in ("attendance", "absent", "present", "bill", "fee", "invoice")):
        if role == "parent":
            selected.append("parent_briefing")
        elif role == "admin":
            selected.append("admin_ops")
        elif role == "teacher":
            selected.append("teacher_insight")

    if not selected:
        if role == "parent":
            selected = ["parent_briefing", "timetable_analyst"]
        elif role == "teacher":
            selected = ["teacher_insight", "timetable_analyst"]
        elif role == "admin":
            selected = ["admin_ops"]
        else:
            selected = ["interest_profiler", "doubt_solver"]

    deduped = list(dict.fromkeys(selected))[:4]
    is_long = len(deduped) >= 1 and any(
        a != "doubt_solver" for a in deduped
    )
    return deduped, is_long


def run_specialist_sync(agent_key: str, state: AgentState) -> tuple[str, dict[str, Any], str | None]:
    """Execute one specialized agent synchronously against the database/context."""
    get_db = state["get_db"]
    role = state["portal_role"]
    uid = state["user_id"]
    profile = state.get("profile") or {}
    target_url = None

    with get_db() as conn:
        if agent_key == "homework_monitor":
            rows = [dict(r) for r in conn.execute(
                "SELECT title, subject, status, due_date FROM homework WHERE student_id=? ORDER BY due_date LIMIT 12", (uid,)
            ).fetchall()] if role == "student" else []
            pending = [r for r in rows if r["status"] != "submitted"]
            return f"Found {len(pending)} pending of {len(rows)} homework items", {"pending_homework": pending[:6], "total_homework": len(rows)}, None

        if agent_key == "project_tracker":
            rows = [dict(r) for r in conn.execute(
                "SELECT title, subject, status, progress, stars FROM projects WHERE student_id=? ORDER BY id DESC LIMIT 8", (uid,)
            ).fetchall()] if role == "student" else []
            return f"Tracked {len(rows)} projects", {"projects": rows}, None

        if agent_key == "exam_prep":
            assigned = [dict(r) for r in conn.execute(
                """SELECT e.id, e.title, e.subject, e.duration_mins,
                   (SELECT MAX(score) FROM exam_attempts a WHERE a.exam_id=e.id AND a.student_id=? AND a.status='completed') as best_score
                   FROM exams e JOIN exam_assignments ea ON ea.exam_id=e.id WHERE ea.student_id=? ORDER BY e.id DESC LIMIT 8""",
                (uid, uid),
            ).fetchall()] if role == "student" else []
            return f"Reviewed {len(assigned)} assigned exams", {"exams": assigned}, None

        if agent_key == "quiz_generator":
            subjects = [c.get("subject") or c.get("name") for c in profile.get("courses", [])]
            if profile.get("study_focus"):
                subjects.insert(0, profile["study_focus"])
            return f"Prepared quiz topics ({', '.join(subjects[:3]) or 'General'})", {"quiz_topics": subjects[:5]}, None

        if agent_key == "interest_profiler":
            bm = conn.execute("SELECT COUNT(*) c FROM bookmarks WHERE student_id=?", (uid,)).fetchone()["c"] if role == "student" else 0
            games = [dict(r) for r in conn.execute(
                "SELECT game_name, MAX(score) best FROM game_scores WHERE student_id=? GROUP BY game_name", (uid,)
            ).fetchall()] if role == "student" else []
            return f"Profiled focus '{profile.get('study_focus') or 'General'}' & {bm} bookmarks", {
                "study_focus": profile.get("study_focus", ""),
                "courses": profile.get("courses", []),
                "bookmarks_count": bm,
                "games": games,
            }, None

        if agent_key == "timetable_analyst":
            upcoming = state.get("upcoming", [])
            return f"Analyzed {len(upcoming)} upcoming class slots", {"upcoming_classes": upcoming[:8]}, None

        if agent_key == "class_join":
            upcoming = state.get("upcoming", [])
            ready = [u for u in upcoming if u["soon"] and u["has_link"]]
            return f"Checked {len(ready)} live/starting classes", {"join_ready": ready, "upcoming_classes": upcoming[:4]}, None

        if agent_key == "attendance_analyst":
            if role == "student":
                return "Privacy policy respected (records managed by teacher/admin)", {"privacy_note": "Ask teacher for attendance records."}, None
            rows = conn.execute("SELECT status, COUNT(*) c FROM attendance GROUP BY status").fetchall()
            return "Reviewed attendance summary", {"attendance_summary": [dict(r) for r in rows]}, None

        if agent_key == "progress_coach":
            if role == "student":
                st = conn.execute("SELECT total_points, level, coins, streak FROM students WHERE id=?", (uid,)).fetchone()
                goal = conn.execute("SELECT target_xp FROM daily_goals WHERE student_id=?", (uid,)).fetchone()
                badges = conn.execute("SELECT COUNT(*) c FROM badges WHERE student_id=?", (uid,)).fetchone()["c"]
                info = dict(st) if st else {}
                info["target_xp"] = goal["target_xp"] if goal else 50
                info["badges_count"] = badges
                return f"Level {info.get('level', 1)} · {info.get('total_points', 0)} XP", {"progress": info}, None
            return "Reviewed academic progress", {}, None

        if agent_key == "study_planner":
            upcoming = state.get("upcoming", [])
            hw = [dict(r) for r in conn.execute(
                "SELECT title, subject, due_date FROM homework WHERE student_id=? AND status!='submitted' ORDER BY due_date LIMIT 5", (uid,)
            ).fetchall()] if role == "student" else []
            return f"Mapped {len(upcoming[:4])} classes & {len(hw)} tasks", {"plan_classes": upcoming[:4], "plan_tasks": hw}, None

        if agent_key == "resource_curator":
            res = [dict(r) for r in conn.execute(
                """SELECT title, subject, rtype FROM resources WHERE subject IN
                   (SELECT c.subject FROM classes c JOIN class_students cs ON c.id=cs.class_id
                    WHERE cs.student_id=? AND cs.status='active') ORDER BY id DESC LIMIT 6""", (uid,)
            ).fetchall()] if role=="student" else []
            return f"Found {len(res)} study resources", {"resources": res}, None

        if agent_key == "doubt_solver":
            doubts = [dict(r) for r in conn.execute(
                "SELECT subject, question, answer FROM doubts WHERE student_id=? ORDER BY id DESC LIMIT 3", (uid,)
            ).fetchall()] if role == "student" else []
            return "Prepared step-by-step concept context", {"recent_doubts": doubts}, None

        if agent_key == "mood_wellness":
            today = date.today().strftime("%Y-%m-%d")
            m = conn.execute("SELECT mood FROM moods WHERE student_id=? AND logged_on=?", (uid, today)).fetchone() if role == "student" else None
            mood_val = m["mood"] if m else "not logged today"
            return f"Today's mood: {mood_val}", {"mood_today": mood_val}, None

        if agent_key == "parent_briefing":
            kids = [dict(r) for r in conn.execute(
                "SELECT s.id, s.full_name, s.grade, s.level, s.total_points FROM students s JOIN parent_students ps ON ps.student_id=s.id WHERE ps.parent_id=?",
                (uid,),
            ).fetchall()]
            bills = [dict(r) for r in conn.execute(
                "SELECT title, amount, status, due_date FROM parent_bills WHERE parent_id=? ORDER BY id DESC LIMIT 5", (uid,)
            ).fetchall()]
            return f"Briefed on {len(kids)} child(ren) & {len(bills)} bills", {"children": kids, "bills": bills}, None

        if agent_key == "teacher_insight":
            roster = """SELECT cs.student_id FROM class_students cs WHERE cs.status='active'
                AND (cs.teacher_id=? OR (cs.teacher_id IS NULL AND cs.class_id IN
                  (SELECT class_id FROM class_teachers WHERE teacher_id=?)))"""
            doubts = conn.execute(f"SELECT COUNT(*) c FROM doubts WHERE (answer IS NULL OR answer='') AND student_id IN ({roster})",(uid,uid)).fetchone()["c"]
            subs = conn.execute(f"SELECT COUNT(*) c FROM projects WHERE status='submitted' AND student_id IN ({roster})",(uid,uid)).fetchone()["c"]
            return f"{doubts} open doubts · {subs} projects to review", {"open_doubts": doubts, "projects_to_review": subs}, None

        if agent_key == "admin_ops":
            if not {"students","teachers","tickets"}.issubset(state["pages"]):
                return "Available admin tools", {"pages":list(state["pages"])}, None
            sc = conn.execute("SELECT COUNT(*) c FROM students WHERE status='active'").fetchone()["c"]
            tc = conn.execute("SELECT COUNT(*) c FROM teachers WHERE status='active'").fetchone()["c"]
            tk = conn.execute("SELECT COUNT(*) c FROM tickets WHERE status IN ('Open','In Progress')").fetchone()["c"]
            return f"{sc} students · {tc} teachers · {tk} open tickets", {"students": sc, "teachers": tc, "open_tickets": tk}, None

    return "Checked", {}, None
