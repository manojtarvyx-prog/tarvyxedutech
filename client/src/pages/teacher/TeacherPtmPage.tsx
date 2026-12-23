import { apiUrl } from "@/services/spaClient";
import React, { useMemo, useState } from "react";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { Icon } from "@/components/Icon";
import { DayClasses } from "@/components/DayClasses";
import { useSpa } from "@/context/SpaContext";
import { isSafeHref, type SpaPayload } from "@/types/spa";

type TabId = "overview" | "students" | "schedule" | "analytics" | "resources" | "scorecard";

const TAB_TITLES: Record<TabId, string> = {
  overview: "Overview",
  students: "Students",
  schedule: "Schedule",
  analytics: "Analytics",
  resources: "Resources",
  scorecard: "Scorecard",
};

function fmtINR0(n: any): string {
  return Math.round(Number(n || 0)).toLocaleString("en-IN");
}

function BarChart({ labels = [], series1 = [], series2 = [] }: { labels: string[]; series1: number[]; series2: number[] }) {
  const mx = Math.max(1, ...series1, ...series2);
  if (!labels.length) return <p style={{ color: "var(--gray3)", fontSize: 12 }}>Not enough homework history yet.</p>;
  return (
    <div className="ptm-chart-wrap">
      {labels.map((d, i) => (
        <div key={d + i} className="ptm-bar-group">
          <div className="ptm-bar sessions" style={{ height: `${((series1[i] || 0) / mx) * 120}px` }} />
          <div className="ptm-bar completed" style={{ height: `${((series2[i] || 0) / mx) * 120}px`, marginTop: 2 }} />
          <span className="ptm-bar-label">{d}</span>
        </div>
      ))}
    </div>
  );
}

interface ExamQ {
  marks?: number;
  q: string;
  options: [string, string, string, string];
  ans: number;
}

export function TeacherPtmPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const teacher = c.teacher || {};
  const qs = new URLSearchParams(payload.query || "");
  const initialTab: TabId = (() => {
    const t = qs.get("tab") as TabId | null;
    if (t && t in TAB_TITLES) return t;
    if (c.sel) return "students";
    return "overview";
  })();

  const [tab, setTab] = useState<TabId>(initialTab);
  React.useEffect(() => {
    setTab(initialTab);
    setResFilter("All");
  }, [initialTab, payload.query]);
  const [search, setSearch] = useState("");
  const [resFilter, setResFilter] = useState("All");
  const [resClassId, setResClassId] = useState("");
  const [resSubject, setResSubject] = useState("");
  const [examQs, setExamQs] = useState<ExamQ[]>([{ q: "", options: ["", "", "", ""], ans: 0 }]);

  const students: any[] = c.students_detail || [];
  const topStudents: any[] = c.top_students || [];
  const leaderboard: any[] = c.leaderboard || [];
  const weeklyLoad = c.weekly_load || { labels: [], assigned: [], done: [] };
  const monthlyLoad = c.monthly_load || { labels: [], assigned: [], done: [] };
  const subjectDist: any[] = c.subject_dist || [];
  const resSubjects: string[] = c.res_subjects || [];
  const resDocs: any[] = c.res_docs || [];
  const resMedia: any[] = c.res_media || [];
  const bucketCounts = c.bucket_counts || { "on-track": 0, completed: 0, "at-risk": 0 };
  const overallPct = Number(c.overall_pct || 0);
  const todaySchedule: any[] = c.today_schedule || [];
  const teacherNotices: any[] = c.teacher_notices || [];
  const [allowRetake, setAllowRetake] = useState(false);
  const myClasses: any[] = c.my_classes || [];
  React.useEffect(() => {
    if (myClasses.length === 1) {
      setResClassId(String(myClasses[0].id));
      setResSubject(String(myClasses[0].subject || myClasses[0].name || ""));
    }
  }, [myClasses.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekDays: string[] = c.week_days || ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekGrid: Record<string, any[]> = c.week_grid || {};
  const hours = c.hours || { taught_hours: 0, sessions: 0, weekly_hours: 0, weekly_slots: 0 };
  const studentAtt = c.student_att || { pct: null, present: 0, absent: 0, late: 0 };
  const feedbackList: any[] = c.feedback_list || [];
  const myAttendance: any[] = c.my_attendance || [];
  const myAttSummary = c.my_att_summary || { present: 0, absent: 0, late: 0 };
  const myPayslips: any[] = c.my_payslips || [];
  const classesPerStudent: any[] = c.classes_per_student || [];
  const sel = c.sel || null;

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => `${s.name || ""} ${s.grade || ""}`.toLowerCase().includes(q));
  }, [students, search]);

  const docsFiltered = resDocs.filter((r) => resFilter === "All" || r.subject === resFilter);
  const mediaFiltered = resMedia.filter((r) => resFilter === "All" || r.subject === resFilter);

  const statusBadge = (s: any) => {
    const label = s.status === "completed" ? "Completed" : s.status === "at-risk" ? "At Risk" : "On Track";
    return <span className={`ptm-badge ${s.status}`}>{label}</span>;
  };

  const renderStudentRow = (s: any, full: boolean) => (
    <tr key={s.id} onClick={() => void navigateTo(`/teacher/ptm?student_id=${s.id}`)}>
      <td>
        <div className="student-name">
          <div className="s-avatar" style={{ background: `linear-gradient(135deg,${s.colors?.[0] || "#8B5CF6"},${s.colors?.[1] || "#22d3ee"})` }}>
            {s.initials}
          </div>
          {s.name}
        </div>
      </td>
      <td style={{ color: "var(--gray3)", fontSize: 12 }}>{s.grade}</td>
      <td>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div className="progress-bar-wrap"><div className="progress-fill" style={{ width: `${s.pct}%` }} /></div>
          <span style={{ fontSize: 12, color: "var(--gray3)" }}>{s.pct}%</span>
        </div>
      </td>
      <td style={{ fontSize: 13, color: "var(--gray3)" }}>{full ? `${s.xp} XP · Lv ${s.level}` : `${s.xp} XP`}</td>
      <td>{statusBadge(s)}</td>
    </tr>
  );

  const top3 = leaderboard.slice(0, 3);
  const podiumOrder = top3.length === 3 ? [top3[1], top3[0], top3[2]] : top3;

  const validExamQs = examQs.filter((q) => q.q.trim() && ((q.marks || 1) > 1 || q.options.every((o) => o.trim())));
  const uploadErrMsg: Record<string, string> = {
    notyours: "You can only delete resources you uploaded.",
    filetype: "That file type is not allowed",
    emptyfile: "That file is empty (0 KB). Please choose the real file.",
    class: "Check the class selection and enter a subject.",
    nofile: "Choose a file or paste a link (https://...) before uploading.",
  };

  return (
    <TeacherLayout
      title={TAB_TITLES[tab]}
      active={tab}
      teacher={teacher}
      assetV={payload.globals.asset_v}
      headerRight={
        <input
          className="inp"
          placeholder="Search students…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (tab !== "students") setTab("students");
          }}
          style={{ width: 200, padding: "7px 12px" }}
        />
      }
    >
      {qs.get("msg") === "deleted" && <div className="card" style={{ marginBottom: 14, color: "var(--green)" }}>Resource deleted</div>}
      {qs.get("error") && uploadErrMsg[qs.get("error")!] && (
        <div className="card" style={{ marginBottom: 14, color: "var(--coral)" }}>{uploadErrMsg[qs.get("error")!]}</div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 18 }}>
        {(["overview", "students", "schedule", "analytics", "resources", "scorecard"] as TabId[]).map((id) => (
          <button
            key={id}
            type="button"
            className={`btn btn-sm ${tab === id ? "btn-purple" : "btn-ghost"}`}
            onClick={() => setTab(id)}
          >
            {TAB_TITLES[id]}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === "overview" && (
        <div>
          <div className="stat-row" style={{ marginBottom: 20 }}>
            <div className="stat-card sc1"><div className="stat-val">{c.total_students ?? 0}</div><div className="stat-lbl">My Students</div></div>
            <div className="stat-card sc2"><div className="stat-val">{c.total_homework ?? 0}</div><div className="stat-lbl">Homework Assigned</div></div>
            <div className="stat-card sc3"><div className="stat-val">{c.completion_rate ?? 0}%</div><div className="stat-lbl">Completion Rate</div></div>
            <div className="stat-card sc4"><div className="stat-val">{c.open_doubts ?? 0}</div><div className="stat-lbl">Open Doubts</div></div>
          </div>

          <div className="g2" style={{ alignItems: "start", marginBottom: 16 }}>
            <div className="card">
              <div className="card-head"><div className="card-head-left"><Icon name="analytics" size={18} /> Weekly Homework Load</div></div>
              <BarChart labels={weeklyLoad.labels || []} series1={weeklyLoad.assigned || []} series2={weeklyLoad.done || []} />
              <div style={{ display: "flex", gap: 16, marginTop: 12, fontSize: 12, color: "var(--gray3)" }}>
                <span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 3, background: "#8B5CF6", marginRight: 5 }} />Assigned</span>
                <span><i style={{ display: "inline-block", width: 8, height: 8, borderRadius: 3, background: "#34d399", marginRight: 5 }} />Submitted</span>
              </div>
            </div>

            <div className="card">
              <div className="card-head"><div className="card-head-left"><Icon name="target" size={18} /> Student Progress</div></div>
              <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
                <svg width={110} height={110} viewBox="0 0 110 110">
                  <circle cx={55} cy={55} r={42} fill="none" stroke="rgba(148,163,184,0.18)" strokeWidth={14} />
                  <circle cx={55} cy={55} r={42} fill="none" stroke="#8B5CF6" strokeWidth={14} strokeDasharray={`${Math.floor((264 * overallPct) / 100)} 264`} strokeLinecap="round" transform="rotate(-90 55 55)" />
                  <text x={55} y={51} textAnchor="middle" fill="currentColor" fontSize={16} fontWeight={700}>{overallPct}%</text>
                  <text x={55} y={65} textAnchor="middle" fill="#64748b" fontSize={9}>Overall</text>
                </svg>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                  <div><b>{bucketCounts["on-track"]}</b> <span style={{ color: "var(--gray3)" }}>On Track</span></div>
                  <div><b>{bucketCounts.completed}</b> <span style={{ color: "var(--gray3)" }}>Completed</span></div>
                  <div><b>{bucketCounts["at-risk"]}</b> <span style={{ color: "var(--gray3)" }}>At Risk</span></div>
                </div>
              </div>
            </div>
          </div>

          <div className="g2" style={{ alignItems: "start" }}>
            <div className="card">
              <div className="card-head">
                <div className="card-head-left"><Icon name="trophy" size={18} /> Top Students by XP</div>
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => setTab("students")}>View All</button>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table className="ptm-students-table">
                  <thead><tr><th>Student</th><th>Grade</th><th>HW Progress</th><th>XP</th><th>Status</th></tr></thead>
                  <tbody>{topStudents.length ? topStudents.map((s) => renderStudentRow(s, false)) : <tr><td colSpan={5} style={{ textAlign: "center", padding: 20, color: "var(--gray3)" }}>No students enrolled yet.</td></tr>}</tbody>
                </table>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="card">
                <div className="card-head">
                  <div className="card-head-left"><Icon name="schedule" size={18} /> Today&apos;s Sessions ({c.today_name})</div>
                  <button type="button" className="btn btn-ghost btn-xs" onClick={() => setTab("schedule")}>Full View</button>
                </div>
                {todaySchedule.length > 0 ? todaySchedule.map((r, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                    <span style={{ fontWeight: 700, fontSize: 12, color: "var(--purple)", minWidth: 50 }}>{r.slot}</span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{r.subject}</div>
                      <div style={{ fontSize: 11, color: "var(--gray3)" }}>{r.slot}–{r.period_end}{r.class_name ? ` · ${r.class_name}` : ""}{r.room ? ` · ${r.room.toLowerCase().trim().startsWith("room") ? r.room : `Room ${r.room}`}` : ""}</div>
                    </div>
                    {r.is_online && r.meeting_link && <a className="btn btn-purple btn-xs" href={r.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa>Join</a>}
                  </div>
                )) : <p style={{ color: "var(--gray3)", fontSize: 13, textAlign: "center", padding: 12 }}>No classes scheduled today.</p>}
              </div>

              <div className="card">
                <div className="card-head"><div className="card-head-left"><Icon name="bell" size={18} /> Notifications</div></div>
                {teacherNotices.length > 0 ? teacherNotices.map((n, i) => (
                  <div key={i} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{n.title}</div>
                    {n.body && <div style={{ fontSize: 12, color: "var(--gray3)", marginTop: 2 }}>{n.body}</div>}
                    <div style={{ fontSize: 11, color: "var(--gray3)", marginTop: 3 }}>{n.posted_on}</div>
                  </div>
                )) : <p style={{ color: "var(--gray3)", fontSize: 13, textAlign: "center", padding: 12 }}>No notifications yet.</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STUDENTS */}
      {tab === "students" && (
        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-head">
              <div className="card-head-left"><Icon name="students-group" size={18} /> My Students ({c.total_students ?? 0})</div>
              <span style={{ fontSize: 12, color: "var(--gray3)" }}>Click a row for details</span>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="ptm-students-table">
                <thead><tr><th>Student</th><th>Grade</th><th>HW Progress</th><th>XP · Level</th><th>Status</th></tr></thead>
                <tbody>
                  {filteredStudents.length ? filteredStudents.map((s) => renderStudentRow(s, true)) : <tr><td colSpan={5} style={{ textAlign: "center", padding: 20, color: "var(--gray3)" }}>No matching students.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          {sel && (
            <div className="card" id="studentDetail">
              <div className="card-head">
                <div className="card-head-left"><Icon name="user-round" size={18} /> {sel.full_name?.trim() || sel.email || `Unnamed student #${sel.id}`}</div>
                <span className="tag tag-purple">{sel.grade || "—"}{(c.sel_classes || []).length ? ` · ${c.sel_classes.join(", ")}` : ""}</span>
              </div>

              <div className="stat-row" style={{ gridTemplateColumns: "repeat(3,1fr)", marginBottom: 16 }}>
                <div className="stat-card sc1"><div className="stat-val">{c.hw_done ?? 0}/{c.hw_total ?? 0}</div><div className="stat-lbl">Homework Submitted</div></div>
                <div className="stat-card sc2"><div className="stat-val">{c.proj_done ?? 0}/{c.proj_total ?? 0}</div><div className="stat-lbl">Projects Graded</div></div>
                <div className="stat-card sc3"><div className="stat-val">{c.sel_att?.pct !== null && c.sel_att?.pct !== undefined ? `${c.sel_att.pct}%` : "—"}</div><div className="stat-lbl">Attendance ({c.sel_att?.total ?? 0})</div></div>
              </div>

              <div className="g2" style={{ alignItems: "start", marginBottom: 16 }}>
                <div>
                  <div className="ptm-subhead"><Icon name="homework" size={15} /> Homework</div>
                  {(c.hw || []).map((h: any) => (
                    <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{h.title}</div>
                        <div style={{ fontSize: 11, color: "var(--gray3)" }}>
                          {h.subject} · Due {h.due_date}
                          {h.teacher_file_path && <> · <a href={`/${h.teacher_file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa>PDF</a></>}
                          {h.completed_on && ` · Submitted ${h.completed_on}`}
                          {h.file_path && <> · <a href={h.file_path} target="_blank" rel="noopener noreferrer" data-no-spa>Student&apos;s file</a></>}
                        </div>
                        {h.answer_text && <details style={{ marginTop: 4 }}><summary style={{ fontSize: 11, color: "var(--purple)", cursor: "pointer" }}>View answer</summary><div style={{ fontSize: 12, whiteSpace: "pre-wrap", padding: 8 }}>{h.answer_text}</div></details>}
                      </div>
                      <span className={`ptm-badge ${h.status === "submitted" ? "completed" : h.status === "in-progress" ? "on-track" : "at-risk"}`}>{h.status}</span>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="ptm-subhead"><Icon name="projects" size={15} /> Projects</div>
                  {(c.proj || []).map((p: any) => (
                    <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{p.title}</div>
                        <div style={{ fontSize: 11, color: "var(--gray3)" }}>{p.subject} · {p.progress}% · {p.status}</div>
                      </div>
                      {(p.status === "submitted" || p.status === "graded") && (
                        <form method="post" action="/teacher/ptm/wof" style={{ margin: 0 }}>
                          <input type="hidden" name="student_id" value={sel.id} />
                          <input type="hidden" name="project_id" value={p.id} />
                          <button className="btn btn-ghost btn-xs" type="submit">Pin</button>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="ptm-subhead"><Icon name="circle-help" size={15} /> Doubts &amp; Answers</div>
              {(c.doubts || []).map((d: any) => (
                <div key={d.id} style={{ padding: "10px 0", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{d.question}</div>
                  <div style={{ fontSize: 11, color: "var(--gray3)", margin: "3px 0 6px" }}>{d.subject} · {String(d.asked_on || "").slice(0, 10)}</div>
                  {d.answer ? (
                    <div style={{ background: "rgba(52,211,153,.08)", borderLeft: "3px solid var(--green)", borderRadius: 8, padding: "8px 11px", fontSize: 12 }}>{d.answer}</div>
                  ) : (
                    <form method="post" action="/teacher/ptm/answer" style={{ display: "flex", gap: 8 }}>
                      <input type="hidden" name="doubt_id" value={d.id} />
                      <input className="inp" style={{ flex: 1 }} type="text" name="answer" placeholder="Type an answer…" required />
                      <button className="btn btn-purple btn-sm" type="submit">Send</button>
                    </form>
                  )}
                </div>
              ))}

              <div className="ptm-subhead" style={{ marginTop: 20 }}><Icon name="homework" size={15} /> Assign Homework</div>
              <form method="post" action="/teacher/ptm/assign-homework" encType="multipart/form-data" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
                <input type="hidden" name="student_id" value={sel.id} />
                <select className="inp" name="target" style={{ gridColumn: "1/-1" }}>
                  <option value="student">Just {sel.full_name}</option>
                  {myClasses.map((cl) => <option key={cl.id} value={`class:${cl.id}`}>Entire class: {cl.name}</option>)}
                </select>
                <input className="inp" name="subject" placeholder="Subject" required />
                <input className="inp" name="title" placeholder="Title" required />
                <input className="inp" style={{ gridColumn: "1/-1" }} name="description" placeholder="Description (optional)" />
                <input className="inp" type="date" name="due_date" required />
                <div style={{ gridColumn: "1/-1" }}>
                  <label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>ATTACH A WORKSHEET PDF (OPTIONAL)</label>
                  <input type="file" name="file" accept="application/pdf" />
                </div>
                <button className="btn btn-purple" type="submit">Assign Homework</button>
              </form>

              <div className="ptm-subhead"><Icon name="projects" size={15} /> Assign Project</div>
              <form method="post" action="/teacher/ptm/assign-project" encType="multipart/form-data" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 18 }}>
                <input type="hidden" name="student_id" value={sel.id} />
                <select className="inp" name="target" style={{ gridColumn: "1/-1" }}>
                  <option value="student">Just {sel.full_name}</option>
                  {myClasses.map((cl) => <option key={cl.id} value={`class:${cl.id}`}>Entire class: {cl.name}</option>)}
                </select>
                <input className="inp" name="title" placeholder="Title" required />
                <input className="inp" name="subject" placeholder="Subject" required />
                <input className="inp" style={{ gridColumn: "1/-1" }} name="description" placeholder="Description (optional)" />
                <div style={{ gridColumn: "1/-1" }}>
                  <label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>ATTACH A BRIEF PDF (OPTIONAL)</label>
                  <input type="file" name="file" accept="application/pdf" />
                </div>
                <button className="btn btn-purple" type="submit" style={{ gridColumn: "1/-1" }}>Assign Project</button>
              </form>

              <div className="ptm-subhead"><Icon name="exams" size={15} /> Assign Exam</div>
              <form
                method="post"
                action="/teacher/ptm/assign-exam"
                onSubmit={(e) => {
                  if (!validExamQs.length || validExamQs.length !== examQs.length) {
                    e.preventDefault();
                    window.alert("Complete each question and all multiple-choice options before assigning.");
                  }
                }}
              >
                <input type="hidden" name="student_id" value={sel.id} />
                <input type="hidden" name="questions_json" value={JSON.stringify(validExamQs)} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 10 }}>
                  <select className="inp" name="target">
                    <option value="student">Just {sel.full_name}</option>
                    {myClasses.map((cl) => <option key={cl.id} value={`class:${cl.id}`}>Entire class: {cl.name}</option>)}
                  </select>
                  <input className="inp" name="title" placeholder="Exam title" required />
                  <input className="inp" name="subject" placeholder="Subject" required />
                </div>
                <input className="inp" style={{ width: 160, marginBottom: 10 }} type="number" min={1} name="duration_mins" defaultValue={20} />
                <label><input type="checkbox" name="allow_retake" checked={allowRetake} onChange={e => setAllowRetake(e.target.checked)} /> Allow retakes</label>
                {allowRetake && <label>Maximum attempts (including first)<input className="inp" type="number" name="max_attempts" required min={2} defaultValue={2} /></label>}
                {examQs.map((eq, idx) => (
                  <div key={idx} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, marginBottom: 8 }}>
                    <select aria-label="Question type" className="inp" value={eq.marks || 1} onChange={e => {
                      const marks = Number(e.target.value);
                      setExamQs(prev => prev.map((x,i) => i === idx ? {...x, marks} : x));
                    }}>
                      <option value={1}>Multiple choice (1 mark)</option><option value={2}>Written (2 marks)</option><option value={5}>Written (5 marks)</option>
                    </select>
                    <input className="inp" style={{ marginBottom: 6 }} placeholder="Question text" value={eq.q} onChange={(e) => setExamQs((prev) => prev.map((x, i) => (i === idx ? { ...x, q: e.target.value } : x)))} />
                    {(eq.marks || 1) === 1 && <><div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 6 }}>
                      {eq.options.map((opt, oi) => (
                        <input
                          key={oi}
                          className="inp"
                          placeholder={`Option ${["A", "B", "C", "D"][oi]}`}
                          value={opt}
                          onChange={(e) => setExamQs((prev) => prev.map((x, i) => {
                            if (i !== idx) return x;
                            const nextOpts = [...x.options] as [string, string, string, string];
                            nextOpts[oi] = e.target.value;
                            return { ...x, options: nextOpts };
                          }))}
                        />
                      ))}
                    </div>
                    <select className="inp" style={{ width: "auto" }} value={eq.ans} onChange={(e) => setExamQs((prev) => prev.map((x, i) => (i === idx ? { ...x, ans: Number(e.target.value) } : x)))}>
                      <option value={0}>Correct answer: A</option>
                      <option value={1}>Correct answer: B</option>
                      <option value={2}>Correct answer: C</option>
                      <option value={3}>Correct answer: D</option>
                    </select></>}
                    <button type="button" className="btn btn-ghost btn-xs" style={{ marginLeft: 10 }} onClick={() => setExamQs((prev) => prev.filter((_, i) => i !== idx))}>Remove</button>
                  </div>
                ))}
                <button type="button" className="btn btn-ghost btn-xs" style={{ margin: "4px 0 12px" }} onClick={() => setExamQs((prev) => [...prev, { q: "", options: ["", "", "", ""], ans: 0 }])}>+ Add Question</button>
                <br />
                <button className="btn btn-purple" type="submit">Assign Exam</button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* SCHEDULE */}
      {tab === "schedule" && (
        <div>
          <div style={{ display: "flex", gap: 16, marginBottom: 18, flexWrap: "wrap" }}>
            <div className="card" style={{ padding: "12px 18px" }}><b>{todaySchedule.length}</b> <span style={{ color: "var(--gray3)", fontSize: 12 }}>Classes Today</span></div>
            <div className="card" style={{ padding: "12px 18px" }}><b>{c.week_total ?? 0}</b> <span style={{ color: "var(--gray3)", fontSize: 12 }}>This Week</span></div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-head">
              <div className="card-head-left"><Icon name="schedule" size={18} /> Daily View — {c.day_label}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input className="inp" style={{ width: "auto" }} type="date" defaultValue={c.day} onChange={(e) => void navigateTo(`/teacher/ptm?tab=schedule&day=${e.target.value}`)} />
                {c.day !== c.today && <a className="btn btn-ghost btn-xs" href="/teacher/ptm?tab=schedule">Today</a>}
              </div>
            </div>
            <DayClasses sessions={c.day_sessions || []} day={c.day} today={c.today} showTeacher={false} attLink="/teacher/attendance?att_date=" />
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="schedule" size={18} /> Weekly Timetable</div></div>
            <div className="wk-grid">
              {weekDays.map((d) => (
                <div key={d} className={`wk-col${d === c.today_name ? " wk-today" : ""}`}>
                  <div className="wk-head">{d}{d === c.today_name && <b>TODAY</b>}</div>
                  {(weekGrid[d] || []).length > 0 ? (weekGrid[d] || []).map((r, i) => (
                    <div key={i} className="wk-chip">
                      <div className="wk-time">{r.slot}–{r.period_end}</div>
                      <div className="wk-subj">{r.class_name || r.subject}</div>
                      <div className="wk-meta">{r.who} · {r.duration}{r.room ? ` · ${r.room}` : ""}</div>
                      {r.is_online && r.meeting_link && <a className="join-btn" href={r.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa>Join</a>}
                    </div>
                  )) : <div className="wk-chip tt-none">No class scheduled</div>}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ANALYTICS */}
      {tab === "analytics" && (
        <div>
          <div className="stat-row" style={{ marginBottom: 20 }}>
            <div className="stat-card sc1"><div className="stat-val">{hours.taught_hours}h</div><div className="stat-lbl">Teaching Hours · {hours.sessions} session(s)</div></div>
            <div className="stat-card sc3"><div className="stat-val">{studentAtt.pct !== null && studentAtt.pct !== undefined ? `${studentAtt.pct}%` : "—"}</div><div className="stat-lbl">Student Attendance</div></div>
            <div className="stat-card sc4"><div className="stat-val">{feedbackList.length ? c.feedback_avg : "—"}</div><div className="stat-lbl">Student Rating ({feedbackList.length})</div></div>
          </div>

          <div className="g2" style={{ marginBottom: 20 }}>
            <div className="card">
              <div className="card-head"><div className="card-head-left"><Icon name="analytics" size={18} /> Monthly Homework Trend</div></div>
              {monthlyLoad.labels.length ? <table style={{ width: "100%", textAlign: "left" }}>
                <thead><tr><th>Due month</th><th>Assigned</th><th>Submitted</th><th>Completion</th></tr></thead>
                <tbody>{monthlyLoad.labels.map((label: string, i: number) => <tr key={label}>
                  <td>{label}</td><td>{monthlyLoad.assigned[i]}</td><td>{monthlyLoad.done[i]}</td>
                  <td>{Math.round(100 * monthlyLoad.done[i] / monthlyLoad.assigned[i])}%</td>
                </tr>)}</tbody>
              </table> : <p>No dated homework yet.</p>}
            </div>
            <div className="card">
              <div className="card-head"><div className="card-head-left"><Icon name="analytics" size={18} /> Subject Distribution</div></div>
              {subjectDist.length > 0 ? subjectDist.map((s, i) => (
                <div key={i} style={{ marginBottom: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                    <span style={{ color: "var(--gray3)" }}>{s.label}</span><b>{s.pct}%</b>
                  </div>
                  <div className="prog-wrap"><div className="prog-fill" style={{ width: `${s.pct}%`, background: "#7C3AED" }} /></div>
                </div>
              )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>No homework assigned yet.</p>}
            </div>
          </div>

          <div className="g2" style={{ marginBottom: 20, alignItems: "start" }}>
            <div className="card">
              <div className="card-head"><div className="card-head-left"><Icon name="message" size={18} /> Student Feedback</div></div>
              {feedbackList.length > 0 ? feedbackList.map((f, i) => (
                <div key={i} style={{ padding: "9px 0", borderBottom: "1px solid var(--border)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <b style={{ fontSize: 13 }}>{f.full_name}</b>
                    <span style={{ color: "#fbbf24" }}>{"★".repeat(Number(f.rating || 0))}</span>
                  </div>
                  {f.comment && <div style={{ fontSize: 12, color: "var(--gray3)", marginTop: 3 }}>{f.comment}</div>}
                  <div style={{ fontSize: 11, color: "var(--gray3)", marginTop: 2 }}>{String(f.submitted_on || "").slice(0, 10)}</div>
                </div>
              )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>No feedback from students yet.</p>}
            </div>

            <div className="card">
              <div className="card-head">
                <div className="card-head-left"><Icon name="attendance" size={18} /> Your Attendance</div>
                <span style={{ fontSize: 11, color: "var(--gray3)" }}>{myAttSummary.present}P · {myAttSummary.absent}A · {myAttSummary.late}L</span>
              </div>
              {myAttendance.length > 0 ? myAttendance.map((r, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                  <span style={{ fontSize: 12, color: "var(--gray3)", width: 88 }}>{r.att_date}</span>
                  <span className={`ptm-badge ${r.status === "present" ? "completed" : r.status === "late" ? "on-track" : "at-risk"}`}>{r.status}</span>
                  {r.notes && <span style={{ fontSize: 12, color: "var(--gray3)", flex: 1 }}>{r.notes}</span>}
                </div>
              )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>Your Admin hasn&apos;t recorded attendance for you yet.</p>}
            </div>
          </div>

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="file" size={18} /> Payslips</div><span className="tag tag-gray">{myPayslips.length} on file</span></div>
            {myPayslips.length > 0 ? myPayslips.map((pay, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
                <a href={`/${pay.file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{pay.title}</a>
                <span style={{ fontSize: 12, color: "var(--gray3)" }}>{String(pay.uploaded_on || "").slice(0, 10)}</span>
                <a href={`/${pay.file_path}`} target="_blank" rel="noopener noreferrer" data-no-spa className="btn btn-purple btn-xs">Download</a>
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>Your payslips will be visible here.</p>}
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="students-group" size={18} /> Classes Taken — Per Student</div></div>
            <div style={{ overflowX: "auto" }}>
              <table className="ptm-students-table">
                <thead><tr><th>Student</th><th>Classes Taken</th><th>Present</th><th>Absent</th><th>Late</th><th>Attendance</th></tr></thead>
                <tbody>
                  {classesPerStudent.length > 0 ? classesPerStudent.map((cs) => (
                    <tr key={cs.id}>
                      <td>{cs.full_name || `Unnamed #${cs.id}`}</td>
                      <td>{cs.sessions_taken}</td>
                      <td>{cs.present_count || 0}</td>
                      <td>{cs.absent_count || 0}</td>
                      <td>{cs.late_count || 0}</td>
                      <td>{cs.att_pct !== null && cs.att_pct !== undefined ? <span className={`ptm-badge ${cs.att_pct >= 75 ? "completed" : cs.att_pct >= 50 ? "on-track" : "at-risk"}`}>{cs.att_pct}%</span> : "—"}</td>
                    </tr>
                  )) : <tr><td colSpan={6} style={{ textAlign: "center", color: "var(--gray3)", padding: 16 }}>You aren&apos;t assigned to any classes yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* RESOURCES */}
      {tab === "resources" && (
        <div>
          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="resources" size={18} /> Upload a Resource</div></div>
            {!myClasses.length && <p>You have no assigned classes. Enter an exact course name or subject to share with students enrolled in matching classes.</p>}
            <form method="post" action="/teacher/resources" encType="multipart/form-data" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 10, alignItems: "end" }}>
              {myClasses.length > 0 && <label style={{ fontSize: 11, color: "var(--gray3)" }}>CLASS
                <select
                  className="inp"
                  name="class_id"
                  required
                  value={resClassId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setResClassId(nextId);
                    const cl = myClasses.find((x) => String(x.id) === String(nextId));
                    if (cl) setResSubject(String(cl.subject || cl.name || ""));
                  }}
                >
                  <option value="">Choose a class</option>
                  {myClasses.map((cl) => <option key={cl.id} value={cl.id}>{cl.name} ({cl.subject})</option>)}
                </select>
              </label>}
              <div><label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>SUBJECT</label><input className="inp" name="subject" placeholder="e.g. Python Programming" value={resSubject} onChange={(e) => setResSubject(e.target.value)} required /></div>
              <div><label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>TITLE</label><input className="inp" name="title" placeholder="Resource title" required /></div>
              <div><label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>TYPE</label><select className="inp" name="rtype"><option>PDF</option><option>Note</option><option>Video</option><option>Quiz</option></select></div>
              <div><label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>FILE</label><input type="file" name="file" accept=".pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg,.mp4,.txt" /></div>
              <div><label style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>OR A LINK</label><input className="inp" type="url" name="url" placeholder="https://…" /></div>
              <button className="btn btn-purple" type="submit" style={{ height: 38 }}>Upload</button>
            </form>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
            {["All", ...resSubjects].map((s) => (
              <button key={s} type="button" className={`btn btn-xs ${resFilter === s ? "btn-purple" : "btn-ghost"}`} onClick={() => setResFilter(s)}>{s}</button>
            ))}
          </div>

          <div className="ptm-subhead"><Icon name="file" size={15} /> Documents</div>
          <div className="ptm-res-grid" style={{ marginBottom: 18 }}>
            {docsFiltered.length > 0 ? docsFiltered.map((r) => (
              <div key={r.id} className="card" style={{ position: "relative" }}>
                <a href={isSafeHref(r.url) ? apiUrl(r.url) : "#"} target="_blank" rel="noopener noreferrer" data-no-spa style={{ textDecoration: "none", color: "inherit", display: "block" }}>
                  <Icon name="file" size={22} />
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 6 }}>{r.title}</div>
                  <div style={{ color: "var(--gray3)", fontSize: 11 }}>{r.subject}{r.class_name ? " / " + r.class_name : ""}{r.uploaded_by ? ` · ${r.uploaded_by}` : ""}</div>
                </a>
                {(r.teacher_id != null ? r.teacher_id === teacher.id : r.uploaded_by === teacher.full_name) && (
                  <form method="post" action={`/teacher/resources/${r.id}/delete`} data-confirm={`Delete “${r.title}” for everyone?`} style={{ position: "absolute", top: 8, right: 8 }}>
                    <button type="submit" className="btn btn-ghost btn-xs" aria-label={`Delete ${r.title}`}><Icon name="trash" size={14} /></button>
                  </form>
                )}
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>{resDocs.length ? "No documents match this filter" : "No documents uploaded yet"}</p>}
          </div>

          <div className="ptm-subhead"><Icon name="video" size={15} /> Media &amp; Quizzes</div>
          <div className="ptm-res-grid">
            {mediaFiltered.length > 0 ? mediaFiltered.map((r) => (
              <div key={r.id} className="card" style={{ position: "relative" }}>
                <a href={isSafeHref(r.url) ? apiUrl(r.url) : "#"} target="_blank" rel="noopener noreferrer" data-no-spa style={{ textDecoration: "none", color: "inherit", display: "block" }}>
                  <Icon name={r.rtype === "Quiz" ? "exams" : "video"} size={22} />
                  <div style={{ fontWeight: 600, fontSize: 13, marginTop: 6 }}>{r.title}</div>
                  <div style={{ color: "var(--gray3)", fontSize: 11 }}>{r.subject}{r.class_name ? " / " + r.class_name : ""}{r.uploaded_by ? ` · ${r.uploaded_by}` : ""}</div>
                </a>
                {(r.teacher_id != null ? r.teacher_id === teacher.id : r.uploaded_by === teacher.full_name) && (
                  <form method="post" action={`/teacher/resources/${r.id}/delete`} data-confirm={`Delete “${r.title}” for everyone?`} style={{ position: "absolute", top: 8, right: 8 }}>
                    <button type="submit" className="btn btn-ghost btn-xs" aria-label={`Delete ${r.title}`}><Icon name="trash" size={14} /></button>
                  </form>
                )}
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>{resMedia.length ? "No media matches this filter" : "No media uploaded yet"}</p>}
          </div>
        </div>
      )}

      {/* SCORECARD */}
      {tab === "scorecard" && (
        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-head"><div className="card-head-left"><Icon name="trophy" size={18} /> XP Leaderboard — Your Students</div></div>
            {podiumOrder.length > 0 ? (
              <div className="ptm-podium">
                {podiumOrder.map((p) => (
                  <div key={p.rank} className={`ptm-podium-spot rank-${p.rank}`}>
                    {p.rank === 1 && <div style={{ color: "#fbbf24" }}><Icon name="crown" size={20} /></div>}
                    <div className="ptm-podium-avatar" style={{ background: `linear-gradient(135deg,${p.colors?.[0] || "#8B5CF6"},${p.colors?.[1] || "#22d3ee"})` }}>{p.initials}</div>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{p.name}</div>
                    <div style={{ fontSize: 12, color: "#fcd34d" }}>{p.xp} XP</div>
                    <div className="ptm-podium-bar">{p.rank}</div>
                  </div>
                ))}
              </div>
            ) : <p style={{ color: "var(--gray3)" }}>No students yet.</p>}
          </div>

          <div className="stat-row" style={{ marginBottom: 20 }}>
            <div className="stat-card sc1"><div className="stat-val">{c.total_students ?? 0}</div><div className="stat-lbl">Active Students</div></div>
            <div className="stat-card sc2"><div className="stat-val">{c.total_homework ?? 0}</div><div className="stat-lbl">Homework Assigned</div></div>
            <div className="stat-card sc3"><div className="stat-val">{c.open_doubts ?? 0}</div><div className="stat-lbl">Open Doubts</div></div>
            <div className="stat-card sc4"><div className="stat-val">{feedbackList.length ? c.feedback_avg : "—"}</div><div className="stat-lbl">Mentor Rating ({feedbackList.length})</div></div>
          </div>

          <div className="card">
            <div className="card-head"><div className="card-head-left"><Icon name="achievement" size={18} /> Full Leaderboard</div></div>
            <table className="ptm-students-table">
              <tbody>
                {leaderboard.map((p) => (
                  <tr key={p.rank}>
                    <td style={{ width: 40, fontWeight: 700, color: "var(--gray3)" }}>#{p.rank}</td>
                    <td>{p.name}</td>
                    <td style={{ color: "var(--gray3)" }}>{p.xp} XP · Lv {p.level}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <style>{`
.ptm-chart-wrap{height:160px;display:flex;align-items:flex-end;gap:10px;padding-bottom:24px;}
.ptm-bar-group{flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;height:100%;justify-content:flex-end;position:relative;}
.ptm-bar{width:100%;border-radius:8px 8px 0 0;}
.ptm-bar.sessions{background:linear-gradient(180deg,#8B5CF6,#2563eb);}
.ptm-bar.completed{background:linear-gradient(180deg,#34d399,#059669);}
.ptm-bar-label{font-size:10px;color:var(--gray3);position:absolute;bottom:-20px;left:50%;transform:translateX(-50%);white-space:nowrap;}
.ptm-students-table{width:100%;border-collapse:collapse;}
.ptm-students-table th{font-size:11px;color:var(--gray3);text-transform:uppercase;letter-spacing:1px;padding:10px 12px;text-align:left;border-bottom:1px solid var(--border);}
.ptm-students-table td{padding:12px;font-size:13px;border-bottom:1px solid var(--border);}
.ptm-students-table tbody tr{cursor:pointer;}
.ptm-students-table tbody tr:hover td{background:rgba(139,92,246,.06);}
.student-name{display:flex;align-items:center;gap:10px;}
.s-avatar{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;flex-shrink:0;}
.progress-bar-wrap{height:6px;background:rgba(148,163,184,.18);border-radius:4px;overflow:hidden;width:80px;}
.progress-fill{height:100%;border-radius:4px;background:linear-gradient(90deg,#8B5CF6,#22d3ee);}
.ptm-badge{font-size:11px;padding:4px 9px;border-radius:20px;font-weight:600;white-space:nowrap;}
.ptm-badge.completed{background:rgba(52,211,153,.16);color:#34d399;}
.ptm-badge.on-track{background:rgba(139,92,246,.16);color:#C084FC;}
.ptm-badge.at-risk{background:rgba(248,113,113,.16);color:#f87171;}
.ptm-subhead{font-size:12px;color:var(--gray3);text-transform:uppercase;letter-spacing:1px;margin:14px 0 8px;font-weight:700;display:flex;align-items:center;gap:6px;}
.ptm-res-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px;}
.ptm-podium{display:flex;align-items:flex-end;justify-content:center;gap:18px;margin:16px 0;}
.ptm-podium-spot{text-align:center;width:130px;}
.ptm-podium-avatar{width:56px;height:56px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:16px;color:#fff;margin:0 auto 8px;}
.ptm-podium-bar{margin-top:10px;border-radius:10px 10px 0 0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px;color:#fff;}
.ptm-podium-spot.rank-1 .ptm-podium-bar{height:90px;background:linear-gradient(180deg,#fbbf24,#f59e0b);}
.ptm-podium-spot.rank-2 .ptm-podium-bar{height:62px;background:linear-gradient(180deg,#cbd5e1,#94a3b8);}
.ptm-podium-spot.rank-3 .ptm-podium-bar{height:46px;background:linear-gradient(180deg,#fb923c,#ea580c);}
      `}</style>
    </TeacherLayout>
  );
}
