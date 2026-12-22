import React, { useState } from "react";

interface DayTimesProps {
  days: string[];
  prefix?: string;
  required?: boolean;
  preset?: Record<string, { start_time: string; end_time: string }>;
}

export function DayTimes({ days, prefix = "dt", required = true, preset = {} }: DayTimesProps) {
  const [allStart, setAllStart] = useState("");
  const [allEnd, setAllEnd] = useState("");
  const [rows, setRows] = useState<Record<string, { checked: boolean; start: string; end: string }>>(() => {
    const init: Record<string, { checked: boolean; start: string; end: string }> = {};
    for (const d of days) {
      const p = preset[d];
      init[d] = { checked: Boolean(p), start: p?.start_time || "", end: p?.end_time || "" };
    }
    return init;
  });
  const [msg, setMsg] = useState("Tick each day the class runs (e.g. Mon, Tue, Wed) and set its start and end time.");
  const [isErr, setIsErr] = useState(false);

  const toggleDay = (d: string, checked: boolean) => {
    setRows((prev) => ({
      ...prev,
      [d]: {
        checked,
        start: prev[d]?.start || (checked ? allStart : ""),
        end: prev[d]?.end || (checked ? allEnd : ""),
      },
    }));
    setIsErr(false);
  };

  const applyAll = () => {
    setRows((prev) => {
      const next = { ...prev };
      for (const d of days) {
        if (next[d]?.checked) {
          next[d] = {
            ...next[d],
            start: allStart || next[d].start,
            end: allEnd || next[d].end,
          };
        }
      }
      return next;
    });
  };

  const checkedCount = days.filter((d) => rows[d]?.checked).length;

  return (
    <div className="dt-picker" id={prefix}>
      <div style={{ display: "flex", gap: 6, alignItems: "end", flexWrap: "wrap", marginBottom: 8 }}>
        <div>
          <label style={{ fontSize: ".66rem", color: "var(--gray3)", display: "block" }}>Same time for all ticked days</label>
          <input className="inp dt-all-start" type="time" value={allStart} onChange={(e) => setAllStart(e.target.value)} style={{ width: "auto", padding: "5px 8px" }} />
        </div>
        <div>
          <input className="inp dt-all-end" type="time" value={allEnd} onChange={(e) => setAllEnd(e.target.value)} style={{ width: "auto", padding: "5px 8px" }} />
        </div>
        <button type="button" className="btn btn-ghost btn-xs dt-apply" onClick={applyAll}>Copy to ticked days</button>
      </div>
      {days.map((d) => {
        const r = rows[d] || { checked: false, start: "", end: "" };
        return (
          <div key={d} className="dt-row" style={{ display: "grid", gridTemplateColumns: "70px 1fr 1fr", gap: 6, alignItems: "center", marginBottom: 4 }}>
            <label style={{ fontSize: ".8rem", color: "var(--white)", display: "flex", alignItems: "center", gap: 5, cursor: "pointer", margin: 0 }}>
              <input type="checkbox" name="days" value={d} className="dt-day" checked={r.checked} onChange={(e) => toggleDay(d, e.target.checked)} required={required && checkedCount === 0} /> {d}
            </label>
            <input
              className="inp dt-start"
              type="time"
              name={`start_${d}`}
              value={r.start}
              disabled={!r.checked}
              required={r.checked}
              onChange={(e) => setRows((prev) => ({ ...prev, [d]: { ...prev[d], start: e.target.value } }))}
              style={{ padding: "5px 8px" }}
              aria-label={`${d} start time`}
            />
            <input
              className="inp dt-end"
              type="time"
              name={`end_${d}`}
              value={r.end}
              disabled={!r.checked}
              required={r.checked}
              onChange={(e) => {
                setRows((prev) => ({ ...prev, [d]: { ...prev[d], end: e.target.value } }));
                if (rows[d]?.start && e.target.value && e.target.value <= rows[d].start) {
                  setIsErr(true);
                  setMsg(`${d}: the end time must be after the start time.`);
                } else {
                  setIsErr(false);
                  setMsg("Tick each day the class runs (e.g. Mon, Tue, Wed) and set its start and end time.");
                }
              }}
              style={{ padding: "5px 8px" }}
              aria-label={`${d} end time`}
            />
          </div>
        );
      })}
      <div className="dt-msg" style={{ fontSize: ".7rem", color: isErr ? "var(--coral)" : "var(--gray3)", marginTop: 4 }}>{msg}</div>
    </div>
  );
}
