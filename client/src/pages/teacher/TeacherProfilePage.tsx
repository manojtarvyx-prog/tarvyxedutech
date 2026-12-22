import React from "react";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function TeacherProfilePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const teacher = c.teacher || {};
  const myClasses: any[] = c.my_classes || [];

  return (
    <TeacherLayout title="My Profile" active="profile" teacher={teacher} assetV={payload.globals.asset_v}>
      {c.error && <div className="msg error"><Icon name="circle-alert" size={16} /> {c.error}</div>}
      {c.success && <div className="msg success"><Icon name="check-circle" size={16} /> {c.success}</div>}

      <div className="stat-row" style={{ marginBottom: 20 }}>
        <div className="stat-card sc1"><div className="stat-val">{myClasses.length}</div><div className="stat-lbl">Classes Assigned</div></div>
        <div className="stat-card sc2"><div className="stat-val">{c.total_students ?? 0}</div><div className="stat-lbl">Students Taught</div></div>
        <div className="stat-card sc3"><div className="stat-val">{c.feedback_count ? c.feedback_avg : "—"}</div><div className="stat-lbl">Avg. Student Rating</div></div>
        <div className="stat-card sc4"><div className="stat-val">{c.att_present ?? 0}/{c.att_total ?? 0}</div><div className="stat-lbl">Your Attendance</div></div>
      </div>

      <div className="g2" style={{ alignItems: "start" }}>
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="teacher" size={18} /> Account Details</div></div>
            <div className="field"><label>Full Name</label><input className="inp" value={teacher.full_name || ""} disabled /></div>
            <div className="field"><label>Login Email</label><input className="inp" value={teacher.email || ""} disabled /></div>
            <div className="field"><label>Subject</label><input className="inp" value={teacher.subject || ""} disabled /></div>
            <div className="field"><label>Joined</label><input className="inp" value={teacher.joined_on || ""} disabled /></div>
            <div className="field"><label>Account Status</label><input className="inp" value={teacher.status || ""} disabled /></div>
            <p style={{ fontSize: 11, color: "var(--gray3)" }}>Name and subject are set by your Admin. You can change your login email and password on the right (each needs an emailed code).</p>
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="students-group" size={18} /> My Classes</div></div>
            {myClasses.length > 0 ? myClasses.map((cl) => (
              <span key={cl.id} className="tp-chip">{cl.name} · {cl.subject}{cl.n_students !== undefined ? ` · ${cl.n_students} student(s)` : ""}</span>
            )) : <p style={{ color: "var(--gray3)", fontSize: 13 }}>Not assigned to any classes yet.</p>}
          </div>
        </div>

        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="teacher" size={18} /> Contact Info</div></div>
            <form method="post" action="/teacher/profile">
              <div className="field"><label>Phone Number</label><input className="inp" name="phone" defaultValue={teacher.phone || ""} placeholder="e.g. +91 98765 43210" /></div>
              <button className="btn btn-purple" type="submit">Save</button>
            </form>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="verified" size={18} /> Login &amp; Security</div></div>
            <div style={{ display: "grid", gridTemplateColumns: "150px 1fr", gap: "6px 10px", fontSize: 13, marginBottom: 6 }}>
              <span style={{ color: "var(--gray3)" }}>Login email</span><span>{teacher.email}</span>
              <span style={{ color: "var(--gray3)" }}>Two-step verification</span><span style={{ color: "#34d399", fontWeight: 600 }}><Icon name="verified" size={14} /> On — a code is emailed at every sign-in</span>
              <span style={{ color: "var(--gray3)" }}>Last verified sign-in</span><span>{teacher.last_login_at || "—"}{teacher.last_login_at ? ` (${payload.globals.school_tz_short})` : ""}</span>
              <span style={{ color: "var(--gray3)" }}>Password</span><span>Stored encrypted (salted PBKDF2 hash) — never in plain text</span>
            </div>
            {c.email_simulated && <p style={{ fontSize: 11, color: "#fbbf24" }}><Icon name="mail" size={13} /> Email sending isn&apos;t configured on this server yet, so verification codes are written to the server console.</p>}
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="key-round" size={18} /> Change Password <span style={{ fontSize: 11, color: "var(--gray3)", fontWeight: 400 }}>· two-step</span></div></div>
            {c.pending === "password" ? (
              <>
                <p style={{ fontSize: 12, color: "var(--gray3)", marginBottom: 8 }}>Step 2 of 2 — we emailed a 6-digit code to <b>{c.masked_email}</b>. Enter it to confirm the new password.</p>
                <form method="post" action="/teacher/profile/password/confirm">
                  <div className="field"><label>Verification code</label><input className="inp" name="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" required autoFocus /></div>
                  <button className="btn btn-purple" type="submit">Confirm New Password</button>
                  <a href="/teacher/profile" style={{ fontSize: 12, color: "var(--gray3)", marginLeft: 8 }}>Cancel</a>
                </form>
              </>
            ) : (
              <form method="post" action="/teacher/profile/password">
                <div className="field"><label>Current Password</label><input className="inp" type="password" name="current_password" autoComplete="off" required /></div>
                <div className="field"><label>New Password</label><input className="inp" type="password" name="new_password" required minLength={8} /></div>
                <div className="field"><label>Confirm New Password</label><input className="inp" type="password" name="confirm_password" required minLength={8} /></div>
                <button className="btn btn-purple" type="submit">Send Verification Code</button>
              </form>
            )}
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="mail" size={18} /> Change Login Email <span style={{ fontSize: 11, color: "var(--gray3)", fontWeight: 400 }}>· two-step</span></div></div>
            {c.pending === "email" ? (
              <>
                <p style={{ fontSize: 12, color: "var(--gray3)", marginBottom: 8 }}>Step 2 of 2 — we emailed a code to the <b>new</b> address {c.masked_email}. Enter it to confirm the change.</p>
                <form method="post" action="/teacher/profile/email/confirm">
                  <div className="field"><label>Verification code</label><input className="inp" name="code" inputMode="numeric" maxLength={6} autoComplete="one-time-code" required autoFocus /></div>
                  <button className="btn btn-purple" type="submit">Confirm New Email</button>
                  <a href="/teacher/profile" style={{ fontSize: 12, color: "var(--gray3)", marginLeft: 8 }}>Cancel</a>
                </form>
              </>
            ) : (
              <form method="post" action="/teacher/profile/email" autoComplete="off">
                <div className="field"><label>New Email</label><input className="inp" type="email" name="new_email" autoComplete="off" readOnly onFocus={e => { e.currentTarget.readOnly = false; }} required /></div>
                <div className="field"><label>Current Password</label><input className="inp" type="password" name="current_password" autoComplete="off" readOnly onFocus={e => { e.currentTarget.readOnly = false; }} required /></div>
                <button className="btn btn-purple" type="submit">Send Code to New Email</button>
              </form>
            )}
          </div>
        </div>
      </div>
      <style>{`
.msg{padding:10px 14px;border-radius:10px;font-size:13px;margin-bottom:16px;display:flex;align-items:center;gap:8px;}
.msg.error{background:rgba(248,113,113,.12);border:1px solid rgba(248,113,113,.25);color:#fecaca;}
.msg.success{background:rgba(52,211,153,.12);border:1px solid rgba(52,211,153,.25);color:#bbf7d0;}
.tp-chip{display:inline-flex;align-items:center;padding:5px 12px;border-radius:20px;background:rgba(139,92,246,.14);border:1px solid rgba(139,92,246,.28);color:#C084FC;font-size:12px;margin:3px;}
      `}</style>
    </TeacherLayout>
  );
}
