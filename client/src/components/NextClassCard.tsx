import React, { useEffect, useMemo, useState } from "react";
import { Icon } from "./Icon";

export interface TimetableSlot {
  day: string;
  start_time: string;
  end_time: string;
  subject: string;
  class_name?: string;
  teacher_name?: string;
  room?: string;
  is_online?: boolean | number;
  meeting_link?: string;
  att_status?: string;
  before_start?: boolean;
}

const DAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  Sunday: 0, Monday: 1, Tuesday: 2, Wednesday: 3, Thursday: 4, Friday: 5, Saturday: 6,
};

function parseHHMM(t?: string): number {
  const m = String(t || "").match(/(\d{1,2}):(\d{2})/);
  if (!m) return 0;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

function fmt12(mins: number): string {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ap = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ap}`;
}

export function NextClassCard({
  week,
  compact = false,
}: {
  week?: Record<string, TimetableSlot[]> | null;
  compact?: boolean;
}) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 30000);
    return () => window.clearInterval(id);
  }, []);

  const slots = useMemo(() => {
    const list: TimetableSlot[] = [];
    if (!week) return list;
    for (const rows of Object.values(week)) {
      for (const r of rows || []) {
        if (!r.before_start && r.att_status !== "cancelled") list.push(r);
      }
    }
    return list;
  }, [week]);

  const info = useMemo(() => {
    if (!slots.length) return null;
    const now = new Date();
    const nowDay = now.getDay();
    const nowMins = now.getHours() * 60 + now.getMinutes();

    let best: { slot: TimetableSlot; deltaStart: number; deltaEnd: number } | null = null;
    for (const s of slots) {
      const sd = DAY_INDEX[s.day];
      if (sd === undefined) continue;
      let dayDiff = sd - nowDay;
      const start = parseHHMM(s.start_time);
      const end = parseHHMM(s.end_time) || start + 60;
      if (dayDiff < 0 || (dayDiff === 0 && end <= nowMins)) dayDiff += 7;
      const deltaStart = dayDiff * 1440 + (start - nowMins);
      const deltaEnd = dayDiff * 1440 + (end - nowMins);
      if (!best || deltaStart < best.deltaStart) {
        best = { slot: s, deltaStart, deltaEnd };
      }
    }
    return best;
  }, [slots, tick]);

  if (!info) {
    return (
      <section className={`nx-card card${compact ? " nx-compact" : ""}`} aria-live="polite">
        <div className="nx-when">
          <span className="nx-kicker">Next class</span>
          <strong className="nx-time">—</strong>
        </div>
        <div className="nx-what">
          <strong className="nx-subj">No classes on your timetable yet</strong>
        </div>
      </section>
    );
  }

  const { slot, deltaStart } = info;
  const isLive = deltaStart <= 0;
  const canJoin = deltaStart <= 10;
  const startMins = parseHHMM(slot.start_time);
  const endMins = parseHHMM(slot.end_time) || startMins + 60;
  const countLabel = isLive
    ? "Live now"
    : deltaStart < 60
      ? `Starts in ${deltaStart} min`
      : deltaStart < 1440
        ? `In ${Math.floor(deltaStart / 60)}h ${deltaStart % 60}m`
        : `${slot.day}`;
  const metaParts = [slot.class_name, slot.teacher_name, slot.room ? (slot.room.toLowerCase().includes("room") ? slot.room : `Room ${slot.room}`) : ""].filter(Boolean);

  return (
    <section className={`nx-card card${compact ? " nx-compact" : ""}${isLive ? " is-live" : ""}`} aria-live="polite">
      <div className="nx-when">
        <span className="nx-kicker">{isLive ? "Happening now" : "Next class"}</span>
        <strong className="nx-time">{fmt12(startMins)} – {fmt12(endMins)}</strong>
        <span className="nx-count">{countLabel}</span>
      </div>
      <div className="nx-what">
        <strong className="nx-subj">{slot.subject}</strong>
        {metaParts.length > 0 && <span className="nx-meta">{metaParts.join(" · ")}</span>}
      </div>
      <div className="nx-action">
        {slot.is_online && slot.meeting_link && canJoin ? (
          <a href={slot.meeting_link} target="_blank" rel="noopener noreferrer" className="btn btn-purple btn-sm" data-no-spa>
            <Icon name="video" size={14} /> Join class
          </a>
        ) : slot.is_online ? (
          <span className="badge badge-gray">Opens 10 min before</span>
        ) : null}
      </div>
    </section>
  );
}
