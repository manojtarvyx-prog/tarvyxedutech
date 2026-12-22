import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Phone, Mail, ClipboardCheck, FileText, Presentation, TrendingUp, CalendarDays, MessageSquare, StickyNote,
  Trash, Video, MapPin, Flame, Star, Paperclip, Send, CircleCheck, Smile, GraduationCap,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { api, PORTAL } from "../services/api";
import PageLink from "../components/layout/PageLink";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, StatCard, Badge, Avatar, Spinner, EmptyState, ErrorNotice, Segmented } from "../components/ui/index";
import TrendChart from "../components/charts/TrendChart";
import { formatDate, relativeDay, studentStatus, periodStatus, schoolDay } from "../utils/format";

const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const ATT = { present: ["Present", "success"], late: ["Late", "warning"], absent: ["Absent", "danger"], cancelled: ["Cancelled", "neutral"] };
const HW = { new: ["Not started", "neutral"], "in-progress": ["Working on it", "info"], submitted: ["Handed in", "success"] };
const PR = { assigned: ["Not started", "neutral"], "in-progress": ["Working on it", "info"], submitted: ["To review", "warning"], graded: ["Reviewed", "success"] };
const NOTE_KINDS = [
  { value: "note", label: "Note" },
  { value: "progress", label: "Progress" },
  { value: "concern", label: "Concern" },
  { value: "parent-call", label: "Parent call" },
];
const NOTE_TONE = { note: "neutral", progress: "success", concern: "danger", "parent-call": "info" };

function NextLesson({ schedule }) {
  const today = schoolDay();
  const upcoming = [...schedule]
    .map((p) => {
      let d = (p.day - today + 7) % 7;
      if (d === 0 && periodStatus(p.start, p.end) === "done") d = 7;
      return { ...p, inDays: d };
    })
    .sort((a, b) => a.inDays - b.inDays || a.start.localeCompare(b.start));
  const next = upcoming[0];
  if (!next) return <p className="muted small">No lessons on the timetable yet.</p>;
  const live = next.inDays === 0 && periodStatus(next.start, next.end) === "live";
  return (
    <div className="next-lesson">
      <div>
        <span className="muted small">{live ? "Happening now" : "Next lesson"}</span>
        <strong>{next.inDays === 0 ? "Today" : next.inDays === 1 ? "Tomorrow" : DAY[next.day]} · {next.start}–{next.end}</strong>
        <span className="muted small">{next.subject} · {next.online ? <><Video size={12} /> Online</> : <><MapPin size={12} /> {next.room || "—"}</>}</span>
      </div>
      {next.online && next.meetingLink && <a className="btn btn-primary btn-sm" href={next.meetingLink} target="_blank" rel="noopener noreferrer">Join</a>}
    </div>
  );
}

function Award({ studentId }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  return <details className="card" style={{ padding: 16, marginBottom: 16 }}>
    <summary style={{ cursor: "pointer", fontWeight: 600 }}>Award a badge or Tarvyx Coins</summary>
    <form style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginTop: 12 }}
      onSubmit={async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        setBusy(true);
        try {
          const result = await api.award(studentId, { badge: fields.get("badge"), coins: Number(fields.get("coins")) });
          setStatus("Awarded " + result.description);
          form.reset();
        } catch (err) { setStatus(err.message); }
        finally { setBusy(false); }
      }}>
      <label className="field">Badge
        <select defaultValue="" onChange={e => { (e.currentTarget.form!.elements.namedItem("badge") as HTMLInputElement).value = e.target.value; }}>
          <option value="">Choose a badge or write your own</option>
          {["Creative Thinker", "Problem Solver", "Team Player", "Perfect Attendance", "Rising Star", "Homework Hero", "Curious Learner"].map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="field">Badge name<input name="badge" maxLength={60} placeholder="Custom badge" /></label>
      <label className="field">Tarvyx Coins<input name="coins" type="number" min={0} max={1000000} step={1} /></label>
      <button type="submit" className="btn btn-primary" disabled={busy}>Give award</button>
      <span role="status">{status}</span>
    </form>
  </details>;
}

function Notes({ studentId, notes, onChange }) {
  const { notify } = useApp();
  const [kind, setKind] = useState("note");
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    if (body.trim().length < 2) return;
    setSaving(true);
    try {
      const n = await api.addNote(studentId, { kind, body: body.trim() });
      onChange([n, ...notes]);
      setBody("");
      notify("Note saved");
    } catch (err) {
      notify(err.message, "danger");
    } finally {
      setSaving(false);
    }
  };
  const remove = async (n) => {
    if (!confirm("Delete this note?")) return;
    try {
      await api.deleteNote(studentId, n.id);
      onChange(notes.filter((x) => x.id !== n.id));
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  return (
    <>
      <form className="note-form" onSubmit={add}>
        <Segmented label="Kind of note" value={kind} onChange={setKind} options={NOTE_KINDS} />
        <textarea className="full" rows={3} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)} placeholder="What did you notice today? Only you can see these notes." />
        <div className="note-form-foot">
          <span className="muted small">Private: not shown to the student, parent or admin.</span>
          <button className="btn btn-primary btn-sm" disabled={saving || body.trim().length < 2}>{saving ? <><span className="btn-spin" aria-hidden /> Saving…</> : "Save note"}</button>
        </div>
      </form>
      {notes.length === 0 ? <p className="muted small">No notes yet.</p> : (
        <ul className="notes-list">
          {notes.map((n) => (
            <li key={n.id}>
              <div className="note-meta">
                <Badge tone={NOTE_TONE[n.kind] ?? "neutral"}>{NOTE_KINDS.find((k) => k.value === n.kind)?.label ?? "Note"}</Badge>
                <span className="muted small">{formatDate(String(n.created_at).slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</span>
                <button className="icon-btn danger" onClick={() => remove(n)} aria-label="Delete note"><Trash size={14} /></button>
              </div>
              <p>{n.body}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Doubt({ d, onAnswered }) {
  const { notify } = useApp();
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api.answerDoubt(d.id, answer.trim());
      notify("Answer sent: the student has been notified");
      onAnswered(d.id, answer.trim());
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setBusy(false);
    }
  };
  return (
    <li>
      <div className="note-meta">
        <Badge tone={d.status === "open" ? "warning" : "success"}>{d.status === "open" ? "Waiting" : "Answered"}</Badge>
        <span className="muted small">{d.subject}{d.asked_on ? ` · ${formatDate(String(d.asked_on).slice(0, 10))}` : ""}</span>
      </div>
      <p><strong>{d.question}</strong></p>
      {d.status === "open" ? (
        <div className="doubt-answer">
          <textarea className="full" rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type your answer…" maxLength={3000} />
          <button className="btn btn-primary btn-sm" onClick={send} disabled={busy || answer.trim().length < 2}><Send size={14} /> Send</button>
        </div>
      ) : d.answer && <p className="muted small answer-text">{d.answer}</p>}
    </li>
  );
}

export default function StudentDetail() {
  const { studentId } = useParams();
  const navigate = useNavigate();
  const { classById, notify } = useApp();
  const { data, loading, error, reload, setData } = useAsync(() => api.getStudent(studentId), [studentId]);
  const [tab, setTab] = useState("attendance");
  const [opening, setOpening] = useState(false);

  const testsChart = useMemo(
    () => (data?.tests ?? []).slice(-8).map((t, i) => ({ week: t.date ? formatDate(t.date) : `Test ${i + 1}`, score: t.score })),
    [data]
  );

  if (loading) return <Spinner label="Loading the student…" />;
  if (error) return <div className="page"><Link to="/teacher/studio/students" className="back-link"><ArrowLeft size={16} /> All students</Link><ErrorNotice error={error} onRetry={reload} /></div>;

  const { student: s, summary, courses } = data;
  const st = summary ? studentStatus(summary) : null;
  const cls = classById(courses[0]?.id);
  const counts = data.attendanceCounts;
  const recent = data.attendance.slice(0, 20).reverse();
  const openHw = data.homework.filter((h) => h.status !== "submitted").length;
  const toReview = data.projects.filter((p) => p.status === "submitted").length;
  const openDoubts = data.doubts.filter((d) => d.status === "open").length;

  const openBoard = async () => {
    setOpening(true);
    try {
      const boards = await api.listBoards();
      const b = boards.find((x) => String(x.studentId) === String(s.id))
        ?? (await api.createBoard({ name: `${s.name} – lessons`, studentId: s.id, classId: courses[0]?.id ?? null }));
      navigate(`/teacher/studio/boards/${b.id}`);
    } catch (e) {
      notify(e.message, "danger");
      setOpening(false);
    }
  };

  return (
    <div className="page">
      <Link to="/teacher/studio/students" className="back-link"><ArrowLeft size={16} /> All students</Link>

      <section className="card student-hero">
        <Avatar name={s.name} size={64} color={cls?.color} />
        <div className="student-hero-main">
          <div className="student-hero-title">
            <h1>{s.name}</h1>
            {st && <Badge tone={st.tone}>{st.label}</Badge>}
          </div>
          <p className="muted">
            {courses.map((c) => c.name).join(" · ") || "No active course"}
            {s.grade ? ` · Grade ${s.grade}` : ""}
            {courses[0]?.start_date ? ` · with you since ${formatDate(courses[0].start_date, { month: "short", year: "numeric" })}` : ""}
          </p>
          {st?.why && <p className="text-danger small">Needs attention: {st.why}</p>}
          <div className="hero-chips">
            <span className="hero-chip"><Flame size={14} /> {s.streak}-day streak</span>
            <span className="hero-chip"><Star size={14} /> Level {s.level} · {s.xp} XP</span>
            {data.behaviour != null && <span className="hero-chip"><Smile size={14} /> Behaviour {data.behaviour}/5</span>}
            {data.moods[0] && <span className="hero-chip">Mood: {data.moods[0].mood}</span>}
          </div>
        </div>
        <div className="student-hero-actions">
          <Link to={`/teacher/studio/assignments?new=1&class=${courses[0]?.id ?? ""}&student=${s.id}`} className="btn btn-primary"><FileText size={16} /> Set homework</Link>
          <button className="btn btn-ghost" onClick={openBoard} disabled={opening}>{opening ? <><span className="btn-spin" aria-hidden /> Opening…</> : <Presentation size={16} />}{opening ? "" : "Our board"}</button>
          <Link to="/teacher/studio/attendance" className="btn btn-ghost"><ClipboardCheck size={16} /> Attendance</Link>
          <PageLink href={PORTAL.student(s.id)} icon={GraduationCap} iconSize={16} className="btn btn-ghost">Tests & full review</PageLink>
        </div>
      </section>

      <div className="grid stats-grid">
        <StatCard icon={ClipboardCheck} label="Attendance" value={summary?.attendance == null ? "—" : `${summary.attendance}%`}
          hint={`${counts.present} present · ${counts.late} late · ${counts.absent} absent`} tone="success" />
        <StatCard icon={FileText} label="Homework handed in" value={summary?.homework == null ? "—" : `${summary.homework}%`}
          hint={openHw ? `${openHw} still open` : "nothing open"} tone="warning" />
        <StatCard icon={TrendingUp} label="Test average" value={summary?.avgScore == null ? "—" : `${summary.avgScore}%`}
          hint={data.tests.length ? `${data.tests.length} test${data.tests.length === 1 ? "" : "s"}${summary.trend ? ` · ${summary.trend > 0 ? "▲" : "▼"} ${Math.abs(summary.trend)} last time` : ""}` : "no tests yet"} tone="info" />
        <StatCard icon={MessageSquare} label="Questions waiting" value={openDoubts} hint={toReview ? `${toReview} project(s) to review` : "projects reviewed"} />
      </div>

      <Award key={s.id} studentId={s.id} />
      <div className="grid two-col student-top">
        <Card title="Lessons" action={<Link to="/teacher/studio/schedule" className="link">Timetable</Link>}>
          <NextLesson schedule={data.schedule} />
          {data.schedule.length > 0 && (
            <ul className="week-mini">
              {data.schedule.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start)).map((p) => (
                <li key={p.id}><b>{DAY[p.day]}</b> {p.start}–{p.end} <span className="muted">· {p.subject}</span></li>
              ))}
            </ul>
          )}
          <h3 className="sub-title">Last {recent.length} lessons</h3>
          {recent.length === 0 ? <p className="muted small">No attendance recorded yet.</p> : (
            <div className="att-strip" role="img" aria-label="Recent attendance">
              {recent.map((a, i) => (
                <span key={i} className={`att-dot ${a.status}`} title={`${formatDate(a.att_date)} · ${ATT[a.status]?.[0] ?? a.status}${a.notes ? ` · ${a.notes}` : ""}`} />
              ))}
            </div>
          )}
          <p className="att-legend muted small"><i className="att-dot present" /> present <i className="att-dot late" /> late <i className="att-dot absent" /> absent <i className="att-dot cancelled" /> cancelled</p>
        </Card>

        <Card title="Student contact">
          <ul className="contact-list">
            <li><Mail size={15} /> <a className="link" href={`mailto:${s.email}`}>{s.email}</a> <span className="muted small">student</span></li>
          </ul>
          {data.feedback && (
            <div className="feedback-quote">
              <span className="muted small">Latest feedback from {s.name.split(" ")[0]}: {"★".repeat(data.feedback.rating)}{"☆".repeat(5 - data.feedback.rating)}</span>
              {data.feedback.comment && <p>“{data.feedback.comment}”</p>}
            </div>
          )}
          {testsChart.length > 1 && (
            <>
              <h3 className="sub-title">Test scores</h3>
              <TrendChart data={testsChart} height={170} series={[{ key: "score", label: "Score", color: "var(--c-brand)" }]} />
            </>
          )}
        </Card>
      </div>

      <Card
        padded={false}
        title={
          <Segmented
            label="Student sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: "attendance", label: "Attendance", count: data.attendance.length },
              { value: "work", label: "Work", count: data.homework.length + data.projects.length },
              { value: "tests", label: "Tests", count: data.tests.length },
              { value: "doubts", label: "Questions", count: openDoubts || undefined },
              { value: "notes", label: "My notes", count: data.notes.length },
            ]}
          />
        }
      >
        <div className="card-body">
          {tab === "attendance" && (data.attendance.length === 0 ? <EmptyState icon={CalendarDays} title="No attendance yet" /> : (
            <ul className="timeline-list">
              {data.attendance.map((a, i) => (
                <li key={i}>
                  <span className="tl-date">{formatDate(a.att_date, { day: "numeric", month: "short" })}<small>{a.start_time || ""}</small></span>
                  <Badge tone={ATT[a.status]?.[1]}>{ATT[a.status]?.[0] ?? a.status}</Badge>
                  <span className="tl-body">{a.class_name}{a.notes && <span className="muted small block">{a.notes}</span>}</span>
                  {a.behavior_rating ? <span className="muted small nowrap">{a.behavior_rating}/5</span> : null}
                </li>
              ))}
            </ul>
          ))}

          {tab === "work" && (data.homework.length + data.projects.length === 0 ? (
            <EmptyState icon={FileText} title="No homework or projects yet" action={<Link to={`/teacher/studio/assignments?new=1&class=${courses[0]?.id ?? ""}&student=${s.id}`} className="btn btn-primary btn-sm">Set homework</Link>} />
          ) : (
            <ul className="timeline-list">
              {data.projects.map((p) => (
                <li key={`p${p.id}`}>
                  <span className="tl-date">Project<small>{p.progress}%</small></span>
                  <Badge tone={PR[p.status]?.[1]}>{PR[p.status]?.[0] ?? p.status}</Badge>
                  <span className="tl-body"><strong>{p.title}</strong>{p.feedback && <span className="muted small block">{"★".repeat(p.stars)} {p.feedback}</span>}</span>
                </li>
              ))}
              {data.homework.map((hw) => (
                <li key={`h${hw.id}`}>
                  <span className="tl-date">{hw.dueDate ? formatDate(hw.dueDate) : "—"}<small>{hw.dueDate ? relativeDay(hw.dueDate) : ""}</small></span>
                  <Badge tone={HW[hw.status]?.[1]}>{HW[hw.status]?.[0] ?? hw.status}</Badge>
                  <span className="tl-body">
                    <strong>{hw.title}</strong>
                    {hw.answer && <details><summary>Read answer</summary><p style={{ whiteSpace: "pre-wrap" }}>{hw.answer}</p></details>}
                    {hw.file && <a className="link small" href={hw.file} target="_blank" rel="noopener noreferrer"><Paperclip size={12} /> Answer file</a>}
                  </span>
                </li>
              ))}
            </ul>
          ))}

          {tab === "tests" && (data.tests.length === 0 ? <EmptyState icon={TrendingUp} title="No tests taken yet" text="Tests you create in the classic portal show their results here." /> : (
            <ul className="timeline-list">
              {[...data.tests].reverse().map((t, i) => (
                <li key={i}>
                  <span className="tl-date">{t.date ? formatDate(t.date) : "—"}</span>
                  <Badge tone={t.score >= 85 ? "success" : t.score >= 50 ? "info" : "danger"}>{t.score}%</Badge>
                  <span className="tl-body"><strong>{t.title}</strong><span className="muted small block">{t.subject}</span></span>
                </li>
              ))}
            </ul>
          ))}

          {tab === "doubts" && (data.doubts.length === 0 ? <EmptyState icon={CircleCheck} title="No questions from this student" /> : (
            <ul className="notes-list">
              {data.doubts.map((d) => (
                <Doubt key={d.id} d={d} onAnswered={(id, answer) => setData({ ...data, doubts: data.doubts.map((x) => (x.id === id ? { ...x, status: "answered", answer } : x)) })} />
              ))}
            </ul>
          ))}

          {tab === "notes" && <Notes studentId={s.id} notes={data.notes} onChange={(notes) => setData({ ...data, notes })} />}
        </div>
      </Card>
    </div>
  );
}
