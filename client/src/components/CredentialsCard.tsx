import React, { useState } from "react";
import { Brand } from "./Brand";
import { Icon } from "./Icon";

interface CredentialsCardProps {
  tempPassword?: string;
  cred?: {
    kind: string;
    role: string;
    role_label: string;
    name: string;
    email: string;
    member_id: string;
    login_url: string;
  };
  emailSent?: boolean;
  emailError?: string;
}

export function CredentialsCard({ tempPassword, cred, emailSent, emailError }: CredentialsCardProps) {
  const [closed, setClosed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!tempPassword || !cred || closed) return null;

  const copy = (text: string, key: string) => {
    const done = () => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1400);
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(done, () => {});
    } else {
      const t = document.createElement("textarea");
      t.value = text;
      document.body.appendChild(t);
      t.select();
      try {
        document.execCommand("copy");
        done();
      } catch {
        /* ignore */
      }
      t.remove();
    }
  };

  const fullSlip = `TarvyX ${cred.role_label}\nName: ${cred.name}\nUser ID: ${cred.member_id}\nEmail: ${cred.email}\nTemporary password: ${tempPassword}\nSign in at: ${cred.login_url}\nYou will be asked to choose your own password at first sign-in.`;

  return (
    <section className="cred-card" id="credCard" aria-labelledby="credTitle">
      <div className="cred-head">
        <span className="cred-badge"><Icon name="check-circle" size={22} /></span>
        <div>
          <h2 id="credTitle">
            {cred.kind === "created" ? `${cred.role.charAt(0).toUpperCase() + cred.role.slice(1)} account created` : `Password reset for ${cred.name}`}
          </h2>
          <p>Share these sign-in details with {cred.name}. <strong>The password is shown only this once.</strong></p>
        </div>
        <button type="button" className="cred-x" onClick={() => setClosed(true)} aria-label="Close">
          <Icon name="x" size={16} />
        </button>
      </div>

      <div className="cred-slip" id="credSlip">
        <div className="cred-slip-brand">
          <Brand size="sm" />
          <div className="cred-slip-role"><span>{cred.role_label} · sign-in details</span></div>
        </div>
        <dl className="cred-grid">
          <div><dt>Name</dt><dd>{cred.name}</dd></div>
          <div>
            <dt>User ID</dt>
            <dd className="mono">
              {cred.member_id}{" "}
              <button type="button" className={`cred-copy${copiedKey === "id" ? " done" : ""}`} onClick={() => copy(cred.member_id, "id")} aria-label="Copy user ID">
                <Icon name="clipboard" size={14} />
              </button>
            </dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>
              {cred.email}{" "}
              <button type="button" className={`cred-copy${copiedKey === "email" ? " done" : ""}`} onClick={() => copy(cred.email, "email")} aria-label="Copy email">
                <Icon name="clipboard" size={14} />
              </button>
            </dd>
          </div>
          <div>
            <dt>Temporary password</dt>
            <dd className="mono cred-pw">
              {tempPassword}{" "}
              <button type="button" className={`cred-copy${copiedKey === "pw" ? " done" : ""}`} onClick={() => copy(tempPassword, "pw")} aria-label="Copy password">
                <Icon name="clipboard" size={14} />
              </button>
            </dd>
          </div>
          <div className="wide">
            <dt>Sign in at</dt>
            <dd>
              <a href={cred.login_url} target="_blank" rel="noopener noreferrer" data-no-spa>{cred.login_url}</a>{" "}
              <button type="button" className={`cred-copy${copiedKey === "url" ? " done" : ""}`} onClick={() => copy(cred.login_url, "url")} aria-label="Copy sign-in link">
                <Icon name="clipboard" size={14} />
              </button>
            </dd>
          </div>
        </dl>
        <p className="cred-note"><Icon name="shield" size={14} /> Sign in with the user ID or email. You&apos;ll be asked to choose your own password the first time.</p>
      </div>

      <div className="cred-foot">
        <div className="cred-mail">
          {emailSent ? (
            <span className="ok"><Icon name="mail" size={15} /> Emailed to {cred.email}</span>
          ) : emailError ? (
            <span className="err"><Icon name="circle-alert" size={15} /> {emailError}</span>
          ) : (
            <span><Icon name="mail" size={15} /> Not emailed — copy or print the details above.</span>
          )}
        </div>
        <div className="cred-actions">
          <button type="button" className={`btn btn-ghost btn-sm${copiedKey === "all" ? " done" : ""}`} onClick={() => copy(fullSlip, "all")}>
            <Icon name="clipboard" size={15} /> {copiedKey === "all" ? "Copied" : "Copy all"}
          </button>
          <button type="button" className="btn btn-purple btn-sm" onClick={() => window.print()}>
            <Icon name="file" size={15} /> Print slip
          </button>
        </div>
      </div>
    </section>
  );
}
