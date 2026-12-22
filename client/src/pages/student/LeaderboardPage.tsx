import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import type { SpaPayload } from "@/types/spa";

export function LeaderboardPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const student = c.student || {};
  const leaderboard: any[] = c.leaderboard || [];
  const maxPts = leaderboard[0]?.total_points || 1;

  return (
    <StudentLayout title="Leaderboard" page="progress" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="card">
        <div className="card-head">
          <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="leaderboard" size={17} /></span>Full Leaderboard</div>
          <span style={{ fontSize: ".72rem", color: "var(--gray3)" }}>Ranked by total XP</span>
        </div>
        {leaderboard.length > 0 ? leaderboard.map((s2, idx) => {
          const rc = idx === 0 ? "r1" : idx === 1 ? "r2" : idx === 2 ? "r3" : "";
          return (
            <div key={s2.id || idx} className={`lb-item${s2.id === student.id ? " me" : ""}`} style={{ padding: "10px 6px" }}>
              <div className={`lb-rank ${rc}`}>{idx + 1}</div>
              <Avatar code={s2.avatar_emoji} size={28} avatarIds={payload.globals.avatar_ids} />
              <div className="lb-name">
                {s2.full_name || `Unnamed student #${s2.id}`}
                {s2.id === student.id && <span style={{ fontSize: ".68rem", color: "var(--purple)" }}> (you)</span>}
              </div>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginRight: 8 }}>Level {s2.level}</div>
              <div style={{ width: 100, height: 5, background: "var(--bg4)", borderRadius: 3, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${Math.round(((s2.total_points || 0) / maxPts) * 100)}%`, background: "var(--purple)", borderRadius: 3 }} />
              </div>
              <div className="lb-xp">{s2.total_points} XP</div>
            </div>
          );
        }) : <p style={{ color: "var(--gray3)", textAlign: "center", padding: 24 }}>No students yet.</p>}
      </div>
    </StudentLayout>
  );
}
