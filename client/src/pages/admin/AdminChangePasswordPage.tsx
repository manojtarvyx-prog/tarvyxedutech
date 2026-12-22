import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import type { SpaPayload } from "@/types/spa";

export function AdminChangePasswordPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const error = ctx.error as string | undefined;
  const success = ctx.success as string | undefined;

  return (
    <AdminLayout title="Change Password" page="profile" context={ctx} assetV={payload.globals?.asset_v}>
      <style>{`
.pw-wrap{max-width:620px;margin:0 auto;padding:28px 22px}
.pw-wrap h1{margin:0 0 6px;font-size:1.25rem;color:var(--white);}
.pw-card p.pw-sub{margin:0 0 22px;color:var(--gray2);}
.pw-form{display:grid;gap:15px}
.pw-alert{padding:11px 13px;border-radius:10px;margin-bottom:16px;font-size:.86rem;}
.pw-error{background:var(--coral-lt);color:var(--coral);}
.pw-success{background:var(--green-lt);color:var(--green);}
      `}</style>
      <div className="pw-wrap">
        <section className="card">
          <h1>Change Password</h1>
          <p className="pw-sub">Change the password for your own TarvyX Admin account.</p>
          {error && <div className="pw-alert pw-error">{error}</div>}
          {success && <div className="pw-alert pw-success">{success}</div>}
          <form className="pw-form" method="post" action="/admin/change-password">
            <div className="field"><label>Current Password</label><input className="inp" type="password" name="current_password" required autoComplete="current-password" /></div>
            <div className="field"><label>New Password</label><input className="inp" type="password" name="new_password" minLength={8} required autoComplete="new-password" /></div>
            <div className="field"><label>Confirm New Password</label><input className="inp" type="password" name="confirm_password" minLength={8} required autoComplete="new-password" /></div>
            <button className="btn btn-purple" type="submit">Update Password</button>
          </form>
        </section>
      </div>
    </AdminLayout>
  );
}
