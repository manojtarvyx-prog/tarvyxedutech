import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { AccountFields, useAccountFormKey } from "@/components/AccountFields";
import { CredentialsCard } from "@/components/CredentialsCard";
import { StudentPicker } from "@/components/StudentPicker";
import { BioRow, ParentBioFields, formatAddress } from "@/components/BioDataFields";
import type { SpaPayload } from "@/types/spa";

function fmtINR0(n: any): string {
  return Math.round(Number(n || 0)).toLocaleString("en-IN");
}

export function AdminParentsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const formKey = useAccountFormKey(c.cred);
  const parents: any[] = c.parents || [];
  const allStudents: any[] = c.all_students || [];

  return (
    <AdminLayout title="Parents" page="parents" context={c} assetV={payload.globals.asset_v}>
      <CredentialsCard tempPassword={c.temp_password} cred={c.cred} emailSent={c.email_sent} emailError={c.email_error} />
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}

      <div className="g2" style={{ gridTemplateColumns: "1fr 440px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="parents" size={18} /> All Parents ({parents.length})</div></div>
          {parents.length > 0 ? parents.map((p) => (
            <details key={p.id} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
              <summary style={{ cursor: "pointer" }}>
                <a href={`/admin/parents/${p.id}`} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600, color: "var(--white)", textDecoration: "none" }}>{p.full_name}</a>
                {p.member_id && <span className="uid-tag mono"> {p.member_id}</span>}
                <span style={{ fontSize: ".76rem", color: "var(--gray3)" }}> · {p.email}{p.phone ? ` · ${p.phone}` : ""}</span>
                <span className="tag tag-purple" style={{ marginLeft: 6 }}>{(p.children_names || []).length} child{(p.children_names || []).length === 1 ? "" : "ren"}</span>
                <span className={`tag ${p.status === "active" ? "tag-green" : "tag-coral"}`} style={{ marginLeft: 4 }}>{p.status}</span>
                <div style={{ fontSize: ".76rem", color: "var(--gray2)", marginTop: 3 }}>
                  {(p.children_names || []).length ? p.children_names.join(", ") : "No children linked"}
                </div>
              </summary>
              <div style={{ marginTop: 12 }}>
                <a href={`/admin/parents/${p.id}`} className="btn btn-purple btn-xs" style={{ textDecoration: "none", marginBottom: 10, display: "inline-block" }}>Open profile (link / unlink children)</a>
                <form method="post" action={`/admin/parents/${p.id}/assign`} style={{ marginBottom: 10 }}>
                  <div className="field"><label>Children (assigned students)</label><StudentPicker students={allStudents} selected={p.student_ids || []} /></div>
                  <button className="btn btn-purple btn-sm" type="submit">Save Assignment</button>
                </form>
                <div style={{ display: "flex", gap: 8 }}>
                  <form method="post" action={`/admin/parents/${p.id}/status`} style={{ margin: 0 }}>
                    <input type="hidden" name="status" value={p.status === "active" ? "disabled" : "active"} />
                    <button className="btn btn-ghost btn-xs" type="submit">{p.status === "active" ? "Disable" : "Enable"}</button>
                  </form>
                  <form method="post" action={`/admin/parents/${p.id}/delete`} style={{ margin: 0 }} data-confirm={`Delete ${p.full_name}?`}>
                    <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}>Delete</button>
                  </form>
                </div>
                <form method="post" action={`/admin/parents/${p.id}/password`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10 }} data-confirm={`Change the password for ${p.full_name}?`}>
                  <label style={{ fontSize: ".76rem", color: "var(--gray3)" }}>Password</label>
                  <input className="inp" style={{ width: 220 }} type="text" name="new_password" placeholder="Leave blank to auto-generate" />
                  <button className="btn btn-purple btn-xs" type="submit">Set &amp; Email</button>
                </form>
              </div>
            </details>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No parents yet.</p>}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="create-student" size={18} /> Add Parent (Full Bio Data)</div></div>
          <form key={formKey} method="post" action="/admin/parents">
            <ParentBioFields />
            <div className="field"><label>Children (link one or more, optional)</label><StudentPicker students={allStudents} /></div>
            <AccountFields prefix="PAR" emailReady={payload.globals.email_ready} />
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit"><Icon name="plus" size={16} /> Create Parent</button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}

export function AdminParentDetailPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const parent = c.parent || {};
  const children: any[] = c.children || [];
  const available: any[] = c.available || [];
  const bills = c.bills || { pending: 0 };
  const avatarIds: string[] = c.avatar_ids || payload.globals.avatar_ids;

  return (
    <AdminLayout title={parent.full_name || "Parent"} page="parents" context={c} assetV={payload.globals.asset_v}>
      <a href="/admin/parents" style={{ display: "inline-block", marginBottom: 14, color: "var(--purple)", fontSize: ".86rem", textDecoration: "none" }}>← Back to All Parents</a>
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.success && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>{c.success}</div>}

      <div className="stat-row">
        <div className="stat-card sc1"><div className="stat-val" style={{ fontSize: "1.1rem" }}>{parent.full_name}</div><div className="stat-lbl">Parent</div></div>
        <div className="stat-card sc2"><div className="stat-val">{children.length}</div><div className="stat-lbl">Linked child(ren)</div></div>
        <div className="stat-card sc3"><div className="stat-val">₹{fmtINR0(bills.pending)}</div><div className="stat-lbl">Parent Bills due</div></div>
        <div className="stat-card sc4"><div className="stat-val" style={{ fontSize: "1.1rem" }}>{parent.status}</div><div className="stat-lbl">Account</div></div>
      </div>

      <div className="g2" style={{ alignItems: "start" }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="parents" size={18} /> Parent Details &amp; Bio Data</div></div>
          <div style={{ display: "grid", gridTemplateColumns: "145px 1fr", gap: "6px 10px", fontSize: ".86rem", marginBottom: 12 }}>
            <BioRow label="Name" value={parent.full_name} />
            <BioRow label="Email" value={parent.email} />
            <BioRow label="Contact number" value={[parent.phone, parent.alternate_phone].filter(Boolean).join(" · ")} />
            <BioRow label="Relationship" value={parent.relationship} />
            <BioRow label="Date of birth" value={parent.dob} />
            <BioRow label="Gender" value={parent.gender} />
            <BioRow label="Blood group" value={parent.blood_group} />
            <BioRow label="Nationality" value={parent.nationality} />
            <BioRow label="Occupation" value={parent.occupation} />
            <BioRow label="Organization" value={parent.organization} />
            <BioRow label="Address" value={formatAddress(parent)} />
            <BioRow label="Emergency contact" value={[parent.emergency_contact_name, parent.emergency_contact_phone].filter(Boolean).join(" · ")} />
            <BioRow label="Bio / Remarks" value={parent.bio_notes} />
            <span style={{ color: "var(--gray3)" }}>Children</span><span>{children.map((ch) => ch.full_name).join(", ") || "None linked yet"}</span>
          </div>
          <details>
            <summary style={{ cursor: "pointer", color: "var(--purple)", fontSize: ".84rem", fontWeight: 600 }}>Edit bio data &amp; details</summary>
            <form method="post" action={`/admin/parents/${parent.id}/edit`} style={{ marginTop: 10 }}>
              <ParentBioFields defaults={parent} />
              <button className="btn btn-purple btn-sm" type="submit">Save Bio Data</button>
            </form>
          </details>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="parents-alt" size={18} /> Link Another Child</div></div>
          {available.length > 0 ? (
            <form method="post" action={`/admin/parents/${parent.id}/link`}>
              <div className="field"><StudentPicker students={available} required empty="Every student is already linked to this parent." /></div>
              <button className="btn btn-purple btn-sm" type="submit">Link Selected</button>
            </form>
          ) : <p style={{ color: "var(--gray3)", fontSize: ".84rem" }}>Every student is already linked to this parent.</p>}
        </div>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="students-group" size={18} /> Linked Children ({children.length})</div></div>
        {children.length > 0 ? children.map((ch) => (
          <div key={ch.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
            <Avatar code={ch.avatar_emoji} size={36} avatarIds={avatarIds} />
            <div style={{ flex: 1, minWidth: 200 }}>
              <a href={`/admin/students/${ch.id}`} style={{ fontWeight: 600, color: "var(--white)", textDecoration: "none" }}>{ch.full_name}</a>
              {ch.member_id && <span className="sp-id"> {ch.member_id}</span>}
              <span style={{ fontSize: ".76rem", color: "var(--gray3)" }}> · {ch.email} · {ch.grade || "—"}</span>
            </div>
            <span className={`tag ${ch.status === "active" ? "tag-green" : "tag-coral"}`}>{ch.status}</span>
            <form method="post" action={`/admin/parents/${parent.id}/unlink/${ch.id}`} style={{ margin: 0 }} data-confirm={`Unlink ${ch.full_name} from ${parent.full_name}?`}>
              <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}>Unlink</button>
            </form>
          </div>
        )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No children linked yet — link one above.</p>}
      </div>
    </AdminLayout>
  );
}
