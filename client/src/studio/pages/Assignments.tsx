import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, FileText, Trash, Star, Paperclip, ChevronRight, CircleCheck } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, Badge, Progress, Skeleton, ErrorNotice, EmptyState, Modal, Segmented, Avatar, Spinner } from "../components/ui/index";
import { formatDate, relativeDay, pct, todayISO, workStatus } from "../utils/format";

const EMPTY_FORM = { title: "", classId: "", studentId: "all", type: "Homework", dueDate: "", description: "" };

function NewWorkModal({ open, onClose, onCreated, preset }) {
  const { classes, notify } = useApp();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState(null);

  const [roster, setRoster] = useState([]);
  useEffect(() => {
    if (open) {
      const cid = preset?.classId && classes.some((c) => String(c.id) === String(preset.classId)) ? preset.classId : classes[0]?.id ?? "";
      setForm({ ...EMPTY_FORM, classId: cid, studentId: preset?.studentId ?? "all" });
      setErrors({});
      setFile(null);
    }
  }, [open, classes, preset?.classId, preset?.studentId]);
  // Students of the chosen class, so work can go to one student (one-to-one) or everyone.
  useEffect(() => {
    if (!open || !form.classId) return;
    let alive = true;
    api.getStudents({ classId: form.classId }).then((r) => alive && setRoster(r)).catch(() => setRoster([]));
    return () => {
      alive = false;
    };
  }, [open, form.classId]);

  const update = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const cls = classes.find((c) => String(c.id) === String(form.classId));

  const validate = () => {
    const e: Record<string, string> = {};
    if (form.title.trim().length < 3) e.title = "Give it a title (at least 3 characters).";
    if (!form.classId) e.classId = "Choose a class.";
    if (form.type === "Homework") {
      if (!form.dueDate) e.dueDate = "Pick a due date.";
      else if (form.dueDate < todayISO()) e.dueDate = "The due date can't be in the past.";
    }
    if (file) {
      if (!/\.pdf$/i.test(file.name)) e.file = "Only PDF files can be attached.";
      else if (file.size > 4 * 1024 * 1024) e.file = "This PDF is larger than 4 MB. Please compress it and try again.";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const res = await api.createAssignment({
        ...form, title: form.title.trim(), classId: Number(form.classId), studentId: form.studentId === "all" ? null : Number(form.studentId),
      }, file);
      notify(`${form.type} set for ${res.students} student${res.students === 1 ? "" : "s"} · they've been notified`);
      onCreated();
      onClose();
    } catch (err) {
      notify(err.message || "Could not create it", "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={form.type === "Project" ? "New project" : "Set homework"}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" type="submit" form="new-work" disabled={saving || !classes.length}>
            {saving ? <><span className="btn-spin" aria-hidden /> Sending…</> : form.studentId !== "all"
              ? `Send to ${roster.find((r) => String(r.id) === String(form.studentId))?.name.split(" ")[0] ?? "student"}`
              : `Send to ${cls ? cls.studentCount : 0} student${cls?.studentCount === 1 ? "" : "s"}`}
          </button>
        </>
      }
    >
      {!classes.length ? (
        <p className="muted">You need at least one class before you can set work.</p>
      ) : (
        <form id="new-work" className="form" onSubmit={submit} noValidate>
          <Segmented
            label="Type of work"
            value={form.type}
            onChange={(v) => setForm((f) => ({ ...f, type: v }))}
            options={[{ value: "Homework", label: "Homework" }, { value: "Project", label: "Project" }]}
          />
          <label className="field">
            <span>Title</span>
            <input value={form.title} onChange={update("title")} maxLength={160} placeholder={form.type === "Project" ? "e.g. Build a weather-station model" : "e.g. Quadratic equations – worksheet 4"} aria-invalid={!!errors.title} />
            {errors.title && <small className="field-error">{errors.title}</small>}
          </label>
          <div className="form-row">
            <label className="field">
              <span>Class</span>
              <select value={form.classId} onChange={(e) => setForm((f) => ({ ...f, classId: e.target.value, studentId: "all" }))} aria-invalid={!!errors.classId}>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.studentCount} students</option>)}
              </select>
              {errors.classId && <small className="field-error">{errors.classId}</small>}
            </label>
            <label className="field">
              <span>For</span>
              <select value={form.studentId} onChange={update("studentId")}>
                <option value="all">Everyone in the class ({roster.length})</option>
                {roster.map((r) => <option key={r.id} value={r.id}>{r.name} only</option>)}
              </select>
            </label>
          </div>
          <div className="form-row">
            {form.type === "Homework" ? (
              <label className="field">
                <span>Due date</span>
                <input type="date" min={todayISO()} value={form.dueDate} onChange={update("dueDate")} aria-invalid={!!errors.dueDate} />
                {errors.dueDate && <small className="field-error">{errors.dueDate}</small>}
              </label>
            ) : (
              <div className="field"><span>Due date</span><p className="muted small field-note">Projects have no fixed date: students submit when ready, then you review them here.</p></div>
            )}
          </div>
          <label className="field">
            <span>Instructions <em className="muted">(optional)</em></span>
            <textarea rows={4} value={form.description} onChange={update("description")} maxLength={4000} placeholder="What should students do?" />
          </label>
          <div className="field">
            <span>Worksheet or brief <em className="muted">(optional PDF, up to 4 MB)</em></span>
            {file ? (
              <div className="file-chip">
                <FileText size={16} aria-hidden />
                <span className="file-chip-name">{file.name}</span>
                <span className="muted small">{(file.size / 1024 / 1024).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setFile(null)}>Remove</button>
              </div>
            ) : (
              <label className="file-drop">
                <input type="file" accept="application/pdf,.pdf" onChange={(e) => { setFile(e.target.files?.[0] || null); setErrors((x) => ({ ...x, file: undefined })); }} />
                <Paperclip size={16} aria-hidden /> <span>Attach a PDF</span>
              </label>
            )}
            {errors.file && <small className="field-error">{errors.file}</small>}
          </div>
        </form>
      )}
    </Modal>
  );
}

function Stars({ value, onChange }) {
  return (
    <div className="stars-input" role="radiogroup" aria-label="Stars">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} className={n <= value ? "on" : ""} onClick={() => onChange(n)}>
          <Star size={20} />
        </button>
      ))}
    </div>
  );
}

function ReviewRow({ work, s, onSaved }) {
  const { notify } = useApp();
  const [stars, setStars] = useState(s.stars || 0);
  const [feedback, setFeedback] = useState(s.feedback || "");
  const [saving, setSaving] = useState(false);
  const changed = stars !== (s.stars || 0) || feedback !== (s.feedback || "");

  const save = async () => {
    if (!stars) return notify("Choose 1 to 5 stars", "warning");
    setSaving(true);
    try {
      await api.reviewProject(work.id, { rowId: s.rowId, stars, feedback });
      notify(`Review sent to ${s.name}`);
      onSaved();
    } catch (e) {
      notify(e.message, "danger");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="review-box">
      <Stars value={stars} onChange={setStars} />
      <textarea rows={2} value={feedback} onChange={(e) => setFeedback(e.target.value)} maxLength={1500} placeholder={`Feedback for ${s.name.split(" ")[0]} (they and their parent will see it)`} />
      <button className="btn btn-primary btn-sm" onClick={save} disabled={saving || !changed}>{saving ? <><span className="btn-spin" aria-hidden /> Saving…</> : s.status === "graded" ? "Update review" : "Send review"}</button>
    </div>
  );
}

const STATUS_LABEL = {
  new: ["Not started", "neutral"], "in-progress": ["Working on it", "info"], assigned: ["Not started", "neutral"],
  submitted: ["Handed in", "warning"], graded: ["Reviewed", "success"],
};

function WorkDetail({ work, onClose, onChanged }) {
  const { classById, notify } = useApp();
  const { data, loading, error, reload } = useAsync(() => api.getAssignment(work.id), [work.id]);
  const [deleting, setDeleting] = useState(false);
  const cls = classById(work.classId);

  const remove = async () => {
    if (!confirm(`Delete "${work.title}" for every student? This can't be undone.`)) return;
    setDeleting(true);
    try {
      await api.deleteAssignment(work.id);
      notify("Deleted");
      onChanged();
      onClose();
    } catch (e) {
      notify(e.message, "danger");
      setDeleting(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={work.title}
      footer={
        <>
          <button className="btn btn-ghost danger-text" onClick={remove} disabled={deleting || work.submitted > 0} title={work.submitted > 0 ? "Students have handed this in, so it can't be deleted" : undefined}>
            <Trash size={15} /> Delete
          </button>
          <div className="toolbar-spacer" />
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </>
      }
    >
      <div className="work-meta">
        <Badge>{work.type}</Badge>
        {cls && <span className="chip" style={{ background: cls.color }}>{cls.name}</span>}
        <span className="muted small">{work.dueDate ? `Due ${formatDate(work.dueDate, { day: "numeric", month: "short", year: "numeric" })} · ${relativeDay(work.dueDate)}` : "No due date"}</span>
        <span className="muted small">· {work.submitted}/{work.total} handed in</span>
      </div>
      {work.description && <p className="work-desc">{work.description}</p>}
      {work.attachment && <p><a className="link" href={work.attachment} target="_blank" rel="noopener noreferrer"><Paperclip size={14} /> Open the PDF you attached</a></p>}

      {loading ? <Spinner /> : error ? <ErrorNotice error={error} onRetry={reload} /> : (
        <ul className="submissions">
          {data.students.map((s) => {
            const [label, tone] = STATUS_LABEL[s.status] ?? [s.status, "neutral"];
            return (
              <li key={s.rowId}>
                <div className="sub-head">
                  <Avatar name={s.name} size={32} color={cls?.color} />
                  <div className="sub-who">
                    <strong>{s.name}</strong>
                    <span className="muted small">{s.doneOn ? `Handed in ${formatDate(s.doneOn)}` : s.progress ? `${s.progress}% done` : s.email}</span>
                  </div>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                {(s.answer || s.file) && (
                  <div className="sub-body">
                    {s.answer && <p className="sub-answer">{s.answer}</p>}
                    {s.file && <a className="link" href={s.file} target="_blank" rel="noopener noreferrer"><Paperclip size={13} /> {s.fileName || "Open attachment"}</a>}
                  </div>
                )}
                {data.type === "Project" && (s.status === "submitted" || s.status === "graded") && (
                  <ReviewRow work={work} s={s} onSaved={() => { reload(); onChanged(); }} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

export default function Assignments() {
  const { classes, classById } = useApp();
  const [params, setParams] = useSearchParams();
  const { data, loading, error, reload } = useAsync(() => api.getAssignments());
  const status = params.get("status") ?? "all";
  const classFilter = params.get("class") ?? "all";
  const modalOpen = params.get("new") === "1";
  const preset = { classId: params.get("class") ?? undefined, studentId: params.get("student") ?? undefined };
  const openId = params.get("open");

  const set = (key, value) => {
    const next = new URLSearchParams(params);
    value && value !== "all" ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: key !== "open" && key !== "new" });
  };

  const byClass = useMemo(() => (data ?? []).filter((a) => classFilter === "all" || String(a.classId) === classFilter), [data, classFilter]);
  const counts = useMemo(() => {
    const c = { all: byClass.length, open: 0, grading: 0, done: 0 };
    byClass.forEach((a) => c[workStatus(a).key]++);
    return c;
  }, [byClass]);
  const rows = byClass.filter((a) => status === "all" || workStatus(a).key === status);
  const opened = openId ? (data ?? []).find((a) => a.id === openId) : null;

  return (
    <div className="page">
      <PageHeader
        title="Homework & projects"
        subtitle="Set work for a whole class, see who has handed it in, and review projects"
        actions={<button className="btn btn-primary" onClick={() => set("new", "1")}><Plus size={16} /> New</button>}
      />

      <div className="toolbar">
        <Segmented
          label="Status"
          value={status}
          onChange={(v) => set("status", v)}
          options={[
            { value: "all", label: "All", count: counts.all },
            { value: "open", label: "Open", count: counts.open },
            { value: "grading", label: "To review", count: counts.grading },
            { value: "done", label: "Completed", count: counts.done },
          ]}
        />
        {classes.length > 1 && (
          <select value={classFilter} onChange={(e) => set("class", e.target.value)} aria-label="Filter by class">
            <option value="all">All classes</option>
            {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
        )}
      </div>

      {error && <ErrorNotice error={error} onRetry={reload} />}

      <Card padded={false}>
        {loading ? <div className="card-body"><Skeleton height={260} /></div> : rows.length === 0 ? (
          status === "grading" ? (
            <EmptyState icon={CircleCheck} title="Nothing waiting for review" text="Projects your students hand in will appear here." />
          ) : (
            <EmptyState icon={FileText} title="No homework or projects here" text="Set work for a class and everyone in it is notified." action={<button className="btn btn-primary" onClick={() => set("new", "1")}><Plus size={16} /> New</button>} />
          )
        ) : (
          <div className="table-wrap">
            <table className="table responsive clickable">
              <thead>
                <tr><th>Work</th><th>Class</th><th>Due</th><th>Handed in</th><th>Status</th><th aria-label="Open" /></tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const cls = classById(a.classId);
                  const st = workStatus(a);
                  return (
                    <tr key={a.id} onClick={() => set("open", a.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && set("open", a.id)}>
                      <td data-label="Work">
                        <strong>{a.title}</strong>
                        <span className="muted small block">{a.type}{a.subject ? ` · ${a.subject}` : ""}</span>
                      </td>
                      <td className="nowrap" data-label="Class"><span className="swatch sm" style={{ background: cls?.color }} /> {cls?.name ?? "—"}</td>
                      <td className="nowrap" data-label="Due">{a.dueDate ? <>{formatDate(a.dueDate)}<span className="muted small block">{relativeDay(a.dueDate)}</span></> : <span className="muted">—</span>}</td>
                      <td data-label="Handed in"><div className="mini-progress"><Progress value={pct(a.submitted, a.total)} tone="info" /><span className="small">{a.submitted}/{a.total}</span></div></td>
                      <td data-label="Status"><Badge tone={st.tone}>{st.key === "grading" ? `${a.submitted - a.graded} to review` : st.label}</Badge></td>
                      <td className="row-go" aria-hidden><ChevronRight size={16} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <NewWorkModal open={modalOpen} preset={preset} onClose={() => {
        const next = new URLSearchParams(params);
        ["new", "student"].forEach((k) => next.delete(k));
        setParams(next, { replace: true });
      }} onCreated={reload} />
      {opened && <WorkDetail work={opened} onClose={() => set("open", null)} onChanged={reload} />}
    </div>
  );
}
