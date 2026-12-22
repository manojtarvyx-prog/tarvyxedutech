import { apiUrl } from "@/services/spaClient";
import React, { useEffect, useRef, useState } from "react";
import Chart from "chart.js/auto";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { BrandIcon } from "@/components/BrandIcon";
import { CourseIcon, matchCourse } from "@/components/CourseIcon";
import { NextClassCard } from "@/components/NextClassCard";
import { useSpa } from "@/context/SpaContext";
import { openKyro } from "@/components/KyroMount";
import { moodLabel, type SpaPayload } from "@/types/spa";

export function DashboardPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const student = c.student || {};
  const goal = c.goal || { goal_pct: 0, today_xp: 0, target_xp: 50, met_today: false, streak: 0 };
  const notices: any[] = c.notices || [];
  const courses: any[] = c.courses || [];
  const leaderboard: any[] = c.leaderboard || [];
  const birthdays: any[] = c.birthdays || [];
  const newJoiners: any[] = c.new_joiners || [];
  const badges: any[] = c.badges || [];
  const hwDone = Number(c.hw_done || 0);
  const hwPending = Number(c.hw_pending || 0);
  const hwTotal = Number(c.hw_total || 0);
  const overallPct = hwTotal ? Math.round((hwDone / hwTotal) * 100) : 0;
  const hour = Number(c.now_hour ?? 9);
  const greeting = hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";
  const firstName = String(student.full_name || "").split(" ")[0];
  const moods: Array<[string, string]> = (payload.globals.moods as any) || [];
  const moodList: Array<[string, string]> = Array.isArray(moods)
    ? moods
    : Object.entries(moods).map(([k, v]) => [k, Array.isArray(v) ? String(v[1] || "smile") : String(v)]);

  const [selectedMood, setSelectedMood] = useState<string>(() =>
    c.mood_today ? moodLabel(c.mood_today, payload.globals.moods) || String(c.mood_today) : ""
  );
  const [gameOpen, setGameOpen] = useState(false);
  const [showWelcomeToast, setShowWelcomeToast] = useState(Boolean(c.new_user));
  const chartRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!showWelcomeToast) return;
    const t = window.setTimeout(() => setShowWelcomeToast(false), 4000);
    return () => window.clearTimeout(t);
  }, [showWelcomeToast]);

  useEffect(() => {
    if (!gameOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGameOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [gameOpen]);

  useEffect(() => {
    if (!chartRef.current) return;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--gray2").trim() || "#526077";
    const chart = new Chart(chartRef.current, {
      type: "doughnut",
      data: {
        labels: ["Done", "Pending"],
        datasets: [{ data: [hwDone, hwPending], backgroundColor: ["#8B5CF6", "#F97316"], borderWidth: 0, borderRadius: 4 }],
      },
      options: {
        cutout: "68%",
        plugins: { legend: { display: false } },
        responsive: true,
        maintainAspectRatio: true,
      },
    });
    Chart.defaults.color = color;
    return () => chart.destroy();
  }, [hwDone, hwPending]);

  const [moodError, setMoodError] = useState(false);
  const setMood = async (mood: string) => {
    setSelectedMood(mood);
    try {
      setMoodError(false);
      const response = await fetch(apiUrl("/mood"), {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
        body: `mood=${encodeURIComponent(mood)}`,
      });
      if (!response.ok || !(await response.json()).mood) throw new Error();
    } catch {
      setSelectedMood("");
      setMoodError(true);
    }
  };

  const maxPts = leaderboard[0]?.total_points || 1;

  return (
    <StudentLayout
      title={`${greeting}, ${firstName}`}
      page="home"
      context={c}
      assetV={payload.globals.asset_v}
      aiTutorOn={payload.globals.ai_tutor_on}
      avatarIds={payload.globals.avatar_ids}
    >
      {showWelcomeToast && (
        <div className="toast" id="wt">
          <span className="ei"><Icon name="party" /></span> Welcome to TarvyX, {firstName}!
        </div>
      )}

      {c.wof && (
        <div className="wof-banner bounce-in">
          <BrandIcon name="leaderboard" size={40} className="wof-star" />
          <div>
            <div className="wof-label"><span className="ei"><Icon name="trophy" /></span> Wall of Fame — Teacher&apos;s Pick</div>
            <div className="wof-name">{c.wof.full_name} <Avatar code={c.wof.avatar_emoji} size={20} avatarIds={payload.globals.avatar_ids} /></div>
            <div className="wof-proj">{c.wof.proj_title} · Pinned by {c.wof.pinned_by}</div>
          </div>
        </div>
      )}

      <div className="hero-row">
        <div className="hero-banner">
          <div className="hero-bg-shape" />
          <div className="hero-copy">
            <div className="hero-greet">Welcome back, {student.full_name}! </div>
            <div className="hero-title">Master Python, ML<br />&amp; Data Science.</div>
            <div className="hero-sub">Learn. Code. Build. Innovate.<br />TarvyX — A part of TMS Group</div>
            <div className="hero-cta">
              <button className="btn btn-purple" type="button" onClick={() => void navigateTo("/homework")}>
                <span className="ei"><Icon name="rocket" /></span> Continue Learning
              </button>
              <button className="play-btn" type="button" onClick={() => { if (!openKyro("Chat")) void navigateTo("/aitutor"); }}>
                <span className="ei"><Icon name="bot" /></span> Ask Kyro
              </button>
            </div>
          </div>
          <kyro-hero />
        </div>

        <div className="hero-side">
          <div className="hs-card">
            <div className="hs-head">
              <span className="hs-title"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="notifications" size={17} /></span>Notifications</span>
              <a href="/notifications" className="hs-more">View All</a>
            </div>
            {notices.length > 0 ? notices.slice(0, 3).map((n, i) => (
              <div key={i} className="hs-notif-item" data-search={`${n.title || ""} ${n.body || ""}`}>
                <div className="hs-notif-ico"><span className="ic-plain"><Icon name="notifications" size={18} /></span></div>
                <div><div className="hs-notif-txt">{n.title}</div><div className="hs-notif-time">{n.posted_on}</div></div>
              </div>
            )) : <p style={{ color: "var(--gray3)", fontSize: ".76rem" }}>No notifications yet.</p>}
          </div>

          <div className="hs-card">
            <div className="hs-head">
              <span className="hs-title"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="daily-goal" size={17} /></span>Daily Goal</span>
            </div>
            <div className="hs-goal">
              <div className="hs-goal-ring ring-animate" style={{ ["--pct" as any]: `${goal.goal_pct}%` }}>
                <div className="hs-goal-inner"><span>{goal.goal_pct}</span>%</div>
              </div>
              <div className="hs-goal-txt">
                <b>{goal.today_xp} / {goal.target_xp} XP today</b>
                <span>{goal.met_today ? <><span className="ei"><Icon name="party" /></span> Goal met — nice work!</> : "Keep going, you can do this "}</span>
              </div>
            </div>
            {goal.streak > 0 && (
              <div style={{ textAlign: "center", fontSize: ".76rem", color: "var(--coral)", fontWeight: 700, marginTop: 6 }}>
                <span className="ei"><Icon name="fire" /></span> {goal.streak}-day streak
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="stat-row">
        <div className="stat-card sc1"><BrandIcon name="xp-points" size={42} className="stat-ico" /><div className="stat-val">{student.total_points ?? 0}</div><div className="stat-lbl">XP Points</div><div className="stat-delta">↑ Keep going!</div></div>
        <div className="stat-card sc2"><BrandIcon name="level" size={42} className="stat-ico" /><div className="stat-val">{student.level ?? 1}</div><div className="stat-lbl">Level</div><div className="stat-delta"><span className="ic-plain content-inline-icon"><Icon name="next-level" size={14} /></span>{c.xp_pct ?? 0}% to next</div></div>
        <div className="stat-card sc3"><BrandIcon name="homework-done" size={42} className="stat-ico" /><div className="stat-val">{hwDone} / {hwTotal}</div><div className="stat-lbl">Homework Done</div><div className="stat-delta">+10 XP each</div></div>
        <div className="stat-card sc4"><BrandIcon name="tarvyx-coins" size={42} className="stat-ico" /><div className="stat-val">{student.coins ?? 0}</div><div className="stat-lbl">TarvyX Coins</div><div className="stat-delta">Keep earning!</div></div>
      </div>

      <div className="dash-2col">
        <div className="dash-left">
          <div className="card">
            <div className="card-head">
              <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="courses" size={17} /></span>Your Courses</div>
              <a href="/homework" style={{ fontSize: ".74rem", color: "var(--purple)", fontWeight: 600 }}>View all →</a>
            </div>
            {courses.length > 0 ? courses.map((co, i) => (
              <div key={i} className="course-item" data-search={co.subject}>
                <div className="course-icon brand-tile ic-tile" style={{ ["--tile" as any]: "40px" }}><CourseIcon course={co.subject} size={24} /></div>
                <div className="course-prog" style={{ flex: 1 }}>
                  <div className="course-name">{co.subject}</div>
                  <div className="course-meta">{co.done}/{co.total} homework done · {co.pct}% complete</div>
                  <div className="course-prog-bar"><div className="course-prog-fill" style={{ width: `${co.pct}%`, background: matchCourse(co.subject).color }} /></div>
                </div>
                <span className={`tag ${co.sclass}`}>{co.status}</span>
              </div>
            )) : (
              <p style={{ color: "var(--gray3)", fontSize: ".84rem", textAlign: "center", padding: 20 }}>No homework assigned yet — courses will show up here once your teacher assigns some.</p>
            )}
          </div>

          <div className="dash-left-sub">
            <div className="card" style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}>
              <div className="card-head">
                <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="my-progress" size={17} /></span>My Progress</div>
                <span style={{ fontSize: ".72rem", color: "var(--gray3)" }}>This week</span>
              </div>
              <div className="prog-box">
                <div className="donut-wrap" style={{ width: 96, height: 96 }}>
                  <canvas ref={chartRef} id="hwChart" />
                  <div className="donut-mid"><span className="donut-num" style={{ fontSize: "1.3rem" }}>{overallPct}%</span><span className="donut-sub">Overall</span></div>
                </div>
                <ul className="prog-legend">
                  <li><i style={{ background: "var(--purple)" }} /><span><b>Completed</b><small>{overallPct}% · {hwDone} done</small></span></li>
                  <li><i style={{ background: "var(--coral)" }} /><span><b>Remaining</b><small>{hwTotal ? 100 - overallPct : 0}% · {hwPending} left</small></span></li>
                </ul>
              </div>
            </div>
            <NextClassCard week={c.week} compact />
          </div>
        </div>

        <div className="dash-right">
          <div className="card">
            <div className="card-head"><div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="daily-mood" size={17} /></span>Daily Mood</div></div>
            {moodError && <p role="alert">Mood was not saved. Please try again.</p>}
            <div className="mood-row" id="moodRow">
              {(moodList.length > 0 ? moodList : [["Great", "laugh"], ["Good", "smile"], ["Okay", "meh"], ["Low", "frown"], ["Stressed", "angry"]]).map(([label, ic]) => (
                <button key={label} type="button" className={`mood-btn${selectedMood === label ? " sel" : ""}`} title={label} aria-label={label} onClick={() => void setMood(label)}>
                  <Icon name={ic} size={22} />
                </button>
              ))}
            </div>
            <p style={{ textAlign: "center", fontSize: ".72rem", color: "var(--gray3)", marginTop: 8 }} id="moodStatus">
              {selectedMood ? `Today: ${selectedMood}` : ""}
            </p>
          </div>

          <div className="card flex1">
            <div className="card-head">
              <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="leaderboard" size={17} /></span>Leaderboard</div>
              <a href="/leaderboard" style={{ fontSize: ".72rem", color: "var(--purple)", fontWeight: 600 }}>Full view →</a>
            </div>
            <div style={{ flex: 1 }}>
              {leaderboard.map((s2, idx) => {
                const rc = idx === 0 ? "r1" : idx === 1 ? "r2" : idx === 2 ? "r3" : "";
                return (
                  <div key={s2.id || idx} className={`lb-item${s2.id === student.id ? " me" : ""}`}>
                    <div className={`lb-rank ${rc}`}>{idx + 1}</div>
                    <Avatar code={s2.avatar_emoji} size={18} avatarIds={payload.globals.avatar_ids} />
                    <div className="lb-name">{s2.full_name}{s2.id === student.id && <span style={{ fontSize: ".64rem", color: "var(--purple)" }}> (you)</span>}</div>
                    <div style={{ width: 50, height: 4, background: "var(--bg4)", borderRadius: 2, overflow: "hidden" }}>
                      <div style={{ height: "100%", width: `${Math.round(((s2.total_points || 0) / maxPts) * 100)}%`, background: "var(--purple)", borderRadius: 2 }} />
                    </div>
                    <div className="lb-xp">{s2.total_points} XP</div>
                    <span style={{ fontSize: ".6rem", color: "var(--gray3)", marginLeft: 4 }}>▾</span>
                  </div>
                );
              })}
            </div>
            <button type="button" className="btn btn-purple" style={{ width: "100%", marginTop: 10 }} onClick={() => void navigateTo("/leaderboard")}>
              <span className="ic-plain content-button-icon"><Icon name="leaderboard" size={15} /></span>View Full Leaderboard
            </button>
          </div>

          <div className="upcoming-row" style={{ gridTemplateColumns: "1.15fr 1fr" }}>
            <div className="card" style={{ padding: "14px 16px", minWidth: 0 }}>
              <div className="card-head" style={{ fontSize: ".82rem", marginBottom: 10 }}>
                <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="birthday" size={17} /></span>Upcoming Birthday</div>
                <a href="/community#birthdaysSection" style={{ fontSize: ".68rem", color: "var(--purple)", fontWeight: 600 }}>View All</a>
              </div>
              {birthdays.length > 0 ? birthdays.slice().sort((a, b) => Number(b.id === student.id) - Number(a.id === student.id)).slice(0, 1).map((b, i) => (
                <div key={i} className="mini-person">
                  <div className="mini-av"><Avatar code={b.avatar_emoji} size={24} avatarIds={payload.globals.avatar_ids} /></div>
                  {b.id === student.id ? <strong style={{ flex: 1, minWidth: 0, writingMode: "horizontal-tb", wordBreak: "normal", whiteSpace: "normal" }}>Happy Birthday, {student.full_name}!</strong> : <>
                    <div style={{ flex: 1 }}><div className="mini-name">{b.full_name}</div><div className="mini-sub">Today!</div></div>
                    <button type="button" className="btn btn-xs btn-purple" onClick={() => void navigateTo("/community#birthdaysSection")}>Wish Now</button></>}
                </div>
              )) : (
                <p style={{ color: "var(--gray3)", fontSize: ".78rem", textAlign: "center", padding: "8px 0" }}>
                  <span className="ic-plain content-inline-icon"><Icon name="birthday" size={14} /></span>No birthdays today
                </p>
              )}
            </div>
            <div className="card" style={{ padding: "14px 16px", minWidth: 0 }}>
              <div className="card-head" style={{ fontSize: ".82rem", marginBottom: 10 }}>
                <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="new-members" size={17} /></span>New Members</div>
              </div>
              {newJoiners.length > 0 ? newJoiners.slice(0, 2).map((n, i) => (
                <div key={i} className="mini-person">
                  <div className="mini-av"><Avatar code={n.avatar_emoji} size={24} avatarIds={payload.globals.avatar_ids} /></div>
                  <div><div className="mini-name">{n.full_name}</div><div className="mini-sub">{n.grade} · Just joined!</div></div>
                </div>
              )) : <p style={{ color: "var(--gray3)", fontSize: ".78rem", textAlign: "center", padding: "8px 0" }}>No new members yet.</p>}
            </div>
          </div>
        </div>
      </div>

      <div className="dash-2col" style={{ marginBottom: 0 }}>
        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="play-zone" size={17} /></span>Play Zone</div>
            <span style={{ fontSize: ".72rem", color: "var(--gray3)" }}>Earn XP while you learn</span>
          </div>
          <div className="game-grid">
            <button type="button" className="game-card gc1" onClick={() => setGameOpen(true)}><span className="g-ico"><BrandIcon name="speed-quiz" size={44} /></span><span className="g-name">Speed Quiz</span><span className="g-desc">5 Qs · beat clock</span><span className="g-xp">+20 XP</span></button>
            <button type="button" className="game-card gc2" onClick={() => setGameOpen(true)}><span className="g-ico"><BrandIcon name="memory-match" size={44} /></span><span className="g-name">Memory Match</span><span className="g-desc">Flip &amp; match</span><span className="g-xp">+15 XP</span></button>
            <button type="button" className="game-card gc3" onClick={() => setGameOpen(true)}><span className="g-ico"><BrandIcon name="class-battle" size={44} /></span><span className="g-name">Class Battle</span><span className="g-desc">Challenge a peer</span><span className="g-xp">+30 XP</span></button>
            <button type="button" className="game-card gc4" onClick={() => setGameOpen(true)}><span className="g-ico"><BrandIcon name="word-puzzle" size={44} /></span><span className="g-name">Word Puzzle</span><span className="g-desc">Daily teaser</span><span className="g-xp">+10 XP</span></button>
          </div>
        </div>

        <div className="card">
          <div className="card-head">
            <div className="card-head-left"><span className="ic-tile dash-heading-icon" style={{ ["--tile" as any]: "34px" }}><Icon name="badges" size={17} /></span>Badges</div>
            <a href="/progress#badgesSection" style={{ fontSize: ".68rem", color: "var(--purple)", fontWeight: 600 }}>View All</a>
          </div>
          <div className="achv-wrap">
            {badges.map((b, i) => (
              <div key={i} className="achv-hex" data-search={b.badge_name}><span className="achv-ico"><span className="ic-plain"><Icon name="badges" size={22} /></span></span><span className="achv-nm">{b.badge_name}</span></div>
            ))}
            {["Homework Hero", "Quiz Master", "Speed Demon"].map((nm) => (
              <div key={nm} className="achv-hex locked"><span className="achv-ico"><span className="ic-plain"><Icon name="badges" size={22} /></span></span><span className="achv-nm">{nm}</span></div>
            ))}
            {badges.length === 0 && <p style={{ color: "var(--gray3)", fontSize: ".8rem" }}>Complete tasks to earn badges!</p>}
          </div>
        </div>
      </div>

      {gameOpen && (
        <div id="gModal" className="coming-soon-overlay is-open" onClick={(e) => { if (e.target === e.currentTarget) setGameOpen(false); }}>
          <div className="coming-soon-art" role="dialog" aria-modal="true" aria-label="Coming soon">
            <img src="/static/img/play-zone-coming-soon.png" alt="Coming Soon. This game is coming soon!" draggable={false} />
            <button className="coming-soon-close" type="button" aria-label="Close coming soon message" onClick={() => setGameOpen(false)} />
          </div>
        </div>
      )}
    </StudentLayout>
  );
}
