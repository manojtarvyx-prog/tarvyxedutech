import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "./Icon";

export function SessionCard({
  s,
  action,
  role,
  history = [],
  backQuery = "",
}: {
  s: any;
  action: string;
  role: "admin" | "teacher";
  history?: any[];
  backQuery?: string;
}) {
  const draftKey = `tx-att-draft:${action}:${s.key}:${s.att_date}`;
  const students: any[] = s.students || [];
  const hasExisting = useMemo(() => students.some((st) => Boolean(st.record)), [students]);

  const readInitial = () => {
    const baseStatuses: Record<string, string> = {};
    const baseNotes: Record<string, string> = {};
    for (const st of students) {
      baseStatuses[String(st.id)] = st.status || "present";
      baseNotes[String(st.id)] = st.notes || "";
    }
    if (!s.locked) {
      try {
        const raw = localStorage.getItem(draftKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            return {
              statuses: { ...baseStatuses, ...(parsed.statuses || {}) },
              notes: { ...baseNotes, ...(parsed.notes || {}) },
              correctionReason: String(parsed.correctionReason || ""),
              savedAt: String(parsed.savedAt || ""),
            };
          }
        }
      } catch {
        /* ignore corrupt draft */
      }
    }
    return { statuses: baseStatuses, notes: baseNotes, correctionReason: "", savedAt: "" };
  };

  const [statuses, setStatuses] = useState<Record<string, string>>(() => readInitial().statuses);
  const [notes, setNotes] = useState<Record<string, string>>(() => readInitial().notes);
  const [correctionReason, setCorrectionReason] = useState<string>(() => readInitial().correctionReason);
  const [draftSavedAt, setDraftSavedAt] = useState<string>(() => readInitial().savedAt);
  const [dirty, setDirty] = useState(false);

  // Automatic draft saving to localStorage whenever user changes status, remarks, or correction reason
  useEffect(() => {
    if (s.locked || !dirty) return;
    const t = window.setTimeout(() => {
      const savedAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      try {
        localStorage.setItem(draftKey, JSON.stringify({ statuses, notes, correctionReason, savedAt }));
        setDraftSavedAt(savedAt);
      } catch {
        /* storage full */
      }
    }, 350);
    return () => window.clearTimeout(t);
  }, [statuses, notes, correctionReason, dirty, draftKey, s.locked]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    const baseStatuses: Record<string, string> = {};
    const baseNotes: Record<string, string> = {};
    for (const st of students) {
      baseStatuses[String(st.id)] = st.status || "present";
      baseNotes[String(st.id)] = st.notes || "";
    }
    setStatuses(baseStatuses);
    setNotes(baseNotes);
    setCorrectionReason("");
    setDraftSavedAt("");
    setDirty(false);
  };

  const markAll = (val: string) => {
    const next: Record<string, string> = {};
    for (const st of students) next[String(st.id)] = val;
    setStatuses(next);
    setDirty(true);
  };

  const counts = useMemo(() => {
    const c = { present: 0, absent: 0, late: 0, cancelled: 0 };
    for (const st of students) {
      const v = (statuses[String(st.id)] || st.status || "present") as keyof typeof c;
      if (v in c) c[v] += 1;
    }
    return c;
  }, [students, statuses]);

  const options: Array<[string, string]> = [
    ["present", "Present"],
    ["absent", "Absent"],
    ["late", "Late"],
    ["cancelled", "Cancelled"],
  ];

  return (
    <div className={`sess${s.locked ? " sess-locked" : ""}`} id={`sess-${s.key}`}>
      <div className="sess-head">
        <div className="sess-time">
          {s.start_time ? (
            <>{s.start_time}–{s.end_time}<span>{s.duration}</span></>
          ) : (
            <>Extra class<span>not on timetable</span></>
          )}
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="sess-title">{s.subject}{s.class_name && s.class_name !== s.subject ? ` · ${s.class_name}` : ""}</div>
          <div className="sess-meta">
            <Icon name="user" size={14} /> {s.teacher_name || "—"} ·{" "}
            <Icon name="users" size={14} /> {students.length ? students.map((st) => st.full_name).join(", ") : "no students"} ·{" "}
            <Icon name="calendar" size={14} /> {s.att_date}{s.day ? ` (${s.day})` : ""}
            {s.meeting_link && (
              <>
                {" · "}
                <a href={s.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa>
                  <Icon name="video" size={14} /> Meeting link
                </a>
              </>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {!s.locked && draftSavedAt && (
            <span className="tag tag-blue" title="Unsaved changes are automatically backed up in this browser">
              <Icon name="save" size={11} /> Auto-saved {draftSavedAt}
            </span>
          )}
          {s.locked ? (
            <span className="sess-badge lock"><Icon name="lock" size={13} /> {role === "admin" ? "Locked" : "Submitted · locked"}</span>
          ) : s.marked === students.length && students.length > 0 ? (
            <span className="sess-badge done"><Icon name="check-circle" size={13} /> Marked</span>
          ) : s.marked ? (
            <span className="sess-badge part">{s.marked}/{students.length} marked</span>
          ) : (
            <span className="sess-badge todo">Not marked</span>
          )}
        </div>
      </div>

      {!s.locked && students.length > 0 && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12, marginBottom: 8, alignItems: "center" }}>
          <span style={{ color: "var(--green)", fontWeight: 600 }}>{counts.present} Present</span>
          <span style={{ color: "#ef4444", fontWeight: 600 }}>{counts.absent} Absent</span>
          <span style={{ color: "#f59e0b", fontWeight: 600 }}>{counts.late} Late</span>
          <span style={{ color: "var(--gray3)", fontWeight: 600 }}>{counts.cancelled} Cancelled</span>
          {draftSavedAt && (
            <button type="button" className="btn btn-ghost btn-xs" style={{ marginLeft: "auto" }} onClick={clearDraft}>
              Discard draft
            </button>
          )}
        </div>
      )}

      {s.locked && (
        <div className="sess-note sess-lock-note">
          Submitted by {s.locked_by} on {s.locked_at}. Locked: read-only.{" "}
          {role === "admin"
            ? "Unlock it below to make a correction."
            : "Only an Admin can change it. If something is wrong, raise a Help Desk ticket."}
        </div>
      )}

      <form
        method="post"
        action={action}
        onSubmit={() => {
          try {
            localStorage.removeItem(draftKey);
          } catch {
            /* ignore */
          }
        }}
      >
        <input type="hidden" name="timetable_id" value={s.timetable_id} />
        <input type="hidden" name="class_id" value={s.class_id} />
        <input type="hidden" name="att_date" value={s.att_date} />
        <input type="hidden" name="back" value={backQuery} />
        {students.length > 0 ? (
          students.map((st) => {
            const cur = statuses[String(st.id)] || st.status || "present";
            const noteVal = notes[String(st.id)] ?? st.notes ?? "";
            return (
              <div key={st.id} className="sess-row">
                <div className="sess-student">
                  {st.full_name}
                  {st.record && <small>saved by {st.record.marked_by}</small>}
                </div>
                {s.locked ? (
                  <>
                    <div><span className={`sess-status st-${st.status}`}>{st.status}</span></div>
                    <div className="sess-remark">{st.notes || "—"}</div>
                  </>
                ) : (
                  <>
                    <div className="sess-pick">
                      {options.map(([v, lbl]) => (
                        <label key={v}>
                          <input
                            type="radio"
                            name={`status_${st.id}`}
                            value={v}
                            checked={cur === v}
                            onChange={() => {
                              setStatuses((prev) => ({ ...prev, [String(st.id)]: v }));
                              setDirty(true);
                            }}
                          />
                          <span>{lbl}</span>
                        </label>
                      ))}
                    </div>
                    <input
                      className="sess-input"
                      name={`notes_${st.id}`}
                      value={noteVal}
                      onChange={(e) => {
                        const v = e.target.value;
                        setNotes((prev) => ({ ...prev, [String(st.id)]: v }));
                        setDirty(true);
                      }}
                      maxLength={300}
                      placeholder="Remarks (optional)"
                    />
                    <input type="hidden" name={`rating_${st.id}`} value={st.rating ?? ""} />
                  </>
                )}
              </div>
            );
          })
        ) : (
          <p className="sess-note">No active students are scheduled in this class on this date.</p>
        )}

        {students.length > 0 && !s.locked && hasExisting && (
          <div style={{ marginTop: 10 }}>
            <input
              className="sess-input"
              name="correction_reason"
              value={correctionReason}
              onChange={(e) => {
                setCorrectionReason(e.target.value);
                setDirty(true);
              }}
              maxLength={200}
              placeholder="Correction reason (optional — logged in audit history when updating saved marks)"
            />
          </div>
        )}

        {students.length > 0 && !s.locked && (
          <div className="sess-actions">
            <button type="button" className="sess-btn ghost" onClick={() => markAll("present")}>All Present</button>
            <button type="button" className="sess-btn ghost" onClick={() => markAll("absent")}>All Absent</button>
            <button type="button" className="sess-btn ghost" onClick={() => markAll("late")}>All Late</button>
            <button type="button" className="sess-btn ghost" onClick={() => markAll("cancelled")}>Class Cancelled</button>
            <span style={{ flex: 1 }} />
            {role === "admin" ? (
              <>
                <button className="sess-btn" type="submit" name="action" value="save">
                  <Icon name="save" size={14} /> Save
                </button>
                <button
                  className="sess-btn freeze"
                  type="submit"
                  name="action"
                  value="freeze"
                  onClick={(e) => {
                    if (!window.confirm("Save and lock attendance for this class? Teachers will not be able to change it.")) e.preventDefault();
                  }}
                >
                  <Icon name="lock" size={14} /> Save &amp; Lock
                </button>
              </>
            ) : (
              <>
                <span className="sess-final"><Icon name="lock" size={14} /> Final once submitted</span>
                <button
                  className="sess-btn"
                  type="submit"
                  name="action"
                  value="freeze"
                  onClick={(e) => {
                    if (!window.confirm(`Submit attendance for ${s.subject}${s.start_time ? ` (${s.start_time})` : ""}?\n\nOnce submitted it is locked. Only an Admin can change it.`)) e.preventDefault();
                  }}
                >
                  <Icon name="save" size={14} /> Submit attendance
                </button>
              </>
            )}
          </div>
        )}
      </form>

      {s.locked && role === "admin" && (
        <form method="post" action="/admin/attendance/unlock" style={{ marginTop: 8 }} data-confirm="Unlock this class so its attendance can be corrected?">
          <input type="hidden" name="timetable_id" value={s.timetable_id} />
          <input type="hidden" name="class_id" value={s.class_id} />
          <input type="hidden" name="att_date" value={s.att_date} />
          <input type="hidden" name="back" value={backQuery} />
          <button className="sess-btn ghost" type="submit"><Icon name="unlock" size={14} /> Unlock to correct</button>
        </form>
      )}

      {history.length > 0 && (
        <details className="sess-hist">
          <summary><Icon name="clock" size={14} /> Change history ({history.length})</summary>
          {history.map((h, i) => (
            <div key={i}>
              {h.changed_at} · <b>{h.actor_name}</b> ({h.actor_role}) ·{" "}
              {h.action === "frozen"
                ? "submitted and locked it"
                : h.action === "unlocked"
                  ? "unlocked it"
                  : h.action === "marked"
                    ? `marked ${h.full_name} as ${h.new_status}`
                    : `changed ${h.full_name}: ${h.old_status} → ${h.new_status}`}
              {h.detail ? ` — “${h.detail}”` : ""}
            </div>
          ))}
        </details>
      )}
    </div>
  );
}
