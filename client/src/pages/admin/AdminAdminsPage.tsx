import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { AccountFields, useAccountFormKey } from "@/components/AccountFields";
import { CredentialsCard } from "@/components/CredentialsCard";
import { AdminBioFields, BioRow, formatAddress } from "@/components/BioDataFields";
import type { SpaPayload } from "@/types/spa";

function PermMatrix({ areas, presets, current = {} }: { areas: any[]; presets: Record<string, [string, Record<string, string>]>; current?: Record<string, string> }) {
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const a of areas) init[a[0]] = current[a[0]] || "none";
    return init;
  });

  const applyPreset = (levels: Record<string, string>) => {
    const next: Record<string, string> = {};
    for (const a of areas) {
      const k = a[0];
      const allowed: string[] = a[4] || ["none", "view", "manage"];
      const want = levels[k] || "none";
      next[k] = allowed.includes(want) ? want : "none";
    }
    setVals(next);
  };

  return (
    <div className="pm">
      <div className="pm-presets">
        <span className="pm-presets-lbl">Quick start:</span>
        {Object.entries(presets).map(([key, [label, levels]]) => (
          <button key={key} type="button" className="pm-chip" onClick={() => applyPreset(levels || {})}>{label}</button>
        ))}
        <button type="button" className="pm-chip pm-clear" onClick={() => applyPreset({})}>Clear all</button>
      </div>
      <div className="pm-head"><span>Area</span><span className="pm-cols"><span>No access</span><span>View only</span><span>Full access</span></span></div>
      {areas.map((a) => {
        const [key, label, desc, , allowed] = a;
        const cur = vals[key] || "none";
        return (
          <div key={key} className="pm-row">
            <div className="pm-area"><b>{label}</b><small>{desc}</small></div>
            <div className="pm-seg" role="radiogroup" aria-label={label}>
              {([["none", "No access"], ["view", "View only"], ["manage", "Full access"]] as const).map(([lv, lbl]) =>
                (allowed || []).includes(lv) ? (
                  <label key={lv} className={`pm-opt pm-${lv}`}>
                    <input type="radio" name={`perm_${key}`} value={lv} checked={cur === lv} onChange={() => setVals((prev) => ({ ...prev, [key]: lv }))} />
                    <span>{lbl}</span>
                  </label>
                ) : (
                  <span key={lv} className="pm-opt pm-na" title={`${label} is a read-only area`}>—</span>
                )
              )}
            </div>
          </div>
        );
      })}
      <p className="pm-foot"><Icon name="admin-management" size={15} /> Admin Management and System &amp; Backups always stay with the Master Admins.</p>
    </div>
  );
}

export function AdminAdminsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const formKey = useAccountFormKey(c.cred);
  const admins: any[] = c.admins || [];
  const areas: any[] = c.areas || [];
  const presets: Record<string, [string, Record<string, string>]> = c.presets || {};
  const savedId = new URLSearchParams(payload.query || "").get("saved");

  return (
    <AdminLayout title="Admin Management" page="admins" context={c} assetV={payload.globals.asset_v}>
      <div className="am">
        <div className="am-head">
          <h1>Admin Management</h1>
          <p><b>Manoj Kumar</b> and <b>Sahera Tazeen</b> are Master Admins with full access to everything. Sub-admins only see and change the areas you allow.</p>
        </div>
        {c.error && <div className="am-alert err">{c.error}</div>}
        {c.success && <div className="am-alert ok">{c.success}</div>}
        <CredentialsCard tempPassword={c.temp_password} cred={c.cred} emailSent={c.email_sent} emailError={c.email_error} />

        <section className="am-card">
          <div className="am-card-head">
            <h2><Icon name="admin-management" size={20} /> Add sub-admin</h2>
            <span className="am-muted">Step 1: who they are · Step 2: what they can do</span>
          </div>
          <form key={formKey} method="post" action="/admin/admins" className="am-create">
            <div className="am-details">
              <div className="am-step">1 · Bio Data &amp; Details</div>
              <AdminBioFields defaults={{ full_name: c.form_name || "", email: c.form_email || "", designation: c.form_designation || "" }} />
              <AccountFields prefix="ADM" emailReady={payload.globals.email_ready} />
              <label className="am-switch">
                <input type="checkbox" name="access_now" value="1" defaultChecked={c.form_access !== false} />
                <span className="am-switch-ui" />
                <span><b>Allow sign-in now</b><small>Untick to create the account switched off and turn it on later.</small></span>
              </label>
            </div>
            <div className="am-perms">
              <div className="am-step">2 · Permissions</div>
              <PermMatrix areas={areas} presets={presets} current={c.form_perm || {}} />
              <button type="submit" className="am-btn am-btn-primary am-create-btn">Create sub-admin</button>
            </div>
          </form>
        </section>

        <section className="am-card">
          <div className="am-card-head"><h2>Administrators <span className="am-count">{admins.length}</span></h2></div>
          <div className="am-list">
            {admins.length > 0 ? admins.map((ad) => (
              <article key={ad.id} className={`am-item${ad.is_master ? " is-master" : ""}`} id={`admin-${ad.id}`}>
                <div className="am-item-top">
                  <div className="am-avatar">{String(ad.full_name || "A").slice(0, 1).toUpperCase()}</div>
                  <div className="am-who">
                    <div className="am-name">
                      {ad.full_name}
                      {ad.is_master ? <span className="am-badge master">Master Admin</span> : ad.admin_access ? <span className="am-badge on">Access on</span> : <span className="am-badge off">Access off</span>}
                    </div>
                    <div className="am-sub">{ad.member_id ? <><span className="mono">{ad.member_id}</span> · </> : null}{ad.email} · {ad.designation || "Administrator"}</div>
                  </div>
                </div>
                <div className="am-perm-sum">
                  {ad.is_master ? (
                    <span className="am-tag full">Everything, including Admin Management</span>
                  ) : (ad.perm_full || []).length === 0 && (ad.perm_view || []).length === 0 ? (
                    <span className="am-tag none">No areas allowed yet</span>
                  ) : (
                    <>
                      {(ad.perm_full || []).map((l: string) => <span key={l} className="am-tag full" title="Full access">{l}</span>)}
                      {(ad.perm_view || []).map((l: string) => <span key={l} className="am-tag view" title="View only">{l} · view</span>)}
                    </>
                  )}
                </div>
                {ad.is_master ? (
                  <p className="am-protected"><Icon name="lock" size={15} /> Protected: Master Admin accounts can&apos;t be changed here.</p>
                ) : (
                  <>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px dashed var(--border)" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "145px 1fr", gap: "4px 10px", fontSize: ".8rem" }}>
                      <BioRow label="Phone" value={[ad.phone, ad.alternate_phone].filter(Boolean).join(" · ")} />
                      <BioRow label="Date of birth" value={ad.dob} />
                      <BioRow label="Gender" value={ad.gender} />
                      <BioRow label="Blood group" value={ad.blood_group} />
                      <BioRow label="Nationality" value={ad.nationality} />
                      <BioRow label="Department" value={ad.department} />
                      <BioRow label="Qualification" value={ad.qualification} />
                      <BioRow label="Employee code" value={ad.employee_code} />
                      <BioRow label="Address" value={formatAddress(ad)} />
                      <BioRow label="Emergency contact" value={[ad.emergency_contact_name, ad.emergency_contact_phone].filter(Boolean).join(" · ")} />
                      <BioRow label="Bio / Remarks" value={ad.bio_notes} />
                    </div>
                  </div>
                  <div className="am-actions">
                    <details className="am-edit">
                      <summary className="am-btn am-btn-soft"><Icon name="user" size={16} /> Edit bio data</summary>
                      <form method="post" action={`/admin/admins/${ad.id}/edit`} className="am-edit-form" style={{ marginTop: 12 }}>
                        <AdminBioFields defaults={ad} includeEmail={false} />
                        <div className="am-edit-actions"><button type="submit" className="am-btn am-btn-primary">Save bio data</button></div>
                      </form>
                    </details>
                    <details className="am-edit" open={savedId === String(ad.id)}>
                      <summary className="am-btn am-btn-soft"><Icon name="admin-management" size={16} /> Edit permissions</summary>
                      <form method="post" action={`/admin/admins/${ad.id}/permissions`} className="am-edit-form">
                        <PermMatrix areas={areas} presets={presets} current={ad.perm || {}} />
                        <div className="am-edit-actions"><button type="submit" className="am-btn am-btn-primary">Save permissions</button></div>
                      </form>
                    </details>
                    <form method="post" action={`/admin/admins/${ad.id}/access`} data-confirm={ad.admin_access ? `Switch off Admin Console access for ${ad.full_name}?` : undefined}>
                      {ad.admin_access ? (
                        <><input type="hidden" name="action" value="revoke" /><button className="am-btn am-btn-ghost" type="submit">Switch access off</button></>
                      ) : (
                        <><input type="hidden" name="action" value="grant" /><button className="am-btn am-btn-on" type="submit">Switch access on</button></>
                      )}
                    </form>
                    <form method="post" action={`/admin/admins/${ad.id}/password`} className="am-pw" data-confirm={`Change the password for ${ad.full_name}?`}>
                      <input type="text" name="new_password" placeholder="New password (blank = auto)" autoComplete="off" />
                      <button type="submit" className="am-btn am-btn-ghost">Set password</button>
                    </form>
                    <form method="post" action={`/admin/admins/${ad.id}/delete`} data-confirm={`Permanently delete ${ad.full_name}?`}>
                      <button type="submit" className="am-btn am-btn-danger">Delete</button>
                    </form>
                  </div>
                  </>
                )}
              </article>
            )) : <p className="am-muted">No administrator accounts found.</p>}
          </div>
        </section>
      </div>
      <style>{`
.am{padding:6px 0 40px;display:flex;flex-direction:column;gap:22px;}
.am-head h1{margin:0;font-size:1.5rem;font-weight:800;color:var(--white);}
.am-head p{margin:8px 0 0;color:var(--gray2);font-size:14.5px;max-width:760px;line-height:1.55;}
.am-alert{padding:13px 16px;border-radius:12px;font-weight:600;font-size:14px;}
.am-alert.err{background:rgba(239,68,68,.12);color:#F87171;border:1px solid rgba(239,68,68,.3);}
.am-alert.ok{background:rgba(34,197,94,.12);color:#22C55E;border:1px solid rgba(34,197,94,.3);}
.am-card{background:var(--card);border:1px solid var(--border);border-radius:20px;padding:22px;box-shadow:var(--sh1);}
.am-card-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:16px;}
.am-card-head h2{margin:0;font-size:1.08rem;font-weight:800;color:var(--white);display:flex;align-items:center;gap:8px;}
.am-muted{color:var(--gray2);font-size:13px;}
.am-count{font-size:12px;font-weight:700;padding:2px 9px;border-radius:999px;background:var(--bg4);color:var(--gray1);}
.am-create{display:grid;grid-template-columns:minmax(320px,430px) 1fr;gap:26px;align-items:start;}
.am-step{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--purple);margin-bottom:12px;}
.am-field{margin-bottom:14px;}
.am-field label{display:block;margin-bottom:6px;font-weight:700;font-size:13.5px;color:var(--white);}
.am-field input,.am-pw input{width:100%;box-sizing:border-box;padding:11px 13px;border:1px solid var(--border2);border-radius:11px;font-size:14px;background:var(--bg3);color:var(--white);font-family:inherit;outline:none;}
.am-switch{display:flex;gap:12px;align-items:flex-start;cursor:pointer;margin-top:14px;padding:12px;border:1px solid var(--border);border-radius:12px;}
.am-switch input{position:absolute;opacity:0;width:0;height:0;}
.am-switch-ui{flex:none;width:38px;height:22px;border-radius:999px;background:var(--bg4);position:relative;transition:.2s;margin-top:1px;}
.am-switch-ui::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.2s;}
.am-switch input:checked+.am-switch-ui{background:#22C55E;}
.am-switch input:checked+.am-switch-ui::after{left:19px;}
.am-switch b{display:block;font-size:13.5px;color:var(--white);} .am-switch small{display:block;font-size:12px;color:var(--gray2);margin-top:2px;}
.pm{border:1px solid var(--border);border-radius:14px;overflow:hidden;}
.pm-presets{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:12px;border-bottom:1px solid var(--border);background:rgba(139,92,246,.05);}
.pm-presets-lbl{font-size:12px;font-weight:700;color:var(--gray2);}
.pm-chip{border:1px solid var(--border2);background:var(--bg3);color:var(--gray1);border-radius:999px;padding:5px 11px;font-size:12px;font-weight:700;cursor:pointer;}
.pm-head{display:flex;justify-content:space-between;gap:10px;padding:9px 12px;font-size:11px;font-weight:800;text-transform:uppercase;color:var(--gray2);border-bottom:1px solid var(--border);}
.pm-cols{display:grid;grid-template-columns:repeat(3,92px);gap:4px;text-align:center;}
.pm-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-bottom:1px solid var(--border);}
.pm-area b{display:block;font-size:13.5px;color:var(--white);} .pm-area small{display:block;font-size:12px;color:var(--gray2);}
.pm-seg{display:grid;grid-template-columns:repeat(3,92px);gap:4px;flex:none;}
.pm-opt{position:relative;margin:0;cursor:pointer;}
.pm-opt input{position:absolute;opacity:0;width:0;height:0;}
.pm-opt span{display:block;text-align:center;padding:7px 4px;border-radius:9px;border:1px solid var(--border2);font-size:12px;font-weight:700;color:var(--gray2);}
.pm-none input:checked+span{background:var(--bg4);color:var(--white);}
.pm-view input:checked+span{background:rgba(59,130,246,.16);color:#60A5FA;border-color:#3B82F6;}
.pm-manage input:checked+span{background:rgba(34,197,94,.16);color:#22C55E;border-color:#22C55E;}
.pm-na{display:block;text-align:center;color:var(--gray3);padding:7px 0;}
.pm-foot{display:flex;gap:7px;align-items:center;margin:0;padding:10px 12px;font-size:12px;color:var(--gray2);border-top:1px solid var(--border);}
.am-create-btn{width:100%;margin-top:14px;padding:13px;font-size:15px;}
.am-btn{border:1px solid transparent;border-radius:10px;padding:9px 14px;font-size:13px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;}
.am-btn-primary{background:linear-gradient(135deg,#7C3AED,#A855F7);color:#fff;}
.am-btn-soft{background:rgba(139,92,246,.12);color:var(--purple);border-color:rgba(139,92,246,.3);}
.am-btn-ghost{background:transparent;color:var(--gray1);border-color:var(--border2);}
.am-btn-on{background:rgba(34,197,94,.14);color:#22C55E;border-color:rgba(34,197,94,.4);}
.am-btn-danger{background:rgba(239,68,68,.1);color:#EF4444;border-color:rgba(239,68,68,.35);}
.am-list{display:flex;flex-direction:column;gap:12px;}
.am-item{border:1px solid var(--border);border-radius:16px;padding:16px;background:var(--bg3);}
.am-item.is-master{border-color:rgba(139,92,246,.4);}
.am-item-top{display:flex;gap:12px;align-items:center;}
.am-avatar{flex:none;width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;background:linear-gradient(135deg,#7C3AED,#EC4899);}
.am-name{font-weight:800;color:var(--white);display:flex;flex-wrap:wrap;align-items:center;gap:8px;}
.am-sub{font-size:12.5px;color:var(--gray2);margin-top:3px;}
.am-badge{font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;}
.am-badge.master{background:rgba(139,92,246,.18);color:var(--purple);}
.am-badge.on{background:rgba(34,197,94,.15);color:#22C55E;} .am-badge.off{background:var(--bg4);color:var(--gray2);}
.am-perm-sum{display:flex;flex-wrap:wrap;gap:6px;margin:12px 0 0;}
.am-tag{font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:8px;}
.am-tag.full{background:rgba(34,197,94,.13);color:#22C55E;} .am-tag.view{background:rgba(59,130,246,.13);color:#60A5FA;} .am-tag.none{background:var(--bg4);color:var(--gray2);}
.am-protected{display:flex;gap:6px;align-items:center;margin:12px 0 0;font-size:12.5px;color:var(--gray2);}
.am-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;margin-top:14px;padding-top:14px;border-top:1px dashed var(--border);}
.am-pw{display:flex;gap:6px;} .am-pw input{width:210px;padding:8px 10px;font-size:12.5px;}
.am-edit{flex-basis:100%;order:5;} .am-edit[open]{order:0;}
.am-edit-actions{display:flex;justify-content:flex-end;margin-top:10px;}
@media (max-width:1100px){.am-create{grid-template-columns:1fr;}}
@media (max-width:640px){.pm-head .pm-cols{display:none;}.pm-row{flex-direction:column;align-items:stretch;}.pm-seg{grid-template-columns:repeat(3,1fr);}}
      `}</style>
    </AdminLayout>
  );
}
