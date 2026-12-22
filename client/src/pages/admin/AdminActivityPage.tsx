import React from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function renderAction(action: string) {
  switch (action) {
    case "download_backup":
      return <span className="tag tag-yellow" style={{ fontSize: ".7rem" }}>Downloaded the database backup</span>;
    case "restore_database":
      return <span className="tag tag-coral" style={{ fontSize: ".7rem" }}>Restored the database from a backup</span>;
    case "restore_database_failed":
      return <span className="tag tag-coral" style={{ fontSize: ".7rem" }}>Database restore refused</span>;
    case "download_backup_failed":
      return <span className="tag tag-coral" style={{ fontSize: ".7rem" }}>Database download failed</span>;
    default:
      return String(action || "").replace(/_/g, " ");
  }
}

export function AdminActivityPage({ payload }: { payload: SpaPayload }) {
  const ctx = payload.context || {};
  const log = (ctx.log || []) as any[];

  return (
    <AdminLayout title="Activity Log" page="activity" context={ctx} assetV={payload.globals?.asset_v}>
      <div className="card">
        <div className="card-head">
          <div className="card-head-left"><Icon name="activity-history" size={28} /> Full Activity Log ({log.length})</div>
        </div>
        {log.length > 0 ? (
          log.map((a, idx) => (
            <div
              key={a.id ?? idx}
              style={{ display: "flex", alignItems: "center", gap: "6px 10px", padding: "10px 0", borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}
            >
              <span className="tag tag-purple">{a.actor_role}</span>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontSize: ".84rem", fontWeight: 600, color: "var(--white)" }}>
                  {a.actor_name} · {renderAction(a.action)}
                </div>
                {a.detail && <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>{a.detail}</div>}
              </div>
              <span style={{ fontSize: ".68rem", color: "var(--gray3)", whiteSpace: "nowrap" }}>{a.created_at}</span>
            </div>
          ))
        ) : (
          <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No activity recorded yet.</p>
        )}
      </div>
    </AdminLayout>
  );
}
