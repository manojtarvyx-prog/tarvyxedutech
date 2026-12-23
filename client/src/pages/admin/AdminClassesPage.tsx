import React, { useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Icon } from "@/components/Icon";
import type { SpaPayload } from "@/types/spa";

function PickList({ name, people = [], selected = [], maxHeight = 170 }: { name: string; people: any[]; selected?: number[]; maxHeight?: number }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(selected.map(String)));
  const filtered = useMemo(() => {
    const l = q.trim().toLowerCase();
    return l ? people.filter((p) => String(p.full_name || "").toLowerCase().includes(l)) : people;
  }, [people, q]);

  return (
    <div className="pick-list">
      <input type="search" className="inp pick-search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 6 }} />
      <div className="pick-actions">
        <button type="button" className="btn-link" onClick={() => setPicked((prev) => { const n = new Set(prev); filtered.forEach((p) => n.add(String(p.id))); return n; })}>Tick all shown</button>
        {" · "}
        <button type="button" className="btn-link" onClick={() => setPicked(new Set())}>Clear</button>
        {" · "}
        <span>{picked.size} ticked</span>
      </div>
      <div className="pick-box" style={{ maxHeight }}>
        {filtered.length > 0 ? filtered.map((p) => (
          <label key={p.id} className="pick-item">
            <input type="checkbox" name={name} value={p.id} checked={picked.has(String(p.id))} onChange={() => setPicked((prev) => { const n = new Set(prev); const id = String(p.id); if (n.has(id)) n.delete(id); else n.add(id); return n; })} />
            <span>{p.full_name || `Unnamed #${p.id}`}</span>
            {p.status && p.status !== "active" && <em>disabled</em>}
          </label>
        )) : <p style={{ fontSize: ".76rem", color: "var(--gray3)" }}>None yet.</p>}
      </div>
    </div>
  );
}

export function AdminClassesPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const classes: any[] = c.classes || [];
  const allTeachers: any[] = c.all_teachers || [];
  const allStudents: any[] = c.all_students || [];
  const classStudents: Record<string, number[]> = c.class_students || {};
  const teacherClassStudents: Record<string, number[]> = c.teacher_class_students || {};
  const [asgTeacher, setAsgTeacher] = useState("");
  const [asgClass, setAsgClass] = useState(classes[0]?.id ? String(classes[0].id) : "");

  React.useEffect(() => {
    if (!classes.length) {
      setAsgClass("");
      return;
    }
    if (!classes.some((cl) => String(cl.id) === String(asgClass))) {
      setAsgClass(String(classes[0].id));
    }
  }, [classes, asgClass]);

  const selectedStudents = asgTeacher
    ? (teacherClassStudents[`${asgTeacher}:${asgClass}`] || [])
    : (classStudents[asgClass] || []);

  return (
    <AdminLayout title="Classes" page="classes" context={c} assetV={payload.globals.asset_v}>
      {c.error && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--coral)", color: "var(--coral)" }}>{c.error}</div>}
      {c.success && <div className="card" style={{ marginBottom: 14, border: "1px solid var(--green)", color: "var(--green)" }}>{c.success}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="students-group" size={18} /> Assign Students to a Teacher&apos;s Class</div></div>
        <form method="post" action="/admin/classes/assign">
          <div className="g3" style={{ alignItems: "start" }}>
            <div className="field">
              <label>1 · Teacher</label>
              <select className="inp" name="teacher_id" required value={asgTeacher} onChange={(e) => setAsgTeacher(e.target.value)}>
                <option value="">— Choose a teacher —</option>
                {allTeachers.filter((t) => t.status === "active").map((t) => <option key={t.id} value={t.id}>{t.full_name} · {t.subject}</option>)}
              </select>
            </div>
            <div className="field">
              <label>2 · Class</label>
              <select className="inp" name="class_id" required value={asgClass} onChange={(e) => setAsgClass(e.target.value)}>
                {classes.map((cl) => (
                  <option key={cl.id} value={cl.id}>
                    {cl.subject && cl.subject.toLowerCase() !== cl.name.toLowerCase() ? `${cl.name} (${cl.subject})` : cl.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>3 · Students in this class</label>
              <PickList key={`${asgTeacher}:${asgClass}`} name="student_ids" people={allStudents} selected={selectedStudents} maxHeight={200} />
            </div>
          </div>
          <button className="btn btn-purple" type="submit">Save Assignment</button>
        </form>
      </div>

      <div className="g2" style={{ gridTemplateColumns: "1fr 320px", alignItems: "start" }}>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="classes" size={18} /> All Classes ({classes.length})</div></div>
          {classes.length > 0 ? classes.map((cl) => (
            <details key={cl.id} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
              <summary style={{ cursor: "pointer" }}>
                <span style={{ fontWeight: 600, color: "var(--white)" }}>{cl.name}</span>
                <span style={{ color: "var(--gray3)", fontSize: ".78rem" }}> · {cl.subject}{cl.grade ? ` · ${cl.grade}` : ""}</span>
                <div style={{ fontSize: ".76rem", marginTop: 4, color: "var(--gray2)" }}>
                  {(cl.teacher_names || []).join(", ") || "No teacher"} · {(cl.student_names || []).length} student(s)
                  {(cl.slots || []).length > 0 ? ` · ${cl.slots.map((s: any) => `${s.day} ${s.start_time}–${s.end_time}`).join(", ")}` : " · not scheduled"}
                </div>
                {(cl.student_names || []).length > 0 && (
                  <div className="chip-list">{cl.student_names.map((n: string, i: number) => <span key={i}>{n}</span>)}</div>
                )}
              </summary>
              <form method="post" action={`/admin/classes/${cl.id}/edit`} style={{ marginTop: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <div className="field"><label>Name</label><input className="inp" name="name" defaultValue={cl.name} required /></div>
                  <div className="field"><label>Subject</label><input className="inp" name="subject" defaultValue={cl.subject} /></div>
                  <div className="field"><label>Grade</label><input className="inp" name="grade" defaultValue={cl.grade || ""} /></div>
                </div>
                <div className="g2" style={{ alignItems: "start" }}>
                  <div className="field"><label>Teachers</label><PickList name="teacher_ids" people={allTeachers} selected={cl.teacher_ids || []} maxHeight={130} /></div>
                  <div className="field"><label>Students</label><PickList name="student_ids" people={allStudents} selected={cl.student_ids || []} maxHeight={130} /></div>
                </div>
                <button className="btn btn-purple btn-sm" type="submit">Save Changes</button>{" "}
                <a href="/admin/timetable" className="btn btn-ghost btn-sm" style={{ textDecoration: "none" }}>Set days &amp; times</a>
              </form>
              <form method="post" action={`/admin/classes/${cl.id}/delete`} style={{ marginTop: 8 }} data-confirm={`Delete class ${cl.name}?`}>
                <button className="btn btn-ghost btn-xs" type="submit" style={{ color: "var(--coral)" }}>Delete Class</button>
              </form>
            </details>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>No classes yet.</p>}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-head-left"><Icon name="classroom" size={18} /> Create Class</div></div>
          <form method="post" action="/admin/classes">
            <div className="field"><label>Name</label><input className="inp" name="name" placeholder="e.g. AI Cohort 2026 - A" required /></div>
            <div className="field"><label>Subject</label><input className="inp" name="subject" defaultValue="General" /></div>
            <div className="field"><label>Grade</label><input className="inp" name="grade" placeholder="e.g. AI Cohort 2026" /></div>
            <div className="field"><label>Teachers</label><PickList name="teacher_ids" people={allTeachers} maxHeight={120} /></div>
            <div className="field"><label>Students</label><PickList name="student_ids" people={allStudents} maxHeight={160} /></div>
            <button className="btn btn-purple" style={{ width: "100%", justifyContent: "center" }} type="submit">Create Class</button>
          </form>
        </div>
      </div>
      <style>{`
.pick-box{overflow-y:auto;border:1px solid var(--border);border-radius:10px;padding:6px 8px;background:var(--bg3);}
.pick-box label.pick-item{display:flex;align-items:center;gap:12px;padding:4px 2px;font-size:.84rem;color:var(--white);cursor:pointer;margin:0;}
.pick-box .pick-item input[type="checkbox"]{width:16px;height:16px;flex:none;margin:0;padding:0;cursor:pointer;}
.pick-item em{font-size:.66rem;color:var(--coral);font-style:normal;}
.pick-actions{font-size:.7rem;color:var(--gray3);margin-bottom:4px;}
.btn-link{background:none;border:0;color:var(--purple);padding:0;font:inherit;cursor:pointer;}
.chip-list{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px;}
.chip-list span{font-size:.72rem;padding:2px 8px;border-radius:10px;background:var(--bg3);border:1px solid var(--border);color:var(--gray1);}
      `}</style>
    </AdminLayout>
  );
}
