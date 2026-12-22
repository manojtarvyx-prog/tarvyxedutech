import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ClipboardCheck, Presentation, Users, FileText, TrendingUp, Download, Phone } from "lucide-react";
import { useApp } from "../context/AppContext";
import { api } from "../services/api";
import { useAsync } from "../hooks/useAsync";
import { PageHeader, Card, StatCard, Badge, Metric, Progress, Spinner, Segmented, EmptyState, Avatar, ErrorNotice } from "../components/ui/index";
import { relativeDay, pct, downloadCSV, studentStatus, workStatus } from "../utils/format";

export default function ClassDetail() {
  const { classId } = useParams();
  const navigate = useNavigate();
  const { classById, notify } = useApp();
  const cls = classById(classId);
  const [tab, setTab] = useState("students");
  const [opening, setOpening] = useState(false);

  const { data, loading, error, reload } = useAsync(async () => {
    const [students, assignments] = await Promise.all([api.getStudents({ classId }), api.getAssignments({ classId })]);
    return { students, assignments };
  }, [classId]);

  if (!cls) return <div className="page"><EmptyState title="Class not found" text="It may have been removed, or you no longer teach it." action={<Link to="/teacher/studio/classes" className="btn btn-primary">Back to classes</Link>} /></div>;
  if (loading) return <Spinner />;
  if (error) return <div className="page"><ErrorNotice error={error} onRetry={reload} /></div>;

  const openBoard = async () => {
    setOpening(true);
    try {
      const boards = await api.listBoards();
      const board = boards.find((b) => String(b.classId) === String(classId)) ?? (await api.createBoard({ name: `${cls.name} – ${cls.subject}`, classId: cls.id }));
      navigate(`/teacher/studio/boards/${board.id}`);
    } catch (e) {
      notify(e.message, "danger");
      setOpening(false);
    }
  };

  const exportRoster = () =>
    downloadCSV(`${cls.name}-students.csv`, [
      ["Roll no", "Name", "Email", "Attendance %", "Homework handed in %", "Test average %"],
      ...data.students.map((s) => [s.rollNo, s.name, s.email, s.attendance ?? "", s.homework ?? "", s.avgScore ?? ""]),
    ]);

  return (
    <div className="page">
      <Link to="/teacher/studio/classes" className="back-link"><ArrowLeft size={16} /> All classes</Link>
      <PageHeader
        title={cls.name}
        subtitle={[cls.subject, cls.room !== "—" && cls.room, cls.term].filter(Boolean).join(" · ")}
        actions={
          <>
            <button className="btn btn-ghost" onClick={openBoard} disabled={opening}>{opening ? <><span className="btn-spin" aria-hidden /> Opening…</> : <Presentation size={16} />}{opening ? "" : "Class board"}</button>
            <Link to="/teacher/studio/attendance" className="btn btn-primary"><ClipboardCheck size={16} /> Take attendance</Link>
          </>
        }
      />

      <div className="grid stats-grid">
        <StatCard icon={Users} label="Students" value={data.students.length} />
        <StatCard icon={ClipboardCheck} label="Attendance" value={cls.avgAttendance == null ? "—" : `${cls.avgAttendance}%`} tone="success" />
        <StatCard icon={TrendingUp} label="Test average" value={cls.avgScore == null ? "—" : `${cls.avgScore}%`} hint={cls.avgScore == null ? "no tests taken yet" : undefined} tone="info" />
        <StatCard icon={FileText} label="Homework & projects" value={data.assignments.length} tone="warning" />
      </div>

      <Card
        padded={false}
        title={
          <Segmented
            label="Class sections"
            value={tab}
            onChange={setTab}
            options={[
              { value: "students", label: "Students", count: data.students.length },
              { value: "assignments", label: "Work", count: data.assignments.length },
            ]}
          />
        }
        action={tab === "students" && data.students.length > 0 && <button className="btn btn-ghost btn-sm" onClick={exportRoster}><Download size={14} /> Export CSV</button>}
      >
        {tab === "students" ? (
          data.students.length === 0 ? <EmptyState icon={Users} title="No students in this class yet" /> : (
            <div className="table-wrap">
              <table className="table responsive">
                <thead>
                  <tr><th>#</th><th>Student</th><th>Attendance</th><th>Homework in</th><th>Tests</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {data.students.map((s) => {
                    const st = studentStatus(s);
                    return (
                      <tr key={s.key}>
                        <td className="muted" data-label="#">{s.rollNo}</td>
                        <td data-label="Student">
                          <div className="person">
                            <Avatar name={s.name} size={30} color={cls.color} />
                            <div><Link to={`/teacher/studio/students/${s.id}`} className="link-strong">{s.name}</Link><span className="muted small block">{s.email}</span></div>
                          </div>
                        </td>
                        <td data-label="Attendance"><Metric value={s.attendance} /></td>
                        <td data-label="Homework in"><Metric value={s.homework} /></td>
                        <td data-label="Tests">
                          {s.avgScore == null ? <span className="muted small">No tests yet</span> : (
                            <span className="small">
                              {s.avgScore}%{" "}
                              {s.tests > 1 && s.trend !== 0 && <span className={s.trend >= 0 ? "text-success" : "text-danger"}>{s.trend >= 0 ? "▲" : "▼"} {Math.abs(s.trend)}</span>}
                            </span>
                          )}
                        </td>
                        <td data-label="Status"><Badge tone={st.tone}>{st.label}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : data.assignments.length === 0 ? (
          <EmptyState icon={FileText} title="No homework or projects yet" action={<Link to="/teacher/studio/assignments?new=1" className="btn btn-primary btn-sm">Set homework</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="table responsive">
              <thead>
                <tr><th>Work</th><th>Type</th><th>Due</th><th>Handed in</th><th>Status</th></tr>
              </thead>
              <tbody>
                {data.assignments.map((a) => {
                  const st = workStatus(a);
                  return (
                    <tr key={a.id}>
                      <td data-label="Work"><Link to={`/teacher/studio/assignments?open=${a.id}`} className="link-strong">{a.title}</Link></td>
                      <td data-label="Type"><Badge>{a.type}</Badge></td>
                      <td data-label="Due">{a.dueDate ? relativeDay(a.dueDate) : <span className="muted">—</span>}</td>
                      <td data-label="Handed in"><div className="mini-progress"><Progress value={pct(a.submitted, a.total)} tone="info" /><span className="small">{a.submitted}/{a.total}</span></div></td>
                      <td data-label="Status"><Badge tone={st.tone}>{st.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
