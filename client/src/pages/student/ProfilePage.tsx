import React, { useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { BrandIcon } from "@/components/BrandIcon";
import type { SpaPayload } from "@/types/spa";

export function ProfilePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const student = c.student || {};
  const avatarIds: string[] = c.avatar_ids || payload.globals.avatar_ids;
  const [selected, setSelected] = useState(student.avatar_emoji || "fox");

  return (
    <StudentLayout title="My Profile" page="profile" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="g2" style={{ gridTemplateColumns: "1fr 1fr", alignItems: "start" }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><span className="ei"><Icon name="user" /></span> My Details</div></div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 18 }}>
            <Avatar code={student.avatar_emoji} size={64} avatarIds={payload.globals.avatar_ids} />
            <div>
              <div style={{ fontSize: "1.15rem", fontWeight: 700, color: "var(--white)" }}>{student.full_name}</div>
              <div style={{ fontSize: ".8rem", color: "var(--gray3)" }}>{student.grade || "—"} · Level {student.level ?? 1}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}><span style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Email</span><span style={{ color: "var(--white)", fontSize: ".86rem" }}>{student.email}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}><span style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Date of Birth</span><span style={{ color: "var(--white)", fontSize: ".86rem" }}>{student.dob || "—"}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}><span style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Grade / Cohort</span><span style={{ color: "var(--white)", fontSize: ".86rem" }}>{student.grade || "—"}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}><span style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Joined</span><span style={{ color: "var(--white)", fontSize: ".86rem" }}>{student.joined_on}</span></div>
            <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0" }}><span style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Account Status</span><span className={`tag ${student.status === "active" ? "tag-green" : "tag-coral"}`}>{student.status}</span></div>
          </div>
          <p style={{ fontSize: ".7rem", color: "var(--gray3)", marginTop: 14 }}>Need your name, email, or grade updated? Ask your Admin — only Admin can change those.</p>
        </div>

        <div>
          <div className="stat-row" style={{ gridTemplateColumns: "repeat(2,1fr)", marginBottom: 16 }}>
            <div className="stat-card sc1"><BrandIcon name="total-xp" size={42} className="stat-ico" /><div className="stat-val">{student.total_points ?? 0}</div><div className="stat-lbl">Total XP</div></div>
            <div className="stat-card sc2"><BrandIcon name="tarvyx-coins" size={42} className="stat-ico" /><div className="stat-val">{student.coins ?? 0}</div><div className="stat-lbl">Coins</div></div>
            <div className="stat-card sc3"><BrandIcon name="homework" size={42} className="stat-ico" /><div className="stat-val">{c.hw_total ?? 0}</div><div className="stat-lbl">Homework</div></div>
            <div className="stat-card sc4"><BrandIcon name="badges" size={42} className="stat-ico" /><div className="stat-val">{c.badge_total ?? 0}</div><div className="stat-lbl">Badges</div></div>
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><span className="ei"><Icon name="drama" /></span> Change Avatar</div></div>
            <form method="post" action="/profile/avatar">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
                {avatarIds.map((aid) => (
                  <label key={aid} style={{ cursor: "pointer" }}>
                    <input type="radio" name="avatar_emoji" value={aid} checked={selected === aid} onChange={() => setSelected(aid)} style={{ display: "none" }} />
                    <span className={`av-opt${selected === aid ? " sel" : ""}`} style={{ display: "inline-flex", padding: 4, borderRadius: 12, border: `2px solid ${selected === aid ? "var(--purple)" : "transparent"}` }}>
                      <Avatar code={aid} size={44} avatarIds={avatarIds} />
                    </span>
                  </label>
                ))}
              </div>
              <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit">Save Avatar</button>
            </form>
          </div>
        </div>
      </div>
    </StudentLayout>
  );
}
