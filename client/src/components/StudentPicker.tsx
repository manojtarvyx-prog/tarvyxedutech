import React, { useMemo, useState } from "react";
import { Icon } from "./Icon";

interface StudentPickerProps {
  students: any[];
  name?: string;
  selected?: Array<number | string>;
  required?: boolean;
  empty?: string;
}

export function StudentPicker({
  students = [],
  name = "student_ids",
  selected = [],
  required = false,
  empty = "No students available.",
}: StudentPickerProps) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(selected.map(String)));
  const [err, setErr] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      `${s.full_name || ""} ${s.email || ""} ${s.member_id || ""} ${s.grade || ""}`.toLowerCase().includes(q)
    );
  }, [students, query]);

  const toggle = (id: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setErr(false);
  };

  return (
    <div
      className="sp"
      data-student-picker
      data-required={required ? "1" : undefined}
      onInvalid={() => setErr(true)}
    >
      <div className="sp-top">
        <div className="sp-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            className="inp sp-q"
            placeholder="Search name, ID or email"
            aria-label="Search students"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <span className="sp-count" aria-live="polite">{picked.size} selected</span>
      </div>
      {students.length > 0 ? (
        <>
          <ul className="sp-list" role="group" aria-label="Students">
            {filtered.map((s) => {
              const idStr = String(s.id);
              const checked = picked.has(idStr);
              return (
                <li key={idStr} className="sp-row">
                  <label>
                    <input
                      type="checkbox"
                      name={name}
                      value={idStr}
                      checked={checked}
                      onChange={() => toggle(idStr)}
                    />
                    <span className="sp-main">
                      <span className="sp-name">{s.full_name || `Unnamed #${s.id}`}</span>
                      <span className="sp-sub">{s.email || ""}{s.grade ? ` · ${s.grade}` : ""}</span>
                    </span>
                    <span className="sp-id">{s.member_id || `#${s.id}`}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {filtered.length === 0 && <p className="sp-none">No student matches that search.</p>}
        </>
      ) : (
        <p className="sp-none">{empty}</p>
      )}
      {err && <p className="sp-err" role="alert">Tick at least one student.</p>}
    </div>
  );
}
