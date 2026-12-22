import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search, Download, Users, ArrowUpDown, Phone, ChevronRight } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, Badge, Metric, Skeleton, ErrorNotice, EmptyState, Avatar, Segmented } from "../components/ui/index";
import { downloadCSV, studentStatus } from "../utils/format";

const PAGE_SIZE = 20;

function SortTh({ k, sort, onSort, children }) {
  return (
    <th aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button className="th-sort" onClick={() => onSort(k)}>
        {children} <ArrowUpDown size={12} className={sort.key === k ? "" : "faint"} />
      </button>
    </th>
  );
}

// Students with no data yet sort to the end, whichever direction.
const cmp = (a, b, key, dir) => {
  const x = a[key], y = b[key];
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir;
};

export default function Students() {
  const { classes, classById } = useApp();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { data: students, loading, error, reload } = useAsync(() => api.getStudents());

  const q = params.get("q") ?? "";
  const classFilter = params.get("class") ?? "all";
  const filter = params.get("filter") ?? "all";
  const [sort, setSort] = useState({ key: "name", dir: 1 });
  const [page, setPage] = useState(1);

  const set = (key, value) => {
    const next = new URLSearchParams(params);
    value && value !== "all" ? next.set(key, value) : next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  };

  const withStatus = useMemo(() => (students ?? []).map((s) => ({ ...s, st: studentStatus(s) })), [students]);

  const rows = useMemo(() => {
    const term = q.toLowerCase();
    return withStatus
      .filter(
        (s) =>
          (classFilter === "all" || String(s.classId) === classFilter) &&
          (filter === "all" || s.st.key === filter) &&
          `${s.name} ${s.email}`.toLowerCase().includes(term)
      )
      .sort((a, b) => cmp(a, b, sort.key, sort.dir));
  }, [withStatus, q, classFilter, filter, sort]);

  const counts = useMemo(() => {
    const c = { all: 0, risk: 0, top: 0, ok: 0 };
    withStatus.forEach((s) => {
      if (classFilter !== "all" && String(s.classId) !== classFilter) return;
      c.all++;
      c[s.st.key]++;
    });
    return c;
  }, [withStatus, classFilter]);

  const onSort = (k) => setSort((s) => ({ key: k, dir: s.key === k ? -s.dir : 1 }));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const cur = Math.min(page, pages);
  const visible = rows.slice((cur - 1) * PAGE_SIZE, cur * PAGE_SIZE);

  const exportCSV = () =>
    downloadCSV("my-students.csv", [
      ["Name", "Class", "Email", "Attendance %", "Homework handed in %", "Test average %", "Status"],
      ...rows.map((s) => [s.name, classById(s.classId)?.name, s.email, s.attendance ?? "", s.homework ?? "", s.avgScore ?? "", s.st.label]),
    ]);

  return (
    <div className="page">
      <PageHeader
        title="Students"
        subtitle="Tap a student to open their one-to-one monitoring page"
        actions={<button className="btn btn-ghost" onClick={exportCSV} disabled={!rows.length}><Download size={16} /> Export CSV</button>}
      />

      <div className="toolbar">
        <label className="input-icon">
          <Search size={16} aria-hidden />
          <input value={q} onChange={(e) => set("q", e.target.value)} placeholder="Search by name or email" aria-label="Search students" />
        </label>
        {classes.length > 1 && (
          <select value={classFilter} onChange={(e) => set("class", e.target.value)} aria-label="Filter by class">
            <option value="all">All classes</option>
            {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
        )}
        <Segmented
          label="Status"
          value={filter}
          onChange={(v) => set("filter", v)}
          options={[
            { value: "all", label: "All", count: counts.all },
            { value: "risk", label: "Needs attention", count: counts.risk },
            { value: "top", label: "Top", count: counts.top },
          ]}
        />
      </div>

      {error && <ErrorNotice error={error} onRetry={reload} />}

      <Card padded={false}>
        {loading ? <div className="card-body"><Skeleton height={300} /></div> : rows.length === 0 ? (
          <EmptyState icon={Users} title={withStatus.length ? "No students found" : "No students yet"} text={withStatus.length ? "Try clearing the search or filters." : "Students appear here once they are enrolled in your classes."} />
        ) : (
          <>
            <div className="table-wrap">
              <table className="table responsive clickable">
                <thead>
                  <tr>
                    <SortTh k="name" sort={sort} onSort={onSort}>Student</SortTh>
                    <th>Class</th>
                    <SortTh k="attendance" sort={sort} onSort={onSort}>Attendance</SortTh>
                    <SortTh k="homework" sort={sort} onSort={onSort}>Homework in</SortTh>
                    <SortTh k="avgScore" sort={sort} onSort={onSort}>Tests</SortTh>
                    <th>Status</th>
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((s) => {
                    const cls = classById(s.classId);
                    return (
                      <tr key={s.key} tabIndex={0} onClick={() => navigate(`/teacher/studio/students/${s.id}`)} onKeyDown={(e) => e.key === "Enter" && navigate(`/teacher/studio/students/${s.id}`)}>
                        <td data-label="Student">
                          <div className="person">
                            <Avatar name={s.name} size={30} color={cls?.color} />
                            <div>
                              <strong>{s.name}</strong>
                              <span className="muted small block">{s.email}</span>
                            </div>
                          </div>
                        </td>
                        <td className="nowrap" data-label="Class"><span className="cell-stack">{cls?.name}<span className="muted small block">{cls?.subject}</span></span></td>
                        <td data-label="Attendance"><Metric value={s.attendance} /></td>
                        <td data-label="Homework in"><Metric value={s.homework} /></td>
                        <td data-label="Tests"><Metric value={s.avgScore} /></td>
                        <td data-label="Status"><Badge tone={s.st.tone}>{s.st.label}</Badge>{s.st.why && <span className="muted small block">{s.st.why}</span>}</td>
                        <td className="row-go" aria-hidden><ChevronRight size={16} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="pager">
                <span className="muted small">Showing {(cur - 1) * PAGE_SIZE + 1}–{Math.min(cur * PAGE_SIZE, rows.length)} of {rows.length}</span>
                <div>
                  <button className="btn btn-ghost btn-sm" disabled={cur === 1} onClick={() => setPage(cur - 1)}>Previous</button>
                  <span className="small">Page {cur} of {pages}</span>
                  <button className="btn btn-ghost btn-sm" disabled={cur === pages} onClick={() => setPage(cur + 1)}>Next</button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </div>
  );
}
