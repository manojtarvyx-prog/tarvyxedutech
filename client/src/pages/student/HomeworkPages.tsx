import React, { useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { CourseIcon } from "@/components/CourseIcon";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

export function HomeworkPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const subjects: string[] = c.subjects || [];
  const byStatus: Record<string, any[]> = c.by_status || { new: [], "in-progress": [], submitted: [] };
  const filterSub = c.filter_sub || "";
  const filterDue = c.filter_due || "";

  const applyFilter = (sub: string, due: string) => {
    const qs = new URLSearchParams();
    if (sub) qs.set("filter_sub", sub);
    if (due) qs.set("filter_due", due);
    const s = qs.toString();
    void navigateTo(s ? `/homework?${s}` : "/homework");
  };

  const cols: Array<[string, string, string, string]> = [
    ["new", "New", "#8B5CF6", "rgba(139,92,246,.08)"],
    ["in-progress", "In Progress", "#F6D365", "rgba(234,179,8,.08)"],
    ["submitted", "Submitted", "#22C55E", "rgba(34,197,94,.08)"],
  ];

  return (
    <StudentLayout title="Homework" page="homework" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div style={{ display: "flex", gap: 10, marginBottom: 18, flexWrap: "wrap", alignItems: "center" }}>
        <form method="get" action="/homework" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <select name="filter_sub" className="inp" style={{ width: "auto", padding: "7px 12px" }} value={filterSub} onChange={(e) => applyFilter(e.target.value, filterDue)}>
            <option value="">All Subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select name="filter_due" className="inp" style={{ width: "auto", padding: "7px 12px" }} value={filterDue} onChange={(e) => applyFilter(filterSub, e.target.value)}>
            <option value="">All Due Dates</option>
            <option value="urgent">Urgent (≤2 days)</option>
          </select>
        </form>
        <div style={{ marginLeft: "auto", background: "var(--purple-lt)", borderRadius: 20, padding: "5px 14px", fontSize: ".74rem", fontWeight: 700, color: "var(--purple)", border: "1px solid rgba(139,92,246,.2)" }}>
          <span className="ic-plain content-inline-icon"><Icon name="homework-done" size={14} /></span>Submit completed work = +10 XP
        </div>
      </div>

      {c.submitted && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}><span className="ei"><Icon name="party" /></span> Homework submitted — +10 XP!</div>}
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}><span className="ei"><Icon name="alert" /></span> {c.error}</div>}

      <div className="kanban">
        {cols.map(([col, label, clr, bg]) => {
          const items = byStatus[col] || [];
          return (
            <div key={col} className="k-col" style={{ background: bg, border: `1px solid ${clr}22` }}>
              <div className="k-col-head">
                <div className="k-col-title" style={{ color: clr }}>
                  <span className="ic-plain content-inline-icon"><Icon name={col === "submitted" ? "homework-done" : "homework"} size={14} /></span>
                  {label}
                </div>
                <div className="k-count" style={{ background: clr }}>{items.length}</div>
              </div>
              {items.length > 0 ? items.map((h) => (
                <div key={h.id} className="hw-card" style={{ ["--clr" as any]: h.color }} data-search={`${h.title} ${h.subject}`}>
                  <div className="hw-sub"><CourseIcon course={h.subject} size={14} /><span>{h.subject}</span></div>
                  <div className="hw-title">{h.title}</div>
                  <div className="hw-due"><span className="ic-plain content-inline-icon"><Icon name="timetable" size={14} /></span>Due {h.due_date}</div>
                  <div className="hw-desc">{h.description}</div>
                  {h.teacher_file_path && (
                    <a href={`/${h.teacher_file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa className="btn btn-ghost btn-xs" style={{ marginTop: 4, display: "inline-block" }}>
                      <span className="ei"><Icon name="paperclip" /></span> Worksheet PDF
                    </a>
                  )}
                  <div className="hw-actions" style={{ marginTop: 8 }}>
                    {h.status === "submitted" ? (
                      <>
                        <span className="tag tag-green"><span className="ic-plain content-inline-icon"><Icon name="homework-done" size={14} /></span>Submitted{h.completed_on ? ` ${h.completed_on}` : ""}</span>
                        <a href={`/homework/${h.id}`} className="btn btn-ghost btn-xs" style={{ textDecoration: "none" }}><span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>View</a>
                      </>
                    ) : h.status === "in-progress" ? (
                      <a href={`/homework/${h.id}`} className="btn btn-purple btn-xs" style={{ textDecoration: "none" }}><span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>Continue &amp; Submit</a>
                    ) : (
                      <form method="post" action={`/homework/${h.id}/start`} style={{ margin: 0 }}>
                        <button className="btn btn-purple btn-xs" type="submit"><span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>Start Homework</button>
                      </form>
                    )}
                  </div>
                </div>
              )) : (
                <div style={{ textAlign: "center", padding: 20, color: "var(--gray3)", fontSize: ".78rem", background: "var(--card)", borderRadius: "var(--r)", border: "1px solid var(--border)" }}>Nothing here yet</div>
              )}
            </div>
          );
        })}
      </div>
    </StudentLayout>
  );
}

export function HomeworkDetailPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const hw = c.hw || {};
  const minChars = Number(c.min_chars || 0);
  const [answer, setAnswer] = useState(hw.answer_text || "");
  const [hasNewFile, setHasNewFile] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const ready = answer.trim().length >= minChars || Boolean(hw.file_path) || hasNewFile;
  const statusLabel: Record<string, string> = { new: "Not started", "in-progress": "In progress", submitted: "Submitted" };

  return (
    <StudentLayout title={hw.title || "Homework"} page="homework" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <a href="/homework" style={{ display: "inline-block", marginBottom: 14, color: "var(--purple)", fontSize: ".86rem", textDecoration: "none" }}>← Back to Homework</a>
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}><span className="ei"><Icon name="alert" /></span> {c.error}</div>}
      {c.saved && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}><span className="ei"><Icon name="save" /></span> Draft saved. Submit when you&apos;ve finished.</div>}

      <div className="g2" style={{ gridTemplateColumns: "1fr 1.4fr", alignItems: "start" }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="homework" size={17} /></span>Task</div>
            <span className={`tag ${hw.status === "submitted" ? "tag-green" : hw.status === "in-progress" ? "tag-yellow" : "tag-purple"}`}>
              {statusLabel[hw.status] || hw.status}
            </span>
          </div>
          <div style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--white)", marginBottom: 4 }}>{hw.title}</div>
          <div style={{ fontSize: ".78rem", color: "var(--gray3)", marginBottom: 12 }}>
            {hw.subject} · <span className="ic-plain content-inline-icon"><Icon name="timetable" size={14} /></span>Due {hw.due_date}{hw.assigned_by ? ` · Assigned by ${hw.assigned_by}` : ""}
          </div>
          <div style={{ fontSize: ".86rem", color: "var(--gray1)", whiteSpace: "pre-wrap" }}>{hw.description || "No extra instructions — see the title and any attached worksheet."}</div>
          {hw.teacher_file_path && (
            <a href={`/${hw.teacher_file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa className="btn btn-ghost btn-xs" style={{ marginTop: 12, display: "inline-block", textDecoration: "none" }}>
              <span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>Open Worksheet PDF
            </a>
          )}
          <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 14 }}>
            {hw.started_on ? `Started ${hw.started_on}` : ""}{hw.completed_on ? ` · Submitted ${hw.completed_on}` : ""}
          </div>
        </div>

        <div className="card">
          {hw.status === "submitted" ? (
            <>
              <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="homework-done" size={17} /></span>Your Submission</div></div>
              {hw.answer_text && <div style={{ fontSize: ".86rem", color: "var(--gray1)", whiteSpace: "pre-wrap", background: "var(--bg3)", borderRadius: 10, padding: 12 }}>{hw.answer_text}</div>}
              {hw.file_path && (
                <a href={hw.file_path} target="_blank" rel="noopener noreferrer" data-no-spa className="btn btn-ghost btn-xs" style={{ marginTop: 10, display: "inline-block", textDecoration: "none" }}>
                  <span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>View attached file
                </a>
              )}
              {!hw.answer_text && !hw.file_path && <p style={{ color: "var(--gray3)", fontSize: ".84rem" }}>Submitted before written answers were recorded.</p>}
            </>
          ) : hw.status === "new" ? (
            <>
              <div className="card-head"><div className="card-head-left">▶ Ready to begin?</div></div>
              <p style={{ fontSize: ".86rem", color: "var(--gray2)", marginBottom: 14 }}>Start the homework to open your workspace. You can save drafts and come back any time before submitting.</p>
              <form method="post" action={`/homework/${hw.id}/start`} style={{ margin: 0 }}>
                <button className="btn btn-purple" type="submit"><span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>Start Homework</button>
              </form>
            </>
          ) : (
            <>
              <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="homework" size={17} /></span>Your Work</div></div>
              <form method="post" action={`/homework/${hw.id}/work`} encType="multipart/form-data" id="hwForm">
                <div className="field">
                  <label htmlFor="answer">Your answer</label>
                  <textarea className="inp" id="answer" name="answer_text" rows={10} placeholder="Write your answer, code or notes here…" style={{ resize: "vertical", fontFamily: "inherit" }} value={answer} onChange={(e) => { setAnswer(e.target.value); setShowHint(false); }} />
                  <div style={{ fontSize: ".7rem", color: "var(--gray3)", marginTop: 4 }}>{answer.trim().length} characters · at least {minChars} needed to submit (or attach a file)</div>
                </div>
                <div className="field">
                  <label>Attach your work (optional)</label>
                  <input type="file" name="file" id="hwFile" style={{ fontSize: ".8rem", color: "var(--gray3)" }} onChange={(e) => setHasNewFile(Boolean(e.target.files?.length))} />
                  {hw.file_path && (
                    <div style={{ fontSize: ".74rem", marginTop: 6 }}>
                      Current file: <a href={hw.file_path} target="_blank" rel="noopener noreferrer" data-no-spa style={{ color: "var(--purple)" }}><Icon name="homework" size={14} />view</a> — choosing a new file replaces it.
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-ghost" type="submit" name="action" value="save"><span className="ic-plain content-button-icon"><Icon name="homework" size={15} /></span>Save Draft</button>
                  <button
                    className="btn btn-purple"
                    type="submit"
                    name="action"
                    value="submit"
                    style={{ opacity: ready ? 1 : 0.55 }}
                    onClick={(e) => {
                      if (!ready) {
                        e.preventDefault();
                        setShowHint(true);
                      }
                    }}
                  >
                    <span className="ic-plain content-button-icon"><Icon name="homework-done" size={15} /></span>Submit Homework
                  </button>
                </div>
                {showHint && <p style={{ fontSize: ".74rem", color: "var(--coral)", marginTop: 8 }}>Finish your answer or attach a file to submit.</p>}
              </form>
            </>
          )}
        </div>
      </div>
    </StudentLayout>
  );
}
