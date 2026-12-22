import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { BrandIcon } from "@/components/BrandIcon";
import type { SpaPayload } from "@/types/spa";

export function StudentAttendancePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const summary = c.summary || { present: 0, absent: 0, late: 0, total: 0, pct: null };
  const classStats: any[] = c.class_stats || [];
  const records: any[] = c.records || [];
  const labels: Record<string, string> = { present: "Present", absent: "Absent", late: "Late", cancelled: "Cancelled" };

  return (
    <StudentLayout title="My Attendance" page="attendance" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="stat-row">
        <div className="stat-card sc2"><BrandIcon name="present" size={42} className="stat-ico" /><div className="stat-val">{summary.present}</div><div className="stat-lbl">Present</div></div>
        <div className="stat-card sc3"><BrandIcon name="absent" size={42} className="stat-ico" /><div className="stat-val">{summary.absent}</div><div className="stat-lbl">Absent</div></div>
        <div className="stat-card sc4"><BrandIcon name="late" size={42} className="stat-ico" /><div className="stat-val">{summary.late}</div><div className="stat-lbl">Late</div></div>
        <div className="stat-card sc1"><BrandIcon name="attendance-rate" size={42} className="stat-ico" /><div className="stat-val">{summary.pct !== null && summary.pct !== undefined ? `${summary.pct}%` : "—"}</div><div className="stat-lbl">Attendance Rate ({summary.total} classes)</div></div>
      </div>

      <div className="g2" style={{ gridTemplateColumns: "1fr 2fr", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="by-class" size={17} /></span>By Class</div>
          </div>
          {classStats.length > 0 ? classStats.map((cs, i) => (
            <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>
                <span>{cs.name}</span><span>{cs.pct !== null && cs.pct !== undefined ? `${cs.pct}%` : "—"}</span>
              </div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 2 }}>{cs.present} present · {cs.absent} absent · {cs.late} late</div>
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No classes recorded yet.</p>}
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="attendance-history" size={17} /></span>Attendance History</div>
          </div>
          {records.length > 0 ? records.map((r, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
              <span style={{ fontSize: ".78rem", color: "var(--gray3)", width: 92 }}>{r.att_date}</span>
              <span style={{ fontSize: ".84rem", color: "var(--white)", flex: 1, minWidth: 110 }}>
                {r.class_name || "General"}
                <span style={{ fontSize: ".72rem", color: "var(--gray3)" }}>
                  {r.start_time ? ` · ${r.start_time}–${r.end_time}` : ""}{r.teacher_name ? ` · ${r.teacher_name}` : ""}
                </span>
              </span>
              <span className={`tag ${r.status === "present" ? "tag-green" : r.status === "late" ? "tag-yellow" : r.status === "cancelled" ? "tag-gray" : "tag-coral"}`}>
                {["present", "absent", "late"].includes(r.status) && <span className="ic-plain content-inline-icon"><Icon name={r.status} size={14} /></span>}
                {labels[r.status] || r.status}
              </span>
              {r.locked && <span title="Confirmed and locked" style={{ fontSize: ".74rem", color: "var(--gray3)" }}><span className="ei"><Icon name="lock" /></span></span>}
              {r.notes && <span style={{ fontSize: ".74rem", color: "var(--gray3)", width: "100%" }}><span className="ei"><Icon name="notebook" /></span> {r.notes}</span>}
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>Your teachers haven&apos;t marked any attendance for you yet.</p>}
        </div>
      </div>
    </StudentLayout>
  );
}
