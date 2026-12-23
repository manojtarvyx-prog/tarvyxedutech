import React, { useState } from "react";
import { AuthLayout, type MascotKind } from "@/components/layout/AuthLayout";
import { Icon } from "@/components/Icon";
import { PasswordMeter } from "@/components/AccountFields";
import type { SpaPayload } from "@/types/spa";
import { currentPortalLoginPath, portalLinkHref, redirectUrlForWrongPortal } from "@/utils/portalHost";

interface LoginFormProps {
  action: string;
  portal: { icon: string; label: string; heading: string; sub: string };
  emailPlaceholder: string;
  forgotRole?: string;
  others?: Array<{ href: string; icon: string; label: string }>;
  welcome?: boolean;
  restored?: boolean;
  error?: string | null;
}

const P_STUDENT = { href: "/login", icon: "graduation", label: "Student" };
const P_TEACHER = { href: "/teacher/login", icon: "presentation", label: "Teacher" };
const P_PARENT = { href: "/parent/login", icon: "users-round", label: "Parent" };
const P_ADMIN = { href: "/admin/login", icon: "shield", label: "Admin" };

function LoginForm({ action, portal, emailPlaceholder, forgotRole, others = [], welcome, restored, error }: LoginFormProps) {
  const [showPw, setShowPw] = useState(false);

  return (
    <>
      <span className="auth-eyebrow"><Icon name={portal.icon} size={14} /> {portal.label}</span>
      <h1>{portal.heading}</h1>
      <p className="auth-sub">{portal.sub}</p>

      {welcome && (
        <div className="auth-alert ok" role="status">
          <Icon name="check-circle" size={18} /><span>Account created. Sign in to get started.</span>
        </div>
      )}
      {restored && (
        <div className="auth-alert ok" role="status">
          <Icon name="check-circle" size={18} /><span>The database was restored. Sign in with your password from that backup.</span>
        </div>
      )}
      {error && (
        <div className="auth-alert err" role="alert">
          <Icon name="circle-alert" size={18} /><span>{error}</span>
        </div>
      )}

      <form method="post" action={action} data-auth autoComplete="on">
        <div className="auth-field">
          <label htmlFor="em">Email or user ID</label>
          <div className="auth-input">
            <Icon name="user" size={18} />
            <input type="text" id="em" name="email" placeholder={emailPlaceholder} autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus />
          </div>
        </div>
        <div className="auth-field">
          <label htmlFor="pw">Password</label>
          <div className="auth-input">
            <Icon name="lock" size={18} />
            <input type={showPw ? "text" : "password"} id="pw" name="password" placeholder="Enter your password" autoComplete="current-password" required />
            <button type="button" className="pw-toggle" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}>
              <Icon name={showPw ? "eye-off" : "eye"} size={18} />
            </button>
          </div>
        </div>
        <div className="auth-row">
          <span />
          {forgotRole && <a className="auth-link" href={`/forgot-password?role=${forgotRole}`}>Forgot password?</a>}
        </div>
        <button type="submit" className="auth-btn">Sign in <Icon name="arrow-right" size={18} /></button>
      </form>

      {others.length > 0 && (
        <>
          <div className="auth-divider">Other portals</div>
          <nav className="auth-portals" aria-label="Other portals">
            {others.map((o) => {
              const target = portalLinkHref(o.href);
              const crossPortal = Boolean(redirectUrlForWrongPortal(o.href));
              return (
                <a key={o.href} href={target} data-no-spa={crossPortal ? "" : undefined}>
                  <Icon name={o.icon} size={18} />{o.label}
                </a>
              );
            })}
          </nav>
        </>
      )}
      <p className="auth-note"><Icon name="shield" size={13} /> Protected sign-in. Never share your password or verification code.</p>
    </>
  );
}

export function StudentLoginPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <AuthLayout title="Student sign in" mascotKind="student" assetV={payload.globals.asset_v}>
      <LoginForm
        action="/login"
        portal={{ icon: "graduation", label: "Student Portal", heading: "Welcome back", sub: "Sign in to continue your courses, homework and projects." }}
        emailPlaceholder="you@example.com or STU-2026-0001"
        forgotRole="student"
        others={[P_TEACHER, P_PARENT, P_ADMIN]}
        welcome={Boolean(c.welcome)}
        restored={Boolean(c.restored)}
        error={c.error}
      />
    </AuthLayout>
  );
}

export function TeacherLoginPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <AuthLayout
      title="Teacher sign in"
      mascotKind="teacher"
      assetV={payload.globals.asset_v}
      pitch={
        <>
          <h2>Everything you need to <em>run your classes.</em></h2>
          <p>Schedules, attendance, homework, exams and student progress — in one mentor workspace.</p>
        </>
      }
      points={
        <>
          <li><span className="ic-tile"><Icon name="calendar" size={17} /></span><span><b>Your week at a glance</b>Today&apos;s sessions, join links and class rosters.</span></li>
          <li><span className="ic-tile"><Icon name="clipboard" size={17} /></span><span><b>Assign in seconds</b>Homework, projects and exams for a student or a whole class.</span></li>
          <li><span className="ic-tile"><Icon name="chart" size={17} /></span><span><b>Insightful analytics</b>Completion, attendance and feedback per student.</span></li>
        </>
      }
    >
      <LoginForm
        action="/teacher/login"
        portal={{ icon: "presentation", label: "Teacher Portal", heading: "Mentor sign in", sub: "Sign in to manage your classes and students." }}
        emailPlaceholder="you@school.com or TCH-2026-0001"
        forgotRole="teacher"
        others={[P_STUDENT, P_PARENT, P_ADMIN]}
        welcome={Boolean(c.welcome)}
        restored={Boolean(c.restored)}
        error={c.error}
      />
    </AuthLayout>
  );
}

export function ParentLoginPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <AuthLayout
      title="Parent sign in"
      mascotKind="parent"
      assetV={payload.globals.asset_v}
      pitch={
        <>
          <h2>Stay close to your <em>child&apos;s learning.</em></h2>
          <p>See homework, attendance, projects and teacher feedback as it happens.</p>
        </>
      }
      points={
        <>
          <li><span className="ic-tile"><Icon name="progress-report" size={17} /></span><span><b>Live progress report</b>Homework status, grades and badges.</span></li>
          <li><span className="ic-tile"><Icon name="calendar-check" size={17} /></span><span><b>Attendance history</b>Every class, marked by the teacher.</span></li>
          <li><span className="ic-tile"><Icon name="receipt" size={17} /></span><span><b>Fees &amp; help desk</b>Bills and support requests in one place.</span></li>
        </>
      }
    >
      <LoginForm
        action="/parent/login"
        portal={{ icon: "users-round", label: "Parent Portal", heading: "Parent sign in", sub: "Sign in to follow your child’s progress." }}
        emailPlaceholder="you@example.com or PAR-2026-0001"
        forgotRole="parent"
        others={[P_STUDENT, P_TEACHER, P_ADMIN]}
        welcome={Boolean(c.welcome)}
        restored={Boolean(c.restored)}
        error={c.error}
      />
    </AuthLayout>
  );
}

export function AdminLoginPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <AuthLayout
      title="Admin sign in"
      mascotKind="admin"
      assetV={payload.globals.asset_v}
      pitch={
        <>
          <h2>Run the whole institute from <em>one console.</em></h2>
          <p>People, classes, timetables, billing and support — with a full audit trail.</p>
        </>
      }
      points={
        <>
          <li><span className="ic-tile"><Icon name="users" size={17} /></span><span><b>Accounts &amp; access</b>Students, teachers, parents and admin permissions.</span></li>
          <li><span className="ic-tile"><Icon name="calendar" size={17} /></span><span><b>Scheduling</b>Classes, periods, teacher timetables and attendance.</span></li>
          <li><span className="ic-tile"><Icon name="activity" size={17} /></span><span><b>Audit trail</b>Every important change is logged.</span></li>
        </>
      }
    >
      <LoginForm
        action="/admin/login"
        portal={{ icon: "shield", label: "Admin Console", heading: "Administrator sign in", sub: "Restricted area. Access is limited to authorised staff." }}
        emailPlaceholder="name@tarvyxmindsystems.com or ADM-…"
        forgotRole="admin"
        others={[]}
        welcome={Boolean(c.welcome)}
        restored={Boolean(c.restored)}
        error={c.error}
      />
      <p className="auth-note" style={{ marginTop: 10 }}>
        <a className="auth-link" href={portalLinkHref("/login")} data-no-spa={redirectUrlForWrongPortal("/login") ? "" : undefined}>
          <Icon name="arrow-left" size={13} /> Back to the student portal
        </a>
      </p>
    </AuthLayout>
  );
}

export function VerifyOtpPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  return (
    <AuthLayout title="Verify sign in" mascotKind="student" assetV={payload.globals.asset_v}>
      <span className="auth-eyebrow"><Icon name="shield" size={14} /> Two-step verification</span>
      <h1>Check your email</h1>
      <p className="auth-sub">
        We sent a 6-digit code to <strong>{c.masked_email}</strong>. Enter it to finish signing in to your {c.role_label} account. The code expires in {c.valid_minutes} minutes.
      </p>
      {c.error && <div className="auth-alert err" role="alert"><Icon name="circle-alert" size={18} /><span>{c.error}</span></div>}
      {c.info && <div className="auth-alert ok" role="status"><Icon name="check-circle" size={18} /><span>{c.info}</span></div>}
      {c.simulated ? (
        <div className="auth-alert info"><Icon name="info" size={18} /><span>Email delivery isn&apos;t set up on this server yet, so the code was written to the server log. Please ask your administrator for it.</span></div>
      ) : c.sent_failed ? (
        <div className="auth-alert info"><Icon name="info" size={18} /><span>We couldn&apos;t send the email just now. Try sending a new code, or contact your administrator if it keeps failing.</span></div>
      ) : null}

      <form method="post" action="/verify-otp" data-auth>
        <div className="auth-field">
          <label htmlFor="code">Verification code</label>
          <div className="auth-input">
            <input className="otp-input" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" placeholder="000000" required autoFocus />
          </div>
        </div>
        <button type="submit" className="auth-btn">Verify and sign in <Icon name="arrow-right" size={18} /></button>
      </form>
      <form method="post" action="/verify-otp/resend" style={{ marginTop: 14, textAlign: "center", fontSize: ".86rem", color: "var(--gray2)" }}>
        Didn&apos;t get it?{" "}
        <button type="submit" className="auth-link" style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }}>
          Send a new code
        </button>
      </form>
      <p className="auth-note"><a className="auth-link" href={c.login_url || currentPortalLoginPath()}><Icon name="arrow-left" size={13} /> Back to sign in</a></p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const [showPw, setShowPw] = useState(false);
  const step = c.step || "email";

  return (
    <AuthLayout title="Reset password" mascotKind={(c.role as MascotKind) || "student"} assetV={payload.globals.asset_v}>
      <span className="auth-eyebrow"><Icon name="key-round" size={14} /> {c.role_label} account</span>

      {step === "email" ? (
        <>
          <h1>Forgot your password?</h1>
          <p className="auth-sub">Enter the email on your {c.role_label} account and we&apos;ll send you a 6-digit code to reset it.</p>
        </>
      ) : step === "code" ? (
        <>
          <h1>Set a new password</h1>
          <p className="auth-sub">{c.info ? `${c.info} ` : ""}The code expires in {c.valid_minutes} minutes.</p>
        </>
      ) : (
        <>
          <h1>Password updated</h1>
          <p className="auth-sub">Your {c.role_label} password has been changed. Sign in with your new password.</p>
        </>
      )}

      {c.error && <div className="auth-alert err" role="alert"><Icon name="circle-alert" size={18} /><span>{c.error}</span></div>}
      {c.simulated && step !== "done" && (
        <div className="auth-alert info"><Icon name="info" size={18} /><span>Email delivery isn&apos;t set up on this server yet, so codes are written to the server log. Please ask your administrator for the code.</span></div>
      )}

      {step === "email" ? (
        <form method="post" action="/forgot-password" data-auth>
          <input type="hidden" name="role" value={c.role || "student"} />
          <div className="auth-field">
            <label htmlFor="em">Email address</label>
            <div className="auth-input">
              <Icon name="mail" size={18} />
              <input type="email" id="em" name="email" defaultValue={c.email || ""} placeholder="you@example.com" autoComplete="username" required autoFocus />
            </div>
          </div>
          <button type="submit" className="auth-btn">Send code <Icon name="arrow-right" size={18} /></button>
        </form>
      ) : step === "code" ? (
        <>
          <form method="post" action="/forgot-password/verify" data-auth>
            <input type="hidden" name="role" value={c.role || "student"} />
            <input type="hidden" name="email" value={c.email || ""} />
            <div className="auth-field">
              <label htmlFor="code">Verification code</label>
              <div className="auth-input">
                <input className="otp-input" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" placeholder="000000" required autoFocus />
              </div>
            </div>
            <div className="auth-field">
              <label htmlFor="np">New password</label>
              <div className="auth-input">
                <Icon name="lock" size={18} />
                <input type={showPw ? "text" : "password"} id="np" name="new_password" minLength={8} placeholder="At least 8 characters" autoComplete="new-password" required />
                <button type="button" className="pw-toggle" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}>
                  <Icon name={showPw ? "eye-off" : "eye"} size={18} />
                </button>
              </div>
            </div>
            <div className="auth-field">
              <label htmlFor="cp">Confirm new password</label>
              <div className="auth-input">
                <Icon name="lock" size={18} />
                <input type="password" id="cp" name="confirm_password" minLength={8} placeholder="Repeat the new password" autoComplete="new-password" required />
              </div>
            </div>
            <button type="submit" className="auth-btn">Reset password <Icon name="arrow-right" size={18} /></button>
          </form>
          <form method="post" action="/forgot-password" style={{ marginTop: 14, textAlign: "center", fontSize: ".86rem", color: "var(--gray2)" }}>
            <input type="hidden" name="role" value={c.role || "student"} />
            <input type="hidden" name="email" value={c.email || ""} />
            Didn&apos;t get it?{" "}
            <button type="submit" className="auth-link" style={{ background: "none", border: 0, padding: 0, font: "inherit", cursor: "pointer" }}>
              Send a new code
            </button>
          </form>
        </>
      ) : (
        <a href={c.login_url || currentPortalLoginPath()} className="auth-btn" style={{ textDecoration: "none" }}>Go to sign in <Icon name="arrow-right" size={18} /></a>
      )}

      {step !== "done" && (
        <p className="auth-note"><a className="auth-link" href={c.login_url || currentPortalLoginPath()}><Icon name="arrow-left" size={13} /> Back to sign in</a></p>
      )}
    </AuthLayout>
  );
}

export function SetPasswordPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const user = c.user || {};
  const firstName = String(user.full_name || "").split(" ")[0];
  const [showPw, setShowPw] = useState(false);
  const [pw, setPw] = useState("");

  return (
    <AuthLayout title="Choose your password" mascotKind={(c.role as MascotKind) || "student"} assetV={payload.globals.asset_v}>
      <span className="auth-eyebrow"><Icon name="key-round" size={14} /> {c.role_label}</span>
      <h1>Choose your password</h1>
      <p className="auth-sub">Welcome, {firstName}! You signed in with a temporary password. Pick your own to keep your account secure.</p>

      <div className="setpw-id">
        <div><span>User ID</span><b className="mono">{user.member_id}</b></div>
        <div><span>Email</span><b>{user.email}</b></div>
      </div>

      {c.error && <div className="auth-alert err" role="alert"><Icon name="circle-alert" size={18} /><span>{c.error}</span></div>}

      <form method="post" action="/account/set-password" data-auth>
        <input type="hidden" name="role" value={c.role || "student"} />
        <div className="auth-field">
          <label htmlFor="np">New password</label>
          <div className="auth-input">
            <Icon name="lock" size={18} />
            <input
              type={showPw ? "text" : "password"}
              id="np"
              name="new_password"
              minLength={8}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              required
              autoFocus
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
            <button type="button" className="pw-toggle" onClick={() => setShowPw((s) => !s)} aria-label={showPw ? "Hide password" : "Show password"} aria-pressed={showPw}>
              <Icon name={showPw ? "eye-off" : "eye"} size={18} />
            </button>
          </div>
          <PasswordMeter password={pw} />
        </div>
        <div className="auth-field">
          <label htmlFor="cp">Confirm new password</label>
          <div className="auth-input">
            <Icon name="lock" size={18} />
            <input type="password" id="cp" name="confirm_password" minLength={8} placeholder="Type it again" autoComplete="new-password" required />
          </div>
        </div>
        <button type="submit" className="auth-btn">Save and continue <Icon name="arrow-right" size={18} /></button>
      </form>
      <p className="auth-note"><a className="auth-link" href={c.logout_url || "/logout"} data-no-spa><Icon name="logout" size={13} /> Sign out</a></p>
    </AuthLayout>
  );
}
