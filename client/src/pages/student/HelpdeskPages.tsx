import React, { useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { PriorityTag, StatusTag } from "@/components/TicketUI";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function HelpdeskPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const [formOpen, setFormOpen] = useState(false);
  const categories: string[] = c.categories || [];
  const priorities: string[] = c.priorities || [];
  const tickets: any[] = c.tickets || [];

  return (
    <StudentLayout title="Help Desk" page="helpdesk" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>Help Desk</div>
          <button className="btn btn-purple btn-sm" type="button" onClick={() => setFormOpen((o) => !o)}>+ Create Ticket</button>
        </div>
        <p style={{ color: "var(--gray2)", fontSize: ".86rem", marginTop: 4 }}>Need assistance? Submit your query and our support team will get back to you.</p>
      </div>

      {formOpen && (
        <div className="card hd-form open" id="hdForm" style={{ marginBottom: 16 }}>
          <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>New Support Ticket</div></div>
          <form method="post" action="/helpdesk/create" encType="multipart/form-data">
            <div className="field"><label>Subject</label><input className="inp" name="subject" placeholder="Briefly describe your issue" required /></div>
            <div className="g2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div className="field">
                <label>Category</label>
                <select className="inp" name="category">{categories.map((cat) => <option key={cat} value={cat}>{cat}</option>)}</select>
              </div>
              <div className="field">
                <label>Priority</label>
                <select className="inp" name="priority">{priorities.map((p) => <option key={p} value={p}>{p}</option>)}</select>
              </div>
            </div>
            <div className="field"><label>Description</label><textarea className="inp" name="description" rows={4} placeholder="Give us the details..." required /></div>
            <div className="field"><label>Attachment (optional)</label><input className="inp" type="file" name="file" /></div>
            <button className="btn btn-purple" type="submit"><span className="ic-plain content-button-icon"><Icon name="community" size={15} /></span>Submit Ticket</button>
          </form>
        </div>
      )}

      <div className="card">
        <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>My Tickets</div></div>
        <div style={{ overflowX: "auto" }}>
          <table className="hd-table">
            <thead><tr><th>Ticket ID</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Last Updated</th></tr></thead>
            <tbody>
              {tickets.length > 0 ? tickets.map((t) => (
                <tr key={t.id} className="row" onClick={() => void navigateTo(`/helpdesk/${t.id}`)}>
                  <td style={{ fontWeight: 700, color: "var(--purple)" }}>
                    {t.ticket_no}
                    {t.user_unread ? <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: "var(--coral)", marginLeft: 6 }} /> : null}
                  </td>
                  <td>{t.subject}</td>
                  <td>{t.category}</td>
                  <td><PriorityTag priority={t.priority} /></td>
                  <td><StatusTag status={t.status} /></td>
                  <td style={{ color: "var(--gray3)" }}>{String(t.updated_at || "").slice(0, 16)}</td>
                </tr>
              )) : (
                <tr><td colSpan={6} style={{ textAlign: "center", padding: 26, color: "var(--gray3)" }}>No tickets yet — create one above if you ever need help!</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <style>{`
.hd-table{width:100%;border-collapse:collapse;font-size:.86rem;}
.hd-table th{text-align:left;padding:8px;color:var(--gray3);font-size:.7rem;text-transform:uppercase;letter-spacing:.05em;border-bottom:1px solid var(--border);}
.hd-table td{padding:12px 8px;border-bottom:1px solid var(--border);vertical-align:middle;}
.hd-table tr.row:hover{background:var(--bg3);cursor:pointer;}
      `}</style>
    </StudentLayout>
  );
}

export function HelpdeskDetailPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const ticket = c.ticket || {};
  const msgs: any[] = c.msgs || [];

  return (
    <StudentLayout title={ticket.ticket_no || "Ticket"} page="helpdesk" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="card" style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{ticket.ticket_no} · {ticket.category} · <PriorityTag priority={ticket.priority} /> priority</div>
          <div style={{ fontSize: "1.15rem", fontWeight: 700, marginTop: 4 }}>{ticket.subject}</div>
          <div style={{ fontSize: ".76rem", color: "var(--gray3)", marginTop: 4 }}>Opened {String(ticket.created_at || "").slice(0, 16)}{ticket.assigned_admin_name ? ` · Assigned to ${ticket.assigned_admin_name}` : ""}</div>
        </div>
        <StatusTag status={ticket.status} />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>Conversation</div></div>
        <div style={{ display: "flex", flexDirection: "column", maxHeight: 520, overflowY: "auto", padding: "6px 2px" }}>
          {msgs.map((m, i) => {
            const mine = m.sender_role === ticket.user_role;
            return (
              <div key={i} className={`hd-msg${mine ? " mine" : ""}`}>
                <div className={`hd-bubble ${mine ? "mine" : "theirs"}`}>
                  {m.message}
                  {m.attachment_path && (
                    <div style={{ marginTop: 6 }}>
                      <a href={m.attachment_path} target="_blank" rel="noopener noreferrer" data-no-spa style={{ color: "inherit", textDecoration: "underline", fontSize: ".78rem" }}>
                        <Icon name="paperclip" size={13} /> {m.attachment_name}
                      </a>
                    </div>
                  )}
                </div>
                <div className="hd-meta">{mine ? "You" : <><span className="ic-plain content-inline-icon"><Icon name="community" size={14} /></span>Support Team</>} · {String(m.created_at || "").slice(0, 16)}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>Reply</div></div>
        {ticket.status === "Closed" && <p style={{ fontSize: ".78rem", color: "var(--gray3)", marginBottom: 8 }}>This ticket is closed — sending a reply will automatically reopen it.</p>}
        <form method="post" action={`/helpdesk/${ticket.id}/reply`} encType="multipart/form-data">
          <textarea className="inp" name="message" rows={3} placeholder="Type your reply..." required />
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <input type="file" name="file" />
            <button className="btn btn-purple btn-sm" type="submit" style={{ marginLeft: "auto" }}><span className="ic-plain content-button-icon"><Icon name="community" size={15} /></span>Send Reply</button>
          </div>
        </form>
      </div>
      <a href="/helpdesk" style={{ display: "inline-block", marginTop: 14, color: "var(--purple)", fontSize: ".86rem", textDecoration: "none" }}>← Back to My Tickets</a>
      <style>{`
.hd-msg{max-width:78%;margin-bottom:14px;}
.hd-msg.mine{align-self:flex-end;margin-left:auto;}
.hd-bubble{border-radius:14px;padding:11px 15px;font-size:.86rem;line-height:1.55;border:1px solid var(--border);}
.hd-bubble.mine{background:var(--purple);color:#fff;border-color:transparent;}
.hd-bubble.theirs{background:var(--card);color:var(--gray1);}
.hd-meta{font-size:.68rem;color:var(--gray3);margin-top:4px;}
.hd-msg.mine .hd-meta{text-align:right;}
      `}</style>
    </StudentLayout>
  );
}
