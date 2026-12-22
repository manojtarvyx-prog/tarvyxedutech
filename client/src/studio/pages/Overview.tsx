import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Users, BookOpen, FileText, ClipboardCheck, Presentation, Plus, Clock, MapPin, TrendingUp, Video, CircleCheck, Megaphone } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, StatCard, Badge, Metric, Skeleton, ErrorNotice, EmptyState } from "../components/ui/index";
import TrendChart from "../components/charts/TrendChart";
import { greeting, relativeDay, periodStatus, pct, formatDate, todayISO, studentStatus, workStatus, schoolDay, joinInfo, EARLY_JOIN_MIN } from "../utils/format";
import NextClass, { useSchoolClock } from "../components/NextClass";

// "Mrs. Lakshmi" stays "Mrs. Lakshmi"; "Priya Sharma" becomes "Priya".
const shortName = (name = "") => {
  const parts = name.trim().split(/\s+/);
  return /^(mr|mrs|ms|miss|dr|prof)\.?$/i.test(parts[0] ?? "") ? parts.slice(0, 2).join(" ") : parts[0] ?? "";
};
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

export default function Overview() {
  const { teacher, classById } = useApp();
  const { data, loading: fetching, error, reload } = useAsync(() => api.overview());
  const loading = fetching && !data;
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void reload(); };
    const id = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(id); window.removeEventListener("focus", refresh); };
  }, [reload]);
  const clock = useSchoolClock();

  const today = schoolDay(); // the school's day, not this device's
  const todays = data?.schedule.filter((p) => p.day === today && data.todaySlotIds.includes(p.id)).sort((a, b) => a.start.localeCompare(b.start)) ?? [];
  const uniqueStudents = data ? new Set(data.students.map((s) => s.id)).size : 0;
  const toReview = data?.assignments.reduce((sum, a) => sum + (a.submitted - a.graded), 0) ?? 0;
  const avgAttendance = data ? avg(data.students.filter((s) => s.attendance != null).map((s) => s.attendance)) : null;
  const atRisk = data?.students.map((s) => ({ ...s, st: studentStatus(s) })).filter((s) => s.st.key === "risk") ?? [];
  const upcoming =
    data?.assignments
      .filter((a) => a.dueDate && a.dueDate >= todayISO())
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5) ?? [];
  const reviewing = data?.assignments.filter((a) => a.submitted > a.graded).slice(0, 5) ?? [];
  const att = data?.todayAttendance;

  if (!loading && !data) return <ErrorNotice error={error} onRetry={reload} />;
  return (
    <div className="page">
      <PageHeader
        title={`${greeting()}, ${shortName(teacher?.name)}`}
        subtitle={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        actions={
          <>
            <Link to="/teacher/studio/attendance" className="btn btn-ghost"><ClipboardCheck size={16} /> Take attendance</Link>
            <Link to="/teacher/studio/assignments?new=1" className="btn btn-primary"><Plus size={16} /> Set homework</Link>
          </>
        }
      />

      {error && <ErrorNotice error={error} onRetry={reload} />}
      {data && <NextClass periods={data.schedule} />}

      <div className="grid stats-grid">
        {loading || !data ? (
          Array.from({ length: 4 }, (_, i) => <div key={i} className="stat"><Skeleton height={48} /></div>)
        ) : (
          <>
            <StatCard icon={Users} label="My students" value={uniqueStudents} hint={`across ${data.classes.length} class${data.classes.length === 1 ? "" : "es"}`} />
            <StatCard
              icon={BookOpen}
              label="Classes today"
              value={att.total}
              hint={att.total ? `attendance ${att.submitted}/${att.total} submitted` : "no classes today"}
              tone="info"
            />
            <StatCard icon={FileText} label="Waiting for review" value={toReview} hint={toReview ? "projects handed in" : "all reviewed"} tone="warning" />
            <StatCard
              icon={TrendingUp}
              label="Average attendance"
              value={avgAttendance == null ? "—" : `${avgAttendance}%`}
              hint={`${new Set(atRisk.map((s) => s.id)).size} student(s) need attention`}
              tone="success"
            />
          </>
        )}
      </div>

      <div className="grid two-col">
        <Card title="Today's classes" action={<Link to="/teacher/studio/schedule" className="link">Full timetable</Link>}>
          {loading ? <Skeleton height={140} /> : todays.length === 0 ? (
            <EmptyState icon={Clock} title="No classes today" text="A good day to prepare a board for your next lesson." action={<Link to="/teacher/studio/boards" className="btn btn-ghost btn-sm"><Presentation size={15} /> Open boards</Link>} />
          ) : (
            <ul className="timeline">
              {todays.map((p) => {
                const cls = classById(p.classId);
                const status = periodStatus(p.start, p.end);
                return (
                  <li key={p.id} className={`timeline-item ${status}`}>
                    <span className="timeline-time">{p.start}<small>{p.end}</small></span>
                    <span className="timeline-bar" style={{ background: cls?.color }} />
                    <div className="timeline-body">
                      <strong>{p.subject || cls?.subject}</strong>
                      <span className="muted">
                        {cls?.name ?? p.className}
                        {p.who && !p.who.startsWith("Group") && p.who !== cls?.name ? ` · ${p.who}` : ""} · {p.online ? <Video size={12} /> : <MapPin size={12} />} {p.room || "—"}
                      </span>
                    </div>
                    <div className="timeline-actions">
                      {status === "live" ? <Badge tone="success">Now</Badge> : status === "done" ? <Badge>Done</Badge> : <Badge tone="info">Upcoming</Badge>}
                      {p.online && p.meetingLink && status !== "done" && (joinInfo(p, clock).joinable ? (
                        <a className="btn btn-accent btn-sm" href={p.meetingLink} target="_blank" rel="noopener noreferrer">Join</a>
                      ) : (
                        <button className="btn btn-ghost btn-sm" disabled title={`Join opens ${EARLY_JOIN_MIN} min before the class`}>Opens {joinInfo(p, clock).opensAt}</button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Class trends" action={<span className="muted small">last 8 weeks</span>}>
          {loading ? <Skeleton height={220} /> : (
            <TrendChart
              data={data.performance}
              series={[
                { key: "attendance", label: "Attendance", color: "var(--c-success)" },
                { key: "score", label: "Homework handed in", color: "var(--c-brand)" },
              ]}
            />
          )}
        </Card>
      </div>

      <div className="grid three-col">
        <Card title="Waiting for your review" action={<Link to="/teacher/studio/assignments?status=grading" className="link">View all</Link>}>
          {loading ? <Skeleton height={120} /> : reviewing.length === 0 ? (
            <p className="muted all-clear"><CircleCheck size={16} /> All caught up.</p>
          ) : (
            <ul className="list">
              {reviewing.map((a) => (
                <li key={a.id}>
                  <Link to={`/teacher/studio/assignments?open=${a.id}`} className="list-link">
                    <strong>{a.title}</strong>
                    <span className="muted small">{classById(a.classId)?.name}</span>
                  </Link>
                  <Badge tone="warning">{a.submitted - a.graded} to review</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Homework due soon" action={<Link to="/teacher/studio/assignments" className="link">All work</Link>}>
          {loading ? <Skeleton height={120} /> : upcoming.length === 0 ? <p className="muted">Nothing due.</p> : (
            <ul className="list">
              {upcoming.map((a) => (
                <li key={a.id}>
                  <Link to={`/teacher/studio/assignments?open=${a.id}`} className="list-link">
                    <strong>{a.title}</strong>
                    <span className="muted small">{classById(a.classId)?.name} · {relativeDay(a.dueDate)}</span>
                  </Link>
                  <span className="small nowrap">{a.submitted}/{a.total} in</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Students needing attention" action={<Link to="/teacher/studio/students?filter=risk" className="link">See list</Link>}>
          {loading ? <Skeleton height={120} /> : atRisk.length === 0 ? (
            <p className="muted all-clear"><CircleCheck size={16} /> No risk flags in the available records.</p>
          ) : (
            <ul className="list">
              {atRisk.slice(0, 5).map((s) => (
                <li key={s.key}>
                  <Link to={`/teacher/studio/students/${s.id}`} className="list-link">
                    <strong>{s.name}</strong>
                    <span className="muted small">{classById(s.classId)?.name} · {s.st.why}</span>
                  </Link>
                  <div className="right small">
                    {s.attendance != null && <span className={`block ${s.attendance < 75 ? "text-danger" : "muted"}`}>{s.attendance}% att.</span>}
                    {s.avgScore != null && <span className={`block ${s.avgScore < 50 ? "text-danger" : "muted"}`}>{s.avgScore}% tests</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid two-col">
        <Card title="My classes" action={<Link to="/teacher/studio/classes" className="link">All classes</Link>}>
          {loading ? <Skeleton height={160} /> : data.classes.length === 0 ? (
            <EmptyState icon={BookOpen} title="No classes yet" text="An admin adds you to classes. They will show up here." />
          ) : (
            <ul className="list">
              {data.classes.map((c) => (
                <li key={c.id}>
                  <Link to={`/teacher/studio/classes/${c.id}`} className="class-row">
                    <span className="swatch" style={{ background: c.color }} />
                    <div>
                      <strong>{c.name}</strong>
                      <span className="muted small">{c.subject} · {c.studentCount} student{c.studentCount === 1 ? "" : "s"}</span>
                    </div>
                  </Link>
                  <div title="Attendance"><Metric value={c.avgAttendance} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Announcements" action={<span className="muted small">from the admin office</span>}>
          {loading ? <Skeleton height={160} /> : data.announcements.length === 0 ? (
            <EmptyState icon={Megaphone} title="No announcements yet" text="Notices the admin sends to teachers or to everyone appear here." />
          ) : (
            <ul className="list announcements">
              {data.announcements.slice(0, 6).map((n) => (
                <li key={n.id}>
                  <span className="ann-dot" style={{ background: n.color || "var(--c-brand)" }} aria-hidden />
                  <div>
                    <strong>{n.title} {n.priority === "high" && <Badge tone="danger">Important</Badge>}</strong>
                    {n.body && <span className="muted small clamp-2">{n.body}</span>}
                    <span className="muted small">{n.audience === "teachers" ? "For teachers" : "For everyone"}{n.by ? ` · ${n.by}` : ""}</span>
                  </div>
                  {n.date && <span className="muted small nowrap">{formatDate(n.date)}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
