import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function getInitials(name: string): string {
  const parts = (name || "?").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

function cap(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
}

export function AdminProfilePage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const admin = (ctx.admin || {}) as any;
  const isMasterAdmin = Boolean(ctx.is_master_admin);
  const permAreas = (ctx.perm_areas || []) as any[];
  const perms = (ctx.perms || {}) as Record<string, string>;
  const recent = (ctx.recent || []) as any[];

  return (
    <AdminLayout title="My profile" page="profile" context={ctx} assetV={payload.globals?.asset_v}>
      <style>{`
.pf-wrap{max-width:920px;margin:0 auto;padding:26px 22px;display:grid;gap:18px}
.pf-hero{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
.pf-av{width:72px;height:72px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;color:#fff;background:linear-gradient(135deg,#7c3aed,#a855f7);flex:none}
.pf-hero h1{margin:0;font-size:1.4rem;font-weight:800;color:var(--white)}
.pf-hero p{margin:4px 0 0;color:var(--gray2);font-size:14px}
.pf-tags{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
.pf-tag{font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;background:rgba(139,92,246,.14);color:#a78bfa}
.pf-tag.ok{background:rgba(34,197,94,.14);color:#22c55e}
.pf-hero .pf-act{margin-left:auto;display:flex;gap:10px;flex-wrap:wrap}
.pf-grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
@media (max-width:760px){.pf-grid{grid-template-columns:1fr}.pf-hero .pf-act{margin-left:0}}
.pf-card h2{margin:0 0 14px;font-size:1rem;font-weight:800;color:var(--white);display:flex;align-items:center;gap:8px}
.pf-rows{display:grid;gap:0}
.pf-row{display:flex;justify-content:space-between;gap:14px;padding:10px 0;border-top:1px solid var(--border,rgba(255,255,255,.08));font-size:14px}
.pf-row:first-child{border-top:0}
.pf-row span:first-child{color:var(--gray2)}
.pf-row span:last-child{color:var(--white);font-weight:600;text-align:right;word-break:break-word}
.pf-lvl{font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px}
.pf-lvl.full{background:rgba(34,197,94,.14);color:#22c55e}
.pf-lvl.view{background:rgba(59,130,246,.14);color:#60a5fa}
.pf-lvl.none{background:rgba(148,163,184,.14);color:var(--gray2)}
.pf-act-list{list-style:none;margin:0;padding:0}
.pf-act-list li{padding:10px 0;border-top:1px solid var(--border,rgba(255,255,255,.08));font-size:13.5px;color:var(--white)}
.pf-act-list li:first-child{border-top:0}
.pf-act-list small{display:block;color:var(--gray2);margin-top:2px}
.pf-sec p{margin:0 0 14px;color:var(--gray2);font-size:14px;line-height:1.5}
      `}</style>
      <div className="pf-wrap">
        <section className="card pf-hero">
          <div className="pf-av">{getInitials(admin.full_name)}</div>
          <div>
            <h1>{admin.full_name}</h1>
            <p>{admin.email}</p>
            <div className="pf-tags">
              <span className="pf-tag">{isMasterAdmin ? "Master Admin" : admin.designation || "Administrator"}</span>
              <span className="pf-tag ok">{cap(admin.status || "active")}</span>
            </div>
          </div>
          <div className="pf-act">
            <a className="btn btn-purple" href="/admin/change-password"><Icon name="key-round" size={16} /> Change password</a>
          </div>
        </section>

        <div className="pf-grid">
          <section className="card pf-card">
            <h2><Icon name="user-round" size={18} /> Account details</h2>
            <div className="pf-rows">
              <div className="pf-row"><span>Full name</span><span>{admin.full_name}</span></div>
              <div className="pf-row"><span>Sign-in email</span><span>{admin.email}</span></div>
              <div className="pf-row"><span>Role</span><span>{isMasterAdmin ? "Master Admin" : admin.designation || "Administrator"}</span></div>
              <div className="pf-row"><span>Account status</span><span>{cap(admin.status || "active")}</span></div>
            </div>
          </section>

          <section className="card pf-card pf-sec">
            <h2><Icon name="shield-check" size={18} /> Sign-in &amp; security</h2>
            <p>Use a long password that you don&apos;t use anywhere else. Changing it signs you out on every other device.</p>
            <a className="btn btn-purple" href="/admin/change-password"><Icon name="key-round" size={16} /> Change password</a>
          </section>

          <section className="card pf-card">
            <h2><Icon name="shield" size={18} /> What you can access</h2>
            {isMasterAdmin ? (
              <div className="pf-rows">
                <div className="pf-row"><span>Every area</span><span><span className="pf-lvl full">Full access</span></span></div>
                <div className="pf-row"><span>Admins, system &amp; backups</span><span><span className="pf-lvl full">Full access</span></span></div>
              </div>
            ) : (
              <div className="pf-rows">
                {permAreas.map(([key, label]) => {
                  const lv = perms[key] || "none";
                  const lvc = lv === "manage" ? "full" : lv === "view" ? "view" : "none";
                  const lbl = lv === "manage" ? "Full access" : lv === "view" ? "View only" : "No access";
                  return (
                    <div key={key} className="pf-row">
                      <span>{label}</span>
                      <span><span className={`pf-lvl ${lvc}`}>{lbl}</span></span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="card pf-card">
            <h2><Icon name="clock" size={18} /> Your recent activity</h2>
            {recent.length > 0 ? (
              <ul className="pf-act-list">
                {recent.map((r, idx) => (
                  <li key={r.id ?? idx}>
                    <b>{cap(String(r.action || "").replace(/_/g, " "))}</b>
                    {r.detail ? ` · ${r.detail}` : ""}
                    <small>{r.created_at} IST</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, color: "var(--gray2)", fontSize: 14 }}>Nothing yet.</p>
            )}
          </section>
        </div>
      </div>
    </AdminLayout>
  );
}
