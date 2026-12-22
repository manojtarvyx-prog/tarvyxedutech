import React from "react";
import { Icon } from "./Icon";

export function DayClasses({
  sessions = [],
  day,
  today,
  showTeacher = true,
  attLink = "",
}: {
  sessions?: any[];
  day: string;
  today: string;
  showTeacher?: boolean;
  attLink?: string;
}) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="dc-table">
        <thead>
          <tr>
            <th>Time</th>
            <th>Duration</th>
            <th>Course</th>
            <th>Student(s)</th>
            {showTeacher && <th>Teacher</th>}
            <th>Status</th>
            <th>Attendance</th>
            <th>Meeting</th>
          </tr>
        </thead>
        <tbody>
          {sessions.length > 0 ? (
            sessions.map((s, idx) => {
              const live = day === today;
              const rowCls = live ? "tt-slot" : day < today ? "st-ended" : "st-upcoming";
              const stuNames = (s.students || []).map((st: any) => st.full_name).join(", ") || "—";
              return (
                <tr key={s.key || idx} className={rowCls}>
                  <td><b>{s.start_time}–{s.end_time}</b><div className="dc-sub">{s.att_date}</div></td>
                  <td>{s.duration}</td>
                  <td>{s.subject}{s.class_name && s.class_name !== s.subject && <div className="dc-sub">{s.class_name}</div>}</td>
                  <td>{stuNames}{!s.one_to_one && s.students?.length > 0 && <div className="dc-sub">group · {s.students.length}</div>}</td>
                  {showTeacher && <td>{s.teacher_name}</td>}
                  <td>
                    {live ? <span className="st-label">Today</span> : day < today ? <span className="dc-pill ended">Completed</span> : <span className="dc-pill upcoming">Upcoming</span>}
                  </td>
                  <td>
                    {s.locked ? <><Icon name="lock" size={14} /> Frozen</> : s.marked ? <><Icon name="check-circle" size={14} /> {s.marked}/{(s.students || []).length}</> : "—"}
                    {attLink && <a href={`${attLink}${s.att_date}#sess-${s.key}`} className="dc-link">Open</a>}
                  </td>
                  <td>
                    {s.meeting_link ? (
                      <a href={s.meeting_link} target="_blank" rel="noopener noreferrer" className={`dc-link${live ? " tt-join" : ""}`} data-no-spa>
                        <Icon name="video" size={14} /> Join
                      </a>
                    ) : "—"}
                  </td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={showTeacher ? 8 : 7} className="tt-none" style={{ textAlign: "center", padding: 16 }}>
                <Icon name="lock" size={16} /> No class scheduled on this day.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
