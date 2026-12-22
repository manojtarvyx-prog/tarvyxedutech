import React, { useEffect, useRef, useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { NextClassCard } from "@/components/NextClassCard";
import { WeekTimetable } from "@/components/WeekTimetable";
import type { SpaPayload } from "@/types/spa";

export function TimetablePage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const [total, setTotal] = useState(1500);
  const [left, setLeft] = useState(1500);
  const [running, setRunning] = useState(false);
  const [mode, setMode] = useState("Focus");
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          window.alert(`${modeRef.current} done!`);
          return total;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, total]);

  const setPom = (mins: number, lbl: string) => {
    setRunning(false);
    setMode(lbl);
    setTotal(mins * 60);
    setLeft(mins * 60);
  };

  const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

  return (
    <StudentLayout title="Timetable" page="timetable" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div style={{ marginBottom: 16 }}>
        <NextClassCard week={c.week} />
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-head">
          <div className="card-head-left">
            <span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="timetable" size={17} /></span>My Weekly Schedule
          </div>
          <span style={{ fontSize: ".72rem", color: "var(--gray3)", fontWeight: 400 }}>Join opens 10 min before each class</span>
        </div>
        <WeekTimetable week={c.week} days={c.days} todayName={c.today_name} />
      </div>
      <div style={{ maxWidth: 560 }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left">
              <span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="timetable" size={17} /></span>Pomodoro Timer
            </div>
          </div>
          <div className="pom-wrap">
            <div className="pom-ring" id="pomRing" style={{ ["--pct" as any]: `${(left / total) * 100}%` }}>
              <div className="pom-inner">
                <div className="pom-time" id="pomTime">{fmt(left)}</div>
                <div className="pom-lbl" id="pomLbl">{mode}</div>
              </div>
            </div>
            <div className="pom-btns">
              <button type="button" className="btn btn-purple btn-sm" onClick={() => setRunning(true)}>▶ Start</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRunning(false)}><span className="ei"><Icon name="pause" /></span> Pause</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRunning(false); setLeft(total); }}><span className="ei"><Icon name="undo" /></span> Reset</button>
            </div>
            <div className="pom-modes">
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPom(25, "Focus")}>25 min</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPom(5, "Break ")}>5 min</button>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => setPom(50, "Deep Work")}>50 min</button>
            </div>
            <p style={{ textAlign: "center", fontSize: ".72rem", color: "var(--gray3)", marginTop: 12 }}>25 min study → 5 min break </p>
          </div>
        </div>
      </div>
    </StudentLayout>
  );
}
