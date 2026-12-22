import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Presentation, Pencil, Trash, Cloud } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, EmptyState, Modal, Segmented, Skeleton, ErrorNotice } from "../components/ui/index";
import { timeAgo } from "../utils/format";

function BoardForm({ initial, onClose, onSubmit, title, submitLabel }) {
  const { classes } = useApp();
  const [name, setName] = useState(initial?.name ?? "");
  const [classId, setClassId] = useState(initial?.classId != null ? String(initial.classId) : "");
  const [studentId, setStudentId] = useState(initial?.studentId != null ? String(initial.studentId) : "");
  const [students, setStudents] = useState([]);
  useEffect(() => {
    api.getStudents().then((rows) => {
      const seen = new Set();
      setStudents(rows.filter((r) => !seen.has(r.id) && seen.add(r.id)));
    }).catch(() => {});
  }, []);
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      width={440}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" form="board-form" type="submit" disabled={!name.trim() || busy}>{busy ? <><span className="btn-spin" aria-hidden /> Please wait…</> : submitLabel}</button>
        </>
      }
    >
      <form
        id="board-form"
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          await onSubmit({ name: name.trim(), classId: classId ? Number(classId) : null, studentId: studentId ? Number(studentId) : null });
          setBusy(false);
        }}
      >
        <label className="field">
          <span>Board name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Chapter 4 – Quadratic equations" />
        </label>
        <label className="field">
          <span>Student <em className="muted">(optional: a board for one-to-one lessons)</em></span>
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            <option value="">Not for one student</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Class <em className="muted">(optional)</em></span>
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            <option value="">Not linked to a class</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.subject}</option>)}
          </select>
        </label>
      </form>
    </Modal>
  );
}

export default function Boards() {
  const { classes, classById, notify } = useApp();
  const navigate = useNavigate();
  const [names, setNames] = useState({});
  useEffect(() => {
    api.getStudents().then((rows) => setNames(Object.fromEntries(rows.map((r) => [r.id, r.name])))).catch(() => {});
  }, []);
  const { data: boards, loading, error, reload, setData } = useAsync(() => api.listBoards());
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("all");

  const list = boards ?? [];
  const shown = list.filter((b) => filter === "all" || (filter === "none" ? b.classId == null : String(b.classId) === filter));
  const linked = classes.filter((c) => list.some((b) => String(b.classId) === String(c.id)));

  const create = async (data) => {
    try {
      const b = await api.createBoard(data);
      navigate(`/teacher/studio/boards/${b.id}`);
    } catch (e) {
      notify(e.message, "danger");
    }
  };

  const remove = async (b) => {
    if (!confirm(`Delete the board "${b.name}" and everything drawn on it?`)) return;
    try {
      await api.deleteBoard(b.id);
      setData(list.filter((x) => x.id !== b.id));
      notify("Board deleted");
    } catch (e) {
      notify(e.message, "danger");
    }
  };

  return (
    <div className="page">
      <PageHeader
        title="TarvyxBoard"
        subtitle={<><Cloud size={14} className="inline-ic" /> Lesson whiteboards, saved to your account: open them on any laptop, tablet or phone.</>}
        actions={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New board</button>}
      />

      {list.length > 0 && (linked.length > 0 || list.some((b) => b.classId == null)) && (
        <div className="toolbar">
          <Segmented
            label="Filter boards"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All", count: list.length },
              ...linked.map((c) => ({ value: String(c.id), label: c.name })),
              { value: "none", label: "Unlinked" },
            ]}
          />
        </div>
      )}

      {error && <ErrorNotice error={error} onRetry={reload} />}

      {loading ? (
        <div className="grid cards-grid">{Array.from({ length: 3 }, (_, i) => <div key={i} className="card"><Skeleton height={190} /></div>)}</div>
      ) : shown.length === 0 ? (
        <EmptyState icon={Presentation} title="No boards yet" text="Create a board for a lesson: draw, write, add pictures and present it full screen." action={<button className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} /> New board</button>} />
      ) : (
        <div className="grid cards-grid">
          {shown.map((b) => {
            const cls = classById(b.classId);
            return (
              <article key={b.id} className="card board-card">
                <Link to={`/teacher/studio/boards/${b.id}`} className={`board-thumb ${b.theme === "dark" ? "is-dark" : b.theme === "light" ? "is-light" : ""}`} style={{ "--accent": cls?.color ?? "var(--c-brand)" } as React.CSSProperties} aria-label={`Open ${b.name}`}>
                  <Presentation size={34} strokeWidth={1.4} />
                </Link>
                <div className="board-info">
                  <Link to={`/teacher/studio/boards/${b.id}`}><h3>{b.name}</h3></Link>
                  <p className="muted small">{b.studentId && names[b.studentId] ? <>One-to-one · {names[b.studentId]}</> : cls ? cls.name : "Not linked"} · edited {timeAgo(b.updatedAt)}</p>
                </div>
                <div className="board-actions">
                  <button className="icon-btn" onClick={() => setEditing(b)} aria-label={`Rename ${b.name}`}><Pencil size={15} /></button>
                  <button className="icon-btn danger" onClick={() => remove(b)} aria-label={`Delete ${b.name}`}><Trash size={15} /></button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {creating && <BoardForm initial={undefined} title="New board" submitLabel="Create and open" onClose={() => setCreating(false)} onSubmit={create} />}
      {editing && (
        <BoardForm
          initial={editing}
          title="Board details"
          submitLabel="Save"
          onClose={() => setEditing(null)}
          onSubmit={async (data) => {
            try {
              const b = await api.updateBoard(editing.id, data);
              setData(list.map((x) => (x.id === b.id ? b : x)));
              setEditing(null);
              notify("Board updated");
            } catch (e) {
              notify(e.message, "danger");
            }
          }}
        />
      )}
    </div>
  );
}
