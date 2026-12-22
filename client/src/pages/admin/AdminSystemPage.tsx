import React, { useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

const UPLOAD_LABELS: Record<string, string> = {
  "vercel-blob": "Vercel Blob (private)",
  database: "Inside the database",
  disk: "This computer",
};

const TARGET_LABELS: Record<string, string> = {
  gcp: "Cloud SQL",
  aws: "S3 / Athena",
};

const TRIGGER_LABELS: Record<string, string> = {
  cron: "Nightly",
  schedule: "Scheduled",
  manual: "Back up now",
  cli: "Command line",
};

const OP_TAG: Record<string, string> = {
  INSERT: "tag-green",
  UPDATE: "tag-blue",
  DELETE: "tag-coral",
};

const OP_LABEL: Record<string, string> = {
  INSERT: "Added",
  UPDATE: "Changed",
  DELETE: "Deleted",
};

interface AiStatusState {
  badgeClass: string;
  badgeText: string;
  liveOk: boolean | null;
  liveText: string;
  chatOk: boolean | null;
  chatText: string;
}

export function AdminSystemPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const error = ctx.error as string | undefined;
  const success = ctx.success as string | undefined;
  const db = (ctx.db || { counts: {} }) as any;
  const mail = (ctx.mail || {}) as any;
  const portalLinks = (ctx.portal_links || {}) as Record<string, string>;
  const downloads = (ctx.downloads || []) as any[];
  const schoolTzShort = (ctx.school_tz_short || "IST") as string;
  const schedule = (ctx.schedule || "") as string;
  const targets = (ctx.targets || { gcp: {}, aws: {} }) as any;
  const cronReady = Boolean(ctx.cron_ready);
  const runs = (ctx.runs || []) as any[];
  const changeTotal = ctx.change_total as number | null | undefined;
  const changes = (ctx.changes || []) as any[];

  const backupReady = Boolean(targets.gcp?.ready || targets.aws?.ready);

  const [aiStatus, setAiStatus] = useState<AiStatusState>({
    badgeClass: "sys-state tag tag-gray",
    badgeText: "Checking…",
    liveOk: null,
    liveText: "Checking the Aggie server…",
    chatOk: null,
    chatText: "Checking…",
  });
  const [downloading, setDownloading] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/admin/system/ai-status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!active) return;
        const all = Boolean(d?.live?.ok && d?.chat?.ok);
        const some = Boolean(d?.live?.ok || d?.chat?.ok);
        setAiStatus({
          badgeClass: `sys-state tag ${all ? "tag-green" : some ? "tag-yellow" : "tag-coral"}`,
          badgeText: all ? "All working" : some ? "Partly set up" : "Not set up",
          liveOk: Boolean(d?.live?.ok),
          liveText: d?.live?.detail || "",
          chatOk: Boolean(d?.chat?.ok),
          chatText: d?.chat?.detail || "",
        });
      })
      .catch(() => {
        if (!active) return;
        setAiStatus((prev) => ({ ...prev, badgeText: "Could not check" }));
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadSubmit = (mode: string) => {
    setDownloading(mode);
    window.setTimeout(() => setDownloading(null), 15000);
  };

  const handleRestoreSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const input = e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (file && file.size > 4.3 * 1024 * 1024) {
      e.preventDefault();
      window.alert(
        `This backup is ${(file.size / 1048576).toFixed(1)} MB. The live site accepts up to 4 MB.\n\nDownload a “Database only” backup instead (the uploaded files stay where they are).`
      );
      return;
    }
    if (
      !window.confirm(
        `Replace ALL data on this site with "${file ? file.name : "this backup"}"?\n\nYou will be signed out and sign in again with the passwords from the backup.`
      )
    ) {
      e.preventDefault();
    }
  };

  return (
    <AdminLayout title="System & Backups" page="system" context={ctx} assetV={payload.globals?.asset_v}>
      <style>{`
  .sys-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 16px; margin-bottom: 16px; }
  .sys-card { position: relative; overflow: hidden; }
  .sys-card::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 4px; background: linear-gradient(90deg, #0D1F57, #2E57D6 45%, #F45A1C); }
  .sys-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .sys-ico { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: var(--purple-lt); color: var(--purple); flex-shrink: 0; }
  .sys-head h2 { margin: 0; font-size: 1rem; color: var(--white); }
  .sys-head p { margin: 2px 0 0; font-size: .76rem; color: var(--gray3); }
  .sys-state { margin-left: auto; }
  .sys-list { display: grid; gap: 0; margin: 0; }
  .sys-list > div { display: flex; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 1px solid var(--border); font-size: .82rem; }
  .sys-list dt { color: var(--gray3); }
  .sys-list dd { margin: 0; color: var(--white); font-weight: 600; text-align: right; overflow-wrap: anywhere; }
  .dest { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border: 1px solid var(--border); border-radius: 12px; margin-top: 10px; }
  .dest .sys-ico { width: 36px; height: 36px; border-radius: 10px; }
  .dest b { display: block; color: var(--white); font-size: .86rem; }
  .dest span.where { display: block; color: var(--gray3); font-size: .74rem; overflow-wrap: anywhere; }
  .dest code { font-size: .72rem; }
  .runs { width: 100%; border-collapse: collapse; font-size: .8rem; }
  .runs th { text-align: left; color: var(--gray3); font-weight: 600; padding: 8px 6px; border-bottom: 1px solid var(--border); white-space: nowrap; }
  .runs td { padding: 9px 6px; border-bottom: 1px solid var(--border); color: var(--gray1); vertical-align: top; }
  .runs td.det { color: var(--gray3); font-size: .74rem; min-width: 220px; }
  .sys-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
  .pulse { width: 8px; height: 8px; border-radius: 50%; display: inline-block; margin-right: 6px; background: var(--green); box-shadow: 0 0 0 0 rgba(16,185,129,.5); animation: sysPulse 2.4s infinite; }
  .pulse.off { background: var(--gray3); animation: none; }
  @keyframes sysPulse { 70% { box-shadow: 0 0 0 7px rgba(16,185,129,0); } 100% { box-shadow: 0 0 0 0 rgba(16,185,129,0); } }
  .chg { display: flex; gap: 10px; align-items: center; padding: 7px 0; border-top: 1px solid var(--border); font-size: .8rem; }
  .chg time { margin-left: auto; color: var(--gray3); font-size: .72rem; white-space: nowrap; }
  @media (prefers-reduced-motion: reduce) { .pulse { animation: none; } }
  .dl-note{display:flex;gap:9px;align-items:flex-start;margin:4px 0 14px;padding:11px 13px;border-radius:12px;font-size:.84rem;line-height:1.5;background:rgba(139,92,246,.08);border:1px solid rgba(139,92,246,.22);color:var(--gray1);}
  .dl-note svg{flex:none;margin-top:2px;color:var(--purple);}
  .dl-actions{display:flex;flex-wrap:wrap;gap:10px;}
  .dl-form{margin:0;}
  .dl-sub{font-size:.78rem;color:var(--gray3);margin:10px 0 0;line-height:1.5;}
  @media (max-width:640px){ .dl-actions .dl-form, .dl-actions .btn{width:100%;justify-content:center;} }
  .rs-warn { background: rgba(244,63,94,.08) !important; border-color: rgba(244,63,94,.28) !important; }
  .rs-warn svg { color: #f43f5e !important; }
  .rs-form { display: grid; gap: 14px; max-width: 640px; }
  .rs-file, .rs-confirm { display: grid; gap: 6px; font-size: .86rem; font-weight: 600; }
  .rs-file small { font-weight: 400; color: var(--gray3); }
  .rs-file input[type=file] { padding: 10px; border: 1px dashed var(--border, rgba(139,92,246,.35)); border-radius: 12px; background: transparent; color: inherit; font: inherit; font-weight: 400; }
  .rs-check { display: flex; gap: 10px; align-items: flex-start; font-size: .86rem; line-height: 1.5; cursor: pointer; }
  .rs-check input { margin-top: 3px; width: 17px; height: 17px; accent-color: #8b5cf6; flex: none; }
  .rs-confirm input { max-width: 220px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border, rgba(139,92,246,.35)); background: transparent; color: inherit; font: inherit; letter-spacing: .08em; }
  .rs-btn { justify-self: start; background: linear-gradient(135deg,#e11d48,#f43f5e); color: #fff; border: 0; }
  .rs-btn:hover { filter: brightness(1.06); }
      `}</style>

      {error && (
        <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>
          <Icon name="circle-alert" size={18} /> {error}
        </div>
      )}
      {success && (
        <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>
          <Icon name="check-circle" size={18} /> {success}
        </div>
      )}

      <div className="sys-grid">
        <section className="card sys-card">
          <div className="sys-head">
            <span className="sys-ico"><Icon name="database" size={22} /></span>
            <div><h2>Database</h2><p>Where all accounts and school data live</p></div>
            <span className={`sys-state tag ${db.schema_ok ? "tag-green" : "tag-yellow"}`}>
              <span className="pulse" />{db.schema_ok ? "Healthy" : "Updating"}
            </span>
          </div>
          <dl className="sys-list">
            <div><dt>Engine</dt><dd>{db.engine}</dd></div>
            <div><dt>Location</dt><dd>{db.name}</dd></div>
            <div><dt>Size</dt><dd>{db.size_mb != null ? `${db.size_mb} MB` : "-"}</dd></div>
            <div>
              <dt>Accounts</dt>
              <dd>
                {db.counts?.students ?? 0} students · {db.counts?.teachers ?? 0} teachers · {db.counts?.parents ?? 0} parents · {db.counts?.admins ?? 0} admins
              </dd>
            </div>
            <div><dt>Uploaded files</dt><dd>{UPLOAD_LABELS[db.uploads] || db.uploads}</dd></div>
            <div><dt>Schema</dt><dd className="mono">{db.schema}</dd></div>
          </dl>
        </section>

        <section className="card sys-card" id="email">
          <div className="sys-head">
            <span className="sys-ico"><Icon name="mail" size={22} /></span>
            <div><h2>Email</h2><p>Welcome emails, password resets and sign-in codes</p></div>
            <span className={`sys-state tag ${mail.ready ? "tag-green" : "tag-yellow"}`}>
              <span className={`pulse ${mail.ready ? "" : "off"}`} />{mail.ready ? "Sending" : "Not set up"}
            </span>
          </div>
          {mail.ready ? (
            <>
              <dl className="sys-list">
                <div><dt>Sends from</dt><dd>{mail.sender}</dd></div>
                <div><dt>Mail server</dt><dd>{mail.host}</dd></div>
                <div><dt>Links point to</dt><dd>{mail.site || "(set SITE_URL)"}</dd></div>
                <div>
                  <dt>Sent automatically</dt>
                  <dd>New accounts · every password reset · password-changed alerts{mail.codes ? " · sign-in codes" : ""}</dd>
                </div>
              </dl>
              <form method="post" action="/admin/system/test-email" className="sys-actions">
                <button className="btn btn-ghost btn-sm" type="submit"><Icon name="send" size={15} /> Send me a test email</button>
              </form>
            </>
          ) : (
            <>
              <p style={{ fontSize: ".82rem", color: "var(--gray2)", margin: "0 0 8px" }}>
                Add these settings (in Vercel: <b>Settings → Environment Variables</b>, on a PC: <b>.env</b>), then redeploy or restart:
              </p>
              <pre className="mono" style={{ fontSize: ".74rem", background: "var(--bg3)", padding: 10, borderRadius: 10, overflow: "auto", margin: 0 }}>{`SMTP_HOST=smtp.zoho.in
SMTP_PORT=587
SMTP_USER=you@yourdomain.com
SMTP_PASS=app-password
SMTP_FROM_EMAIL=no-reply@yourdomain.com
SITE_URL=https://tarvy-x-edu-hrwy.vercel.app`}</pre>
            </>
          )}
        </section>
      </div>

      <section className="card sys-card" style={{ marginBottom: 16 }} id="portals">
        <div className="sys-head">
          <span className="sys-ico"><Icon name="globe" size={22} /></span>
          <div><h2>Portal addresses</h2><p>Each portal opens on its own address; the student portal is the default</p></div>
          {Object.keys(portalLinks).length > 0 ? (
            <span className="sys-state tag tag-green">On</span>
          ) : (
            <span className="sys-state tag tag-gray">One address</span>
          )}
        </div>
        {Object.keys(portalLinks).length > 0 ? (
          Object.entries(portalLinks).map(([role, link]) => (
            <div key={role} className="dest">
              <span className="sys-ico"><Icon name="user" size={20} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <b>
                  {role.charAt(0).toUpperCase() + role.slice(1)} Portal{" "}
                  {role === "student" && <span className="tag tag-gray">default</span>}
                </b>
                <span className="where"><a href={link} target="_blank" rel="noopener noreferrer">{link}</a></span>
              </div>
            </div>
          ))
        ) : (
          <p style={{ fontSize: ".8rem", color: "var(--gray2)", margin: "6px 0 0" }}>
            All portals share this address. To give each portal its own address, set <code>PORTAL_BASE_DOMAIN</code> (for example <code>tarvyxedutech.tarvyxmindsystems.com</code>) and add the four addresses to this Vercel project. Steps: README &gt; Portal addresses.
          </p>
        )}
      </section>

      <section className="card sys-card" style={{ marginBottom: 16 }} id="ai-tutor">
        <div className="sys-head">
          <span className="sys-ico"><Icon name="ai-tutor" size={22} /></span>
          <div><h2>AI Tutor</h2><p>Live class with Aggie (3D voice teacher) and the Prof. TarvyX chat</p></div>
          <span className={aiStatus.badgeClass} id="aiState">{aiStatus.badgeText}</span>
        </div>
        <div className="dest">
          <span className="sys-ico"><Icon name="video" size={20} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>
              Live class (Aggie server){" "}
              <span className={`tag ${aiStatus.liveOk === null ? "tag-gray" : aiStatus.liveOk ? "tag-green" : "tag-yellow"}`} id="aiLiveTag">
                {aiStatus.liveOk === null ? "…" : aiStatus.liveOk ? "Working" : "Not ready"}
              </span>
            </b>
            <span className="where" id="aiLiveText">{aiStatus.liveText}</span>
          </div>
        </div>
        <div className="dest">
          <span className="sys-ico"><Icon name="chat" size={20} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>
              Chat (Prof. TarvyX){" "}
              <span className={`tag ${aiStatus.chatOk === null ? "tag-gray" : aiStatus.chatOk ? "tag-green" : "tag-yellow"}`} id="aiChatTag">
                {aiStatus.chatOk === null ? "…" : aiStatus.chatOk ? "Working" : "Not ready"}
              </span>
            </b>
            <span className="where" id="aiChatText">{aiStatus.chatText}</span>
          </div>
        </div>
        <p style={{ fontSize: ".76rem", color: "var(--gray3)", margin: "10px 0 0" }}>
          Set up: <code>AGGIE_BACKEND_URL</code> + <code>AGGIE_SHARED_SECRET</code> for the live class, <code>GROQ_API_KEY</code> for the chat. Steps are in README &gt; AI Tutor.
        </p>
      </section>

      <section className="card sys-card" style={{ marginBottom: 16 }} id="download-backup">
        <div className="sys-head">
          <span className="sys-ico"><Icon name="download" size={22} /></span>
          <div><h2>Download a backup</h2><p>The whole database as one file you keep, ready to restore into any new database</p></div>
          <span className="sys-state tag tag-purple"><Icon name="lock" size={13} /> Master Admins only</span>
        </div>
        <p className="dl-note">
          <Icon name="shield" size={15} />{" "}
          <span>
            The file holds every student, teacher, parent and admin record. Keep it private: store it somewhere safe and never share it.{" "}
            <b>Every download is recorded below and in the Activity log</b> with who downloaded it, when, and from which network address.
          </span>
        </p>
        <div className="dl-actions">
          <form method="post" action="/admin/system/download-backup" className="dl-form" data-no-spa="1" onSubmit={() => handleDownloadSubmit("1")}>
            <input type="hidden" name="files" value="1" />
            <button className="btn btn-purple btn-sm" type="submit" disabled={downloading === "1"}>
              <Icon name="download" size={15} /> <span>{downloading === "1" ? "Preparing your backup..." : "Download database + uploaded files"}</span>
            </button>
          </form>
          <form method="post" action="/admin/system/download-backup" className="dl-form" data-no-spa="1" onSubmit={() => handleDownloadSubmit("0")}>
            <input type="hidden" name="files" value="0" />
            <button className="btn btn-ghost btn-sm" type="submit" disabled={downloading === "0"}>
              <Icon name="database" size={15} /> <span>{downloading === "0" ? "Preparing your backup..." : "Database only (smaller)"}</span>
            </button>
          </form>
        </div>
        <p className="dl-sub">
          You get a <code>.zip</code> with <code>tarvyx.db</code> (opens in the free &quot;DB Browser for SQLite&quot;) and the uploaded files, plus <code>RESTORE.txt</code> explaining how to load it back. Large databases can take up to a minute to prepare.
        </p>

        <h3 style={{ fontSize: ".86rem", margin: "16px 0 6px", color: "var(--white)" }}>Recent downloads and restores</h3>
        <div style={{ overflowX: "auto" }}>
          <table className="runs">
            <thead><tr><th>When ({schoolTzShort})</th><th>Who</th><th>What happened</th></tr></thead>
            <tbody>
              {downloads.length > 0 ? (
                downloads.map((d, idx) => (
                  <tr key={d.id ?? idx}>
                    <td className="mono">{String(d.created_at || "").slice(0, 16)}</td>
                    <td><b>{d.actor_name}</b></td>
                    <td className="det">
                      {String(d.action || "").startsWith("restore") ? (
                        <span className="tag tag-purple">restore</span>
                      ) : (
                        <span className="tag tag-blue">download</span>
                      )}{" "}
                      {String(d.action || "").endsWith("_failed") && <span className="tag tag-coral">failed</span>}{" "}
                      {d.detail}
                    </td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={3} style={{ textAlign: "center", color: "var(--gray3)", padding: 16 }}>No downloads yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card sys-card" style={{ marginBottom: 16 }} id="restore-backup">
        <div className="sys-head">
          <span className="sys-ico"><Icon name="upload" size={22} /></span>
          <div><h2>Restore a backup</h2><p>Replace ALL the data on this site with a backup file: for moving to a new hosting account, or undoing a mistake</p></div>
          <span className="sys-state tag tag-coral"><Icon name="lock" size={13} /> Master Admins only</span>
        </div>
        <p className="dl-note rs-warn">
          <Icon name="triangle-alert" size={15} />{" "}
          <span>
            <b>Everything currently on this site is replaced</b> by the backup: accounts, classes, timetable, attendance, homework, bills, logs. Afterwards everyone signs in with the passwords from the backup. It&apos;s all-or-nothing: if anything goes wrong, nothing is changed.
          </span>
        </p>
        <form method="post" action="/admin/system/restore" encType="multipart/form-data" className="rs-form" id="rs-form" onSubmit={handleRestoreSubmit}>
          <label className="rs-file">
            <span>Backup file</span>
            <input type="file" name="backup" accept=".zip,.db,application/zip" required />
            <small>The <code>.zip</code> from “Download a backup” (or a <code>tarvyx.db</code>). Up to 4 MB on the live site: for a bigger backup, use “Database only”.</small>
          </label>
          <label className="rs-check">
            <input type="checkbox" name="have_copy" value="1" required />{" "}
            <span>I have downloaded a backup of the <b>current</b> data first (button above), in case I need it back.</span>
          </label>
          <label className="rs-confirm">
            <span>Type <b>RESTORE</b> to confirm</span>
            <input type="text" name="confirm_text" autoComplete="off" placeholder="RESTORE" required pattern="[Rr][Ee][Ss][Tt][Oo][Rr][Ee]" />
          </label>
          <button className="btn btn-sm rs-btn" type="submit"><Icon name="upload" size={15} /> <span>Restore this backup</span></button>
        </form>
      </section>

      <section className="card sys-card" style={{ marginBottom: 16 }}>
        <div className="sys-head">
          <span className="sys-ico"><Icon name="database-backup" size={22} /></span>
          <div><h2>Automatic backups</h2><p>{schedule} · plus a change log of every event</p></div>
          <span className={`sys-state tag ${backupReady ? "tag-green" : "tag-yellow"}`}>
            <span className={`pulse ${backupReady ? "" : "off"}`} />{backupReady ? "On" : "Not set up"}
          </span>
        </div>

        <div className="dest">
          <span className="sys-ico"><Icon name="cloud" size={20} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>Google Cloud SQL <span className={`tag ${targets.gcp?.ready ? "tag-green" : "tag-gray"}`}>{targets.gcp?.ready ? "Connected" : "Not set up"}</span></b>
            <span className="where">
              {targets.gcp?.ready ? (
                <>{targets.gcp.where} — full copy of every table, refreshed each run; change log kept forever</>
              ) : (
                <>Add <code>{targets.gcp?.need}</code> to turn it on</>
              )}
            </span>
          </div>
        </div>
        <div className="dest">
          <span className="sys-ico"><Icon name="table" size={20} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>AWS S3 + Athena <span className={`tag ${targets.aws?.ready ? "tag-green" : "tag-gray"}`}>{targets.aws?.ready ? "Connected" : "Not set up"}</span></b>
            <span className="where">
              {targets.aws?.ready ? (
                <>{targets.aws.where} — a dated snapshot of every table you can query with SQL, the change log and all uploaded files</>
              ) : (
                <>Add <code>{targets.aws?.need}</code> to turn it on</>
              )}
            </span>
          </div>
        </div>
        {!cronReady && (
          <p style={{ fontSize: ".78rem", color: "var(--coral)", margin: "10px 0 0" }}>
            <Icon name="circle-alert" size={14} /> Add a <code>CRON_SECRET</code> environment variable in Vercel so the nightly backup can run.
          </p>
        )}

        <form method="post" action="/admin/system/backup" className="sys-actions" onSubmit={() => setBackingUp(true)}>
          <button className="btn btn-purple btn-sm" type="submit" disabled={!backupReady || backingUp}>
            <Icon name="cloud-upload" size={15} /> <span>{backingUp ? "Backing up..." : "Back up now"}</span>
          </button>
        </form>

        <h3 style={{ fontSize: ".86rem", margin: "18px 0 6px", color: "var(--white)" }}>Recent backups</h3>
        <div style={{ overflowX: "auto" }}>
          <table className="runs">
            <thead><tr><th>Started ({schoolTzShort})</th><th>Destination</th><th>How</th><th>Result</th><th>Data</th><th>Details</th></tr></thead>
            <tbody>
              {runs.length > 0 ? (
                runs.map((r, idx) => (
                  <tr key={r.id ?? idx}>
                    <td className="mono">{String(r.started_at || "").slice(0, 16)}</td>
                    <td>{TARGET_LABELS[r.target] || r.target}</td>
                    <td>{TRIGGER_LABELS[r.trigger] || r.trigger}</td>
                    <td><span className={`tag ${r.status === "ok" ? "tag-green" : r.status === "failed" ? "tag-coral" : "tag-yellow"}`}>{r.status}</span></td>
                    <td>{r.tables} tables · {r.row_count} rows{r.files ? ` · ${r.files} files` : ""}</td>
                    <td className="det">{r.detail}</td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--gray3)", padding: 16 }}>No backups yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card sys-card">
        <div className="sys-head">
          <span className="sys-ico"><Icon name="history" size={22} /></span>
          <div><h2>Change log</h2><p>Every add, edit and delete in the app is recorded and shipped with each backup (passwords are never included)</p></div>
          {changeTotal != null && <span className="sys-state tag tag-purple">{changeTotal} events</span>}
        </div>
        {changeTotal == null ? (
          <p style={{ fontSize: ".82rem", color: "var(--gray3)", margin: 0 }}>
            The change log runs on PostgreSQL. It switches on automatically when the app uses a PostgreSQL database (Neon on Vercel, or PostgreSQL on your PC).
          </p>
        ) : changes.length > 0 ? (
          changes.map((c, idx) => (
            <div key={c.id ?? idx} className="chg">
              <span className={`tag ${OP_TAG[c.operation] || "tag-gray"}`}>{OP_LABEL[c.operation] || c.operation}</span>
              <span>
                {String(c.table_name || "").replace(/_/g, " ")}
                {c.row_id && <span className="mono" style={{ color: "var(--gray3)" }}> #{c.row_id}</span>}
              </span>
              <time>{String(c.changed_at || "").slice(0, 19)}</time>
            </div>
          ))
        ) : (
          <p style={{ fontSize: ".82rem", color: "var(--gray3)", margin: 0 }}>No changes recorded yet.</p>
        )}
      </section>
    </AdminLayout>
  );
}
