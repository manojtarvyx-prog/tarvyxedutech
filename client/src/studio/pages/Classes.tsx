import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, MapPin, Users, Search, Video } from "lucide-react";
import { useApp } from "../context/AppContext";
import { PageHeader, Progress, Pct, EmptyState } from "../components/ui/index";

export default function Classes() {
  const { classes } = useApp();
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("all");

  const subjects = useMemo(() => [...new Set(classes.map((c) => c.subject))].sort(), [classes]);
  const shown = classes.filter(
    (c) => (subject === "all" || c.subject === subject) && `${c.name} ${c.subject} ${c.room}`.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="page">
      <PageHeader title="Classes" subtitle={`You teach ${classes.length} class${classes.length === 1 ? "" : "es"}`} />

      {classes.length > 0 && (
        <div className="toolbar">
          <label className="input-icon">
            <Search size={16} aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search classes" aria-label="Search classes" />
          </label>
          {subjects.length > 1 && (
            <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Filter by subject">
              <option value="all">All subjects</option>
              {subjects.map((s) => <option key={String(s)}>{String(s)}</option>)}
            </select>
          )}
        </div>
      )}

      <div className="grid cards-grid">
        {shown.map((c) => (
          <Link key={c.id} to={`/teacher/studio/classes/${c.id}`} className="card class-card" style={{ "--accent": c.color } as React.CSSProperties}>
            <div className="class-card-top">
              <span className="chip" style={{ background: c.color }}>{c.subject}</span>
              <span className="muted small">{c.term}</span>
            </div>
            <h3>{c.name}</h3>
            <p className="muted small class-meta">
              <span><Users size={14} /> {c.studentCount} student{c.studentCount === 1 ? "" : "s"}</span>
              <span>{c.room === "Online" ? <Video size={14} /> : <MapPin size={14} />} {c.room}</span>
            </p>
            <div className="metric-row">
              <span>Attendance</span>
              <Progress value={c.avgAttendance} />
              <strong><Pct value={c.avgAttendance} className="" /></strong>
            </div>
            <div className="metric-row">
              <span>Homework in</span>
              <Progress value={c.avgHomework} />
              <strong><Pct value={c.avgHomework} className="" /></strong>
            </div>
            <div className="metric-row">
              <span>Test average</span>
              <Progress value={c.avgScore} />
              <strong><Pct value={c.avgScore} className="" /></strong>
            </div>
          </Link>
        ))}
      </div>

      {classes.length === 0 ? (
        <EmptyState icon={BookOpen} title="You don't have any classes yet" text="An admin adds you to classes in the Admin Console. They'll appear here automatically." />
      ) : shown.length === 0 ? (
        <EmptyState icon={BookOpen} title="No classes match" text="Try a different search or subject." />
      ) : null}
    </div>
  );
}
