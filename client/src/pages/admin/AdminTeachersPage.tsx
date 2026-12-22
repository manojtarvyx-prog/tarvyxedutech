import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { AccountFields, useAccountFormKey } from "@/components/AccountFields";
import { CredentialsCard } from "@/components/CredentialsCard";
import { BioRow, TeacherBioFields, formatAddress } from "@/components/BioDataFields";
import type { SpaPayload } from "@/types/spa";

export function AdminTeachersPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const formKey = useAccountFormKey(c.cred);
  const teachers: any[] = c.teachers || [];
  const payslipsByTeacher: Record<string, any[]> = c.payslips_by_teacher || {};
  const perms = c.perms || {};

  return (
    <AdminLayout title="Teachers" page="teachers" context={c} assetV={payload.globals.asset_v}>
      <CredentialsCard tempPassword={c.temp_password} cred={c.cred} emailSent={c.email_sent} emailError={c.email_error} />
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.success && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>{c.success}</div>}

      <div className="g2" style={{ gridTemplateColumns: "1fr 440px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="teacher" size={18} /> All Teachers ({teachers.length})</div></div>
          {teachers.length > 0 ? teachers.map((t) => (
            <details key={t.id} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
              <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <span style={{ fontWeight: 600, color: "var(--white)" }}>{t.full_name}</span>
                  {t.member_id && <span className="uid-tag mono"> {t.member_id}</span>}
                  <span style={{ fontSize: ".76rem", color: "var(--gray3)" }}> · {t.email} · {t.subject}</span>
                  <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 3 }}>
                    {(t.classes || []).map((cl: any) => cl.name).join(", ") || "No classes"} · {t.n_students ?? 0} student(s) · {t.weekly_slots ?? 0} weekly class(es) · 2FA on
                  </div>
                </div>
                <span className={`tag ${t.status === "active" ? "tag-green" : "tag-coral"}`}>{t.status}</span>
              </summary>
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 14 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <form method="post" action={`/admin/teachers/${t.id}/status`} style={{ margin: 0 }}>
                    <input type="hidden" name="status" value={t.status === "active" ? "disabled" : "active"} />
                    <button className="btn btn-ghost btn-xs" type="submit">{t.status === "active" ? "Disable" : "Enable"}</button>
                  </form>
                  <form method="post" action={`/admin/teachers/${t.id}/delete`} style={{ margin: 0 }} data-confirm={`Delete ${t.full_name}? This cannot be undone.`}>
                    <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}><Icon name="trash" size={14} /> Delete</button>
                  </form>
                </div>

                <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: ".76rem", color: "var(--gray3)", textTransform: "uppercase", marginBottom: 6 }}>Bio Data</div>
                  <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "4px 10px", fontSize: ".8rem" }}>
                    <BioRow label="Phone" value={[t.phone, t.alternate_phone].filter(Boolean).join(" · ")} />
                    <BioRow label="Date of birth" value={t.dob} />
                    <BioRow label="Gender" value={t.gender} />
                    <BioRow label="Blood group" value={t.blood_group} />
                    <BioRow label="Nationality" value={t.nationality} />
                    <BioRow label="Qualification" value={t.qualification} />
                    <BioRow label="Experience" value={t.experience_years ? `${t.experience_years} yrs` : ""} />
                    <BioRow label="Department" value={t.department} />
                    <BioRow label="Specialization" value={t.specialization} />
                    <BioRow label="Employee code" value={t.employee_code} />
                    <BioRow label="Address" value={formatAddress(t)} />
                    <BioRow label="Emergency contact" value={[t.emergency_contact_name, t.emergency_contact_phone].filter(Boolean).join(" · ")} />
                    <BioRow label="Bio / Remarks" value={t.bio_notes} />
                  </div>
                  <details style={{ marginTop: 10 }}>
                    <summary style={{ cursor: "pointer", color: "var(--purple)", fontSize: ".8rem", fontWeight: 600 }}>Edit bio data &amp; details</summary>
                    <form method="post" action={`/admin/teachers/${t.id}/edit`} style={{ marginTop: 10 }}>
                      <TeacherBioFields defaults={t} includeEmail={false} />
                      <button className="btn btn-purple btn-xs" type="submit">Save Bio Data</button>
                    </form>
                  </details>
                </div>

                <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: ".76rem", color: "var(--gray3)", textTransform: "uppercase", marginBottom: 6 }}>Login &amp; Security</div>
                  <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "4px 10px", fontSize: ".8rem", marginBottom: 8 }}>
                    <span style={{ color: "var(--gray3)" }}>User ID</span><span className="mono">{t.member_id}</span>
                    <span style={{ color: "var(--gray3)" }}>Assigned email</span><span>{t.email}</span>
                    <span style={{ color: "var(--gray3)" }}>Last sign-in</span><span>{t.last_login_at || "Never"}</span>
                  </div>
                  <form method="post" action={`/admin/teachers/${t.id}/email`} style={{ display: "flex", gap: 8, flexWrap: "wrap" }} data-confirm={`Change the login email for ${t.full_name}?`}>
                    <input className="inp" style={{ width: 260 }} type="email" name="email" defaultValue={t.email} required />
                    <button className="btn btn-ghost btn-xs" type="submit">Update Login Email</button>
                  </form>
                </div>

                <form method="post" action={`/admin/teachers/${t.id}/password`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }} data-confirm={`Change the password for ${t.full_name}?`}>
                  <label style={{ fontSize: ".76rem", color: "var(--gray3)" }}>Password</label>
                  <input className="inp" style={{ width: 220 }} type="text" name="new_password" placeholder="Leave blank to auto-generate" />
                  <button className="btn btn-purple btn-xs" type="submit">Set &amp; Email</button>
                </form>

                {perms.payroll !== "none" && (
                  <div>
                    <div style={{ fontSize: ".76rem", color: "var(--gray3)", textTransform: "uppercase", marginBottom: 6 }}>Payslips</div>
                    {(payslipsByTeacher[t.id] || payslipsByTeacher[String(t.id)] || []).map((pay: any) => (
                      <div key={pay.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", fontSize: ".82rem" }}>
                        <a href={`/${pay.file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa style={{ flex: 1, color: "var(--purple)" }}>{pay.title}</a>
                        <span style={{ color: "var(--gray3)", fontSize: ".72rem" }}>{String(pay.uploaded_on || "").slice(0, 10)}</span>
                        {perms.payroll === "manage" && (
                          <form method="post" action={`/admin/teachers/${t.id}/payslip/${pay.id}/delete`} style={{ margin: 0 }} data-vo-keep>
                            <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}><Icon name="trash" size={14} /></button>
                          </form>
                        )}
                      </div>
                    ))}
                    {perms.payroll === "manage" && (
                      <form method="post" action={`/admin/teachers/${t.id}/payslip`} encType="multipart/form-data" style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, flexWrap: "wrap" }} data-vo-keep>
                        <input className="inp" style={{ width: 180 }} type="text" name="title" placeholder="e.g. October Payslip" required />
                        <input type="file" name="file" accept="application/pdf" required />
                        <button className="btn btn-ghost btn-xs" type="submit">Upload Payslip</button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </details>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No teachers yet.</p>}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="teacher" size={18} /> Add Teacher (Full Bio Data)</div></div>
          <form key={formKey} method="post" action="/admin/teachers">
            <TeacherBioFields />
            <AccountFields prefix="TCH" emailReady={payload.globals.email_ready} />
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit"><Icon name="plus" size={16} /> Create Teacher</button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}
