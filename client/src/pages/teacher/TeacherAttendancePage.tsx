import React, { useMemo, useState } from "react";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { Icon } from "@/components/Icon";
import { SessionCard } from "@/components/SessionCard";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

function downloadHistoryCsv(rows: any[], dateStr: string) {
  const header = ["Date", "Time", "Student", "Class", "Status", "Remarks", "Locked"];
  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        r.att_date || "",
        r.start_time ? `${r.start_time}-${r.end_time || ""}` : "extra",
        r.full_name || "",
        r.class_name || "",
        r.status || "",
        r.notes || "",
        r.locked ? "Yes" : "No",
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    ),
  ];
  const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `teacher-attendance-${dateStr || "history"}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function TeacherAttendancePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const teacher = c.teacher || {};
  const sessions: any[] = c.sessions || [];
  const history: Record<string, any[]> = c.history || {};
  const summary = c.summary || { present: 0, absent: 0, late: 0, cancelled: 0 };
  const myClasses: any[] = c.my_classes || [];
  const recent: any[] = c.recent || [];
  const statusColor: Record<string, string> = { present: "#16a34a", late: "#d97706", absent: "#dc2626", cancelled: "#64748b" };

  const [histQuery, setHistQuery] = useState("");
  const [histStatus, setHistStatus] = useState("");

  const totalMarked = (summary.present || 0) + (summary.late || 0) + (summary.absent || 0);
  const dayRate = totalMarked > 0 ? Math.round((((summary.present || 0) + (summary.late || 0)) / totalMarked) * 100) : null;

  const filteredRecent = useMemo(() => {
    const q = histQuery.trim().toLowerCase();
    return recent.filter((r) => {
      if (histStatus && r.status !== histStatus) return false;
      if (q && !`${r.full_name || ""} ${r.class_name || ""} ${r.notes || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [recent, histQuery, histStatus]);

  return (
    <TeacherLayout title="Class-wise Attendance" active="attendance" teacher={teacher} assetV={payload.globals.asset_v}>
      {c.error && <div className="card" style={{ borderColor: "rgba(248,113,113,.5)", color: "#fca5a5", marginBottom: 14 }}><Icon name="circle-alert" size={16} /> {c.error}</div>}
      {c.saved && <div className="card" style={{ borderColor: "rgba(52,211,153,.4)", color: "var(--green)", marginBottom: 14 }}><Icon name="check-circle" size={16} /> Attendance submitted and locked{c.saved !== "1" ? " for that class" : ""}. Parents are automatically notified for any absences or late arrivals.</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="schedule" size={18} /> {c.weekday}, {c.att_date}{c.att_date === c.today ? " · Today" : ""}</div></div>
        <form method="get" action="/teacher/attendance" style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
          <a className="btn btn-ghost btn-sm" href={`/teacher/attendance?att_date=${c.prev_date}`}>← Previous day</a>
          <div>
            <label htmlFor="attDate" style={{ fontSize: 11, color: "var(--gray3)", display: "block", marginBottom: 4 }}>DATE</label>
            <input className="inp" id="attDate" type="date" name="att_date" defaultValue={c.att_date} onChange={(e) => void navigateTo(`/teacher/attendance?att_date=${e.target.value}`)} style={{ width: "auto" }} />
          </div>
          <a className="btn btn-ghost btn-sm" href={`/teacher/attendance?att_date=${c.next_date}`}>Next day →</a>
          {c.att_date !== c.today && <a className="btn btn-ghost btn-sm" href="/teacher/attendance">Today</a>}
        </form>
        <p style={{ display: "flex", gap: 8, alignItems: "center", margin: "12px 0 0", padding: "9px 12px", borderRadius: 10, fontSize: 12.5, background: "rgba(139,92,246,.10)", border: "1px solid rgba(139,92,246,.25)" }}>
          <Icon name="verified" size={16} /> <span>Drafts auto-save in your browser as you mark. Check every student before pressing <b>Submit attendance</b>; absences &amp; late marks trigger automated parent alerts.</span>
        </p>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", fontSize: 13, marginTop: 12, alignItems: "center" }}>
          <span><Icon name="students-group" size={15} /> <b>{sessions.length}</b> class(es) scheduled</span>
          <span><Icon name="present" size={15} /> <b>{c.marked_sessions ?? 0}</b> marked</span>
          <span><Icon name="verified" size={15} /> <b>{c.frozen_sessions ?? 0}</b> locked</span>
          {dayRate !== null && <span className={`tag ${dayRate >= 85 ? "tag-green" : dayRate >= 70 ? "tag-yellow" : "tag-coral"}`}>Daily rate: {dayRate}%</span>}
          <span style={{ color: "var(--green)" }}>{summary.present} present</span>
          <span style={{ color: "var(--coral)" }}>{summary.absent} absent</span>
          <span style={{ color: "#f59e0b" }}>{summary.late} late</span>
          <span style={{ color: "var(--gray3)" }}>{summary.cancelled} cancelled</span>
        </div>
      </div>

      {sessions.length > 0 ? sessions.map((s) => (
        <SessionCard key={s.key} s={s} action="/teacher/attendance" role="teacher" history={history[s.key] || []} />
      )) : (
        <div className="card" style={{ textAlign: "center", color: "var(--gray3)", marginBottom: 16 }}>
          No classes on your timetable for {c.weekday}, {c.att_date}.
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head"><div className="card-head-left"><Icon name="plus" size={18} /> Mark an extra class (not on the timetable)</div></div>
        {myClasses.length > 0 ? (
          <form method="get" action="/teacher/attendance" style={{ display: "flex", gap: 10, alignItems: "end", flexWrap: "wrap" }}>
            <input type="hidden" name="att_date" value={c.att_date} />
            <select className="inp" name="extra" style={{ width: "auto", minWidth: 240 }} defaultValue={c.extra_session?.class_id || myClasses[0]?.id}>
              {myClasses.map((cl) => <option key={cl.id} value={cl.id}>{cl.name} — {cl.n_students} student(s)</option>)}
            </select>
            <button className="btn btn-purple btn-sm" type="submit">Open</button>
          </form>
        ) : <p style={{ color: "var(--gray3)", fontSize: 13 }}>You aren&apos;t assigned to any classes yet — ask your Admin.</p>}
      </div>

      {c.extra_session && <SessionCard s={c.extra_session} action="/teacher/attendance" role="teacher" history={history[c.extra_session.key] || []} />}

      <div className="card">
        <div className="card-head" style={{ gap: 10, flexWrap: "wrap" }}>
          <div className="card-head-left"><Icon name="attendance" size={18} /> Historical Attendance ({filteredRecent.length})</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="inp"
              type="search"
              placeholder="Filter student / class…"
              value={histQuery}
              onChange={(e) => setHistQuery(e.target.value)}
              style={{ width: 190, minHeight: 34, padding: "6px 10px" }}
            />
            <select
              className="inp"
              value={histStatus}
              onChange={(e) => setHistStatus(e.target.value)}
              style={{ width: "auto", minHeight: 34, padding: "6px 10px" }}
            >
              <option value="">All statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="late">Late</option>
              <option value="cancelled">Cancelled</option>
            </select>
            {filteredRecent.length > 0 && (
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => downloadHistoryCsv(filteredRecent, c.att_date)}>
                <Icon name="download" size={13} /> Excel / CSV
              </button>
            )}
          </div>
        </div>
        {filteredRecent.length > 0 ? filteredRecent.map((r, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "100px 110px 1fr 1fr 90px 1.4fr 24px", gap: 10, fontSize: 12, padding: "7px 0", borderBottom: "1px solid var(--border)", alignItems: "center" }}>
            <span style={{ color: "var(--gray3)" }}>{r.att_date}</span>
            <span style={{ color: "var(--gray3)" }}>{r.start_time ? `${r.start_time}–${r.end_time}` : "extra"}</span>
            <span>{r.full_name}</span>
            <span style={{ color: "var(--gray3)" }}>{r.class_name}</span>
            <span style={{ color: statusColor[r.status] || "#94a3b8", fontWeight: 700 }}>{String(r.status || "").replace(/^\w/, (ch) => ch.toUpperCase())}</span>
            <span style={{ color: "var(--gray3)" }}>{r.notes}</span>
            <span title={r.locked ? "Submitted · locked" : ""}>{r.locked ? <Icon name="lock" size={14} /> : null}</span>
          </div>
        )) : <p style={{ color: "var(--gray3)", fontSize: 12 }}>{recent.length ? "No records match your filter." : "No attendance saved yet."}</p>}
      </div>
    </TeacherLayout>
  );
}
