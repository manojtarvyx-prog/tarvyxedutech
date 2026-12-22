import React from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

export function ExamListPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const exams: any[] = c.exams || [];
  const attempts: Record<string, any> = c.attempts || {};

  return (
    <StudentLayout title="AI-Proctored Exams" page="exams" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h2 style={{ fontFamily: "var(--font-head)", fontSize: "1.3rem", color: "var(--white)", marginBottom: 4 }}>
            <span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="homework-done" size={17} /></span>AI-Proctored Exams
          </h2>
          <p style={{ color: "var(--gray3)", fontSize: ".82rem" }}>Monitored by AI — tab switching, copy-paste and focus loss are detected.</p>
        </div>
        <div style={{ background: "var(--purple-lt)", borderRadius: "var(--r)", padding: "10px 16px", fontSize: ".78rem", fontWeight: 700, color: "var(--purple)", textAlign: "center", border: "1px solid rgba(139,92,246,.2)" }}>
          <span className="ei"><Icon name="eye" /></span> AI Proctor Active<br /><span style={{ fontSize: ".66rem", opacity: 0.75 }}>Anti-cheat enabled</span>
        </div>
      </div>

      <div className="gauto">
        {exams.length > 0 ? exams.map((exam) => {
          const att = attempts[exam.id] || attempts[String(exam.id)];
          return (
            <div key={exam.id} className="card" style={{ borderTop: `2px solid ${att ? "var(--green)" : "var(--purple)"}` }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 10 }}>
                <div>
                  <div style={{ fontFamily: "var(--font-head)", fontSize: "1rem", fontWeight: 700, color: "var(--white)", marginBottom: 3 }}>{exam.title}</div>
                  <div style={{ fontSize: ".72rem", color: "var(--gray3)" }}>
                    <span className="ic-plain content-inline-icon"><Icon name="courses" size={14} /></span>{exam.subject} ·{" "}
                    <span className="ic-plain content-inline-icon"><Icon name="timetable" size={14} /></span>{exam.duration_mins} mins ·{" "}
                    <span className="ei"><Icon name="question" /></span> {exam.question_count} questions · {att?.count || 0}/{exam.max_attempts} attempts
                  </div>
                </div>
                <span className={`tag ${att ? "tag-green" : "tag-purple"}`}>
                  <span className="ic-plain content-inline-icon"><Icon name={att ? "homework-done" : "homework"} size={14} /></span>
                  {att && att.count >= exam.max_attempts ? "Done" : "Available"}
                </span>
              </div>
              {att ? (
                <>
                  <div style={{ background: "rgba(34,197,94,.08)", borderRadius: "var(--r)", padding: 12, marginBottom: 12, border: "1px solid rgba(34,197,94,.15)" }}>
                    <div style={{ fontSize: ".68rem", fontWeight: 700, color: "var(--green)", marginBottom: 3, textTransform: "uppercase", letterSpacing: ".05em" }}>Latest score</div>
                    <div style={{ fontFamily: "var(--font-head)", fontSize: "1.8rem", fontWeight: 800, color: "var(--green)" }}>{att.status === "pending" ? "Awaiting grading" : att.score + "%"}</div>
                    {att.status !== "pending" && <div className="prog-wrap" style={{ marginTop: 6 }}>
                      <div className="prog-fill" style={{ width: `${att.score}%`, background: att.score >= 80 ? "var(--green)" : att.score >= 60 ? "var(--yellow)" : "var(--coral)" }} />
                    </div>}
                    {att.violations > 0 && <div style={{ fontSize: ".7rem", color: "var(--coral)", marginTop: 4, fontWeight: 600 }}><span className="ei"><Icon name="alert" /></span> {att.violations} violation(s) detected</div>}
                  </div>
                  {att.count < exam.max_attempts && <a href={`/exams/${exam.id}`} className="btn btn-ghost btn-sm" style={{ width: "100%", justifyContent: "center" }}><span className="ei"><Icon name="refresh" /></span> Retake</a>}
                </>
              ) : (
                <>
                  <div style={{ background: "var(--bg3)", borderRadius: "var(--r)", padding: "10px 12px", marginBottom: 12, border: "1px solid var(--border)" }}>
                    <div style={{ fontSize: ".74rem", color: "var(--gray2)", display: "flex", flexDirection: "column", gap: 4 }}>
                      <span><span className="ei"><Icon name="eye" /></span> AI proctor monitors your session</span>
                      <span><span className="ei"><Icon name="ban" /></span> Tab switching is detected</span>
                      <span><span className="ei"><Icon name="clipboard" /></span> Copy-paste disabled</span>
                      <span><span className="ei"><Icon name="clock" /></span> Auto-submits when timer ends</span>
                    </div>
                  </div>
                  <a href={`/exams/${exam.id}`} className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }}><span className="ei"><Icon name="rocket" /></span> Start Exam</a>
                </>
              )}
            </div>
          );
        }) : (
          <div style={{ textAlign: "center", padding: 50, color: "var(--gray3)", gridColumn: "1/-1" }}>No exams available yet.</div>
        )}
      </div>
    </StudentLayout>
  );
}
