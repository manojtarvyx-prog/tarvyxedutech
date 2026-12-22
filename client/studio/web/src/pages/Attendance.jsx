import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Clock, X, Lock, ClipboardCheck, ChevronLeft, ChevronRight, Send, MessageSquare, Ban, CalendarPlus } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { api, PORTAL } from "../services/api.js";
import { useAsync } from "../hooks/useAsync.js";
import { PageHeader, Card, Spinner, Avatar, Badge, EmptyState, ErrorNotice, Modal } from "../components/ui/index.jsx";
import { todayISO, toLocalISO, formatDate } from "../utils/format.js";

const STATUSES = [
  { key: "present", label: "Present", icon: Check },
  { key: "late", label: "Late", icon: Clock },
  { key: "absent", label: "Absent", icon: X },
];
const shift = (iso, days) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toLocalISO(d);
};

function Register({ session, onSubmitted }) {
  const { classById, notify } = useApp();
  const cls = classById(session.classId);
  const initial = useMemo(
    () => Object.fromEntries(session.students.map((s) => [s.id, { status: s.status, notes: s.notes }])),
    [session]
  );
  const [records, setRecords] = useState(initial);
  const [noteFor, setNoteFor] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setRecords(initial);
  }, [initial]);

  const locked = session.locked;
  const summary = { present: 0, late: 0, absent: 0, cancelled: 0 };
  Object.values(records).forEach((r) => (summary[r.status] = (summary[r.status] ?? 0) + 1));
  const cancelled = summary.cancelled === session.students.length && session.students.length > 0;
  const setAll = (status) => setRecords((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, { ...v, status }])));
  const setOne = (id, patch) => setRecords((r) => ({ ...r, [id]: { ...r[id], ...patch } }));

  // Warn before leaving with an unsubmitted register that was changed.
  const dirty = !locked && JSON.stringify(records) !== JSON.stringify(initial);
  useEffect(() => {
    if (!dirty) return;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const submit = async () => {
    setSaving(true);
    try {
      const fresh = await api.submitAttendance({ timetableId: session.timetableId, classId: session.classId, date: session.date, records });
      notify(`Attendance submitted for ${session.subject} · it's now locked`);
      setConfirming(false);
      onSubmitted(fresh);
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      padded={false}
      className="register"
      title={
        <span className="register-title">
          <span className="swatch" style={{ background: cls?.color }} />
          <span>
            {session.subject}
            <small className="muted block">{session.oneToOne && session.students[0] ? `One-to-one with ${session.students[0].name} · ` : ""}{session.className}{session.start ? ` · ${session.start}–${session.end}` : " · extra class"}</small>
          </span>
        </span>
      }
      action={
        locked ? (
          <Badge tone="success"><Lock size={12} /> Submitted</Badge>
        ) : (
          <div className="btn-group">
            <button className="btn btn-ghost btn-sm" onClick={() => setAll("present")}>All present</button>
            <button className="btn btn-ghost btn-sm" onClick={() => setAll(cancelled ? "present" : "cancelled")} title="Mark that this class did not take place">
              <Ban size={14} /> {cancelled ? "Undo cancel" : "Class cancelled"}
            </button>
          </div>
        )
      }
    >
      {locked && (
        <div className="lock-note">
          <Lock size={15} />
          <span>Submitted{session.lockedBy ? ` by ${session.lockedBy}` : ""}{session.lockedAt ? ` · ${session.lockedAt.slice(0, 16).replace("T", " ")}` : ""}. Only an Admin can change it now. Ask an Admin if something needs correcting.</span>
        </div>
      )}
      {cancelled && !locked && <div className="lock-note warn"><Ban size={15} /><span>This class will be recorded as <b>cancelled</b> (not held). It won't count towards anyone's attendance.</span></div>}

      {session.students.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No students in this class on this date" />
      ) : (
        <ul className="att-list">
          {session.students.map((s, i) => {
            const rec = records[s.id] ?? { status: "present", notes: "" };
            return (
              <li key={s.id} className={rec.status === "cancelled" ? "is-cancelled" : ""}>
                <span className="muted roll">{i + 1}</span>
                <Avatar name={s.name} size={32} color={cls?.color} />
                <div className="att-name">
                  <strong>{s.name}</strong>
                  {rec.notes && <span className="muted small block clamp-1">{rec.notes}</span>}
                </div>
                {locked || rec.status === "cancelled" ? (
                  <Badge tone={{ present: "success", late: "warning", absent: "danger" }[rec.status] ?? "neutral"}>
                    {rec.status === "cancelled" ? "Cancelled" : STATUSES.find((x) => x.key === rec.status)?.label}
                  </Badge>
                ) : (
                  <>
                    <div className="att-toggle" role="radiogroup" aria-label={`Attendance for ${s.name}`}>
                      {STATUSES.map(({ key, label, icon: Icon }) => (
                        <button key={key} role="radio" aria-checked={rec.status === key} className={`att-btn ${key} ${rec.status === key ? "on" : ""}`} onClick={() => setOne(s.id, { status: key })}>
                          <Icon size={14} /> <span>{label}</span>
                        </button>
                      ))}
                    </div>
                    <button className={`icon-btn ${rec.notes ? "has-note" : ""}`} onClick={() => setNoteFor(s)} aria-label={`Remark for ${s.name}`} title="Add a remark">
                      <MessageSquare size={16} />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!locked && session.students.length > 0 && (
        <div className="register-foot">
          <span className="att-summary">
            {cancelled ? <Badge>Class cancelled</Badge> : (
              <>
                <Badge tone="success">{summary.present} present</Badge>
                <Badge tone="warning">{summary.late} late</Badge>
                <Badge tone="danger">{summary.absent} absent</Badge>
              </>
            )}
          </span>
          <button className="btn btn-primary" onClick={() => setConfirming(true)} disabled={session.date > todayISO()}>
            <Send size={15} /> Submit attendance
          </button>
        </div>
      )}

      {noteFor && (
        <Modal open title={`Remark for ${noteFor.name}`} width={440} onClose={() => setNoteFor(null)} footer={<button className="btn btn-primary" onClick={() => setNoteFor(null)}>Done</button>}>
          <textarea className="full" rows={3} maxLength={300} autoFocus value={records[noteFor.id]?.notes ?? ""} onChange={(e) => setOne(noteFor.id, { notes: e.target.value })} placeholder="e.g. Came 10 minutes late, had a doctor's appointment" />
        </Modal>
      )}

      {confirming && (
        <Modal
          open
          title="Submit attendance?"
          width={460}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirming(false)}>Check again</button>
              <button className="btn btn-primary" onClick={submit} disabled={saving}>{saving ? <><span className="btn-spin" aria-hidden /> Submitting…</> : <><Lock size={15} /> Submit and lock</>}</button>
            </>
          }
        >
          <p><b>{session.subject}</b> · {session.className} · {formatDate(session.date, { weekday: "short", day: "numeric", month: "short" })}</p>
          <p className="att-summary">
            {cancelled ? <Badge>Class cancelled</Badge> : (
              <>
                <Badge tone="success">{summary.present} present</Badge>
                <Badge tone="warning">{summary.late} late</Badge>
                <Badge tone="danger">{summary.absent} absent</Badge>
              </>
            )}
          </p>
          <p className="muted small">Once submitted, attendance is locked. Only an Admin can change it afterwards.</p>
        </Modal>
      )}
    </Card>
  );
}

export default function Attendance() {
  const [params, setParams] = useSearchParams();
  const date = params.get("date") ?? todayISO();
  const { data, loading, error, reload, setData } = useAsync(() => api.getAttendance(date), [date]);
  const [active, setActive] = useState(null);

  const setDate = (d) => {
    const next = new URLSearchParams(params);
    d === todayISO() ? next.delete("date") : next.set("date", d);
    setParams(next, { replace: true });
    setActive(null);
  };

  const sessions = data?.sessions ?? [];
  const current = sessions.find((s) => s.key === active) ?? sessions.find((s) => !s.locked) ?? sessions[0];
  const done = sessions.filter((s) => s.locked).length;

  return (
    <div className="page">
      <PageHeader
        title="Attendance"
        subtitle="Everyone starts as present: mark who is late or absent, then submit. Submitted attendance is locked."
        actions={<a href={`${PORTAL.attendance}?att_date=${date}`} className="btn btn-ghost"><CalendarPlus size={16} /> Extra class</a>}
      />

      <div className="toolbar date-bar">
        <button className="icon-btn" onClick={() => setDate(shift(date, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
        <input type="date" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
        <button className="icon-btn" onClick={() => setDate(shift(date, 1))} disabled={date >= todayISO()} aria-label="Next day"><ChevronRight size={18} /></button>
        <strong className="date-label">{formatDate(date, { weekday: "long", day: "numeric", month: "long" })}</strong>
        {date !== todayISO() && <button className="btn btn-ghost btn-sm" onClick={() => setDate(todayISO())}>Today</button>}
        <div className="toolbar-spacer" />
        {sessions.length > 0 && <Badge tone={done === sessions.length ? "success" : "warning"}>{done}/{sessions.length} submitted</Badge>}
      </div>

      {error && <ErrorNotice error={error} onRetry={reload} />}

      {loading ? <Spinner /> : sessions.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No classes on your timetable for this day" text="For a class outside the timetable, use “Extra class”." />
      ) : (
        <div className="att-layout">
          <div className="session-list" role="tablist" aria-label="Classes on this day">
            {sessions.map((s) => (
              <button key={s.key} role="tab" aria-selected={current?.key === s.key} className={`session-pill ${current?.key === s.key ? "on" : ""}`} onClick={() => setActive(s.key)}>
                <span className="session-time">{s.start || "Extra"}</span>
                <span className="session-name">{s.oneToOne && s.students[0] ? s.students[0].name : s.subject}<small>{s.oneToOne ? `${s.subject} · one-to-one` : `${s.className} · ${s.students.length} students`}</small></span>
                {s.locked ? <Lock size={14} className="text-success" aria-label="Submitted" /> : <span className="pending-dot" aria-label="Not submitted yet" />}
              </button>
            ))}
          </div>
          {current && (
            <Register
              key={`${current.key}-${current.locked}`}
              session={{ ...current, date }}
              onSubmitted={(fresh) => setData({ ...data, sessions: sessions.map((s) => (s.key === fresh.key ? fresh : s)) })}
            />
          )}
        </div>
      )}
    </div>
  );
}
