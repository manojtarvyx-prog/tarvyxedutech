import { apiUrl } from "@/services/spaClient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

const LETTERS = ["A", "B", "C", "D"];

export function ExamTakePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const exam = c.exam || { id: 0, title: "Exam", subject: "", duration_mins: 30, questions: [] };
  const questions: any[] = exam.questions || [];
  const attemptId = c.attempt_id;
  const totalSecs = Number(exam.duration_mins || 30) * 60;

  const [answers, setAnswers] = useState<Record<number, number | string>>({});
  const [viol, setViol] = useState({ tab: 0, copy: 0, focus: 0, right: 0 });
  const [warnMsg, setWarnMsg] = useState<string | null>(null);
  const [left, setLeft] = useState(totalSecs);
  const [done, setDone] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  const confirmation = useRef<HTMLDialogElement>(null);
  const doneRef = useRef(done);
  doneRef.current = done;
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const countsRef = useRef(viol);
  const tvRef = useRef(0);
  const tv = viol.tab + viol.copy + viol.focus + viol.right;
  tvRef.current = tv;

  const doSubmit = useCallback(async () => {
    if (doneRef.current) return;
    setSubmitErr(null);
    doneRef.current = true;
    confirmation.current?.close();
    setDone(true);
    try {
      const res = await fetch(apiUrl(`/exams/${exam.id}/submit`), {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: answersRef.current, violation_counts: countsRef.current, violations: tvRef.current, attempt_id: attemptId }),
      });
      const d = await res.json();
      if (d.error) { setSubmitErr(d.error); return; }
      setResult(d);
    } catch {
      setSubmitErr("Submission failed. Please retry.");
    }
  }, [exam.id, attemptId]);

  const addViol = useCallback(
    (type: "tab" | "copy" | "focus" | "right", msg: string) => {
      if (doneRef.current) return;
      const prev = countsRef.current;
      countsRef.current = { ...prev, [type]: prev[type] + 1 };
      setViol(countsRef.current);
      if (++tvRef.current >= 5) void doSubmit();
      setWarnMsg(msg);
    },
    [doSubmit]
  );

  useEffect(() => {
    if (done) return;
    const id = window.setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          void doSubmit();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [done, doSubmit]);

  useEffect(() => {
    const onVis = () => { if (document.hidden && !doneRef.current) addViol("tab", "Tab switch detected! Recorded."); };
    const onBlur = () => { if (!doneRef.current) addViol("focus", "Focus lost! Recorded."); };
    const onCopy = (e: ClipboardEvent) => { if (!doneRef.current) { e.preventDefault(); addViol("copy", "Copy attempt blocked!"); } };
    const onCut = (e: ClipboardEvent) => { if (!doneRef.current) e.preventDefault(); };
    const onCtx = (e: MouseEvent) => { if (!doneRef.current) { e.preventDefault(); addViol("right", "Right-click blocked!"); } };
    const onKey = (e: KeyboardEvent) => {
      if (doneRef.current) return;
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "u", "s"].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === "c") addViol("copy", "Ctrl+C blocked!");
      }
      if (e.key === "F12" || (e.ctrlKey && e.shiftKey && e.key === "I")) {
        e.preventDefault();
        addViol("tab", "DevTools blocked!");
      }
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => { if (!doneRef.current) { e.preventDefault(); e.returnValue = ""; } };

    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("contextmenu", onCtx);
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("contextmenu", onCtx);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [addViol]);

  const handleSubmit = async () => {
    if (done) return;
    const count = Object.keys(answers).length;
    if (count < questions.length) {
      confirmation.current?.showModal();
      return;
    }
    await doSubmit();
  };

  const pct = totalSecs ? (left / totalSecs) * 100 : 0;
  const ringColor = left <= 60 ? "var(--coral)" : left <= 180 ? "var(--yellow)" : "var(--purple)";
  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  const sc = Number(result?.score || 0);

  return (
    <StudentLayout title={exam.title} page="exams" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <dialog ref={confirmation} aria-labelledby="confirm-title" style={{ margin: "auto", maxWidth: "min(420px,92vw)", border: "1px solid var(--border)", borderRadius: 16, padding: 24, background: "var(--card)", color: "var(--white)" }}>
        <h3 id="confirm-title">Submit with unanswered questions?</h3>
        <p style={{marginBlock: 16}}>You answered {Object.keys(answers).length} of {questions.length} questions. Unanswered questions receive zero marks.</p>
        <div style={{display:"flex", flexWrap:"wrap", gap:10}}>
          <button type="button" className="btn btn-ghost" onClick={() => confirmation.current?.close()}>Keep working</button>
          <button type="button" className="btn btn-purple" onClick={() => void doSubmit()}>Submit anyway</button>
        </div>
      </dialog>
      <div className="exam-shell" id="examShell" onContextMenu={(e) => e.preventDefault()}>
        <div className="exam-main">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, flexWrap: "wrap", gap: 10 }}>
            <div>
              <h2 style={{ fontFamily: "var(--font-head)", fontSize: "1.2rem", color: "var(--white)", marginBottom: 3 }}>{exam.title}</h2>
              <div style={{ fontSize: ".75rem", color: "var(--gray3)" }}>
                <span className="ei"><Icon name="book" /></span> {exam.subject} · <span className="ei"><Icon name="question" /></span> {questions.length} questions · <span className="ei"><Icon name="clock" /></span> {exam.duration_mins} mins
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <div style={{ background: "var(--coral-lt)", border: "1px solid rgba(232,97,74,.3)", borderRadius: "var(--r)", padding: "6px 12px", fontSize: ".74rem", fontWeight: 700, color: "var(--coral)" }}>
                <span className="ei"><Icon name="eye" /></span> AI Proctored
              </div>
              <div style={{ background: "var(--bg3)", borderRadius: "var(--r)", padding: "6px 12px", fontSize: ".74rem", fontWeight: 700, color: "var(--gray2)", border: "1px solid var(--border)" }}>
                <span className="ei"><Icon name="alert" /></span> Violations: <span id="violCount">{tv}</span>
              </div>
            </div>
          </div>

          <div className="p-strip" id="pStrip">
            {questions.map((_, idx) => (
              <div key={idx} className={`p-dot${answers[idx] !== undefined ? " done" : idx === Object.keys(answers).length ? " current" : ""}`} />
            ))}
          </div>

          {!result && !submitErr && questions.map((q, qidx) => (
            <div key={qidx} className={`q-card${answers[qidx] !== undefined ? " answered" : ""}`} id={`qcard-${qidx}`}>
              <div className="q-num">Question {qidx + 1} of {questions.length} · {q.marks || 1} {q.marks > 1 ? "marks" : "mark"}</div>
              <div className="q-text">{q.q}</div>
              {q.marks > 1 && <textarea className="inp" rows={q.marks === 5 ? 8 : 4} maxLength={5000}
                aria-label={`Answer question ${qidx + 1}`} placeholder="Write your answer" disabled={done}
                onChange={event => {
                  const text = event.currentTarget.value;
                  setAnswers(previous => {
                    const next = {...previous};
                    if (text.trim()) next[qidx] = text; else delete next[qidx];
                    return next;
                  });
                }} />}
              {(q.options || []).map((opt: string, aidx: number) => (
                <button
                  key={aidx}
                  type="button"
                  className={`opt-btn${answers[qidx] === aidx ? " sel" : ""}`}
                  onClick={() => { if (!done) setAnswers((prev) => ({ ...prev, [qidx]: aidx })); }}
                >
                  <span className="opt-letter">{LETTERS[aidx] || aidx + 1}</span>{opt}
                </button>
              ))}
            </div>
          ))}

          {!done && (
            <div id="submitArea" style={{ textAlign: "center", padding: "18px 0" }}>
              <button type="button" onClick={() => void handleSubmit()} className="btn btn-purple" style={{ padding: "13px 32px", fontSize: ".95rem" }}>
                <span className="ei"><Icon name="check-circle" /></span> Submit Exam
              </button>
              <div style={{ fontSize: ".72rem", color: "var(--gray3)", marginTop: 8 }}>Answer all questions before submitting</div>
            </div>
          )}

          {(result || submitErr) && (
            <div id="resultArea">
              <div className="result-card">
                <div style={{ fontSize: "2.8rem", marginBottom: 10 }}><span className="ei"><Icon name="trophy" /></span></div>
                {result?.pending ? <p>Submitted for teacher review. Your score and XP will appear after grading.</p> : submitErr ? (
                  <div style={{ fontFamily: "var(--font-head)", fontSize: "1rem", margin: "8px 0 12px", color: "var(--coral)" }}>{submitErr}
                    {submitErr === "Submission failed. Please retry." && <button type="button" className="btn btn-purple" onClick={() => {
                      doneRef.current = false;
                      void doSubmit();
                    }}>Retry submission</button>}</div>
                ) : (
                  <>
                    <div style={{ fontFamily: "var(--font-head)", fontSize: "2.8rem", fontWeight: 800, color: sc >= 80 ? "var(--green)" : sc >= 60 ? "var(--yellow)" : "var(--coral)" }}>{sc}%</div>
                    <div style={{ fontFamily: "var(--font-head)", fontSize: "1rem", margin: "8px 0 4px", color: "var(--white)" }}>
                      {sc >= 80 ? "Excellent!" : sc >= 60 ? "Good job!" : sc >= 40 ? "Keep practicing!" : "Don't give up!"}
                    </div>
                    <div style={{ fontSize: ".82rem", color: "var(--gray3)", marginBottom: 16 }}>
                      {result.correct}/{result.total} marks · +{result.xp} XP earned
                      {result.violations > 0 ? ` · ${result.violations} violation(s)` : " · Clean exam!"}
                    </div>
                  </>
                )}
                <div style={{ display: "flex", gap: 9, justifyContent: "center", flexWrap: "wrap" }}>
                  <a href="/exams" className="btn btn-ghost btn-sm">← Back</a>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="exam-side">
          <div className="proctor-card" style={{ textAlign: "center" }}>
            <div className="proctor-title" style={{ justifyContent: "center" }}><span className="ei"><Icon name="clock" /></span> Time Left</div>
            <div className="timer-ring" style={{ background: `conic-gradient(${ringColor} ${pct}%, var(--bg4) 0)` }}>
              <div className="timer-inner">
                <div className="timer-time">{fmt(left)}</div>
                <div className="timer-lbl">remaining</div>
              </div>
            </div>
          </div>

          <div className="proctor-card">
            <div className="proctor-title"><span className="ei"><Icon name="eye" /></span> AI Proctor</div>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--green)", animation: "blink 1.5s infinite", flexShrink: 0, display: "inline-block" }} />
              <span style={{ fontSize: ".76rem", color: "var(--green)", fontWeight: 600 }}>Monitoring</span>
            </div>
            <div className="v-row"><span><Icon name="refresh" size={14} /> Tab Switches</span><span className={`v-cnt${viol.tab > 0 ? " bad" : ""}`}>{viol.tab}</span></div>
            <div className="v-row"><span><Icon name="clipboard" size={14} /> Copy Attempts</span><span className={`v-cnt${viol.copy > 0 ? " bad" : ""}`}>{viol.copy}</span></div>
            <div className="v-row"><span><Icon name="eye" size={14} /> Focus Lost</span><span className={`v-cnt${viol.focus > 0 ? " bad" : ""}`}>{viol.focus}</span></div>
            <div className="v-row"><span><Icon name="pointer" size={14} /> Right Clicks</span><span className={`v-cnt${viol.right > 0 ? " bad" : ""}`}>{viol.right}</span></div>
          </div>

          <div className="proctor-card">
            <div className="proctor-title"><Icon name="progress" size={14} /> Progress</div>
            {questions.map((_, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                <span style={{ width: 22, height: 22, borderRadius: 6, background: answers[idx] !== undefined ? "var(--purple)" : "var(--bg3)", color: answers[idx] !== undefined ? "#fff" : "var(--gray2)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: ".7rem", fontWeight: 700 }}>
                  {answers[idx] !== undefined ? "✓" : idx + 1}
                </span>
                <span style={{ fontSize: ".73rem", color: answers[idx] !== undefined ? "var(--purple)" : "var(--gray3)" }}>
                  {answers[idx] !== undefined ? "Answered" : "Not answered"}
                </span>
              </div>
            ))}
          </div>

          <div className="proctor-card">
            <div className="proctor-title"><Icon name="clipboard" size={14} /> Rules</div>
            <div style={{ fontSize: ".72rem", color: "var(--gray3)", display: "flex", flexDirection: "column", gap: 4 }}>
              <span><Icon name="ban" size={13} /> No tab switching</span>
              <span><Icon name="ban" size={13} /> No copy-paste</span>
              <span><Icon name="ban" size={13} /> Stay focused</span>
              <span><Icon name="check-circle" size={13} /> Submit before time ends</span>
              <span><Icon name="alert" size={13} /> 5+ violations = auto-submit</span>
            </div>
          </div>
        </div>
      </div>

      {warnMsg && (
        <div className="warn-overlay">
          <div style={{ fontSize: "2.8rem", marginBottom: 10 }}><Icon name="alert" size={44} /></div>
          <h2 style={{ fontFamily: "var(--font-head)", color: "#fff", marginBottom: 10 }}>Violation Detected!</h2>
          <p style={{ fontSize: ".9rem", opacity: 0.9, maxWidth: 380, marginBottom: 18 }}>{warnMsg}</p>
          <button type="button" onClick={() => setWarnMsg(null)} className="btn" style={{ background: "#fff", color: "var(--coral)" }}>
            I Understand — Continue
          </button>
        </div>
      )}

      <style>{`
.page{padding:0!important;}
.exam-shell{display:grid;grid-template-columns:1fr 280px;height:calc(100vh - 58px);}
.exam-main{padding:20px 24px;overflow-y:auto;background:var(--bg);}
.exam-side{background:var(--bg2);padding:16px 13px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;border-left:1px solid var(--border);}
.proctor-card{background:var(--card);border-radius:var(--r);padding:12px;border:1px solid var(--border);}
.proctor-title{font-family:var(--font-head);font-size:.82rem;font-weight:700;margin-bottom:7px;color:var(--white);display:flex;align-items:center;gap:6px;}
.v-row{display:flex;align-items:center;justify-content:space-between;font-size:.73rem;padding:5px 0;border-bottom:1px solid var(--border);color:var(--gray2);}
.v-row:last-child{border:none;}
.v-cnt{font-family:var(--font-head);font-size:.9rem;font-weight:700;color:var(--white);}
.v-cnt.bad{color:var(--coral);}
.timer-ring{width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;margin:0 auto;}
.timer-inner{width:66px;height:66px;border-radius:50%;background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;}
.timer-time{font-family:var(--font-head);font-size:.95rem;font-weight:800;color:var(--white);}
.timer-lbl{font-size:.55rem;color:var(--gray3);}
.q-card{background:var(--card);border-radius:var(--r2);padding:18px 20px;margin-bottom:12px;border:1px solid var(--border);}
.q-card.answered{border-color:var(--purple);}
.q-num{font-size:.66rem;font-weight:700;color:var(--gray3);text-transform:uppercase;letter-spacing:.05em;margin-bottom:7px;}
.q-text{font-family:var(--font-head);font-size:.95rem;font-weight:700;margin-bottom:14px;color:var(--white);line-height:1.5;}
.opt-btn{display:flex;align-items:center;gap:10px;width:100%;padding:10px 13px;border-radius:var(--r);border:1px solid var(--border2);background:var(--card2);font-size:.84rem;font-weight:500;cursor:pointer;margin-bottom:7px;text-align:left;transition:all .15s;font-family:inherit;color:var(--gray1);}
.opt-btn:hover{border-color:var(--purple);background:var(--purple-gl);color:var(--white);}
.opt-btn.sel{border-color:var(--purple);background:var(--purple-lt);color:var(--white);}
.opt-letter{width:26px;height:26px;border-radius:7px;background:var(--bg3);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.74rem;flex-shrink:0;color:var(--gray2);}
.opt-btn.sel .opt-letter{background:var(--purple);color:#fff;}
.p-strip{display:flex;gap:5px;margin-bottom:14px;}
.p-dot{flex:1;height:5px;border-radius:3px;background:var(--bg4);transition:background .3s;}
.p-dot.done{background:var(--purple);}
.p-dot.current{background:var(--coral);}
.result-card{background:var(--card);border-radius:var(--r2);padding:28px;text-align:center;box-shadow:var(--sh3);max-width:420px;margin:40px auto;border:1px solid var(--border2);}
.warn-overlay{position:fixed;inset:0;background:rgba(232,97,74,.96);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-align:center;padding:40px;}
@media(max-width:900px){.exam-shell{grid-template-columns:1fr;}.exam-side{display:none;}}
      `}</style>
    </StudentLayout>
  );
}
