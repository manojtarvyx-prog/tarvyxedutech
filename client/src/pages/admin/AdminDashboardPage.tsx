import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function fmtINR0(n: any): string {
  return Math.round(Number(n || 0)).toLocaleString("en-IN");
}

const ACCESS_LINKS: Record<string, string> = {
  students: "/admin/students",
  teachers: "/admin/teachers",
  payroll: "/admin/teachers",
  parents: "/admin/parents",
  classes: "/admin/classes",
  timetable: "/admin/timetable",
  attendance: "/admin/teacher-attendance",
  bills: "/admin/bills",
  notifications: "/admin/notifications",
  tickets: "/admin/tickets",
  analytics: "/admin/analytics",
  activity: "/admin/activity",
};

export function AdminDashboardPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const perms = c.perms || {};
  const counts = c.counts || {};
  const recent: any[] = c.recent || [];
  const permAreas: any[] = c.perm_areas || [];
  const isMaster = Boolean(c.is_master_admin);
  const admin = c.admin || {};

  return (
    <AdminLayout title="Admin Dashboard" page="dashboard" context={c} assetV={payload.globals.asset_v}>
      <div className="stat-row">
        {perms.students !== "none" && <a href="/admin/students" className="stat-card sc1 adm-link-card"><span className="stat-ico"><Icon name="student" size={28} /></span><div className="stat-val">{counts.students ?? 0}</div><div className="stat-lbl">Total Students</div><div className="stat-go">View all students →</div></a>}
        {perms.teachers !== "none" && <a href="/admin/teachers" className="stat-card sc2 adm-link-card"><span className="stat-ico"><Icon name="teacher" size={28} /></span><div className="stat-val">{counts.teachers ?? 0}</div><div className="stat-lbl">Teachers</div><div className="stat-go">View all teachers →</div></a>}
        {perms.classes !== "none" && <a href="/admin/classes" className="stat-card sc4 adm-link-card"><span className="stat-ico"><Icon name="classes" size={28} /></span><div className="stat-val">{counts.classes ?? 0}</div><div className="stat-lbl">Classes</div><div className="stat-go">View all classes →</div></a>}
        {perms.parents !== "none" && <a href="/admin/parents" className="stat-card sc3 adm-link-card"><span className="stat-ico"><Icon name="parents" size={28} /></span><div className="stat-val">{counts.parents ?? 0}</div><div className="stat-lbl">Parents</div><div className="stat-go">View all parents →</div></a>}
      </div>

      <div className="stat-row">
        {perms.bills !== "none" && <a href="/admin/bills" className="stat-card sc2 adm-link-card"><span className="stat-ico"><Icon name="bill-wallet" size={28} /></span><div className="stat-val">₹{fmtINR0(counts.revenue)}</div><div className="stat-lbl">Collected (Parent Bills)</div><div className="stat-go">Parent Bills →</div></a>}
        {perms.bills !== "none" && <a href="/admin/bills?status=unpaid" className="stat-card sc3 adm-link-card"><span className="stat-ico"><Icon name="pending-bill" size={28} /></span><div className="stat-val">₹{fmtINR0(counts.pending)}</div><div className="stat-lbl">Pending Parent Bills</div><div className="stat-go">View unpaid →</div></a>}
        {perms.analytics !== "none" && <a href="/admin/analytics" className="stat-card sc1 adm-link-card"><span className="stat-ico"><Icon name="analytics" size={28} /></span><div className="stat-lbl">Analytics</div><div className="stat-go">Hours · Revenue · Attendance →</div></a>}
        {perms.students !== "none" && <a href="/admin/students?status=disabled" className="stat-card sc4 adm-link-card"><span className="stat-ico"><Icon name="disabled-account" size={28} /></span><div className="stat-val">{counts.disabled ?? 0}</div><div className="stat-lbl">Disabled Accounts</div><div className="stat-go">View disabled students →</div></a>}
      </div>

      {!isMaster && (
        <div className="card my-access">
          <div className="card-head">
            <div className="card-head-left"><Icon name="admin-management" size={18} /> Your access</div>
            <span className="tag tag-purple">{admin.designation || "Sub-admin"}</span>
          </div>
          <p className="my-access-note">These are the areas the Master Admins have opened for you. Green = full access, blue = view only.</p>
          <div className="my-access-grid">
            {permAreas.filter((pa) => perms[pa[0]] && perms[pa[0]] !== "none").map((pa) => {
              const key = pa[0];
              const label = pa[1];
              const lv = perms[key];
              return (
                <a key={key} className={`my-access-item lv-${lv}`} href={ACCESS_LINKS[key] || "/admin"}>
                  <b>{label}</b>
                  <span>{lv === "manage" ? "Full access" : "View only"}</span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {perms.activity !== "none" && (
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><Icon name="activity-history" size={18} /> Recent Activity</div>
            <a href="/admin/activity" className="tag tag-purple" style={{ textDecoration: "none" }}>View All</a>
          </div>
          {recent.length > 0 ? recent.map((a, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <span className="tag tag-purple">{a.actor_role}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: ".84rem", fontWeight: 600, color: "var(--white)" }}>{a.actor_name} · {String(a.action || "").replace(/_/g, " ")}</div>
                {a.detail && <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{a.detail}</div>}
              </div>
              <span style={{ fontSize: ".68rem", color: "var(--gray3)" }}>{String(a.created_at || "").slice(0, 16)}</span>
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No activity yet.</p>}
        </div>
      )}
      <style>{`
a.adm-link-card{display:block;text-decoration:none;color:inherit;cursor:pointer;transition:transform .15s,border-color .15s;}
a.adm-link-card:hover{transform:translateY(-2px);border-color:var(--purple);}
.stat-go{font-size:.7rem;color:var(--purple);margin-top:6px;font-weight:600;}
.my-access{margin-bottom:18px;} .my-access-note{margin:0 0 12px;color:var(--gray2);font-size:.84rem;}
.my-access-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;}
.my-access-item{display:block;text-decoration:none;padding:12px 14px;border-radius:12px;border:1px solid var(--border);background:var(--bg3);}
.my-access-item b{display:block;color:var(--white);font-size:.88rem;}
.my-access-item span{display:block;font-size:.74rem;font-weight:700;margin-top:3px;}
.my-access-item.lv-manage span{color:#22C55E;} .my-access-item.lv-view span{color:#60A5FA;}
      `}</style>
    </AdminLayout>
  );
}
