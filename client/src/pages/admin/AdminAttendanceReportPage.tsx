import React, { useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function AdminAttendanceReportPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const classes: any[] = c.classes || [];
  const summary = c.summary || { rate: null, marks: 0, students: 0, absent: 0, late: 0 };
  const low: any[] = c.low || [];
  const trend: any[] = c.trend || [];
  const students: any[] = c.students || [];
  const changes: any[] = c.changes || [];
  const threshold = Number(c.threshold ?? 75);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [changeFilter, setChangeFilter] = useState("");

  const filteredChanges = useMemo(
    () => (changeFilter ? changes.filter((ch) => ch.action === changeFilter) : changes),
    [changes, changeFilter]
  );

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllLow = (checked: boolean) => {
    if (!checked) {
      setSelected(new Set());
      return;
    }
    const next = new Set<number>();
    for (const p of students) {
      if (p.rate !== null && p.rate !== undefined && p.rate < threshold) next.add(p.id);
    }
    setSelected(next);
  };

  return (
    <AdminLayout title="Attendance Reports" page="attendance_report" context={c} assetV={payload.globals.asset_v}>
      <div className="ar-head">
        <div>
          <h1 className="page-title">Attendance reports</h1>
          <p className="ar-sub">Student attendance from every class, {c.date_from} to {c.date_to}. Marking and corrections are done in <a href="/admin/teacher-attendance">Class attendance</a>.</p>
        </div>
        <div className="ar-downloads no-print">
          <a className="btn btn-ghost btn-sm" href={`/admin/attendance-report/export?${c.query || ""}&kind=students`} data-no-spa><Icon name="download" size={15} /> Excel: per student</a>
          <a className="btn btn-ghost btn-sm" href={`/admin/attendance-report/export?${c.query || ""}&kind=daily`} data-no-spa><Icon name="download" size={15} /> Excel: daily summary</a>
          <a className="btn btn-ghost btn-sm" href={`/admin/attendance-report/export?${c.query || ""}&kind=marks`} data-no-spa><Icon name="download" size={15} /> Excel: every mark</a>
          <button className="btn btn-purple btn-sm" type="button" onClick={() => window.print()}><Icon name="file" size={15} /> PDF / Print</button>
        </div>
      </div>

      {c.msg && <div className="ar-flash" role="status"><Icon name="check-circle" size={16} /> {c.msg}</div>}

      <form className="card ar-filters no-print" method="get" action="/admin/attendance-report">
        <label><span>From</span><input className="inp" type="date" name="date_from" defaultValue={c.date_from} /></label>
        <label><span>To</span><input className="inp" type="date" name="date_to" defaultValue={c.date_to} /></label>
        <label><span>Class</span><select className="inp" name="class_id" defaultValue={c.f_class || ""}><option value="">All classes</option>{classes.map((cl) => <option key={cl.id} value={cl.id}>{cl.name}</option>)}</select></label>
        <label><span>Status</span><select className="inp" name="status" defaultValue={c.status || ""}><option value="">Any</option>{["present", "late", "absent"].map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <label className="ar-grow"><span>Student</span><input className="inp" type="search" name="q" defaultValue={c.q || ""} placeholder="Name or ID" /></label>
        <label><span>Alert below</span><span className="ar-suffix"><input className="inp" type="number" name="threshold" min={1} max={100} defaultValue={threshold} /><em>%</em></span></label>
        <div className="ar-quick">
          <button className="btn btn-purple btn-sm" type="submit"><Icon name="filter" size={15} /> Apply</button>
          <a className="ar-link" href="/admin/attendance-report">Last 30 days</a>
        </div>
      </form>

      <div className="ar-kpis">
        <div className="card ar-kpi"><span>Attendance rate</span><b>{summary.rate === null || summary.rate === undefined ? "—" : `${summary.rate}%`}</b><small>{summary.marks} marks</small></div>
        <div className="card ar-kpi"><span>Students</span><b>{summary.students}</b><small>with marks in this period</small></div>
        <div className="card ar-kpi"><span>Absences</span><b>{summary.absent}</b><small>{summary.late} late</small></div>
        <div className={`card ar-kpi${low.length > 0 ? " is-warn" : ""}`}><span>Below {threshold}%</span><b>{low.length}</b><small>need attention</small></div>
      </div>

      <div className="card ar-trend-card">
        <div className="card-head"><div className="card-head-left">Daily attendance</div><span className="ar-muted">% present or late, per day</span></div>
        {trend.length > 0 ? (
          <div className="ar-trend" role="img" aria-label="Daily attendance rate">
            {trend.slice(-31).map((d, i) => (
              <div key={i} className="ar-bar" title={`${d.date}: ${d.rate}% (${d.present} present, ${d.late} late, ${d.absent} absent)`}>
                <i style={{ height: `${Math.max(Number(d.rate || 0), 3)}%` }} className={d.rate < threshold ? "low" : ""} />
                <span>{String(d.date || "").slice(8, 10)}</span>
              </div>
            ))}
          </div>
        ) : <p className="ar-empty">No attendance has been marked in this period.</p>}
      </div>

      <div className="ar-grid">
        <section className="card">
          <div className="card-head"><div className="card-head-left">Student Analytics</div><span className="ar-muted">lowest attendance first</span></div>
          <form method="post" action="/admin/attendance-report/alert">
            <input type="hidden" name="back" value={c.query || ""} />
            <div className="ar-table-wrap">
              <table className="ar-table">
                <thead>
                  <tr>
                    <th className="ar-chk no-print"><input type="checkbox" aria-label="Select all below the alert level" onChange={(e) => toggleAllLow(e.target.checked)} /></th>
                    <th>Student</th><th className="hide-sm">Classes</th><th>Present</th><th>Late</th><th>Absent</th><th>Rate &amp; Standing</th><th className="hide-sm">Last absent</th>
                  </tr>
                </thead>
                <tbody>
                  {students.length > 0 ? students.map((p) => {
                    const isLow = p.rate !== null && p.rate !== undefined && p.rate < threshold;
                    const isWatch = !isLow && p.rate !== null && p.rate !== undefined && p.rate < 90;
                    const rateNum = p.rate === null || p.rate === undefined ? null : Number(p.rate);
                    return (
                      <tr key={p.id} className={isLow ? "is-low" : ""}>
                        <td className="ar-chk no-print">
                          <input type="checkbox" name="student_ids" value={p.id} checked={selected.has(p.id)} onChange={() => toggle(p.id)} aria-label={`Select ${p.name}`} />
                          <input type="hidden" name={`rate_${p.id}`} value={p.rate ?? ""} />
                        </td>
                        <td><a href={`/admin/students/${p.id}`}><strong>{p.name}</strong></a>{p.member_id && <span className="sp-id"> {p.member_id}</span>}<div className="ar-muted">{p.grade}</div></td>
                        <td className="hide-sm ar-muted">{p.classes}</td>
                        <td>{p.present}</td><td>{p.late}</td><td>{p.absent}</td>
                        <td style={{ minWidth: 130 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className={`ar-rate ${isLow ? "low" : rateNum !== null && rateNum >= 90 ? "ok" : ""}`}>{rateNum === null ? "—" : `${rateNum}%`}</span>
                            {rateNum !== null && (
                              <span className={`tag ${isLow ? "tag-coral" : isWatch ? "tag-yellow" : "tag-green"}`} style={{ fontSize: ".62rem" }}>
                                {isLow ? "At Risk" : isWatch ? "Watch" : "On Track"}
                              </span>
                            )}
                          </div>
                          {rateNum !== null && (
                            <div className="ar-mini-bar">
                              <i style={{ width: `${Math.min(100, Math.max(0, rateNum))}%` }} className={isLow ? "low" : isWatch ? "watch" : "ok"} />
                            </div>
                          )}
                        </td>
                        <td className="hide-sm ar-muted">{p.last_absent || "—"}</td>
                      </tr>
                    );
                  }) : <tr><td colSpan={8} className="ar-empty">No students match these filters.</td></tr>}
                </tbody>
              </table>
            </div>
            {students.length > 0 && (
              <div className="ar-alert-bar no-print">
                <span className="ar-muted"><b>{selected.size}</b> selected · parents get a note in their portal.</span>
                <button className="btn btn-purple btn-sm" type="submit" disabled={selected.size === 0}><Icon name="send" size={14} /> Notify parents</button>
              </div>
            )}
          </form>
        </section>

        <aside className="card">
          <div className="card-head" style={{ gap: 8, flexWrap: "wrap" }}>
            <div className="card-head-left">Activity Tracking ({filteredChanges.length})</div>
            <select
              className="inp no-print"
              value={changeFilter}
              onChange={(e) => setChangeFilter(e.target.value)}
              style={{ width: "auto", minHeight: 30, padding: "4px 8px", fontSize: ".74rem" }}
              aria-label="Filter activity action"
            >
              <option value="">All actions</option>
              <option value="marked">Marked</option>
              <option value="changed">Corrected</option>
              <option value="frozen">Locked</option>
              <option value="unlocked">Unlocked</option>
            </select>
          </div>
          <ul className="ar-changes">
            {filteredChanges.length > 0 ? filteredChanges.map((ch, i) => (
              <li key={i}>
                <span className={`ar-chg ar-chg--${ch.action}`}>{ch.action}</span>
                <div>
                  <strong>{ch.full_name || ch.class_name || "Class"}</strong>
                  {(ch.old_status || ch.new_status) && <span className="ar-muted"> · {ch.old_status ? `${ch.old_status} → ` : ""}{ch.new_status}</span>}
                  {ch.detail && <div className="ar-muted" style={{ marginTop: 2 }}>“{ch.detail}”</div>}
                  <div className="ar-muted">{ch.class_name || ""} · {ch.att_date} · by {ch.actor_name} ({ch.actor_role}) · {String(ch.changed_at || "").slice(0, 16)}</div>
                </div>
              </li>
            )) : <li className="ar-empty">No matching activity in this period.</li>}
          </ul>
        </aside>
      </div>
      <style>{`
.ar-head{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;flex-wrap:wrap;margin-bottom:16px}
.ar-head .page-title{margin:0}
.ar-sub{margin:4px 0 0;color:var(--gray3);font-size:.88rem}
.ar-sub a{color:var(--coral2);font-weight:600}
.ar-downloads{display:flex;gap:8px;flex-wrap:wrap}
.ar-flash{display:flex;align-items:center;gap:8px;padding:10px 14px;margin-bottom:14px;border:1px solid #BBE5C8;background:#EFFAF2;color:#166534;border-radius:6px;font-size:.88rem}
.ar-filters{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:16px}
.ar-filters label{display:flex;flex-direction:column;gap:3px;font-size:.72rem;color:var(--gray3);margin:0}
.ar-grow{flex:1 1 180px}
.ar-suffix{display:flex;align-items:center;gap:4px}.ar-suffix .inp{width:72px}
.ar-quick{display:flex;gap:10px;align-items:center}
.ar-link{font-size:.82rem;color:var(--coral2);font-weight:600}
.ar-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:16px}
.ar-kpi{display:flex;flex-direction:column;gap:2px}
.ar-kpi span{font-size:.76rem;color:var(--gray3)}
.ar-kpi b{font-size:1.8rem;color:var(--white)}
.ar-kpi small{font-size:.74rem;color:var(--gray3)}
.ar-kpi.is-warn{border-left:3px solid var(--coral)!important}
.ar-trend-card{margin-bottom:16px}
.ar-trend{display:flex;align-items:flex-end;gap:4px;height:150px;padding-top:8px;overflow-x:auto}
.ar-bar{flex:1 0 16px;display:flex;flex-direction:column;align-items:center;height:100%;justify-content:flex-end;gap:4px}
.ar-bar i{display:block;width:100%;max-width:26px;background:var(--purple);border-radius:3px 3px 0 0}
.ar-bar i.low{background:var(--coral)}
.ar-bar span{font-size:.62rem;color:var(--gray3)}
.ar-grid{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:16px;align-items:start}
.ar-muted{font-size:.74rem;color:var(--gray3)}
.ar-table-wrap{overflow-x:auto}
.ar-table{width:100%;border-collapse:collapse;font-size:.84rem}
.ar-table th{text-align:left;font-size:.72rem;color:var(--gray3);font-weight:600;padding:8px;border-bottom:1px solid var(--border);white-space:nowrap}
.ar-table td{padding:9px 8px;border-bottom:1px solid var(--border);vertical-align:top}
.ar-table a{color:var(--white);text-decoration:none}
.ar-table tr.is-low{background:rgba(232,89,12,.05)}
.ar-chk{width:28px}.ar-chk input{width:16px;height:16px;accent-color:var(--coral)}
.ar-rate{font-weight:700}.ar-rate.low{color:#B42318}.ar-rate.ok{color:#15803D}
.ar-mini-bar{height:5px;border-radius:999px;background:var(--bg4);overflow:hidden;margin-top:5px}
.ar-mini-bar i{display:block;height:100%;border-radius:999px}
.ar-mini-bar i.low{background:#e11d48}
.ar-mini-bar i.watch{background:#f59e0b}
.ar-mini-bar i.ok{background:#16a34a}
.ar-alert-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-top:12px}
.ar-changes{list-style:none;margin:0;padding:0}
.ar-changes li{display:flex;gap:10px;padding:10px 0;border-bottom:1px solid var(--border);font-size:.82rem}
.ar-chg{font-size:.66rem;font-weight:700;text-transform:uppercase;padding:2px 6px;border-radius:4px;background:var(--bg);color:var(--gray3);height:fit-content}
.ar-chg--changed{background:rgba(245,158,11,.15);color:#d97706}
.ar-chg--marked{background:rgba(34,197,94,.14);color:#16a34a}
.ar-chg--frozen{background:rgba(124,58,237,.14);color:#7c3aed}
.ar-chg--unlocked{background:rgba(239,68,68,.14);color:#dc2626}
.ar-empty{color:var(--gray3);text-align:center;padding:18px;font-size:.84rem}
@media (max-width:1100px){.ar-grid{grid-template-columns:minmax(0,1fr)}.ar-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.hide-sm{display:none}}
@media print {
  .sidebar, .topbar, .no-print, .sb-scrim, .sb-collapse-btn { display: none !important; }
  .main { margin-left: 0 !important; width: 100% !important; }
  .card { break-inside: avoid; box-shadow: none !important; border: 1px solid #ddd !important; }
  body { background: #fff !important; color: #111 !important; }
  .ar-kpi b, .ar-table a, .page-title { color: #111 !important; }
}
      `}</style>
    </AdminLayout>
  );
}
