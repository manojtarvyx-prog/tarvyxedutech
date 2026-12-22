import React, { useState } from "react";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { Icon } from "@/components/Icon";
import { PriorityTag, StatusTag } from "@/components/TicketUI";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function TeacherHelpdeskPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const [formOpen, setFormOpen] = useState(false);
  const categories: string[] = c.categories || [];
  const priorities: string[] = c.priorities || [];
  const tickets: any[] = c.tickets || [];

  return (
    <TeacherLayout title="Help Desk" active="helpdesk" teacher={c.teacher} assetV={payload.globals.asset_v}>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div className="card-head-left">Need assistance?</div>
          <button className="btn btn-purple btn-sm" type="button" onClick={() => setFormOpen((o) => !o)}>+ Create Ticket</button>
        </div>
        <p style={{ color: "var(--gray3)", fontSize: 13 }}>Submit your query and our support team will get back to you.</p>
      </div>

      {formOpen && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-head"><div className="card-head-left"><Icon name="tickets" size={18} /> New Support Ticket</div></div>
          <form method="post" action="/teacher/helpdesk/create" encType="multipart/form-data">
            <div className="field"><label>Subject</label><input className="inp" name="subject" required /></div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <div className="field"><label>Category</label><select className="inp" name="category">{categories.map((cat) => <option key={cat}>{cat}</option>)}</select></div>
              <div className="field"><label>Priority</label><select className="inp" name="priority">{priorities.map((p) => <option key={p}>{p}</option>)}</select></div>
            </div>
            <div className="field"><label>Description</label><textarea className="inp" name="description" rows={4} required /></div>
            <div className="field"><label>Attachment (optional)</label><input className="inp" type="file" name="file" /></div>
            <button className="btn btn-purple" type="submit"><Icon name="mail" size={15} /> Submit Ticket</button>
          </form>
        </div>
      )}

      <div className="card">
        <div className="card-head"><div className="card-head-left"><Icon name="tickets" size={18} /> My Tickets</div></div>
        <div style={{ overflowX: "auto" }}>
          <table className="hd-table">
            <thead><tr><th>Ticket ID</th><th>Subject</th><th>Category</th><th>Priority</th><th>Status</th><th>Updated</th></tr></thead>
            <tbody>
              {tickets.length > 0 ? tickets.map((t) => (
                <tr key={t.id} className="row" onClick={() => void navigateTo(`/teacher/helpdesk/${t.id}`)}>
                  <td style={{ fontWeight: 700, color: "#C084FC" }}>
                    {t.ticket_no}
                    {t.user_unread ? <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: "#f87171", marginLeft: 6 }} /> : null}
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
    </TeacherLayout>
  );
}

export function TeacherHelpdeskDetailPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const ticket = c.ticket || {};
  const msgs: any[] = c.msgs || [];

  return (
    <TeacherLayout
      title={ticket.ticket_no || "Ticket"}
      active="helpdesk"
      teacher={c.teacher}
      assetV={payload.globals.asset_v}
      headerRight={<a href="/teacher/helpdesk" className="btn btn-ghost btn-sm"><Icon name="arrow-left" size={14} /> My tickets</a>}
    >
      <div className="card" style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--gray3)" }}>{ticket.category} · {ticket.priority} priority</div>
          <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{ticket.subject}</div>
          <div style={{ fontSize: 12, color: "var(--gray3)", marginTop: 4 }}>Opened {String(ticket.created_at || "").slice(0, 16)}{ticket.assigned_admin_name ? ` · Assigned to ${ticket.assigned_admin_name}` : ""}</div>
        </div>
        <StatusTag status={ticket.status} />
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="helpdesk" size={18} /> Conversation</div></div>
        <div style={{ display: "flex", flexDirection: "column", maxHeight: 480, overflowY: "auto" }}>
          {msgs.map((m, i) => {
            const mine = m.sender_role === ticket.user_role;
            return (
              <div key={i} className={`hd-msg${mine ? " mine" : ""}`}>
                <div className={`hd-bubble ${mine ? "mine" : "theirs"}`}>
                  {m.message}
                  {m.attachment_path && (
                    <div style={{ marginTop: 6 }}>
                      <a href={m.attachment_path} target="_blank" rel="noopener noreferrer" data-no-spa style={{ color: "inherit", textDecoration: "underline", fontSize: 12 }}>
                        <Icon name="paperclip" size={13} /> {m.attachment_name}
                      </a>
                    </div>
                  )}
                </div>
                <div className="hd-meta">{mine ? "You" : "Support Team"} · {String(m.created_at || "").slice(0, 16)}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="card-head"><div className="card-head-left"><Icon name="tickets" size={18} /> Reply</div></div>
        {ticket.status === "Closed" && <p style={{ fontSize: 12, color: "var(--gray3)", marginBottom: 8 }}>This ticket is closed — sending a reply will automatically reopen it.</p>}
        <form method="post" action={`/teacher/helpdesk/${ticket.id}/reply`} encType="multipart/form-data">
          <textarea className="inp" name="message" rows={3} placeholder="Type your reply..." required />
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
            <input type="file" name="file" />
            <button className="btn btn-purple btn-sm" type="submit" style={{ marginLeft: "auto" }}>Send Reply</button>
          </div>
        </form>
      </div>
      <style>{`
.hd-msg{max-width:78%;margin-bottom:14px;}
.hd-msg.mine{margin-left:auto;}
.hd-bubble{border-radius:14px;padding:11px 15px;font-size:13px;line-height:1.55;border:1px solid var(--border);}
.hd-bubble.mine{background:var(--purple);color:#fff;border-color:transparent;}
.hd-bubble.theirs{background:var(--card);color:var(--white);}
.hd-meta{font-size:11px;color:var(--gray3);margin-top:4px;}
.hd-msg.mine .hd-meta{text-align:right;}
      `}</style>
    </TeacherLayout>
  );
}
