import React, { useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { CourseIcon } from "@/components/CourseIcon";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

function ProjectDropForm({ projectId, label, buttonLabel, buttonCls }: { projectId: number; label: string; buttonLabel: string; buttonCls: string }) {
  const [fileName, setFileName] = useState("");
  const [over, setOver] = useState(false);

  return (
    <form method="post" action="/projects/submit" encType="multipart/form-data" className="pj-submit">
      <input type="hidden" name="project_id" value={projectId} />
      <label
        className={`drop-zone pj-drop${fileName ? " has-file" : ""}${over ? " over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragEnter={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          const inp = e.currentTarget.querySelector('input[type="file"]') as HTMLInputElement | null;
          if (f && inp) {
            inp.files = e.dataTransfer.files;
            setFileName(`${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`);
          }
        }}
      >
        <input
          type="file"
          name="file"
          required
          accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.mp4,.txt"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setFileName(`${f.name} (${Math.max(1, Math.round(f.size / 1024))} KB)`);
          }}
        />
        <span className="pj-drop-label">
          {fileName ? fileName : <><Icon name="upload" size={15} /> {label} <strong>browse</strong></>}
        </span>
      </label>
      <button className={`btn ${buttonCls} btn-xs pj-send`} type="submit" disabled={!fileName}>
        {buttonLabel === "Hand in project" && <Icon name="send" size={14} />} {buttonLabel}
      </button>
    </form>
  );
}

export function ProjectsPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const subjects: string[] = c.subjects || [];
  const columns: Array<[string, string]> = c.columns || [
    ["assigned", "Not started"],
    ["in-progress", "In progress"],
    ["submitted", "Submitted"],
    ["graded", "Reviewed"],
  ];
  const byStatus: Record<string, any[]> = c.by_status || {};
  const projects: any[] = c.projects || [];
  const tone: Record<string, [string, string]> = {
    assigned: ["#8B5CF6", "rgba(139,92,246,.08)"],
    "in-progress": ["#D97706", "rgba(234,179,8,.08)"],
    submitted: ["#3B82F6", "rgba(59,130,246,.07)"],
    graded: ["#22C55E", "rgba(34,197,94,.08)"],
  };

  return (
    <StudentLayout title="Projects" page="projects" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="pj-bar">
        <form method="get" action="/projects" className="pj-filter">
          <select name="filter_sub" className="inp" aria-label="Subject" value={c.filter_sub || ""} onChange={(e) => void navigateTo(e.target.value ? `/projects?filter_sub=${encodeURIComponent(e.target.value)}` : "/projects")}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </form>
        <div className="pj-summary">
          {columns.map(([key, label]) => (
            <span key={key}><b>{(byStatus[key] || []).length}</b> {label.toLowerCase()}</span>
          ))}
        </div>
        <div className="pj-xp"><Icon name="star" size={14} /> Hand in a project = +50 XP</div>
      </div>

      {c.submitted && <div className="card pj-note pj-note--ok" role="status"><Icon name="circle-check" size={16} /> Project handed in. Your teacher has been told and will review it. +50 XP</div>}
      {c.error && <div className="card pj-note pj-note--err" role="alert"><Icon name="alert" size={16} /> {c.error}</div>}

      <div className="kanban pj-board">
        {columns.map(([col, label]) => {
          const t = tone[col] || tone.assigned;
          const items = byStatus[col] || [];
          return (
            <div key={col} className="k-col" style={{ background: t[1], border: `1px solid ${t[0]}22` }}>
              <div className="k-col-head">
                <div className="k-col-title" style={{ color: t[0] }}>{label}</div>
                <div className="k-count" style={{ background: t[0] }}>{items.length}</div>
              </div>
              {items.length > 0 ? items.map((p) => (
                <article key={p.id} className="hw-card pj-card" id={`p${p.id}`} data-search={`${p.title} ${p.subject}`}>
                  <div className="hw-sub"><CourseIcon course={p.subject} size={14} /><span>{p.subject || "Project"}</span></div>
                  <h3 className="hw-title">{p.title}</h3>
                  <div className="hw-due"><Icon name="user" size={13} /> {p.assigned_by || "Your teacher"}{p.assigned_on ? ` · set ${p.assigned_on}` : ""}</div>
                  {p.description && <p className="hw-desc">{p.description}</p>}
                  {p.teacher_file_path && (
                    <a href={`/${p.teacher_file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa className="pj-link"><Icon name="paperclip" size={14} /> Project brief (PDF)</a>
                  )}
                  <div className="pj-progress" aria-label={`Progress ${p.progress || 0}%`}>
                    <div className="prog-wrap"><div className="prog-fill" style={{ width: `${p.progress || 0}%` }} /></div>
                    <span>{p.progress || 0}%</span>
                  </div>

                  {col === "assigned" ? (
                    <form method="post" action={`/projects/${p.id}/start`} className="pj-actions">
                      <button className="btn btn-purple btn-xs" type="submit"><Icon name="play" size={14} /> Start project</button>
                    </form>
                  ) : col === "in-progress" ? (
                    <>
                      <details className="pj-step">
                        <summary>Update progress</summary>
                        <form method="post" action={`/projects/${p.id}/progress`} className="pj-range">
                          <input type="range" name="progress" min={0} max={90} step={10} defaultValue={Math.min(Number(p.progress || 0), 90)} aria-label="How far along are you?" onChange={(e) => { const out = e.currentTarget.nextElementSibling; if (out) out.textContent = `${e.target.value}%`; }} />
                          <output>{Math.min(Number(p.progress || 0), 90)}%</output>
                          <button className="btn btn-ghost btn-xs" type="submit">Save</button>
                        </form>
                      </details>
                      <details className="pj-step" open>
                        <summary>Hand it in</summary>
                        <ProjectDropForm projectId={p.id} label="Drop your file here or" buttonLabel="Hand in project" buttonCls="btn-purple" />
                      </details>
                    </>
                  ) : (
                    <>
                      <div className="pj-done">
                        {p.file_path && <a href={p.file_path} target="_blank" rel="noopener noreferrer" data-no-spa className="pj-link"><Icon name="paperclip" size={14} /> {p.file_name || "Your submission"}</a>}
                        <span className="pj-when">Handed in{p.submitted_on ? ` ${p.submitted_on}` : ""}</span>
                      </div>
                      {p.feedback || p.stars ? (
                        <div className="feedback-box">
                          <div className="pj-fb-head">
                            <Icon name="message" size={14} /> Teacher feedback
                            {p.stars ? (
                              <span className="pj-stars" aria-label={`${p.stars} out of 5 stars`}>
                                {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < p.stars ? "on" : ""}>★</span>)}
                              </span>
                            ) : null}
                          </div>
                          {p.feedback && <p>{p.feedback}</p>}
                        </div>
                      ) : col === "submitted" ? (
                        <>
                          <p className="pj-wait">Waiting for your teacher&apos;s review. You can still replace the file:</p>
                          <ProjectDropForm projectId={p.id} label="Replace file or" buttonLabel="Upload new version" buttonCls="btn-ghost" />
                        </>
                      ) : null}
                    </>
                  )}
                </article>
              )) : (
                <div className="pj-empty">{col === "assigned" ? "No new projects" : col === "in-progress" ? "Nothing in progress" : col === "submitted" ? "Nothing waiting for review" : "No reviews yet"}</div>
              )}
            </div>
          );
        })}
      </div>
      {projects.length === 0 && <p className="pj-none">No projects yet. When your teacher sets one, it appears under “Not started”.</p>}
      <style>{`
.pj-bar{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:18px}
.pj-filter .inp{width:auto;padding:7px 12px}
.pj-summary{display:flex;gap:14px;flex-wrap:wrap;font-size:.8rem;color:var(--gray3)}
.pj-summary b{color:var(--white)}
.pj-xp{margin-left:auto;display:inline-flex;gap:6px;align-items:center;background:var(--coral-lt);border-radius:6px;padding:6px 12px;font-size:.76rem;font-weight:700;color:var(--coral2)}
.pj-note{display:flex;gap:8px;align-items:center;margin-bottom:14px;font-size:.88rem}
.pj-note--ok{border:1px solid #86D19E!important;color:#15803D}
.pj-note--err{border:1px solid #F3A6A6!important;color:#B42318}
.pj-board{grid-template-columns:repeat(4,minmax(0,1fr))}
.pj-card .hw-title{font-size:.95rem;margin:2px 0 4px}
.pj-card .hw-desc{white-space:pre-line}
.pj-link{display:inline-flex;align-items:center;gap:5px;font-size:.78rem;font-weight:600;color:var(--purple);margin:4px 0;text-decoration:none;overflow-wrap:anywhere}
.pj-progress{display:flex;align-items:center;gap:8px;margin:8px 0}
.pj-progress .prog-wrap{flex:1}
.pj-progress span{font-size:.72rem;color:var(--gray3);min-width:32px;text-align:right}
.pj-actions{margin:6px 0 0}
.pj-step{margin-top:8px;border-top:1px solid var(--border);padding-top:8px}
.pj-step summary{cursor:pointer;font-size:.78rem;font-weight:700;color:var(--white)}
.pj-range{display:flex;align-items:center;gap:8px;margin-top:8px}
.pj-range input{flex:1;accent-color:var(--coral)}
.pj-range output{font-size:.74rem;color:var(--gray3);min-width:32px}
.pj-submit{margin-top:8px;display:flex;flex-direction:column;gap:8px}
.pj-drop{position:relative;display:flex;align-items:center;justify-content:center;text-align:center;min-height:64px;cursor:pointer;font-size:.78rem}
.pj-drop input{position:absolute;inset:0;opacity:0;cursor:pointer}
.pj-drop.has-file{border-color:var(--coral)!important;color:var(--white)}
.pj-done{display:flex;flex-direction:column;gap:2px;margin-top:4px}
.pj-when{font-size:.72rem;color:var(--gray3)}
.pj-wait{font-size:.76rem;color:var(--gray3);margin:8px 0 0}
.pj-fb-head{display:flex;align-items:center;gap:6px;font-size:.72rem;font-weight:700;color:#15803D;margin-bottom:4px}
.pj-stars{margin-left:auto;letter-spacing:1px;color:#D0D5DD;font-size:.9rem}
.pj-stars .on{color:#F59E0B}
.feedback-box p{margin:0;font-size:.82rem}
.pj-empty{text-align:center;padding:18px 10px;color:var(--gray3);font-size:.78rem;background:var(--card);border-radius:6px;border:1px dashed var(--border)}
.pj-none{text-align:center;color:var(--gray3);margin-top:18px}
@media (max-width:1200px){.pj-board{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:640px){.pj-board{grid-template-columns:1fr}.pj-xp{margin-left:0}}
      `}</style>
    </StudentLayout>
  );
}
