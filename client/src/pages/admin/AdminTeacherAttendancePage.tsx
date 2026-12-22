import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { SessionCard } from "@/components/SessionCard";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function AdminTeacherAttendancePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const teachers: any[] = c.teachers || [];
  const sessions: any[] = c.sessions || [];
  const byTeacher: Record<string, any[]> = c.by_teacher || {};
  const history: Record<string, any[]> = c.history || {};
  const recent: any[] = c.recent || [];
  const [dayReg, setDayReg] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    for (const t of teachers) init[t.id] = t.att_status || "";
    return init;
  });

  const go = (date: string, teacherId: string) => {
    const qs = new URLSearchParams();
    if (date) qs.set("att_date", date);
    if (teacherId) qs.set("teacher_id", teacherId);
    void navigateTo(`/admin/teacher-attendance?${qs.toString()}`);
  };

  return (
    <AdminLayout title="Teacher Attendance" page="teacher_attendance" context={c} assetV={payload.globals.asset_v}>
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.saved && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>Saved.</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="teacher-attendance" size={18} /> Class-wise attendance — {c.weekday}, {c.att_date}</div></div>
        <div style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <a className="btn btn-ghost btn-sm" href={`/admin/teacher-attendance?att_date=${c.prev_date}${c.f_teacher ? `&teacher_id=${c.f_teacher}` : ""}`}>← Prev</a>
          <div className="field" style={{ margin: 0 }}>
            <label>Date</label>
            <input className="inp" style={{ width: "auto" }} type="date" defaultValue={c.att_date} onChange={(e) => go(e.target.value, c.f_teacher ? String(c.f_teacher) : "")} />
          </div>
          <div className="field" style={{ margin: 0 }}>
            <label>Teacher</label>
            <select className="inp" style={{ width: "auto" }} value={c.f_teacher || ""} onChange={(e) => go(c.att_date, e.target.value)}>
              <option value="">All teachers</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </div>
          <a className="btn btn-ghost btn-sm" href={`/admin/teacher-attendance?att_date=${c.next_date}${c.f_teacher ? `&teacher_id=${c.f_teacher}` : ""}`}>Next →</a>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: ".82rem", color: "var(--gray2)", marginTop: 10 }}>
          <span><b>{sessions.length}</b> scheduled classes</span>
          <span><b>{sessions.filter((s) => s.marked).length}</b> marked</span>
          <span><b>{sessions.filter((s) => s.locked).length}</b> locked</span>
        </div>
      </div>

      {Object.keys(byTeacher).length > 0 ? Object.entries(byTeacher).map(([tName, list]) => (
        <div key={tName} className="card" style={{ marginBottom: 16 }}>
          <div className="card-head"><div className="card-head-left"><Icon name="teacher" size={18} /> {tName} — {list.length} class(es)</div></div>
          {list.map((s) => <SessionCard key={s.key} s={s} action="/admin/attendance/session" role="admin" history={history[s.key] || []} backQuery={c.back_query || ""} />)}
        </div>
      )) : (
        <div className="card" style={{ marginBottom: 16, textAlign: "center", color: "var(--gray3)" }}>
          No classes are scheduled on {c.weekday}, {c.att_date}{c.f_teacher ? " for this teacher" : ""}.
        </div>
      )}

      <details className="card" style={{ marginBottom: 16 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700, color: "var(--white)" }}>Teacher day register (present / absent / late for the whole day)</summary>
        <form method="post" action="/admin/teacher-attendance" style={{ marginTop: 12 }}>
          <input type="hidden" name="att_date" value={c.att_date} />
          {teachers.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 160 }}><div style={{ fontWeight: 600, color: "var(--white)" }}>{t.full_name}</div><div style={{ fontSize: ".74rem", color: "var(--gray3)" }}>{t.subject}</div></div>
              <div style={{ display: "flex", gap: 6 }}>
                {([["present", "Present", "tag-green"], ["absent", "Absent", "tag-coral"], ["late", "Late", "tag-yellow"]] as const).map(([st, lbl, cls]) => (
                  <label key={st} style={{ cursor: "pointer" }}>
                    <input type="radio" name={`status_${t.id}`} value={st} checked={dayReg[t.id] === st} onChange={() => setDayReg((prev) => ({ ...prev, [t.id]: st }))} style={{ display: "none" }} />
                    <span className={`tag ${cls} att-pill${dayReg[t.id] === st ? " sel" : ""}`}>{lbl}</span>
                  </label>
                ))}
              </div>
              <input className="inp" style={{ width: 220 }} name={`notes_${t.id}`} defaultValue={t.att_notes || ""} placeholder="Optional note…" />
            </div>
          ))}
          {teachers.length > 0 && <button className="btn btn-purple" type="submit" style={{ marginTop: 10 }}>Save Day Register</button>}
        </form>
        <div style={{ marginTop: 14, fontWeight: 600, color: "var(--white)", fontSize: ".86rem" }}>Recent day-register history</div>
        {recent.length > 0 ? recent.map((r, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <span style={{ fontSize: ".76rem", color: "var(--gray3)", width: 90 }}>{r.att_date}</span>
            <span style={{ flex: 1, fontWeight: 600, color: "var(--white)", fontSize: ".86rem" }}>{r.full_name}</span>
            <span className={`tag ${r.status === "present" ? "tag-green" : r.status === "late" ? "tag-yellow" : "tag-coral"}`}>{r.status}</span>
            {r.notes && <span style={{ fontSize: ".74rem", color: "var(--gray3)" }}>{r.notes}</span>}
          </div>
        )) : <p style={{ color: "var(--gray3)", textAlign: "center", padding: 14 }}>No day-register entries yet.</p>}
      </details>
      <style>{`.att-pill{opacity:.4;transition:opacity .15s;}.att-pill.sel{opacity:1;box-shadow:0 0 0 2px currentColor inset;}`}</style>
    </AdminLayout>
  );
}
