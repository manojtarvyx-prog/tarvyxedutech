import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function fmtINR0(n: any): string {
  return Math.round(Number(n || 0)).toLocaleString("en-IN");
}

export function AdminAnalyticsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const revenue = c.revenue || { paid: 0, pending: 0 };
  const overallAtt = c.overall_att || { pct: null, total: 0 };
  const hwDone = Number(c.hw_done || 0);
  const hwTotal = Number(c.hw_total || 0);
  const teachers: any[] = c.teachers || [];
  const revMonths: any[] = c.revenue_months || [];
  const maxRev = Number(c.max_rev || 1) || 1;
  const classAtt: any[] = c.class_att || [];

  return (
    <AdminLayout title="Analytics" page="analytics" context={c} assetV={payload.globals.asset_v}>
      <div className="stat-row">
        <div className="stat-card sc1"><span className="stat-ico"><Icon name="teacher-timetable" size={28} /></span><div className="stat-val">{c.total_hours ?? 0}h</div><div className="stat-lbl">Teaching Hours (all mentors)</div></div>
        <div className="stat-card sc2"><span className="stat-ico"><Icon name="bill-wallet" size={28} /></span><div className="stat-val">₹{fmtINR0(revenue.paid)}</div><div className="stat-lbl">Revenue collected · ₹{fmtINR0(revenue.pending)} pending</div></div>
        <div className="stat-card sc4"><span className="stat-ico"><Icon name="teacher-attendance" size={28} /></span><div className="stat-val">{overallAtt.pct !== null && overallAtt.pct !== undefined ? `${overallAtt.pct}%` : "—"}</div><div className="stat-lbl">Student Attendance ({overallAtt.total} records)</div></div>
        <div className="stat-card sc3"><span className="stat-ico"><Icon name="activity-history" size={28} /></span><div className="stat-val">{hwTotal ? `${Math.floor((hwDone * 100) / hwTotal)}%` : "—"}</div><div className="stat-lbl">Homework Completion ({hwDone}/{hwTotal})</div></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="teacher-timetable" size={18} /> Teaching Hours by Mentor</div></div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: ".84rem" }}>
            <thead>
              <tr style={{ color: "var(--gray3)", textAlign: "left", fontSize: ".72rem", textTransform: "uppercase" }}>
                <th style={{ padding: "8px 4px" }}>Mentor</th><th>Students</th><th>Sessions taught</th><th>Hours taught</th><th>Scheduled / week</th><th>Rating</th>
              </tr>
            </thead>
            <tbody>
              {teachers.length > 0 ? teachers.map((t, i) => (
                <tr key={t.id || i} style={{ borderTop: "1px solid var(--border)", color: "var(--white)" }}>
                  <td style={{ padding: "8px 4px" }}>{t.full_name}<div style={{ fontSize: ".7rem", color: "var(--gray3)" }}>{t.subject}</div></td>
                  <td>{t.n_students}</td>
                  <td>{t.hours?.sessions ?? 0}</td>
                  <td>{t.hours?.taught_hours ?? 0}h</td>
                  <td>{t.hours?.weekly_hours ?? 0}h ({t.hours?.weekly_slots ?? 0} slot(s))</td>
                  <td>{t.rating ? <><Icon name="analytics-growth" size={14} /> {t.rating}</> : "—"}</td>
                </tr>
              )) : <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--gray3)", padding: 14 }}>No active teachers.</td></tr>}
            </tbody>
          </table>
        </div>
        <p style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 8 }}>A session is a class/date the mentor marked attendance for; its length comes from that class&apos;s timetable slot.</p>
      </div>

      <div className="g2" style={{ alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><Icon name="bill-wallet" size={18} /> Revenue Analytics (Parent Bills paid)</div>
            <a href="/admin/bills" className="tag tag-purple" style={{ textDecoration: "none" }}>Parent Bills</a>
          </div>
          {revMonths.map((m, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".78rem", color: "var(--gray2)", marginBottom: 3 }}>
                <span>{m.label}</span><b style={{ color: "var(--white)" }}>₹{fmtINR0(m.amount)}</b>
              </div>
              <div style={{ height: 8, background: "var(--bg3)", borderRadius: 4, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${((Number(m.amount || 0) / maxRev) * 100).toFixed(1)}%`, background: "var(--purple)", borderRadius: 4 }} />
              </div>
            </div>
          ))}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="teacher-attendance" size={18} /> Student Attendance by Class</div></div>
          {classAtt.length > 0 ? classAtt.map((cl, i) => (
            <div key={i} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".84rem", color: "var(--white)", fontWeight: 600 }}>
                <span>{cl.name}</span><span>{cl.pct !== null && cl.pct !== undefined ? `${cl.pct}%` : "—"}</span>
              </div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{cl.students} student(s) · {cl.sessions} session(s) · {cl.present} present · {cl.absent} absent · {cl.late} late</div>
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No classes yet.</p>}
        </div>
      </div>
    </AdminLayout>
  );
}
