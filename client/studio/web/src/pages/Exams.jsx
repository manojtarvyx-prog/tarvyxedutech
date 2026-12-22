import { useEffect, useState } from "react";
import { Plus, ClipboardList, Trash, Clock, CircleCheck, X, ChevronRight } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { api } from "../services/api.js";
import { useAsync } from "../hooks/useAsync.js";
import { PageHeader, Card, Badge, Skeleton, ErrorNotice, EmptyState, Modal, Metric } from "../components/ui/index.jsx";
import { formatDate } from "../utils/format.js";

const LETTERS = ["A", "B", "C", "D"];
const blankQuestion = () => ({ marks: 1, q: "", options: ["", "", "", ""], ans: 0 });

/** Write a multiple-choice exam and send it to a class or one student. Students see it
 *  in their Exams tab straight away and are notified. */
function NewExamModal({ open, onClose, onCreated }) {
  const { classes, notify } = useApp();
  const [form, setForm] = useState({ title: "", subject: "", classId: "", studentId: "all", durationMins: 20, allowRetake: false, maxAttempts: 2 });
  const [questions, setQuestions] = useState([blankQuestion()]);
  const [roster, setRoster] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({ title: "", subject: "", classId: classes[0]?.id ?? "", studentId: "all", durationMins: 20, allowRetake: false, maxAttempts: 2 });
    setQuestions([blankQuestion()]);
    setError("");
  }, [open, classes]);
  useEffect(() => {
    if (!open || !form.classId) return;
    let alive = true;
    api.getStudents({ classId: form.classId }).then((r) => alive && setRoster(r)).catch(() => setRoster([]));
    return () => { alive = false; };
  }, [open, form.classId]);

  const setQ = (i, patch) => setQuestions((qs) => qs.map((q, n) => (n === i ? { ...q, ...patch } : q)));
  const setOpt = (i, k, v) => setQuestions((qs) => qs.map((q, n) => (n === i ? { ...q, options: q.options.map((o, m) => (m === k ? v : o)) } : q)));
  const complete = questions.filter((q) => q.q.trim() && (q.marks > 1 || q.options.every((o) => o.trim())));
  const cls = classes.find((c) => String(c.id) === String(form.classId));

  const submit = async (e) => {
    e.preventDefault();
    if (form.title.trim().length < 3) return setError("Give the exam a title (at least 3 characters).");
    if (!complete.length) return setError("Complete a question before assigning this exam.");
    if (complete.length < questions.length) return setError(`Question ${questions.findIndex((q) => !(q.q.trim() && (q.marks > 1 || q.options.every((o) => o.trim())))) + 1} is not finished. Fill it in or remove it.`);
    setSaving(true);
    try {
      const res = await api.createExam({
        ...form, title: form.title.trim(), classId: Number(form.classId), durationMins: Number(form.durationMins) || 20,
        studentId: form.studentId === "all" ? null : Number(form.studentId), questions,
      });
      notify(`Exam sent to ${res.students} student${res.students === 1 ? "" : "s"} · it's in their Exams tab`);
      onCreated();
      onClose();
    } catch (err) {
      setError(err.message || "Could not create the exam.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New exam" wide
      footer={<>
        <span className="muted small exam-count">{complete.length} question{complete.length === 1 ? "" : "s"} ready</span>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" type="submit" form="new-exam" disabled={saving || !classes.length}>
          {saving ? <><span className="btn-spin" aria-hidden /> Sending…</> : form.studentId !== "all"
            ? `Send to ${roster.find((r) => String(r.id) === String(form.studentId))?.name.split(" ")[0] ?? "student"}`
            : `Send to ${cls ? cls.studentCount : 0} student${cls?.studentCount === 1 ? "" : "s"}`}
        </button>
      </>}>
      {!classes.length ? <p className="muted">You need at least one class before you can set an exam.</p> : (
        <form id="new-exam" className="form" onSubmit={submit} noValidate>
          <div className="form-row">
            <label className="field"><span>Title</span>
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={160} placeholder="e.g. Python basics – unit test 1" /></label>
            <label className="field"><span>Subject <em className="muted">(optional)</em></span>
              <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} maxLength={80} placeholder={cls?.subject || "Uses the class subject"} /></label>
          </div>
          <div className="form-row">
            <label className="field"><span>Class</span>
              <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value, studentId: "all" })}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.studentCount} students</option>)}
              </select></label>
            <label className="field"><span>For</span>
              <select value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
                <option value="all">Everyone in the class ({roster.length})</option>
                {roster.map((r) => <option key={r.id} value={r.id}>{r.name} only</option>)}
              </select></label>
            <label className="field field-sm"><span>Time limit</span>
              <span className="input-suffix"><input type="number" min={1} max={240} value={form.durationMins} onChange={(e) => setForm({ ...form, durationMins: Number(e.target.value) })} /><em>min</em></span></label>
          </div>

          <div className="exam-qs">
            {questions.map((q, i) => (
              <fieldset key={i} className="exam-q">
                <legend>Question {i + 1}</legend>
                {questions.length > 1 && <button type="button" className="icon-btn exam-q-remove" onClick={() => setQuestions((qs) => qs.filter((_, n) => n !== i))} aria-label={`Remove question ${i + 1}`}><X size={16} /></button>}
                <textarea rows={2} value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} maxLength={500} placeholder="Type the question" aria-label={`Question ${i + 1}`} />
                <select aria-label={`Question ${i+1} type`} value={q.marks} onChange={event => setQ(i, {marks: Number(event.target.value)})}>
                  <option value={1}>Multiple choice (1 mark)</option>
                  <option value={2}>Written (2 marks)</option>
                  <option value={5}>Written (5 marks)</option>
                </select>
                {q.marks === 1 && <div className="exam-opts" role="radiogroup" aria-label="Options; choose the right answer">
                  {q.options.map((o, k) => (
                    <label key={k} className={`exam-opt ${q.ans === k ? "is-right" : ""}`}>
                      <input type="radio" name={`ans-${i}`} checked={q.ans === k} onChange={() => setQ(i, { ans: k })} aria-label={`Option ${LETTERS[k]} is the right answer`} />
                      <b>{LETTERS[k]}</b>
                      <input value={o} onChange={(e) => setOpt(i, k, e.target.value)} maxLength={200} placeholder={`Option ${LETTERS[k]}`} />
                      {q.ans === k && <span className="exam-right"><CircleCheck size={14} /> Right answer</span>}
                    </label>
                  ))}
                </div>}
              </fieldset>
            ))}
          </div>
          <label><input type="checkbox" checked={form.allowRetake} onChange={e => setForm({...form, allowRetake: e.target.checked})} /> Allow retakes</label>
          {form.allowRetake && <label className="field">Maximum attempts including first
            <input type="number" required min={2} value={form.maxAttempts || ""} onChange={e => setForm({...form, maxAttempts: Number(e.target.value)})} />
          </label>}
          <button type="button" className="btn btn-ghost" onClick={() => setQuestions((qs) => [...qs, blankQuestion()])}><Plus size={16} /> Add question</button>
          <p className="muted small">Choose the correct option for multiple choice. Grade written responses after submission. Each attempt uses the time limit above.</p>
          {error && <p className="field-error" role="alert">{error}</p>}
        </form>
      )}
    </Modal>
  );
}

const STATUS = { done: ["Finished", "success"], started: ["Started", "info"], "not-started": ["Not started", "neutral"] };

function ExamDetail({ exam, onClose, onDeleted }) {
  const { notify } = useApp();
  const { data, loading, error, reload } = useAsync(() => api.getExam(exam.id), [exam.id]);
  const [deleting, setDeleting] = useState(false);
  const remove = async () => {
    if (!confirm(`Delete "${exam.title}"? Students' results for it are deleted too.`)) return;
    setDeleting(true);
    try { await api.deleteExam(exam.id); notify("Exam deleted"); onDeleted(); onClose(); }
    catch (e) { notify(e.message, "danger"); setDeleting(false); }
  };
  return (
    <Modal open onClose={onClose} title={exam.title} wide
      footer={<><button className="btn btn-ghost danger" onClick={remove} disabled={deleting}><Trash size={15} /> Delete exam</button><button className="btn btn-primary" onClick={onClose}>Done</button></>}>
      <div className="work-meta">
        <Badge>{exam.subject || "Exam"}</Badge>
        <span className="muted small"><Clock size={13} /> {exam.durationMins} min · {exam.questions} question{exam.questions === 1 ? "" : "s"} · set {formatDate(exam.createdOn)}</span>
      </div>
      {error && <ErrorNotice error={error} onRetry={reload} />}
      {loading ? <Skeleton height={160} /> : data && (
        <>
          <table className="table exam-table">
            <thead><tr><th>Student</th><th>Status</th><th>Score</th><th className="hide-sm">Finished</th></tr></thead>
            <tbody>
              {data.students.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong>{s.memberId && <span className="muted small"> · {s.memberId}</span>}</td>
                  <td><Badge tone={STATUS[s.status][1]}>{STATUS[s.status][0]}</Badge>
                    {s.attempts.map((a, i) => <details key={i} style={{ whiteSpace: "normal", marginTop: 8 }}>
                      <summary>Attempt {s.attempts.length - i} · {a.pending ? "Needs grading" : a.score + "%"} · View answers</summary>
                      <p>{a.ended} · Violations: {a.violations}</p>
                      <form onSubmit={async event => {
                        event.preventDefault();
                        const grades = Object.fromEntries(Array.from(new FormData(event.currentTarget), ([key, value]) => [key, Number(value)]));
                        try {
                          const result = await api.gradeExam(exam.id, a.id, grades);
                          notify("Grade saved: " + result.score + "%");
                          await reload();
                        } catch (error) { notify(error.message, "danger"); }
                      }}>
                      {data.questions.map((q, n) => <div key={n} style={{ marginBlock: 8 }}>
                        <b>{n + 1}. {q.q}</b>
                        {q.marks > 1 ? <>
                          <p style={{whiteSpace: "pre-wrap", overflowWrap: "anywhere"}}>{a.answers[n] || "Unanswered"}</p>
                          {a.pending && a.answers[n] ? <label>Marks out of {q.marks}
                            <input name={String(n)} type="number" min={0} max={q.marks} step={1} required />
                          </label> : <span>{a.grades[n] ?? 0}/{q.marks} marks</span>}
                        </> : <>
                          <div>Response: {q.options[a.answers[n]] ?? "Unanswered"}</div>
                          <div>Correct: {q.options[q.ans]}</div>
                        </>}
                      </div>)}
                      {a.pending && <button type="submit" className="btn btn-primary">Publish grade</button>}
                      </form>
                    </details>)}</td>
                  <td>{s.score == null ? "—" : <Metric value={s.score} />}</td>
                  <td className="hide-sm muted small">{s.finishedAt ? String(s.finishedAt).slice(0, 16) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="exam-preview">
            <summary>See the questions</summary>
            <ol>{data.questions.map((q, i) => (
              <li key={i}><p>{q.q}</p><ul>{q.marks > 1 ? <li>Written · {q.marks} marks</li> : q.options.map((o, k) => <li key={k} className={k === q.ans ? "is-right" : ""}>{LETTERS[k]}. {o}{k === q.ans && " ✓"}</li>)}</ul></li>
            ))}</ol>
          </details>
        </>
      )}
    </Modal>
  );
}

export default function Exams() {
  const { data, loading, error, reload } = useAsync(() => api.getExams());
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState(null);
  const exams = data ?? [];

  return (
    <div className="page">
      <PageHeader title="Exams" subtitle="Timed multiple-choice exams. Students take them in their Exams tab and you see the scores here."
        actions={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New exam</button>} />
      {error && <ErrorNotice error={error} onRetry={reload} />}
      <Card padded={false}>
        {loading ? <div className="card-body"><Skeleton height={200} /></div> : exams.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No exams yet" text="Write a short exam for a class or one student. It appears in their Exams tab straight away."
            action={<button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Plus size={15} /> New exam</button>} />
        ) : (
          <ul className="exam-list">
            {exams.map((x) => (
              <li key={x.id}>
                <button type="button" className="exam-row" onClick={() => setOpen(x)}>
                  <span className="exam-ic"><ClipboardList size={18} /></span>
                  <span className="exam-main">
                    <strong>{x.title}</strong>
                    <span className="muted small">{x.subject || "Exam"} · {x.questions} question{x.questions === 1 ? "" : "s"} · {x.durationMins} min · set {formatDate(x.createdOn)}</span>
                  </span>
                  <span className="exam-stat"><b>{x.completed}/{x.assigned}</b><span className="muted small">finished</span></span>
                  <span className="exam-stat"><b>{x.average == null ? "—" : `${x.average}%`}</b><span className="muted small">average</span></span>
                  <ChevronRight size={18} className="muted" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <NewExamModal open={creating} onClose={() => setCreating(false)} onCreated={reload} />
      {open && <ExamDetail exam={open} onClose={() => setOpen(null)} onDeleted={reload} />}
    </div>
  );
}
