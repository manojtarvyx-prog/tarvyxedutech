import React, { useEffect, useRef, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

const STATUS_LABEL: Record<string, string> = {
  published: "Sent",
  scheduled: "Scheduled",
  draft: "Draft",
  cancelled: "Cancelled",
};

export function AdminNotificationsPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const tab = (ctx.tab || "all") as string;
  const msg = ctx.msg as string | undefined;
  const counts = (ctx.counts || { all: 0, sent: 0, scheduled: 0, drafts: 0 }) as Record<string, number>;
  const q = (ctx.q || "") as string;
  const audience = (ctx.audience || "") as string;
  const audiences = (ctx.audiences || {}) as Record<string, string>;
  const tones = (ctx.tones || {}) as Record<string, string>;
  const dateFrom = (ctx.date_from || "") as string;
  const dateTo = (ctx.date_to || "") as string;
  const filtered = Boolean(ctx.filtered);
  const notices = (ctx.notices || []) as any[];
  const nowLocal = (ctx.now_local || "") as string;
  const schoolTzShort = (ctx.school_tz_short || "IST") as string;
  const ed = ctx.editing?.id ? ctx.editing : null;

  const initialMode =
    ed && ed.status === "scheduled"
      ? "schedule"
      : ed && (ed.status === "draft" || ed.status === "cancelled")
        ? "draft"
        : "send";

  const [bodyText, setBodyText] = useState<string>(ed?.body || "");
  const [actionMode, setActionMode] = useState<string>(initialMode);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ed && msg) titleRef.current?.form?.reset();
    setBodyText(ed?.body || "");
    const nextMode =
      ed && ed.status === "scheduled"
        ? "schedule"
        : ed && (ed.status === "draft" || ed.status === "cancelled")
          ? "draft"
          : "send";
    setActionMode(nextMode);
    if (ed || window.location.hash === "#composer") {
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [ed?.id, ed?.body, ed?.status, msg, counts.all]);

  const submitLabel =
    actionMode === "schedule"
      ? "Schedule notification"
      : actionMode === "draft"
        ? "Save draft"
        : ed
          ? "Save and send"
          : "Send notification";

  const curTone = ed && ed.color && ed.color in tones ? ed.color : "#8B5CF6";
  const tabs: [string, string][] = [
    ["all", "All"],
    ["sent", "Sent"],
    ["scheduled", "Scheduled"],
    ["drafts", "Drafts"],
  ];

  return (
    <AdminLayout title="Notifications" page="notifications" context={ctx} assetV={payload.globals?.asset_v}>
      <div className="nt-head">
        <div>
          <h1 className="page-title">Notifications</h1>
          <p className="nt-sub">Send, schedule and manage notices for students, teachers and parents. Only sent notices are visible to them.</p>
        </div>
        <a className="btn btn-purple" href={`/admin/notifications?tab=${tab}#composer`} data-no-loader>
          <Icon name="plus" size={16} /> New notification
        </a>
      </div>

      {msg && (
        <div className="nt-flash" role="status">
          <Icon name="circle-check" size={16} /> {msg}
        </div>
      )}

      <div className="nt-grid">
        <section className="card nt-list-card">
          <nav className="nt-tabs" aria-label="Notification lists">
            {tabs.map(([key, label]) => (
              <a
                key={key}
                href={`/admin/notifications?tab=${key}`}
                className={`nt-tab ${tab === key ? "is-active" : ""}`}
                aria-current={tab === key ? "page" : undefined}
              >
                {label} <span className="nt-count">{counts[key] ?? 0}</span>
              </a>
            ))}
          </nav>

          <form className="nt-filters" method="get" action="/admin/notifications" role="search">
            <input type="hidden" name="tab" value={tab} />
            <label className="nt-search">
              <Icon name="search" size={16} />
              <input className="inp" type="search" name="q" defaultValue={q} placeholder="Search title, message or sender" aria-label="Search notifications" />
            </label>
            <select className="inp" name="audience" aria-label="Audience" defaultValue={audience}>
              <option value="">All audiences</option>
              {Object.entries(audiences).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <label className="nt-date"><span>From</span><input className="inp" type="date" name="date_from" defaultValue={dateFrom} /></label>
            <label className="nt-date"><span>To</span><input className="inp" type="date" name="date_to" defaultValue={dateTo} /></label>
            <button className="btn btn-ghost" type="submit"><Icon name="filter" size={15} /> Filter</button>
            {filtered && <a className="nt-clear" href={`/admin/notifications?tab=${tab}`}>Clear</a>}
          </form>

          <ul className="nt-list">
            {notices.length > 0 ? (
              notices.map((n) => (
                <li key={n.id} className={`nt-item st-${n.status}`}>
                  <span className="nt-dot" style={{ background: n.color || "#8B5CF6" }} aria-hidden="true" />
                  <div className="nt-body">
                    <div className="nt-title-row">
                      <strong className="nt-title">{n.title}</strong>
                      <span className={`nt-status nt-status--${n.status}`}>{STATUS_LABEL[n.status] || n.status}</span>
                      <span className="nt-aud">{audiences[n.audience] || n.audience}</span>
                    </div>
                    {n.body && <p className="nt-text">{n.body}</p>}
                    <div className="nt-meta">
                      {n.status === "scheduled" ? (
                        <><Icon name="calendar-clock" size={14} /> Goes out {String(n.scheduled_at || "").replace("T", " at ")}</>
                      ) : n.status === "published" ? (
                        <><Icon name="send" size={14} /> Sent {n.posted_on}</>
                      ) : n.status === "cancelled" ? (
                        <><Icon name="ban" size={14} /> Cancelled{n.scheduled_at ? ` (was ${String(n.scheduled_at).replace("T", " at ")})` : ""}</>
                      ) : (
                        <><Icon name="file-text" size={14} /> Draft</>
                      )}
                      {" · by "}{n.created_by || "Admin"}
                      {n.updated_on ? ` · edited ${String(n.updated_on).slice(0, 16)}${n.updated_by ? ` by ${n.updated_by}` : ""}` : ""}
                    </div>
                    {(n.status === "scheduled" || n.status === "cancelled") && (
                      <details className="nt-resched">
                        <summary>
                          <Icon name="clock" size={14} /> {n.status === "scheduled" ? "Reschedule" : "Schedule again"}
                        </summary>
                        <form method="post" action={`/admin/notifications/${n.id}/reschedule`} className="nt-inline">
                          <input
                            className="inp"
                            type="datetime-local"
                            name="schedule_at"
                            min={nowLocal}
                            defaultValue={n.scheduled_at && n.scheduled_at > nowLocal ? n.scheduled_at : ""}
                            required
                            aria-label="New date and time"
                          />
                          <button className="btn btn-purple btn-xs" type="submit">Save time</button>
                        </form>
                      </details>
                    )}
                  </div>
                  <div className="nt-actions">
                    <a className="nt-act" href={`/admin/notifications?tab=${tab}&edit=${n.id}#composer`} title="Edit" aria-label={`Edit ${n.title}`} data-no-loader>
                      <Icon name="pencil" size={16} />
                    </a>
                    <form method="post" action={`/admin/notifications/${n.id}/duplicate`}>
                      <button className="nt-act" type="submit" title="Duplicate" aria-label={`Duplicate ${n.title}`}>
                        <Icon name="copy" size={16} />
                      </button>
                    </form>
                    {n.status === "scheduled" && (
                      <form
                        method="post"
                        action={`/admin/notifications/${n.id}/cancel`}
                        onSubmit={(e) => {
                          if (!window.confirm("Cancel this scheduled notification? It will be kept in Drafts.")) e.preventDefault();
                        }}
                      >
                        <button className="nt-act" type="submit" title="Cancel scheduled send" aria-label="Cancel scheduled send">
                          <Icon name="ban" size={16} />
                        </button>
                      </form>
                    )}
                    <form
                      method="post"
                      action={`/admin/notifications/${n.id}/delete?tab=${tab}`}
                      onSubmit={(e) => {
                        if (!window.confirm("Delete this notification for good?")) e.preventDefault();
                      }}
                    >
                      <button className="nt-act nt-act--danger" type="submit" title="Delete" aria-label={`Delete ${n.title}`}>
                        <Icon name="trash-2" size={16} />
                      </button>
                    </form>
                  </div>
                </li>
              ))
            ) : (
              <li className="nt-empty">
                <Icon name="bell" size={22} />
                <strong>
                  {filtered
                    ? "Nothing matches these filters"
                    : tab === "scheduled"
                      ? "Nothing scheduled"
                      : tab === "drafts"
                        ? "No drafts"
                        : "No notifications yet"}
                </strong>
                <span>
                  {filtered
                    ? "Try a different word or clear the filters."
                    : "Write one on the right: send it now, schedule it, or keep it as a draft."}
                </span>
              </li>
            )}
          </ul>
        </section>

        <section className="card nt-composer" id="composer">
          <div className="nt-composer-head">
            <h2>{ed ? "Edit notification" : "New notification"}</h2>
            {ed && <a className="nt-clear" href={`/admin/notifications?tab=${tab}`}>Cancel editing</a>}
          </div>
          <form
            key={ed ? `edit-${ed.id}` : "new"}
            method="post"
            action={ed ? `/admin/notifications/${ed.id}/update` : "/admin/notifications"}
            className="nt-form"
            id="ntForm"
          >
            <div className="field">
              <label htmlFor="ntTitle">Title</label>
              <input ref={titleRef} className="inp" id="ntTitle" name="title" maxLength={140} required defaultValue={ed?.title || ""} placeholder="e.g. Holiday on Friday" />
            </div>
            <div className="field">
              <label htmlFor="ntBody">Message</label>
              <textarea
                className="inp"
                id="ntBody"
                name="body"
                rows={4}
                maxLength={2000}
                placeholder="What should people know?"
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
              />
              <small className="nt-hint"><span id="ntChars">{bodyText.length}</span>/2000</small>
            </div>
            <div className="field">
              <label>Send to</label>
              <div className="nt-chips" role="radiogroup">
                {Object.entries(audiences).map(([k, v]) => (
                  <label key={k} className="nt-chip">
                    <input type="radio" name="audience" value={k} defaultChecked={(ed?.audience || "all") === k} />
                    <span>{v}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Label</label>
              <div className="nt-chips" role="radiogroup">
                {Object.entries(tones).map(([c, v]) => (
                  <label key={c} className="nt-chip">
                    <input type="radio" name="color" value={c} defaultChecked={curTone === c} />
                    <span><i style={{ background: c }} />{v}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="field">
              <label>When</label>
              <div className="nt-chips" role="radiogroup">
                <label className="nt-chip">
                  <input type="radio" name="action" value="send" checked={actionMode === "send"} onChange={() => setActionMode("send")} />
                  <span><Icon name="send" size={14} /> {!ed || ed.status !== "published" ? "Send now" : "Keep sent"}</span>
                </label>
                <label className="nt-chip">
                  <input type="radio" name="action" value="schedule" checked={actionMode === "schedule"} onChange={() => setActionMode("schedule")} />
                  <span><Icon name="calendar-clock" size={14} /> Schedule</span>
                </label>
                <label className="nt-chip">
                  <input type="radio" name="action" value="draft" checked={actionMode === "draft"} onChange={() => setActionMode("draft")} />
                  <span><Icon name="file-text" size={14} /> Save draft</span>
                </label>
              </div>
              <div className="nt-when" id="ntWhen" hidden={actionMode !== "schedule"}>
                <input
                  className="inp"
                  type="datetime-local"
                  name="schedule_at"
                  id="ntAt"
                  min={nowLocal}
                  defaultValue={ed?.scheduled_at && ed.scheduled_at > nowLocal ? ed.scheduled_at : ""}
                  required={actionMode === "schedule"}
                  aria-label="Date and time"
                />
                <small className="nt-hint">School time ({schoolTzShort}). It goes out by itself at this time.</small>
              </div>
            </div>
            <button className="btn btn-purple nt-submit" type="submit" id="ntSubmit">{submitLabel}</button>
          </form>
        </section>
      </div>

      <style>{`
.nt-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:18px;flex-wrap:wrap}
.nt-head .page-title{margin:0}
.nt-sub{margin:4px 0 0;color:var(--gray3);font-size:.88rem}
.nt-flash{display:flex;align-items:center;gap:8px;padding:10px 14px;margin-bottom:16px;border:1px solid #BBE5C8;background:#EFFAF2;color:#166534;border-radius:6px;font-size:.88rem}
html[data-theme="dark"] .nt-flash{background:rgba(22,163,74,.12);border-color:rgba(22,163,74,.3);color:#86EFAC}
.nt-grid{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:18px;align-items:start}
.nt-tabs{display:flex;gap:4px;border-bottom:1px solid var(--border);margin:-4px 0 14px;overflow-x:auto}
.nt-tab{padding:10px 12px;color:var(--gray3);text-decoration:none;font-weight:600;font-size:.88rem;border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap}
.nt-tab.is-active{color:var(--white);border-bottom-color:var(--coral)}
.nt-count{display:inline-block;min-width:20px;padding:0 6px;border-radius:10px;background:var(--bg);font-size:.72rem;text-align:center;margin-left:4px}
.nt-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}
.nt-search{flex:1 1 220px;position:relative;display:flex;align-items:center}
.nt-search svg{position:absolute;left:10px;color:var(--gray3)}
.nt-search .inp{padding-left:32px;width:100%}
.nt-filters select{flex:0 1 150px}
.nt-date{display:flex;flex-direction:column;font-size:.7rem;color:var(--gray3);gap:2px}
.nt-date .inp{padding:7px 8px}
.nt-clear{font-size:.84rem;color:var(--coral2);font-weight:600;align-self:center}
.nt-list{list-style:none;margin:0;padding:0}
.nt-item{display:flex;gap:12px;padding:14px 0;border-top:1px solid var(--border)}
.nt-dot{width:10px;height:10px;border-radius:50%;margin-top:6px;flex:none}
.nt-body{flex:1;min-width:0}
.nt-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.nt-title{color:var(--white);font-size:.95rem}
.nt-status,.nt-aud{font-size:.7rem;font-weight:600;padding:2px 8px;border-radius:4px;background:var(--bg);color:var(--gray3)}
.nt-status--published{background:#EAF6EE;color:#15803D}
.nt-status--scheduled{background:#FFF1E7;color:#B8460A}
.nt-status--draft{background:#EEF1F6;color:#475467}
.nt-status--cancelled{background:#FDECEC;color:#B42318}
html[data-theme="dark"] .nt-status--published{background:rgba(22,163,74,.15);color:#86EFAC}
html[data-theme="dark"] .nt-status--scheduled{background:rgba(232,89,12,.16);color:#F5A06B}
html[data-theme="dark"] .nt-status--draft{background:rgba(255,255,255,.08);color:#C9D0DE}
html[data-theme="dark"] .nt-status--cancelled{background:rgba(220,38,38,.15);color:#FCA5A5}
.nt-text{margin:4px 0;color:var(--gray3);font-size:.86rem;white-space:pre-line;overflow-wrap:anywhere}
.nt-meta{font-size:.75rem;color:var(--gray3);display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.nt-resched{margin-top:6px;font-size:.82rem}
.nt-resched summary{cursor:pointer;color:var(--coral2);font-weight:600;display:inline-flex;gap:4px;align-items:center}
.nt-inline{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.nt-actions{display:flex;gap:2px;align-items:flex-start;flex:none}
.nt-actions form{margin:0}
.nt-act{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:6px;border:1px solid transparent;background:none;color:var(--gray3);cursor:pointer}
.nt-act:hover{background:var(--bg);border-color:var(--border);color:var(--white)}
.nt-act--danger:hover{color:#DC2626}
.nt-empty{display:flex;flex-direction:column;align-items:center;gap:6px;padding:40px 10px;color:var(--gray3);text-align:center;border-top:1px solid var(--border)}
.nt-empty strong{color:var(--white)}
.nt-composer{position:sticky;top:84px}
.nt-composer-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px}
.nt-composer-head h2{font-size:1.1rem;margin:0}
.nt-hint{display:block;color:var(--gray3);font-size:.72rem;margin-top:4px}
.nt-chips{display:flex;gap:6px;flex-wrap:wrap}
.nt-chip input{position:absolute;opacity:0;width:1px;height:1px}
.nt-chip span{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:6px;font-size:.82rem;cursor:pointer;color:var(--gray3)}
.nt-chip span i{width:9px;height:9px;border-radius:50%}
.nt-chip input:checked + span{border-color:var(--coral);color:var(--white);background:var(--coral-lt)}
.nt-chip input:focus-visible + span{outline:2px solid var(--coral);outline-offset:2px}
.nt-when{margin-top:8px}
.nt-submit{width:100%;justify-content:center;margin-top:4px}
@media (max-width:1100px){.nt-grid{grid-template-columns:minmax(0,1fr)}.nt-composer{position:static}}
@media (max-width:600px){.nt-item{flex-wrap:wrap}.nt-actions{width:100%;justify-content:flex-end;border-top:1px dashed var(--border);padding-top:6px}.nt-date{flex:1 1 40%}}
      `}</style>
    </AdminLayout>
  );
}
