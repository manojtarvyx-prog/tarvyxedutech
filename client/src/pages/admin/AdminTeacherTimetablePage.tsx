import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { DayClasses } from "@/components/DayClasses";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function AdminTeacherTimetablePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const teachers: any[] = c.teachers || [];
  const boards: any[] = c.boards || [];
  const days: string[] = c.days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const view = c.view || "weekly";

  const go = (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    void navigateTo(`/admin/teacher-timetable?${qs}`);
  };

  return (
    <AdminLayout title="Teacher Timetable" page="teacher_timetable" context={c} assetV={payload.globals.asset_v}>
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <div className="field" style={{ margin: 0 }}>
            <label>Teacher</label>
            <select className="inp" style={{ width: "auto" }} value={c.f_teacher || ""} onChange={(e) => go({ view, teacher_id: e.target.value, day: c.day || "" })}>
              <option value="">All teachers</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>View</label>
            <select className="inp" style={{ width: "auto" }} value={view} onChange={(e) => go({ view: e.target.value, teacher_id: c.f_teacher || "", day: c.day || "" })}>
              <option value="weekly">Weekly</option>
              <option value="daily">Daily</option>
            </select>
          </div>
          {view === "daily" && (
            <>
              <a className="btn btn-ghost btn-sm" href={`/admin/teacher-timetable?view=daily&teacher_id=${c.f_teacher || ""}&day=${c.prev_day}`}>← Prev</a>
              <div className="field" style={{ margin: 0 }}>
                <label>Date</label>
                <input className="inp" style={{ width: "auto" }} type="date" defaultValue={c.day} onChange={(e) => go({ view: "daily", teacher_id: c.f_teacher || "", day: e.target.value })} />
              </div>
              <a className="btn btn-ghost btn-sm" href={`/admin/teacher-timetable?view=daily&teacher_id=${c.f_teacher || ""}&day=${c.next_day}`}>Next →</a>
            </>
          )}
          <a className="btn btn-ghost btn-sm" style={{ textDecoration: "none", marginLeft: "auto" }} href="/admin/timetable">Schedule classes</a>
        </div>
      </div>

      {boards.length > 0 ? boards.map((b, idx) => (
        <div key={b.teacher?.id || idx} className="card" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <div className="card-head-left">
              <Icon name="teacher" size={18} /> {b.teacher?.full_name}
              <span style={{ fontWeight: 400, fontSize: ".76rem", color: "var(--gray3)" }}> · {b.teacher?.subject} · {b.total} weekly class(es) · {b.weekly_hours}h/week</span>
            </div>
            {b.overlaps > 0 && <span className="tag tag-coral">{b.overlaps} overlapping slot(s)</span>}
          </div>
          {view === "daily" ? (
            <>
              <div style={{ fontSize: ".8rem", color: "var(--gray2)", marginBottom: 6 }}>{c.weekday}, {c.day}</div>
              <DayClasses sessions={b.sessions || []} day={c.day} today={c.today} showTeacher={false} attLink={`/admin/teacher-attendance?teacher_id=${b.teacher?.id}&att_date=`} />
            </>
          ) : (
            <div className="wk-grid">
              {days.map((d) => (
                <div key={d} className={`wk-col${d === c.today_name ? " wk-today" : ""}`}>
                  <div className="wk-head">{d}{d === c.today_name && <b>TODAY</b>}</div>
                  {((b.week || {})[d] || []).length > 0 ? (b.week[d] as any[]).map((r, i) => (
                    <div key={i} className="wk-chip" style={r.overlap ? { outline: "2px solid #ef4444" } : undefined}>
                      <div className="wk-time">{r.start_time}–{r.end_time}</div>
                      <div className="wk-meta">{r.duration}</div>
                      <div className="wk-subj">{r.class_name || r.subject}</div>
                      <div className="wk-meta">{r.who}</div>
                      {r.overlap && <div className="wk-meta" style={{ color: "#ef4444" }}>overlaps</div>}
                      {r.meeting_link && <a className="join-btn" href={r.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa>Link</a>}
                    </div>
                  )) : <div className="wk-chip tt-none">No class</div>}
                </div>
              ))}
            </div>
          )}
        </div>
      )) : <div className="card" style={{ textAlign: "center", color: "var(--gray3)" }}>No active teachers yet.</div>}
    </AdminLayout>
  );
}
