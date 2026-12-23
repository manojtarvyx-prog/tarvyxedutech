import React, { useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { AccountFields, useAccountFormKey } from "@/components/AccountFields";
import { CredentialsCard } from "@/components/CredentialsCard";
import { DayTimes } from "@/components/DayTimes";
import { WeekTimetable } from "@/components/WeekTimetable";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

const avatarNames: Record<string, string> = {
  fox: "Fox", a1: "Beard and black tie", a2: "Orange bob", a3: "Brown waves and red shirt",
  a4: "Green shirt and tie", a5: "Auburn hair and beard", a6: "Brown waves and orange shirt",
  a7: "Flower hair clip", a8: "Green turtleneck", a9: "Orange checked shirt",
  a10: "Blue shirt and jacket", a11: "Golden curls", a12: "Red turtleneck",
};


function fmtINR(n: any): string {
  return Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const GENDER_OPTIONS = ["Male", "Female", "Other", "Prefer not to say"];

function BioSectionTitle({ icon, label }: { icon: string; label: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".76rem", fontWeight: 700, color: "var(--purple)", textTransform: "uppercase", letterSpacing: ".04em", margin: "12px 0 8px", paddingTop: 10, borderTop: "1px solid var(--border)" }}>
      <Icon name={icon} size={13} /> {label}
    </div>
  );
}

function StudentBioFields({ defaults = {}, avatarIds }: { defaults?: Record<string, any>; avatarIds: string[] }) {
  return (
    <>
      <div style={{ fontSize: ".76rem", fontWeight: 700, color: "var(--purple)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 8 }}>
        <Icon name="user" size={13} /> Personal Details
      </div>
      <div className="field"><label>Full Name *</label><input className="inp" name="full_name" defaultValue={defaults.full_name || ""} required autoComplete="off" placeholder="First and last name" /></div>
      <div className="field"><label>Email *</label><input className="inp" type="email" name="email" defaultValue={defaults.email || ""} required autoComplete="off" placeholder="name@example.com" /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Date of Birth</label><input className="inp" type="date" name="dob" defaultValue={defaults.dob || ""} /></div>
        <div className="field">
          <label>Gender</label>
          <select className="inp" name="gender" defaultValue={defaults.gender || ""}>
            <option value="">— Select —</option>
            {GENDER_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field">
          <label>Blood Group</label>
          <select className="inp" name="blood_group" defaultValue={defaults.blood_group || ""}>
            <option value="">— Select —</option>
            {BLOOD_GROUPS.map((bg) => <option key={bg} value={bg}>{bg}</option>)}
          </select>
        </div>
        <div className="field"><label>Nationality</label><input className="inp" name="nationality" defaultValue={defaults.nationality || ""} placeholder="e.g. Indian" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Contact Number</label><input className="inp" type="tel" name="phone" defaultValue={defaults.phone || ""} placeholder="+91 98765 43210" /></div>
        <div className="field"><label>Alternate Phone</label><input className="inp" type="tel" name="alternate_phone" defaultValue={defaults.alternate_phone || ""} placeholder="Optional" /></div>
      </div>
      <div className="field"><label>Grade / Cohort</label><input className="inp" name="grade" defaultValue={defaults.grade || ""} placeholder="e.g. AI Cohort 2026" /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Previous School</label><input className="inp" name="previous_school" defaultValue={defaults.previous_school || ""} placeholder="Optional" /></div>
        <div className="field">
          <label>Avatar</label>
          <select className="inp" name="avatar_emoji" defaultValue={defaults.avatar_emoji || "fox"}>
            {avatarIds.map((aid) => <option key={aid} value={aid}>{avatarNames[aid] || aid}</option>)}
          </select>
        </div>
      </div>

      <BioSectionTitle icon="map-pin" label="Address" />
      <div className="field"><label>Street Address</label><textarea className="inp" name="address" rows={2} defaultValue={defaults.address || ""} placeholder="House no., street, landmark" /></div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <div className="field"><label>City</label><input className="inp" name="city" defaultValue={defaults.city || ""} placeholder="City" /></div>
        <div className="field"><label>State</label><input className="inp" name="state" defaultValue={defaults.state || ""} placeholder="State" /></div>
        <div className="field"><label>Pincode</label><input className="inp" name="pincode" defaultValue={defaults.pincode || ""} placeholder="PIN / ZIP" /></div>
      </div>

      <BioSectionTitle icon="parents" label="Parent / Guardian & Emergency Contact" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Father&apos;s Name</label><input className="inp" name="father_name" defaultValue={defaults.father_name || ""} placeholder="Full name" /></div>
        <div className="field"><label>Mother&apos;s Name</label><input className="inp" name="mother_name" defaultValue={defaults.mother_name || ""} placeholder="Full name" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Guardian Phone</label><input className="inp" type="tel" name="guardian_phone" defaultValue={defaults.guardian_phone || ""} placeholder="+91 98765 43210" /></div>
        <div className="field"><label>Guardian Email</label><input className="inp" type="email" name="guardian_email" defaultValue={defaults.guardian_email || ""} placeholder="parent@example.com" /></div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <div className="field"><label>Emergency Contact Name</label><input className="inp" name="emergency_contact_name" defaultValue={defaults.emergency_contact_name || ""} placeholder="Optional" /></div>
        <div className="field"><label>Emergency Contact Phone</label><input className="inp" type="tel" name="emergency_contact_phone" defaultValue={defaults.emergency_contact_phone || ""} placeholder="Optional" /></div>
      </div>

      <BioSectionTitle icon="file-text" label="Medical & Additional Notes" />
      <div className="field"><label>Medical Conditions / Allergies</label><textarea className="inp" name="medical_notes" rows={2} defaultValue={defaults.medical_notes || ""} placeholder="Allergies, medications, special needs (or leave blank)" /></div>
      <div className="field"><label>Bio / Admin Remarks</label><textarea className="inp" name="bio_notes" rows={2} defaultValue={defaults.bio_notes || ""} placeholder="Background, interests, notes…" /></div>
    </>
  );
}

export function AdminStudentsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const formKey = useAccountFormKey(c.cred);
  const { navigateTo } = useSpa();
  const students: any[] = c.students || [];
  const classes: any[] = c.classes || [];
  const teachers: any[] = c.teachers || [];
  const days: string[] = c.days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const avatarIds: string[] = c.avatar_ids || payload.globals.avatar_ids;
  const [selectedClass, setSelectedClass] = useState("");
  React.useEffect(() => {
    setSelectedClass("");
  }, [formKey]);

  return (
    <AdminLayout title="Students" page="students" context={c} assetV={payload.globals.asset_v}>
      <CredentialsCard tempPassword={c.temp_password} cred={c.cred} emailSent={c.email_sent} emailError={c.email_error} />
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}><Icon name="circle-alert" size={16} /> {c.error}</div>}

      <div className="g2" style={{ gridTemplateColumns: "1fr 440px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left">
              <Icon name="student" size={18} /> {c.f_status || c.q ? `Showing ${students.length} of ${c.total_students ?? students.length} Students` : `All Students (${students.length})`}
            </div>
          </div>
          <form
            method="get"
            action="/admin/students"
            onSubmit={(event) => {
              const query = new FormData(event.currentTarget).get("q");
              if (typeof query !== "string" || !query.trim()) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}
          >
            <input className="inp" style={{ flex: 1, minWidth: 180 }} name="q" defaultValue={c.q || ""} placeholder="Search name, email or grade…" />
            <select
              className="inp"
              style={{ width: "auto" }}
              name="status"
              defaultValue={c.f_status || ""}
              onChange={(e) => {
                const qs = new URLSearchParams();
                if (c.q) qs.set("q", c.q);
                if (e.target.value) qs.set("status", e.target.value);
                void navigateTo(qs.toString() ? `/admin/students?${qs.toString()}` : "/admin/students");
              }}
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
            <button className="btn btn-ghost btn-sm" type="submit">Search</button>
            {(c.f_status || c.q) && <a href="/admin/students" className="btn btn-ghost btn-sm" style={{ textDecoration: "none" }}>Clear</a>}
          </form>

          {students.length > 0 ? students.map((s) => (
            <details key={s.id} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
              <summary style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <Avatar code={s.avatar_emoji} size={32} avatarIds={avatarIds} />
                <div style={{ flex: 1, minWidth: 180 }}>
                  <a href={`/admin/students/${s.id}`} style={{ fontWeight: 600, color: "var(--white)", textDecoration: "none" }} onClick={(e) => e.stopPropagation()}>
                    {s.full_name || `Unnamed student #${s.id}`}
                  </a>
                  {s.member_id && <span className="uid-tag mono" title="User ID"> {s.member_id}</span>}
                  <span style={{ fontSize: ".76rem", color: "var(--gray3)" }}> · {s.email} · {s.grade || "—"} · Mood today: {s.mood_today || "Not set"}</span>
                  <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 3 }}>
                    <Icon name="classes" size={13} /> {(s.class_names || []).join(", ") || "No class"} ·{" "}
                    <Icon name="teacher" size={13} /> {(s.teacher_names || []).join(", ") || "No teacher"} ·{" "}
                    <Icon name="parents" size={13} /> {(s.parent_names || []).join(", ") || "No parent linked"}
                  </div>
                </div>
                <span className={`tag ${s.status === "active" ? "tag-green" : "tag-coral"}`}>{s.status}</span>
              </summary>
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href={`/admin/students/${s.id}`} className="btn btn-ghost btn-xs" style={{ textDecoration: "none" }}>View Full Record</a>
                  <form method="post" action={`/admin/students/${s.id}/status`} style={{ margin: 0 }}>
                    <input type="hidden" name="status" value={s.status === "active" ? "disabled" : "active"} />
                    <button className="btn btn-ghost btn-xs" type="submit">{s.status === "active" ? <><Icon name="ban" size={14} /> Disable</> : <><Icon name="circle-check" size={14} /> Enable</>}</button>
                  </form>
                  <form method="post" action={`/admin/students/${s.id}/delete`} style={{ margin: 0 }} data-confirm={`Delete ${s.full_name}? This cannot be undone.`}>
                    <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}><Icon name="trash" size={14} /> Delete</button>
                  </form>
                </div>
                <form method="post" action={`/admin/students/${s.id}/password`} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }} data-confirm={`Change the password for ${s.full_name}? They will be emailed the new password.`}>
                  <label style={{ fontSize: ".76rem", color: "var(--gray3)", whiteSpace: "nowrap" }}><Icon name="key-round" size={14} /> Password</label>
                  <input className="inp" style={{ width: 220 }} type="text" name="new_password" placeholder="Leave blank to auto-generate" />
                  <button className="btn btn-purple btn-xs" type="submit">Set &amp; Email</button>
                </form>
              </div>
            </details>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>{c.f_status || c.q ? "No students match." : "No students yet."}</p>}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="create-student" size={18} /> Add Student (Full Bio Data)</div></div>
          <form key={formKey} method="post" action="/admin/students">
            <StudentBioFields avatarIds={avatarIds} />
            <hr style={{ borderColor: "var(--border)", margin: "12px 0" }} />
            <p style={{ fontSize: ".72rem", color: "var(--gray3)", marginBottom: 8 }}>Optional — assign a first course now (teacher, timings, start date).</p>
            <div className="field">
              <label>Course</label>
              <select className="inp" name="class_id" value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
                <option value="">— None —</option>
                {classes.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.subject && String(cl.subject).toLowerCase() !== String(cl.name).toLowerCase() ? `${cl.name} (${cl.subject})` : cl.name}
                  </option>
                ))}
              </select>
            </div>
            {selectedClass && (
              <div>
                <div className="field">
                  <label>Teacher</label>
                  <select className="inp" name="teacher_id">
                    <option value="">— No teacher —</option>
                    {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
                  </select>
                </div>
                <div className="field"><label>Course start date (optional)</label><input className="inp" type="date" name="start_date" /></div>
                <div className="field"><label>Class days &amp; timings (optional)</label><DayTimes days={days} prefix="newStudentDays" required={false} /></div>
                <div className="field"><label>Meeting link</label><input className="inp" type="url" name="meeting_link" placeholder="https://meet.google.com/xxx-yyyy-zzz" /></div>
              </div>
            )}
            <AccountFields prefix="STU" emailReady={payload.globals.email_ready} />
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit"><Icon name="plus" size={16} /> Create Student</button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}

export function AdminStudentDetailPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const student = c.student || {};
  const parents: any[] = c.parents || [];
  const badges: any[] = c.badges || [];
  const enrolments: any[] = c.enrolments || [];
  const allClasses: any[] = c.all_classes || [];
  const allTeachers: any[] = c.all_teachers || [];
  const enrolStatuses: string[] = c.enrol_statuses || ["active", "paused", "completed", "dropped"];
  const days: string[] = c.days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const classes: any[] = c.classes || [];
  const teachersByClass: Record<string, string[]> = c.teachers_by_class || {};
  const homework: any[] = c.homework || [];
  const projects: any[] = c.projects || [];
  const exams: any[] = c.exams || [];
  const bills: any[] = c.bills || [];
  const attendance: any[] = c.attendance || [];
  const avatarIds: string[] = c.avatar_ids || payload.globals.avatar_ids;
  const enrolledIds = new Set(enrolments.map((e) => e.class_id));
  const [changeTimesFor, setChangeTimesFor] = useState<Record<number, boolean>>({});

  return (
    <AdminLayout title={student.full_name || "Student"} page="students" context={c} assetV={payload.globals.asset_v}>
      <a href="/admin/students" style={{ display: "inline-block", marginBottom: 14, color: "var(--purple)", fontSize: ".86rem", textDecoration: "none" }}>← Back to All Students</a>

      <div className="card" style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <Avatar code={student.avatar_emoji} size={48} avatarIds={avatarIds} />
        <div style={{ flex: 1, minWidth: 180 }}>
          <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--white)" }}>{student.full_name || `Unnamed student #${student.id}`}</div>
          <div style={{ fontSize: ".8rem", color: "var(--gray3)" }}>{student.email} · {student.grade || "—"} · Level {student.level} · {student.total_points} XP</div>
        </div>
        <span className={`tag ${student.status === "active" ? "tag-green" : "tag-coral"}`}>{student.status}</span>
      </div>

      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.success && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>{c.success}</div>}

      <div className="g2" style={{ alignItems: "start", marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="student" size={18} /> Profile</div></div>
          <div style={{ display: "grid", gridTemplateColumns: "145px 1fr", gap: "6px 10px", fontSize: ".84rem" }}>
            <span style={{ color: "var(--gray3)" }}>User ID</span><span className="mono" style={{ color: "var(--white)" }}>{student.member_id}</span>
            <span style={{ color: "var(--gray3)" }}>Email</span><span style={{ color: "var(--white)" }}>{student.email}</span>
            <span style={{ color: "var(--gray3)" }}>Contact number</span><span style={{ color: "var(--white)" }}>{[student.phone, student.alternate_phone].filter(Boolean).join(" · ") || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Grade / Cohort</span><span style={{ color: "var(--white)" }}>{student.grade || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Date of birth</span><span style={{ color: "var(--white)" }}>{student.dob || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Gender</span><span style={{ color: "var(--white)" }}>{student.gender || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Blood group</span><span style={{ color: "var(--white)" }}>{student.blood_group || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Nationality</span><span style={{ color: "var(--white)" }}>{student.nationality || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Previous school</span><span style={{ color: "var(--white)" }}>{student.previous_school || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Address</span>
            <span style={{ color: "var(--white)" }}>{[student.address, student.city, student.state, student.pincode].filter(Boolean).join(", ") || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Father&apos;s name</span><span style={{ color: "var(--white)" }}>{student.father_name || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Mother&apos;s name</span><span style={{ color: "var(--white)" }}>{student.mother_name || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Guardian contact</span>
            <span style={{ color: "var(--white)" }}>{[student.guardian_phone, student.guardian_email].filter(Boolean).join(" · ") || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Emergency contact</span>
            <span style={{ color: "var(--white)" }}>{[student.emergency_contact_name, student.emergency_contact_phone].filter(Boolean).join(" · ") || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Medical notes</span><span style={{ color: "var(--white)", whiteSpace: "pre-wrap" }}>{student.medical_notes || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Bio / Remarks</span><span style={{ color: "var(--white)", whiteSpace: "pre-wrap" }}>{student.bio_notes || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Joined</span><span style={{ color: "var(--white)" }}>{student.joined_on || "—"}</span>
            <span style={{ color: "var(--gray3)" }}>Progress</span><span style={{ color: "var(--white)" }}>Level {student.level} · {student.total_points} XP · {badges.length} badge(s)</span>
            <span style={{ color: "var(--gray3)" }}>Parent(s)</span>
            <span style={{ color: "var(--white)" }}>
              {parents.length > 0 ? parents.map((p, i) => <span key={p.id || i}>{p.full_name} <span style={{ color: "var(--gray3)", fontSize: ".76rem" }}>({p.email})</span>{i < parents.length - 1 ? ", " : ""}</span>) : <><span style={{ color: "var(--coral)" }}>No parent linked</span> — <a href="/admin/parents" style={{ color: "var(--purple)" }}>link one</a></>}
            </span>
          </div>
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", color: "var(--purple)", fontSize: ".84rem", fontWeight: 600 }}><Icon name="edit-student" size={14} /> Edit bio data &amp; details</summary>
            <form method="post" action={`/admin/students/${student.id}/edit`} style={{ marginTop: 10 }}>
              <StudentBioFields defaults={student} avatarIds={avatarIds} />
              <button className="btn btn-purple btn-sm" type="submit">Save Bio Data</button>
            </form>
          </details>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="create-student" size={18} /> Add a Course Enrolment</div></div>
          <form method="post" action={`/admin/students/${student.id}/enrolments`}>
            <div className="field"><label>Course</label><select className="inp" name="class_id" required>{allClasses.filter((cl) => !enrolledIds.has(cl.id)).map((cl) => <option key={cl.id} value={cl.id}>{cl.subject && String(cl.subject).toLowerCase() !== String(cl.name).toLowerCase() ? `${cl.name} (${cl.subject})` : cl.name}</option>)}</select></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div className="field"><label>Teacher</label><select className="inp" name="teacher_id"><option value="">— No teacher yet —</option>{allTeachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}{t.subject ? ` · ${t.subject}` : ""}</option>)}</select></div>
              <div className="field"><label>Start date</label><input className="inp" type="date" name="start_date" /></div>
            </div>
            <div className="field"><label>Status</label><select className="inp" name="status">{enrolStatuses.map((st) => <option key={st} value={st}>{st}</option>)}</select></div>
            <div className="field"><label>Class days &amp; timings</label><DayTimes days={days} prefix="addEnrolDays" required={false} /></div>
            <div className="field"><label>Meeting link (optional)</label><input className="inp" type="url" name="meeting_link" placeholder="https://meet.google.com/xxx-yyyy-zzz" /></div>
            <button className="btn btn-purple btn-sm" type="submit">Add Enrolment</button>
          </form>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }} id="enrolments">
        <div className="card-head"><div className="card-head-left"><Icon name="classes" size={18} /> Course Enrolments ({enrolments.length})</div></div>
        {enrolments.length > 0 ? enrolments.map((e) => {
          const preset: Record<string, { start_time: string; end_time: string }> = {};
          for (const sl of e.slots || []) preset[sl.day] = { start_time: sl.start_time, end_time: sl.end_time };
          return (
            <div key={e.class_id} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, marginBottom: 10, opacity: e.status !== "active" ? 0.75 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontWeight: 700, color: "var(--white)" }}>{e.class_name} <span style={{ fontWeight: 400, fontSize: ".76rem", color: "var(--gray3)" }}>· {e.subject}</span></div>
                  <div style={{ fontSize: ".78rem", color: "var(--gray2)", marginTop: 3 }}>
                    <Icon name="teacher" size={13} /> {e.teacher_name || (e.class_teachers || []).join(", ") || "No teacher"} · Starts {e.start_date || "—"} · Enrolled {e.enrolled_on || "—"}
                  </div>
                  <div style={{ fontSize: ".78rem", color: "var(--gray2)", marginTop: 3 }}>
                    {(e.slots || []).length > 0 ? e.slots.map((sl: any, idx: number) => <span key={idx}><b style={{ color: "var(--white)" }}>{sl.day}</b> {sl.start_time}–{sl.end_time}{idx < e.slots.length - 1 ? ", " : ""}</span>) : <span style={{ color: "var(--coral)" }}>No timings yet</span>}
                    {e.meeting_link && <> · <a href={e.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa style={{ color: "var(--purple)" }}>Meeting link</a></>}
                  </div>
                </div>
                <span className={`tag ${e.status === "active" ? "tag-green" : e.status === "paused" ? "tag-yellow" : e.status === "completed" ? "tag-purple" : "tag-coral"}`}>{e.status}</span>
                <form method="post" action={`/admin/students/${student.id}/enrolments/${e.class_id}/delete`} style={{ margin: 0 }} data-confirm={`Remove ${student.full_name} from ${e.class_name}? Attendance history is kept.`}>
                  <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}><Icon name="trash" size={14} /> Remove</button>
                </form>
              </div>
              <details style={{ marginTop: 8 }}>
                <summary style={{ cursor: "pointer", color: "var(--purple)", fontSize: ".8rem", fontWeight: 600 }}>Change teacher, timings, start date or status</summary>
                <form method="post" action={`/admin/students/${student.id}/enrolments/${e.class_id}/edit`} style={{ marginTop: 10 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                    <div className="field"><label>Teacher</label><select className="inp" name="teacher_id" defaultValue={e.teacher_id || ""}><option value="">— No teacher —</option>{allTeachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}{t.subject ? ` · ${t.subject}` : ""}</option>)}</select></div>
                    <div className="field"><label>Start date</label><input className="inp" type="date" name="start_date" defaultValue={e.start_date || ""} /></div>
                    <div className="field"><label>Status</label><select className="inp" name="status" defaultValue={e.status}>{enrolStatuses.map((st) => <option key={st} value={st}>{st}</option>)}</select></div>
                  </div>
                  <div className="field"><label>Meeting link</label><input className="inp" type="url" name="meeting_link" defaultValue={e.meeting_link || ""} /></div>
                  <label style={{ fontSize: ".8rem", color: "var(--white)", display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
                    <input type="checkbox" name="change_times" value="1" checked={Boolean(changeTimesFor[e.class_id])} onChange={(ev) => setChangeTimesFor((prev) => ({ ...prev, [e.class_id]: ev.target.checked }))} />
                    Change this course&apos;s days/timings (only for {student.full_name})
                  </label>
                  {changeTimesFor[e.class_id] && <DayTimes days={days} prefix={`editEnrol${e.class_id}`} required={false} preset={preset} />}
                  <button className="btn btn-purple btn-sm" type="submit">Save Enrolment</button>
                </form>
              </details>
            </div>
          );
        }) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>Not enrolled in any course yet — add one above.</p>}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="timetable" size={18} /> {student.full_name}&apos;s Weekly Timetable</div></div>
        <WeekTimetable week={c.week} days={days} todayName={c.today_name} showJoin={false} />
      </div>

      <div className="stat-row" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
        <div className="stat-card sc1"><div className="stat-val">{c.hw_done ?? 0}/{c.hw_total ?? 0}</div><div className="stat-lbl">Homework Done</div></div>
        <div className="stat-card sc2"><div className="stat-val">{c.proj_done ?? 0}/{c.proj_total ?? 0}</div><div className="stat-lbl">Projects Done</div></div>
        <div className="stat-card sc4"><div className="stat-val">{c.att_pct !== null && c.att_pct !== undefined ? `${c.att_pct}%` : "—"}</div><div className="stat-lbl">Attendance ({c.att_present ?? 0}/{c.att_total ?? 0})</div></div>
        <div className="stat-card sc3"><div className="stat-val">{c.att_absent ?? 0}</div><div className="stat-lbl">Days Absent</div></div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="classes" size={18} /> Classes &amp; Assigned Teachers</div></div>
        {classes.map((cl) => (
          <div key={cl.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
            <span className="tag tag-purple">{cl.name}</span>
            <span style={{ fontSize: ".8rem", color: "var(--gray3)" }}>{cl.subject}</span>
            <span style={{ flex: 1, fontSize: ".82rem", color: "var(--gray1)" }}>
              {(teachersByClass[cl.id] || teachersByClass[String(cl.id)] || []).join(", ") || "No teacher assigned"}
            </span>
          </div>
        ))}
      </div>

      <div className="g2" style={{ alignItems: "start", marginBottom: 16 }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="homework" size={18} /> Homework ({homework.length})</div></div>
          {homework.map((h, i) => (
            <div key={h.id || i} style={{ padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1, fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>{h.title}</div>
                <span className={`tag ${h.status === "submitted" ? "tag-green" : h.status === "in-progress" ? "tag-yellow" : "tag-gray"}`}>{h.status}</span>
              </div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 2 }}>{h.subject} · Due {h.due_date}{h.completed_on ? ` · Completed ${h.completed_on}` : ""}</div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="projects" size={18} /> Projects ({projects.length})</div></div>
          {projects.map((p, i) => (
            <div key={p.id || i} style={{ padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ flex: 1, fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>{p.title}</div>
                <span className={`tag ${p.status === "graded" ? "tag-green" : p.status === "submitted" ? "tag-yellow" : "tag-gray"}`}>{p.status}</span>
              </div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 2 }}>{p.subject} · {p.progress}%</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="analytics" size={18} /> Exams Assigned ({exams.length})</div></div>
        {exams.map((e, i) => (
          <div key={e.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <div style={{ flex: 1 }}><div style={{ fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>{e.title}</div><div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{e.subject} · Assigned {String(e.assigned_on || "").slice(0, 10)}</div></div>
            {e.attempt_status === "completed" ? <span className="tag tag-green">Scored {e.score}%</span> : e.attempt_status === "in-progress" ? <span className="tag tag-yellow">In Progress</span> : <span className="tag tag-gray">Not Started</span>}
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-head-left"><Icon name="parent-bills" size={18} /> Parent Bills ({bills.length})</div>
          <a href={`/admin/bills?student_id=${student.id}`} className="tag tag-purple" style={{ textDecoration: "none" }}>Manage</a>
        </div>
        {bills.map((b, i) => (
          <div key={b.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--border)", fontSize: ".82rem" }}>
            <span style={{ color: "var(--gray3)", width: 90 }}>{b.bill_no}</span>
            <span style={{ flex: 1, color: "var(--white)" }}>{b.title}</span>
            <span style={{ color: "var(--white)", fontWeight: 700 }}>₹{fmtINR(b.amount)}</span>
            <span className={`tag ${b.status === "paid" ? "tag-green" : "tag-yellow"}`}>{b.status === "paid" ? `Paid ${b.paid_on}` : `Due ${b.due_date || "—"}`}</span>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="card-head"><div className="card-head-left"><Icon name="teacher-attendance" size={18} /> Attendance History ({c.att_total ?? attendance.length})</div></div>
        {attendance.map((r, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
            <span style={{ fontSize: ".76rem", color: "var(--gray3)", width: 90 }}>{r.att_date}</span>
            <span style={{ fontSize: ".8rem", color: "var(--gray1)", flex: 1, minWidth: 100 }}>{r.class_name || "General"}</span>
            <span className={`tag ${r.status === "present" ? "tag-green" : r.status === "late" ? "tag-yellow" : "tag-coral"}`}>{r.status}</span>
            <span style={{ fontSize: ".74rem", color: "var(--gray3)" }}>{r.behavior_rating}/5</span>
            {r.notes && <span style={{ fontSize: ".74rem", color: "var(--gray3)" }}>— {r.notes}</span>}
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
