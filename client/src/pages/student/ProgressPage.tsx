import React, { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { BrandIcon } from "@/components/BrandIcon";
import { moodIcon, moodLabel, type SpaPayload } from "@/types/spa";

const RATING_WORDS = ["Tap a star", "Poor", "Fair", "Good", "Very good", "Excellent"];

export function ProgressPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const student = c.student || {};
  const badges: any[] = c.badges || [];
  const moods: any[] = c.moods || [];
  const scores: any[] = c.scores || [];
  const myTeachers: any[] = c.my_teachers || [];
  const myFeedback: Record<string, any> = c.my_feedback || {};
  const hwDone = Number(c.hw_done || 0);
  const hwTotal = Number(c.hw_total || 0);
  const totalPoints = Number(student.total_points || 0);

  const [ratings, setRatings] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const t of myTeachers) {
      const fb = myFeedback[t.id] || myFeedback[String(t.id)];
      init[String(t.id)] = fb ? Number(fb.rating || 0) : 0;
    }
    return init;
  });

  const skills: { label: string; score: number }[] = c.skills || [];
  const history: { recorded_on: string; points: number }[] = c.xp_history || [];
  const radarRef = useRef<HTMLCanvasElement>(null);
  const lineRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c1 = radarRef.current
      ? new Chart(radarRef.current, {
          type: "radar",
          data: {
            labels: skills.map(item => item.label),
            datasets: [{
              data: skills.map(item => item.score),
              backgroundColor: "rgba(139,92,246,.15)",
              borderColor: "#8B5CF6",
              borderWidth: 2,
              pointBackgroundColor: "#8B5CF6",
              pointRadius: 4,
            }],
          },
          options: {
            scales: {
              r: {
                min: 0,
                max: 100,
                ticks: { display: false },
                grid: { color: "rgba(255,255,255,.08)" },
                pointLabels: { font: { size: 11, family: "'Inter',sans-serif" }, color: "#B3B6C7" },
              },
            },
            plugins: { legend: { display: false } },
          },
        })
      : null;

    const c2 = lineRef.current
      ? new Chart(lineRef.current, {
          type: "line",
          data: {
            labels: history.map(item => item.recorded_on),
            datasets: [{
              data: history.map(item => item.points),
              borderColor: "#8B5CF6",
              backgroundColor: "rgba(139,92,246,.1)",
              borderWidth: 2.5,
              fill: true,
              tension: 0.4,
              pointBackgroundColor: "#8B5CF6",
              pointRadius: 4,
            }],
          },
          options: {
            plugins: { legend: { display: false } },
            scales: {
              y: { beginAtZero: true, grid: { color: "rgba(255,255,255,.06)" }, ticks: { color: "#B3B6C7" } },
              x: { grid: { display: false }, ticks: { color: "#B3B6C7" } },
            },
          },
        })
      : null;

    return () => {
      c1?.destroy();
      c2?.destroy();
    };
  }, [c.skills, c.xp_history]);

  const gameIcon = (name: string) => {
    const l = name.toLowerCase();
    if (l.includes("quiz")) return "speed-quiz";
    if (l.includes("memory")) return "memory-match";
    if (l.includes("battle")) return "class-battle";
    if (l.includes("puzzle")) return "word-puzzle";
    return "play-zone";
  };

  return (
    <StudentLayout title="My Progress" page="progress" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <div className="stat-row">
        <div className="stat-card sc1"><BrandIcon name="total-xp" size={42} className="stat-ico" /><div className="stat-val">{totalPoints}</div><div className="stat-lbl">Total XP</div></div>
        <div className="stat-card sc2"><BrandIcon name="level" size={42} className="stat-ico" /><div className="stat-val">Lv {student.level ?? 1}</div><div className="stat-lbl">Level</div></div>
        <div className="stat-card sc3"><BrandIcon name="homework-done" size={42} className="stat-ico" /><div className="stat-val">{hwDone}/{hwTotal}</div><div className="stat-lbl">HW Done</div></div>
        <div className="stat-card sc4"><BrandIcon name="projects" size={42} className="stat-ico" /><div className="stat-val">{c.proj_done ?? 0}/{c.proj_total ?? 0}</div><div className="stat-lbl">Projects</div></div>
      </div>

      <div className="g2" style={{ marginBottom: 16 }}>
        <div className="card"><div className="card-head"><div className="card-head-left">Skills Radar</div></div><p>Average exam score by subject</p>
          {skills.length < 3 ? (skills.length ? skills.map(item => <p key={item.label}>{item.label} · {item.score}%</p>) : <p>Complete an exam to see your scores.</p>) : <canvas ref={radarRef} id="radar" style={{ maxHeight: 260 }} />}</div>
        <div className="card"><div className="card-head"><div className="card-head-left">XP Growth</div></div>{history.length < 2 ? <p>{totalPoints} XP today. Growth appears after two recorded dates.</p> : <canvas ref={lineRef} id="line" style={{ maxHeight: 260 }} />}</div>
      </div>

      <div className="g2" style={{ marginBottom: 16 }}>
        <div className="card" id="badgesSection" style={{ scrollMarginTop: 20 }}>
          <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="badges" size={17} /></span>Badges</div></div>
          <div className="badges-wrap">
            {badges.map((b, i) => (
              <div key={i} className="badge-pill"><span className="b-ico"><span className="ic-plain"><Icon name="badges" size={15} /></span></span><span className="b-nm">{b.badge_name}</span></div>
            ))}
            {["Homework Hero", "Quiz Master", "Speed Demon", "Night Owl"].map((nm) => (
              <div key={nm} className="badge-pill locked"><span className="b-ico"><span className="ic-plain"><Icon name="badges" size={15} /></span></span><span className="b-nm">{nm}</span></div>
            ))}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="mood-history" size={17} /></span>Mood History</div></div>
          {moods.length > 0 ? moods.map((m, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 9 }}>
              <span className="ic-tile" style={{ ["--tile" as any]: "30px" }}><Icon name={moodIcon(m.mood, payload.globals.moods)} size={16} /></span>
              <span style={{ fontSize: ".84rem", fontWeight: 600, color: "var(--white)", minWidth: 64 }}>{moodLabel(m.mood, payload.globals.moods) || m.mood}</span>
              <span style={{ fontSize: ".76rem", color: "var(--gray3)" }}>{m.logged_on}</span>
            </div>
          )) : <p style={{ color: "var(--gray3)", fontSize: ".84rem" }}>Check in daily from Home!</p>}
        </div>
      </div>

      {scores.length > 0 && (
        <div className="card">
          <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="play-zone" size={17} /></span>Game Scores</div></div>
          {scores.map((sc, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 11, padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
              <span className="ic-plain content-course-icon"><Icon name={gameIcon(sc.game_name || "")} size={15} /></span>
              <span style={{ flex: 1, fontSize: ".84rem", fontWeight: 500, color: "var(--white)" }}>{String(sc.game_name || "").replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase())}</span>
              <span className="tag tag-purple">+{sc.score} XP</span>
              <span style={{ fontSize: ".68rem", color: "var(--gray3)" }}>{String(sc.played_on || "").slice(0, 10)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="community" size={17} /></span>My Teachers — Give Feedback</div></div>
        {myTeachers.length > 0 ? myTeachers.map((t) => {
          const fb = myFeedback[t.id] || myFeedback[String(t.id)];
          const cur = ratings[String(t.id)] ?? (fb ? Number(fb.rating || 0) : 0);
          return (
            <details key={t.id} style={{ borderBottom: "1px solid var(--border)", padding: "10px 0" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--white)" }}>
                {t.full_name}{" "}
                <span style={{ fontWeight: 400, color: "var(--gray3)", fontSize: ".78rem" }}>
                  · {t.subject}
                  {fb && (
                    <> · you rated <span className="star-mini" aria-label={`${fb.rating} out of 5`}>{[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < fb.rating ? "on" : ""}>★</span>)}</span></>
                  )}
                </span>
              </summary>
              <form method="post" action="/feedback/teacher" style={{ marginTop: 10 }}>
                <input type="hidden" name="teacher_id" value={t.id} />
                <div className="field">
                  <label id={`rl${t.id}`}>Your rating</label>
                  <div className="star-rate" role="radiogroup" aria-labelledby={`rl${t.id}`}>
                    {[5, 4, 3, 2, 1].map((i) => (
                      <React.Fragment key={i}>
                        <input
                          type="radio"
                          id={`r${t.id}-${i}`}
                          name="rating"
                          value={i}
                          checked={cur === i}
                          onChange={() => setRatings((prev) => ({ ...prev, [String(t.id)]: i }))}
                          required
                        />
                        <label htmlFor={`r${t.id}-${i}`} title={RATING_WORDS[i]} aria-label={`${i} star${i > 1 ? "s" : ""}: ${RATING_WORDS[i]}`}>★</label>
                      </React.Fragment>
                    ))}
                    <span className="star-word" aria-hidden="true">{RATING_WORDS[cur] || "Tap a star"}</span>
                  </div>
                </div>
                <div className="field">
                  <label>Comments (optional)</label>
                  <textarea className="inp" name="comment" rows={2} placeholder="How is this teacher's class going for you?" defaultValue={fb?.comment || ""} />
                </div>
                <button className="btn btn-purple btn-sm" type="submit">{fb ? "Update Feedback" : "Submit Feedback"}</button>
              </form>
            </details>
          );
        }) : <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 14 }}>You aren&apos;t enrolled in any class yet.</p>}
      </div>
      <style>{`
.star-rate{display:inline-flex;flex-direction:row-reverse;justify-content:flex-end;align-items:center;gap:4px}
.star-rate input{position:absolute;opacity:0;width:1px;height:1px}
.star-rate label{font-size:2rem;line-height:1;color:#D0D5DD;cursor:pointer;transition:transform .12s ease,color .12s ease;margin:0}
.star-rate label:hover,.star-rate label:hover ~ label,.star-rate input:checked ~ label{color:#F59E0B}
.star-rate label:hover{transform:scale(1.12)}
.star-rate input:focus-visible + label{outline:2px solid var(--coral);outline-offset:2px;border-radius:4px}
.star-word{order:-1;margin-left:10px;font-size:.82rem;font-weight:600;color:var(--gray3);min-width:70px}
.star-mini{color:#D0D5DD;letter-spacing:1px}.star-mini .on{color:#F59E0B}
@media (prefers-reduced-motion:reduce){.star-rate label{transition:none}}
      `}</style>
    </StudentLayout>
  );
}
