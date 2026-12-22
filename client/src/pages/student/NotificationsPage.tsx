import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function NotificationsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const notices: any[] = c.notices || [];

  return (
    <StudentLayout title="Notifications" page="home" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="card">
        <div className="card-head">
          <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="notifications" size={17} /></span>All Notifications ({notices.length})</div>
        </div>
        {notices.length > 0 ? notices.map((n, i) => (
          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: n.color || "var(--purple)", flexShrink: 0, marginTop: 5 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: "var(--white)", fontSize: ".9rem" }}>{n.title}</div>
              <div style={{ fontSize: ".8rem", color: "var(--gray2)", marginTop: 2 }}>{n.body}</div>
              <div style={{ fontSize: ".7rem", color: "var(--gray3)", marginTop: 4 }}>{n.posted_on}</div>
            </div>
          </div>
        )) : <p style={{ color: "var(--gray3)", textAlign: "center", padding: 24 }}>No notifications yet.</p>}
      </div>
    </StudentLayout>
  );
}
