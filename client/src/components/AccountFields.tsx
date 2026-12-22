import React, { useState } from "react";
import { Icon } from "./Icon";

export function generateStrongPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  let out = "";
  const arr = new Uint32Array(12);
  crypto.getRandomValues(arr);
  for (let i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
  return out;
}

export function passwordStrength(pw: string): { level: number; label: string } {
  if (!pw) return { level: 0, label: "8+ characters, with letters and numbers" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { level: 1, label: "Weak — add letters & numbers" };
  if (score === 2) return { level: 2, label: "Fair" };
  if (score === 3) return { level: 3, label: "Good" };
  return { level: 4, label: "Strong" };
}

export function PasswordMeter({ password }: { password: string }) {
  const meter = passwordStrength(password);
  return (
    <div className="pw-meter" data-lvl={meter.level} aria-live="polite">
      <i />
      <span>{meter.label}</span>
    </div>
  );
}

// Keep the form mounted across validation errors, even after an earlier success.
export function useAccountFormKey(cred?: { kind: string; member_id: string }) {
  const [key, setKey] = useState("");
  React.useEffect(() => {
    if (cred?.kind === "created") setKey(cred.member_id);
  }, [cred]);
  return key;
}

export function AccountFields({ prefix, emailReady }: { prefix: string; emailReady?: boolean }) {
  const [pw, setPw] = useState("");

  return (
    <div className="acct-box">
      <div className="acct-box-head"><Icon name="key-round" size={15} /> Sign-in</div>
      <p className="acct-hint">
        A user ID like <b className="mono">{prefix}-2026-0001</b> is assigned automatically. They can sign in with the ID or their email.
      </p>
      <div className="field">
        <label htmlFor={`pw-${prefix}`}>Temporary password <span className="opt">(optional)</span></label>
        <div className="acct-pw">
          <input
            className="inp mono"
            id={`pw-${prefix}`}
            name="password"
            type="text"
            autoComplete="new-password"
            spellCheck={false}
            placeholder="Leave blank to generate one"
            minLength={8}
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setPw(generateStrongPassword())}
            title="Generate a strong password"
          >
            <Icon name="refresh" size={14} /> Generate
          </button>
        </div>
        <PasswordMeter password={pw} />
      </div>
      {emailReady ? (
        <p className="acct-auto ok">
          <Icon name="mail" size={15} />{" "}
          <span>The user ID and temporary password are <b>emailed automatically</b> as soon as you create the account.</span>
        </p>
      ) : (
        <p className="acct-auto warn">
          <Icon name="circle-alert" size={15} />{" "}
          <span>Email isn&apos;t set up on this server, so the details will only be shown here to copy or print. <a href="/admin/system#email">Set up email</a></span>
        </p>
      )}
      <p className="acct-hint"><Icon name="shield" size={13} /> They must choose their own password at first sign-in.</p>
    </div>
  );
}
