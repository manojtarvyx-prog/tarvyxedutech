import React from "react";
import { ParentLayout } from "@/components/layout/ParentLayout";
import { Icon } from "@/components/Icon";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

function fmtINR(n: any): string {
  return Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ParentBillsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const children: any[] = c.children || [];
  const sel = c.sel || null;
  const totals = c.totals || { pending: 0, paid: 0 };
  const bills: any[] = c.bills || [];

  return (
    <ParentLayout title="Parent Bills" page="bills" context={c} assetV={payload.globals.asset_v}>
      {children.length > 1 && (
        <form method="get" action="/parent/bills" style={{ marginBottom: 14, display: "flex", gap: 8, alignItems: "center" }}>
          <label style={{ fontSize: ".8rem", color: "var(--gray2)" }}>Show bills for</label>
          <select
            className="inp"
            style={{ width: "auto" }}
            name="student_id"
            value={sel ? sel.id : 0}
            onChange={(e) => void navigateTo(e.target.value === "0" ? "/parent/bills" : `/parent/bills?student_id=${e.target.value}`)}
          >
            <option value="0">All my children</option>
            {children.map((ch) => <option key={ch.id} value={ch.id}>{ch.full_name}</option>)}
          </select>
        </form>
      )}

      <div className="stat-row" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}>
        <div className="stat-card sc1"><span className="stat-ico"><Icon name="parent-bills" size={28} /></span><div className="stat-val">₹{fmtINR(Number(totals.pending) + Number(totals.paid))}</div><div className="stat-lbl">Total billed</div></div>
        <div className="stat-card sc3"><span className="stat-ico"><Icon name="parent-bills" size={28} /></span><div className="stat-val">₹{fmtINR(totals.pending)}</div><div className="stat-lbl">Amount Due</div></div>
        <div className="stat-card sc2"><span className="stat-ico"><Icon name="parent-bills" size={28} /></span><div className="stat-val">₹{fmtINR(totals.paid)}</div><div className="stat-lbl">Paid</div></div>
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-head-left"><Icon name="parent-bills" size={18} /> Parent Bills{sel ? ` — ${sel.full_name}` : ""}</div>
        </div>
        {bills.length > 0 ? bills.map((b) => (
          <div key={b.id || b.bill_no} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 180 }}>
              <div style={{ fontSize: ".86rem", fontWeight: 600, color: "var(--white)" }}>{b.title}</div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>
                {b.bill_no} · {b.student_name} · Issued {String(b.created_at || "").slice(0, 10)} · <strong style={{ color: "var(--red, #dc2626)" }}>Due {b.due_date || "—"}</strong>{b.notes ? ` · ${b.notes}` : ""}
              </div>
            </div>
            <div style={{ fontWeight: 700, color: "var(--white)" }}>₹{fmtINR(b.amount)}</div>
            {b.status === "paid" ? (
              <span className="tag tag-green">Paid {b.paid_on}</span>
            ) : b.overdue ? (
              <span className="tag tag-coral">Overdue</span>
            ) : (
              <span className="tag tag-yellow">Due</span>
            )}
          </div>
        )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No Parent Bills yet.</p>}
        <p style={{ fontSize: ".74rem", color: "var(--gray3)", marginTop: 10 }}>
          Questions about a bill? Raise a ticket from the <a href="/parent/helpdesk" style={{ color: "var(--purple)" }}>Help Desk</a>.
        </p>
      </div>
    </ParentLayout>
  );
}
