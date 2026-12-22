import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import { PriorityTag, StatusTag } from "@/components/TicketUI";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function AdminTicketsPage({ payload }: { payload: SpaPayload }) {
  const { navigateTo } = useSpa();
  const ctx = payload.context || {};
  const total = Number(ctx.total || 0);
  const q = (ctx.q || "") as string;
  const fStatus = (ctx.f_status || "") as string;
  const fRole = (ctx.f_role || "") as string;
  const fCategory = (ctx.f_category || "") as string;
  const fPriority = (ctx.f_priority || "") as string;
  const statuses = (ctx.statuses || []) as string[];
  const categories = (ctx.categories || []) as string[];
  const priorities = (ctx.priorities || []) as string[];
  const tickets = (ctx.tickets || []) as any[];
  const pg = Number(ctx.pg || 1);
  const totalPages = Number(ctx.total_pages || 1);

  const qs = `&status=${encodeURIComponent(fStatus)}&role=${encodeURIComponent(fRole)}&category=${encodeURIComponent(fCategory)}&priority=${encodeURIComponent(fPriority)}&q=${encodeURIComponent(q)}`;

  return (
    <AdminLayout title="Support Tickets" page="tickets" context={ctx} assetV={payload.globals?.asset_v}>
      <style>{`
.at-table{width:100%;border-collapse:collapse;font-size:.84rem;}
.at-table th{text-align:left;padding:8px;color:var(--gray3);font-size:.68rem;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid var(--border);white-space:nowrap;}
.at-table td{padding:11px 8px;border-bottom:1px solid var(--border);vertical-align:middle;white-space:nowrap;}
.at-table tr.row:hover{background:var(--bg3);cursor:pointer;}
.at-filters{display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:4px;}
.at-filters .fld{min-width:140px;}
.at-filters label{display:block;font-size:.68rem;color:var(--gray3);text-transform:uppercase;margin-bottom:4px;}
.at-pager{display:flex;gap:8px;align-items:center;justify-content:center;margin-top:16px;}
.at-pager a, .at-pager span{padding:6px 12px;border-radius:8px;border:1px solid var(--border);font-size:.8rem;text-decoration:none;color:var(--gray1);}
.at-pager a:hover{border-color:var(--purple);color:var(--purple);}
.at-pager .cur{background:var(--purple);color:#fff;border-color:transparent;}
      `}</style>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-head-left"><Icon name="activity-history" size={28} /> Support Tickets ({total})</div>
        </div>
        <form method="get" action="/admin/tickets" className="at-filters">
          <div className="fld"><label>Search</label><input className="inp" name="q" defaultValue={q} placeholder="Ticket ID, name, or subject" /></div>
          <div className="fld">
            <label>Status</label>
            <select className="inp" name="status" defaultValue={fStatus}>
              <option value="">All</option>
              {statuses.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div className="fld">
            <label>Role</label>
            <select className="inp" name="role" defaultValue={fRole}>
              <option value="">All</option>
              {["student", "teacher", "parent"].map((r) => (
                <option key={r} value={r}>{r.charAt(0).toUpperCase() + r.slice(1)}</option>
              ))}
            </select>
          </div>
          <div className="fld">
            <label>Category</label>
            <select className="inp" name="category" defaultValue={fCategory}>
              <option value="">All</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="fld">
            <label>Priority</label>
            <select className="inp" name="priority" defaultValue={fPriority}>
              <option value="">All</option>
              {priorities.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>
          <div className="fld"><button className="btn btn-purple btn-sm" type="submit">Filter</button></div>
          {(q || fStatus || fRole || fCategory || fPriority) && (
            <div className="fld"><a href="/admin/tickets" className="btn btn-ghost btn-sm" style={{ textDecoration: "none", display: "inline-flex" }}>Clear</a></div>
          )}
        </form>
      </div>

      <div className="card">
        <div style={{ overflowX: "auto" }}>
          <table className="at-table">
            <thead>
              <tr>
                <th>Ticket ID</th><th>User</th><th>Role</th><th>Email</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Created</th><th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length > 0 ? (
                tickets.map((t) => (
                  <tr key={t.id} className="row" onClick={() => navigateTo(`/admin/tickets/${t.id}`)}>
                    <td style={{ fontWeight: 700, color: "var(--purple)" }}>{t.ticket_no}</td>
                    <td>{t.user_name}</td>
                    <td><span className="tag tag-purple">{t.user_role}</span></td>
                    <td style={{ color: "var(--gray3)" }}>{t.user_email}</td>
                    <td>{t.subject}</td>
                    <td>{t.category}</td>
                    <td><PriorityTag priority={t.priority} /></td>
                    <td><StatusTag status={t.status} /></td>
                    <td style={{ color: "var(--gray3)" }}>{String(t.created_at || "").slice(0, 16)}</td>
                    <td style={{ color: "var(--gray3)" }}>{String(t.updated_at || "").slice(0, 16)}</td>
                  </tr>
                ))
              ) : (
                <tr><td colSpan={10} style={{ textAlign: "center", padding: 26, color: "var(--gray3)" }}>No tickets match these filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="at-pager">
            {pg > 1 && <a href={`/admin/tickets?pg=${pg - 1}${qs}`}>‹ Prev</a>}
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) =>
              p === pg ? <span key={p} className="cur">{p}</span> : <a key={p} href={`/admin/tickets?pg=${p}${qs}`}>{p}</a>
            )}
            {pg < totalPages && <a href={`/admin/tickets?pg=${pg + 1}${qs}`}>Next ›</a>}
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export function AdminTicketDetailPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const ticket = (ctx.ticket || {}) as any;
  const msgs = (ctx.msgs || []) as any[];
  const statuses = (ctx.statuses || []) as string[];
  const admins = (ctx.admins || []) as any[];

  return (
    <AdminLayout title={ticket.ticket_no || "Ticket"} page="tickets" context={ctx} assetV={payload.globals?.asset_v}>
      <style>{`
.hd-msg{max-width:80%;margin-bottom:14px;}
.hd-msg.mine{margin-left:auto;}
.hd-msg.internal{max-width:100%;}
.hd-bubble{border-radius:14px;padding:11px 15px;font-size:.86rem;line-height:1.55;border:1px solid var(--border);}
.hd-bubble.mine{background:var(--purple);color:#fff;border-color:transparent;}
.hd-bubble.theirs{background:var(--card);color:var(--gray1);}
.hd-bubble.internal{background:var(--yellow-lt);border:1px dashed var(--yellow);color:var(--gray1);}
.hd-meta{font-size:.68rem;color:var(--gray3);margin-top:4px;}
.hd-msg.mine .hd-meta{text-align:right;}
.at-side-field{margin-bottom:14px;}
.at-side-field label{display:block;font-size:.68rem;color:var(--gray3);text-transform:uppercase;margin-bottom:5px;}
      `}</style>

      <div className="g2" style={{ alignItems: "start", gridTemplateColumns: "2fr 1fr" }}>
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div className="card-head-left">{ticket.ticket_no} — {ticket.subject}</div>
                <div style={{ fontSize: ".76rem", color: "var(--gray3)", marginTop: 4 }}>
                  {ticket.category} · <PriorityTag priority={ticket.priority} /> · Opened {String(ticket.created_at || "").slice(0, 16)}
                </div>
              </div>
              <StatusTag status={ticket.status} />
            </div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="activity-history" size={28} /> Conversation</div></div>
            <div style={{ display: "flex", flexDirection: "column", maxHeight: 520, overflowY: "auto", padding: "6px 2px" }}>
              {msgs.map((m, idx) => {
                if (m.is_internal) {
                  return (
                    <div key={m.id ?? idx} className="hd-msg internal">
                      <div className="hd-bubble internal">
                        <Icon name="change-password" size={18} /> <strong>Internal note</strong> — {m.message}
                      </div>
                      <div className="hd-meta">{m.sender_name} · {String(m.created_at || "").slice(0, 16)}</div>
                    </div>
                  );
                }
                const mine = m.sender_role === "admin";
                return (
                  <div key={m.id ?? idx} className={`hd-msg ${mine ? "mine" : ""}`}>
                    <div className={`hd-bubble ${mine ? "mine" : "theirs"}`}>
                      {m.message}
                      {m.attachment_path && (
                        <div style={{ marginTop: 6 }}>
                          <a href={m.attachment_path} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "underline", fontSize: ".78rem" }}>
                            <Icon name="activity-history" size={18} /> {m.attachment_name}
                          </a>
                        </div>
                      )}
                    </div>
                    <div className="hd-meta">
                      {mine ? m.sender_name : `${m.sender_name} (${ticket.user_role})`} · {String(m.created_at || "").slice(0, 16)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="edit-student" size={28} /> Reply</div></div>
            <form method="post" action={`/admin/tickets/${ticket.id}/reply`} encType="multipart/form-data">
              <textarea className="inp" name="message" rows={3} placeholder="Type your reply to the user..." required />
              <div style={{ display: "flex", gap: 14, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
                <input type="file" name="file" />
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: ".8rem", color: "var(--gray2)", cursor: "pointer" }}>
                  <input type="checkbox" name="is_internal" value="1" /> <Icon name="change-password" size={18} /> Internal note only (not visible to user)
                </label>
                <button className="btn btn-purple btn-sm" type="submit" style={{ marginLeft: "auto" }}>Send</button>
              </div>
            </form>
          </div>
        </div>

        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="student" size={28} /> User</div></div>
            <div className="at-side-field"><label>Name</label>{ticket.user_name}</div>
            <div className="at-side-field"><label>Role</label><span className="tag tag-purple">{ticket.user_role}</span></div>
            <div className="at-side-field"><label>Email</label>{ticket.user_email}</div>
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="admin-management" size={28} /> Manage Ticket</div></div>
            <form method="post" action={`/admin/tickets/${ticket.id}/status`} className="at-side-field">
              <label>Status</label>
              <select
                className="inp"
                name="status"
                defaultValue={ticket.status}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
              >
                {statuses.map((st) => <option key={st} value={st}>{st}</option>)}
              </select>
            </form>
            <form method="post" action={`/admin/tickets/${ticket.id}/assign`} className="at-side-field">
              <label>Assign To</label>
              <select
                className="inp"
                name="admin_id"
                data-searchable
                defaultValue={ticket.assigned_admin_id ? String(ticket.assigned_admin_id) : ""}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
              >
                <option value="">— Unassigned —</option>
                {admins.map((ad) => <option key={ad.id} value={String(ad.id)}>{ad.full_name}</option>)}
              </select>
            </form>
          </div>

          {ticket.status !== "Closed" ? (
            <form method="post" action={`/admin/tickets/${ticket.id}/status`}>
              <input type="hidden" name="status" value="Closed" />
              <button className="btn btn-ghost" style={{ width: "100%" }} type="submit">
                <Icon name="change-password" size={20} /> Close Ticket
              </button>
            </form>
          ) : (
            <form method="post" action={`/admin/tickets/${ticket.id}/status`}>
              <input type="hidden" name="status" value="Open" />
              <button className="btn btn-purple" style={{ width: "100%" }} type="submit">
                <Icon name="change-password" size={20} /> Reopen Ticket
              </button>
            </form>
          )}
        </div>
      </div>
      <a href="/admin/tickets" style={{ display: "inline-block", marginTop: 14, color: "var(--purple)", fontSize: ".86rem", textDecoration: "none" }}>
        ← Back to All Tickets
      </a>
    </AdminLayout>
  );
}
