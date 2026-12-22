import React from "react";
import { Icon } from "./Icon";

export function WeekTimetable({
  week = {},
  days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  todayName = "",
  showJoin = true,
}: {
  week?: Record<string, any[]>;
  days?: string[];
  todayName?: string;
  showJoin?: boolean;
}) {
  return (
    <>
      <div className="tt-legend" style={{ marginBottom: 10 }}>
        <span><i style={{ background: "#22c55e" }} />Running now</span>
        <span><i style={{ background: "#eab308" }} />Upcoming</span>
        <span><i style={{ background: "#ef4444" }} />Finished (shows attendance)</span>
        <span><i style={{ background: "#94a3b8" }} />No class / not joined yet</span>
      </div>
      <div className="wk-grid">
        {days.map((d) => {
          const items = week[d] || [];
          const colDate = items[0]?.date || "";
          return (
            <div key={d} className={`wk-col${d === todayName ? " wk-today" : ""}`}>
              <div className="wk-head">
                {d}
                {colDate && <span className="wk-date">{colDate.slice(8, 10)}/{colDate.slice(5, 7)}</span>}
                {d === todayName && <b>TODAY</b>}
              </div>
              {items.length > 0 ? (
                items.map((r, i) => (
                  <div
                    key={i}
                    className={`wk-chip tt-slot${r.att_status === "present" ? " st-running" : r.att_status === "absent" ? " st-ended" : ""}`}
                    data-day={r.day}
                    data-start={r.start_time}
                    data-end={r.end_time}
                  >
                    <div className="wk-time">{r.start_time}–{r.end_time}</div>
                    <div className="wk-subj">{r.subject}</div>
                    <div className="wk-meta">
                      {r.class_name || ""}
                      {r.teacher_name ? ` · ${r.teacher_name}` : ""}
                      {r.room ? ` · ${r.room}` : ""}
                    </div>
                    {r.att_status && <span className="st-label">{r.att_status}</span>}
                    {showJoin && r.is_online ? (
                      r.meeting_link ? (
                        <a className="join-btn tt-join" href={r.meeting_link} target="_blank" rel="noopener noreferrer" data-no-spa>
                          <Icon name="live" size={14} /> Join
                        </a>
                      ) : (
                        <span className="join-btn" style={{ opacity: 0.5, cursor: "not-allowed" }} title="Link not set yet">
                          <Icon name="live" size={14} /> Join
                        </span>
                      )
                    ) : null}
                  </div>
                ))
              ) : (
                <div className="wk-chip tt-none" title="No class scheduled">
                  <Icon name="lock" size={14} /> No class
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
