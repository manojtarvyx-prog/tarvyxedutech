import React, { useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function fmtMoney(val: unknown, decimals = 0): string {
  const num = Number(val || 0);
  if (!Number.isFinite(num)) return decimals ? "0.00" : "0";
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function AdminBillsPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const error = ctx.error as string | undefined;
  const success = ctx.success as string | undefined;
  const totals = (ctx.totals || { paid: 0, paid_count: 0, pending: 0, pending_count: 0 }) as any;
  const bills = (ctx.bills || []) as any[];
  const fStatus = (ctx.f_status || "") as string;
  const parents = (ctx.parents || []) as any[];
  const links = (ctx.links || []) as any[];

  const [selectedParent, setSelectedParent] = useState<string>(() => (parents[0] ? String(parents[0].id) : ""));

  const filteredChildren = useMemo(
    () => links.filter((l) => String(l.parent_id) === String(selectedParent)),
    [links, selectedParent]
  );

  const overdueCount = useMemo(() => bills.filter((b) => b.overdue).length, [bills]);

  return (
    <AdminLayout title="Parent Bills" page="bills" context={ctx} assetV={payload.globals?.asset_v}>
      {error && (
        <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>
          <Icon name="disabled-account" size={20} /> {error}
        </div>
      )}
      {success && (
        <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>
          <Icon name="student-login" size={20} /> {success}
        </div>
      )}

      <div className="stat-row">
        <div className="stat-card sc2">
          <span className="stat-ico"><Icon name="bill-wallet" size={48} /></span>
          <div className="stat-val">₹{fmtMoney(totals.paid, 0)}</div>
          <div className="stat-lbl">Collected ({totals.paid_count} paid)</div>
        </div>
        <div className="stat-card sc3">
          <span className="stat-ico"><Icon name="pending-bill" size={48} /></span>
          <div className="stat-val">₹{fmtMoney(totals.pending, 0)}</div>
          <div className="stat-lbl">Pending ({totals.pending_count} unpaid)</div>
        </div>
        <div className="stat-card sc1">
          <span className="stat-ico"><Icon name="parent-bills" size={48} /></span>
          <div className="stat-val">₹{fmtMoney((Number(totals.paid) || 0) + (Number(totals.pending) || 0), 0)}</div>
          <div className="stat-lbl">Total Billed</div>
        </div>
        <div className="stat-card sc4">
          <span className="stat-ico"><Icon name="disabled-account" size={48} /></span>
          <div className="stat-val">{overdueCount}</div>
          <div className="stat-lbl">Overdue (shown)</div>
        </div>
      </div>

      <div className="g2" style={{ gridTemplateColumns: "1fr 320px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><Icon name="parent-bills" size={28} /> Parent Bills ({bills.length})</div>
            <div style={{ display: "flex", gap: 6 }}>
              <a href="/admin/bills" className={`tag ${!fStatus ? "tag-purple" : "tag-gray"}`} style={{ textDecoration: "none" }}>All</a>
              <a href="/admin/bills?status=unpaid" className={`tag ${fStatus === "unpaid" ? "tag-purple" : "tag-gray"}`} style={{ textDecoration: "none" }}>Unpaid</a>
              <a href="/admin/bills?status=paid" className={`tag ${fStatus === "paid" ? "tag-purple" : "tag-gray"}`} style={{ textDecoration: "none" }}>Paid</a>
            </div>
          </div>
          {bills.length > 0 ? (
            bills.map((b) => (
              <div
                key={b.id}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}
              >
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>{b.bill_no} · {b.title}</div>
                  <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>
                    <Icon name="parents" size={18} /> {b.parent_name || "Deleted parent"} · <Icon name="student" size={18} /> {b.student_name || "Deleted student"} · Due {b.due_date || "—"}
                    {b.notes ? ` · ${b.notes}` : ""}
                  </div>
                </div>
                <div style={{ fontWeight: 700, color: "var(--white)" }}>₹{fmtMoney(b.amount, 2)}</div>
                {b.status === "paid" ? (
                  <span className="tag tag-green">Paid {b.paid_on}</span>
                ) : b.overdue ? (
                  <span className="tag tag-coral">Overdue</span>
                ) : (
                  <span className="tag tag-yellow">Unpaid</span>
                )}
                <form method="post" action={`/admin/bills/${b.id}/status`} style={{ margin: 0 }}>
                  <input type="hidden" name="status" value={b.status === "paid" ? "unpaid" : "paid"} />
                  <button className="btn btn-ghost btn-xs" type="submit">
                    {b.status === "paid" ? "Mark Unpaid" : <><Icon name="student-login" size={20} /> Mark Paid</>}
                  </button>
                </form>
                <form
                  method="post"
                  action={`/admin/bills/${b.id}/delete`}
                  style={{ margin: 0 }}
                  onSubmit={(e) => {
                    if (!window.confirm(`Delete Parent Bill ${b.bill_no}?`)) e.preventDefault();
                  }}
                >
                  <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--red)" }} aria-label="Delete bill">
                    <Icon name="delete-student" size={22} />
                  </button>
                </form>
              </div>
            ))
          ) : (
            <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No Parent Bills yet.</p>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><Icon name="create-student" size={28} /> New Parent Bill</div>
          </div>
          {!links.length ? (
            <p style={{ fontSize: ".8rem", color: "var(--gray3)" }}>
              Link a parent to a student on the <a href="/admin/parents" style={{ color: "var(--purple)" }}>Parents</a> page first.
            </p>
          ) : (
            <form method="post" action="/admin/bills">
              <div className="field">
                <label>Parent</label>
                <select
                  className="inp"
                  name="parent_id"
                  id="billParent"
                  data-searchable
                  required
                  value={selectedParent}
                  onChange={(e) => setSelectedParent(e.target.value)}
                >
                  {parents.map((p) => (
                    <option key={p.id} value={String(p.id)}>{p.full_name} ({p.email})</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Child</label>
                <select className="inp" name="student_id" id="billChild" required key={selectedParent}>
                  {filteredChildren.map((l) => (
                    <option key={`${l.parent_id}-${l.student_id}`} value={String(l.student_id)} data-parent={String(l.parent_id)}>
                      {l.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field"><label>Title</label><input className="inp" name="title" placeholder="e.g. Term 2 tuition fee" required /></div>
              <div className="field"><label>Amount (₹)</label><input className="inp" type="number" name="amount" min="1" step="0.01" required /></div>
              <div className="field"><label>Due date</label><input className="inp" type="date" name="due_date" /></div>
              <div className="field"><label>Notes (optional)</label><input className="inp" name="notes" /></div>
              <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit">Create Parent Bill</button>
            </form>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
