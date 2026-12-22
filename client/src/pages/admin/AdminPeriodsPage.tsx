import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function AdminPeriodsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const periods: any[] = c.periods || [];
  const inUse: number[] = c.in_use || [];

  return (
    <AdminLayout title="Periods" page="timetable" context={c} assetV={payload.globals.asset_v}>
      {c.error && (
        <div className="card" style={{ marginBottom: 16, borderColor: "var(--coral)", background: "rgba(232,97,74,.08)" }}>
          <div style={{ color: "var(--coral)", fontSize: ".84rem", fontWeight: 600 }}>{c.error}</div>
        </div>
      )}
      <div className="g2" style={{ gridTemplateColumns: "1fr 320px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><Icon name="timetable" size={18} /> School Periods ({periods.length})</div>
            <a href="/admin/timetable" className="btn btn-ghost btn-xs">Back to Timetable</a>
          </div>
          <p style={{ fontSize: ".78rem", color: "var(--gray3)", marginBottom: 10 }}>
            These are the bell-schedule slots available when scheduling a class — add, remove, or retime them to match your school&apos;s actual day.
          </p>
          {periods.length > 0 ? periods.map((p) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <span className="tag tag-purple">{p.start_time}–{p.end_time}</span>
              <div style={{ flex: 1, fontWeight: 600, color: "var(--white)" }}>{p.name}</div>
              {inUse.includes(p.id) ? (
                <span style={{ fontSize: ".7rem", color: "var(--gray3)" }}>In use</span>
              ) : (
                <form method="post" action={`/admin/periods/${p.id}/delete`} style={{ margin: 0 }} data-confirm="Delete this period?">
                  <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}>Delete</button>
                </form>
              )}
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No periods defined yet.</p>}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="timetable" size={18} /> Add a Period</div></div>
          <form method="post" action="/admin/periods">
            <div className="field"><label>Name</label><input className="inp" name="name" placeholder="e.g. Period 5" required /></div>
            <div className="field"><label>Start time</label><input className="inp" type="time" name="start_time" required /></div>
            <div className="field"><label>End time</label><input className="inp" type="time" name="end_time" required /></div>
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit">Add Period</button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
