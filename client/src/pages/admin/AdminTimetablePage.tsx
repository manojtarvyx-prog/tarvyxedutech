import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { DayTimes } from "@/components/DayTimes";
import type { SpaPayload } from "@/types/spa";

function courseLabel(cl: any): string {
  const name = String(cl?.name || "");
  const subj = String(cl?.subject || "").trim();
  return subj && subj.toLowerCase() !== name.trim().toLowerCase() ? `${name} (${subj})` : name;
}

function classSubject(classes: any[], classId: string | number): string {
  const cl = classes.find((x) => String(x.id) === String(classId));
  return String(cl?.subject || cl?.name || "").trim();
}

function TimetableEditForm({
  row,
  classes,
  teachers,
  days,
}: {
  row: any;
  classes: any[];
  teachers: any[];
  days: string[];
}) {
  const [classId, setClassId] = useState(String(row.class_id || ""));
  const [subject, setSubject] = useState(String(row.subject || classSubject(classes, row.class_id)));

  return (
    <form method="post" action={`/admin/timetable/${row.id}/edit`} style={{ marginTop: 10, padding: 12, background: "var(--bg3)", borderRadius: "var(--r)", display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
      <div className="field">
        <label>Course</label>
        <select
          className="inp"
          name="class_id"
          value={classId}
          onChange={(e) => {
            const nextId = e.target.value;
            setClassId(nextId);
            const nextSubj = classSubject(classes, nextId);
            if (nextSubj) setSubject(nextSubj);
          }}
          required
        >
          {classes.map((cl) => <option key={cl.id} value={cl.id}>{courseLabel(cl)}</option>)}
        </select>
      </div>
      <div className="field">
        <label>Teacher</label>
        <select className="inp" name="teacher_id" defaultValue={row.teacher_id || ""}>
          <option value="">— No teacher —</option>
          {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}{t.subject ? ` · ${t.subject}` : ""}</option>)}
        </select>
      </div>
      <div className="field"><label>Day</label><select className="inp" name="day" defaultValue={row.day} required>{days.map((d) => <option key={d}>{d}</option>)}</select></div>
      <div />
      <div className="field"><label>Start time</label><input className="inp" type="time" name="start_time" defaultValue={row.start_time} required /></div>
      <div className="field"><label>End time</label><input className="inp" type="time" name="end_time" defaultValue={row.end_time} required /></div>
      <div className="field"><label>Subject</label><input className="inp" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} required /></div>
      <div className="field"><label>Room</label><input className="inp" name="room" defaultValue={row.room} /></div>
      <div className="field"><label><input type="checkbox" name="is_online" value="1" defaultChecked={Boolean(row.is_online)} /> Online session</label></div>
      <div className="field"><label>Meeting link</label><input className="inp" type="url" name="meeting_link" defaultValue={row.meeting_link || ""} /></div>
      <div style={{ gridColumn: "1/-1" }}><button className="btn btn-purple btn-sm" type="submit">Save changes</button></div>
    </form>
  );
}

export function AdminTimetablePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const days: string[] = c.days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const rows: any[] = c.rows || [];
  const rowsByDay: Record<string, any[]> = c.rows_by_day || {};
  const classes: any[] = c.classes || [];
  const teachers: any[] = c.teachers || [];
  const classStudents: Record<string, any[]> = c.class_students || {};
  const [activeDay, setActiveDay] = useState(c.today_name || days[0]);
  const [editingRow, setEditingRow] = useState<number | null>(null);
  const [newOnline, setNewOnline] = useState(false);
  const [newClassId, setNewClassId] = useState(classes[0]?.id ? String(classes[0].id) : "");
  const [newSubject, setNewSubject] = useState(classes[0] ? String(classes[0].subject || classes[0].name || "") : "");

  React.useEffect(() => {
    if (!classes.length) {
      setNewClassId("");
      setNewSubject("");
      return;
    }
    if (!classes.some((cl) => String(cl.id) === String(newClassId))) {
      const first = classes[0];
      setNewClassId(String(first.id));
      setNewSubject(String(first.subject || first.name || ""));
    }
  }, [classes, newClassId]);

  const dayRows = (rowsByDay[activeDay] || []).slice().sort((a, b) => String(a.start_time || "").localeCompare(String(b.start_time || "")));

  return (
    <AdminLayout title="Timetable" page="timetable" context={c} assetV={payload.globals.asset_v}>
      {c.error && <div className="card" style={{ marginBottom: 16, borderColor: "var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.success && <div className="card" style={{ marginBottom: 16, borderColor: "var(--green)", color: "var(--green)" }}>{c.success}</div>}

      <div className="g2" style={{ gridTemplateColumns: "1fr 340px", alignItems: "start" }}>
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="tt-legend" style={{ marginBottom: 8 }}>
              <span><i style={{ background: "#22c55e" }} />Running now</span>
              <span><i style={{ background: "#eab308" }} />Upcoming</span>
              <span><i style={{ background: "#ef4444" }} />Completed</span>
              <span><i style={{ background: "#94a3b8" }} />No class</span>
            </div>
            <div className="card-head">
              <div className="card-head-left"><Icon name="timetable" size={18} /> Schedule by Day</div>
              <a href="/admin/periods" className="btn btn-ghost btn-xs">Manage Periods</a>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
              {days.map((d) => (
                <button key={d} type="button" className={`btn btn-xs ${activeDay === d ? "btn-purple" : "btn-ghost"}`} onClick={() => setActiveDay(d)}>
                  {d}{d === c.today_name ? " · Today" : ""}
                </button>
              ))}
            </div>
            <div>
              {dayRows.length > 0 ? dayRows.map((r, i) => (
                <div key={r.id || i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 10px", marginBottom: 6, borderRadius: 10, border: "1px solid var(--border)", flexWrap: "wrap" }}>
                  <span className="tag tag-purple">{r.start_time}–{r.end_time}</span>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontWeight: 600, color: "var(--white)" }}>{r.subject}{r.class_name ? ` · ${r.class_name}` : ""}</div>
                    <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{r.teacher_name || "No teacher assigned"} · Room {r.room || "—"}{r.is_online ? " · Online" : ""}</div>
                  </div>
                  <span className="tag">{(classStudents[r.class_id] || []).length} student(s)</span>
                </div>
              )) : <div className="tt-none" style={{ fontSize: ".84rem", textAlign: "center", padding: 14, borderRadius: 10 }}>No class scheduled on {activeDay}.</div>}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="teacher-timetable" size={18} /> All Scheduled Slots ({rows.length})</div></div>
            {rows.length > 0 ? rows.map((r) => (
              <div key={r.id} style={{ borderBottom: "1px solid var(--border)", padding: "9px 0" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                  <span className="tag tag-purple">{r.day} {r.start_time}–{r.end_time}</span>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontWeight: 600, color: "var(--white)" }}>{r.subject}{r.class_name ? ` · ${r.class_name}` : ""}</div>
                    <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>Room {r.room}{r.teacher_name ? ` · ${r.teacher_name}` : ""}{r.is_online ? " · Online" : ""}</div>
                  </div>
                  <button className="btn btn-ghost btn-xs" type="button" onClick={() => setEditingRow(editingRow === r.id ? null : r.id)}>Edit</button>
                  <form method="post" action={`/admin/timetable/${r.id}/delete`} style={{ margin: 0 }} data-confirm="Cancel this class slot?">
                    <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}>Cancel</button>
                  </form>
                </div>
                {editingRow === r.id && (
                  <TimetableEditForm key={r.id} row={r} classes={classes} teachers={teachers} days={days} />
                )}
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>Nothing scheduled yet.</p>}
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="teacher-timetable" size={18} /> Schedule a Session</div></div>
          <form method="post" action="/admin/timetable">
            <div className="field">
              <label>Course</label>
              <select
                className="inp"
                name="class_id"
                value={newClassId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setNewClassId(nextId);
                  setNewSubject(classSubject(classes, nextId));
                }}
                required
              >
                {classes.map((cl) => <option key={cl.id} value={cl.id}>{courseLabel(cl)}</option>)}
              </select>
            </div>
            <div className="field">
              <label>Teacher</label>
              <select className="inp" name="teacher_id">
                <option value="">— No teacher —</option>
                {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}{t.subject ? ` · ${t.subject}` : ""}</option>)}
              </select>
            </div>
            <div className="field"><label>Days &amp; timings</label><DayTimes days={days} prefix="ttNewDays" /></div>
            <div className="field"><label>Subject</label><input className="inp" name="subject" value={newSubject} onChange={(e) => setNewSubject(e.target.value)} required /></div>
            <div className="field"><label>Room</label><input className="inp" name="room" placeholder="e.g. Lab A" /></div>
            <div className="field"><label><input type="checkbox" name="is_online" value="1" checked={newOnline} onChange={(e) => setNewOnline(e.target.checked)} /> Online session</label></div>
            {newOnline && <div className="field"><label>Meeting link</label><input className="inp" type="url" name="meeting_link" placeholder="https://meet.google.com/xxx-yyyy-zzz" /></div>}
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit">Schedule</button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
