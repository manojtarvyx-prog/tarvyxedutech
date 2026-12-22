import { apiUrl } from "@/services/spaClient";
import React, { useState } from "react";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { Icon } from "@/components/Icon";
import { CourseIcon } from "@/components/CourseIcon";
import { useSpa } from "@/context/SpaContext";
import type { SpaPayload } from "@/types/spa";

interface PathwayItem {
  id: string;
  title: string;
  subtitle: string;
  level: string;
  modules: string;
  icon: string;
  gradient: string;
  glow: string;
  subject?: string;
}

interface BrochureItem {
  id: string;
  title: string;
  category: string;
  summary: string;
  highlights: string[];
  accent: string;
  gradient: string;
  icon: string;
  badge: string;
  href?: string;
}

const DEFAULT_PATHWAYS: PathwayItem[] = [
  {
    id: "ai-foundations",
    title: "AI & Machine Learning",
    subtitle: "Build smart models, explore LLMs & prompt engineering step by step.",
    level: "Track 01 · Beginner–Pro",
    modules: "12 Modules",
    icon: "ai-tutor",
    gradient: "linear-gradient(135deg, #4C1D95 0%, #7C3AED 55%, #A855F7 100%)",
    glow: "rgba(124, 58, 237, 0.35)",
    subject: "AI",
  },
  {
    id: "coding-robotics",
    title: "Coding & Full-Stack Dev",
    subtitle: "From Python logic to real-world web apps, APIs, and interactive UI.",
    level: "Track 02 · Hands-On",
    modules: "10 Modules",
    icon: "projects",
    gradient: "linear-gradient(135deg, #0F3460 0%, #2563EB 55%, #06B6D4 100%)",
    glow: "rgba(37, 99, 235, 0.32)",
    subject: "Coding",
  },
  {
    id: "math-science",
    title: "STEM & Olympiad Mastery",
    subtitle: "Sharpen problem-solving, analytical thinking & exam readiness.",
    level: "Track 03 · Core Track",
    modules: "14 Modules",
    icon: "analytics",
    gradient: "linear-gradient(135deg, #7C2D12 0%, #EA580C 52%, #F59E0B 100%)",
    glow: "rgba(245, 158, 11, 0.32)",
    subject: "Mathematics",
  },
];

const DEFAULT_BROCHURES: BrochureItem[] = [
  {
    id: "ai-cohort-brochure",
    title: "AI Cohort 2026 Program Guide",
    category: "Curriculum Brochure",
    summary: "Complete roadmap covering generative AI, Python foundations, and capstone projects.",
    highlights: ["Weekly live mentor sessions", "Real-world AI capstone", "Certificate on completion"],
    accent: "#7C3AED",
    gradient: "linear-gradient(135deg, #6D28D9 0%, #A855F7 100%)",
    icon: "ai-tutor",
    badge: "Popular",
  },
  {
    id: "robotics-lab-brochure",
    title: "STEM & Robotics Workshop",
    category: "Hands-On Lab",
    summary: "Practical hardware, sensors, and automation kits designed for young builders.",
    highlights: ["Guided circuit & sensor labs", "Team hackathons", "Take-home project log"],
    accent: "#0891B2",
    gradient: "linear-gradient(135deg, #0284C7 0%, #14B8A6 100%)",
    icon: "projects",
    badge: "New",
  },
  {
    id: "olympiad-brochure",
    title: "Olympiad & Exam Prep Kit",
    category: "Exam Readiness",
    summary: "Structured revision sheets, mock tests, and timed practice strategies for top scores.",
    highlights: ["Chapter-wise formula packs", "Timed mock exams", "Detailed score analytics"],
    accent: "#EA580C",
    gradient: "linear-gradient(135deg, #EA580C 0%, #F59E0B 100%)",
    icon: "trophy",
    badge: "2026",
  },
  {
    id: "parent-handbook",
    title: "Student & Parent Handbook",
    category: "Quick Start",
    summary: "Everything about schedules, attendance tracking, homework uploads, and helpdesk support.",
    highlights: ["Portal quick-start guide", "Attendance & progress tips", "Direct support channels"],
    accent: "#16A34A",
    gradient: "linear-gradient(135deg, #059669 0%, #22C55E 100%)",
    icon: "resources",
    badge: "Guide",
  },
];

export function ResourcesPage({ payload }: { payload: SpaPayload }) {
  const c = payload.context;
  const { navigateTo } = useSpa();
  const subjects: string[] = c.subjects || [];
  const resources: any[] = c.resources || [];
  const activeSubject = c.active_subject || "";
  const pathways: PathwayItem[] = Array.isArray(c.pathways) && c.pathways.length ? c.pathways : DEFAULT_PATHWAYS;
  const brochures: BrochureItem[] = Array.isArray(c.brochures) && c.brochures.length ? c.brochures : DEFAULT_BROCHURES;

  const [bookmarks, setBookmarks] = useState<Record<number, boolean>>(() => {
    const m: Record<number, boolean> = {};
    for (const r of resources) m[r.id] = Boolean(r.bookmarked);
    return m;
  });
  const [selectedBrochure, setSelectedBrochure] = useState<BrochureItem | null>(null);

  const toggleBM = async (id: number) => {
    const res = await fetch("/resources/bookmark", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `resource_id=${id}`,
    });
    const d = await res.json();
    setBookmarks((prev) => ({ ...prev, [id]: Boolean(d.bookmarked) }));
  };

  return (
    <StudentLayout title="Resources" page="resources" context={c} assetV={payload.globals.asset_v} aiTutorOn={payload.globals.ai_tutor_on} avatarIds={payload.globals.avatar_ids}>
      <style>{`
        .lp-section { margin-bottom: 22px; }
        .lp-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
        .lp-head h2 { margin: 0; font-size: 1.05rem; font-weight: 800; color: var(--white); display: flex; align-items: center; gap: 8px; }
        .lp-head span { font-size: .76rem; color: var(--gray3); }

        .lp-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
        @media (max-width: 1024px) { .lp-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 640px) { .lp-grid { grid-template-columns: 1fr; } }

        .lp-banner {
          position: relative;
          overflow: hidden;
          border-radius: 18px;
          padding: 20px;
          color: #fff;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          min-height: 164px;
          border: 1px solid rgba(255,255,255,.16);
          cursor: pointer;
          transition: transform .18s ease, box-shadow .18s ease;
          text-align: left;
        }
        .lp-banner:hover { transform: translateY(-3px); }
        .lp-banner::before, .lp-banner::after {
          content: "";
          position: absolute;
          border-radius: 50%;
          pointer-events: none;
          background: rgba(255,255,255,.12);
        }
        .lp-banner::before { width: 130px; height: 130px; right: -36px; top: -40px; }
        .lp-banner::after { width: 76px; height: 76px; right: 44px; bottom: -32px; background: rgba(255,255,255,.08); }
        .lp-banner-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; position: relative; z-index: 1; }
        .lp-pill {
          display: inline-flex; align-items: center; gap: 5px;
          font-size: .68rem; font-weight: 700; letter-spacing: .04em; text-transform: uppercase;
          padding: 4px 10px; border-radius: 999px;
          background: rgba(255,255,255,.20); color: #fff; backdrop-filter: blur(4px);
        }
        .lp-ico {
          width: 40px; height: 40px; border-radius: 12px;
          display: inline-flex; align-items: center; justify-content: center;
          background: rgba(255,255,255,.18); color: #fff; flex-shrink: 0;
        }
        .lp-banner-body { position: relative; z-index: 1; margin-top: 14px; }
        .lp-banner h3 { margin: 0; font-size: 1.08rem; font-weight: 800; color: #fff; }
        .lp-banner p { margin: 5px 0 0; font-size: .78rem; line-height: 1.45; color: rgba(255,255,255,.88); }
        .lp-banner-foot {
          position: relative; z-index: 1;
          display: flex; align-items: center; justify-content: space-between;
          margin-top: 14px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,.18);
          font-size: .74rem; font-weight: 700; color: #fff;
        }

        .br-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
        @media (max-width: 1180px) { .br-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 600px) { .br-grid { grid-template-columns: 1fr; } }

        .br-card {
          background: var(--card);
          border: 1px solid var(--border);
          border-radius: 16px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          box-shadow: var(--sh1);
          transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease;
        }
        .br-card:hover { transform: translateY(-3px); box-shadow: var(--sh2); }
        .br-top {
          position: relative;
          padding: 16px;
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          overflow: hidden;
        }
        .br-top::after {
          content: ""; position: absolute; width: 90px; height: 90px; border-radius: 50%;
          right: -24px; bottom: -36px; background: rgba(255,255,255,.16); pointer-events: none;
        }
        .br-badge {
          font-size: .66rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em;
          padding: 3px 9px; border-radius: 999px; background: rgba(255,255,255,.22); color: #fff;
          position: relative; z-index: 1;
        }
        .br-ico {
          width: 38px; height: 38px; border-radius: 11px;
          display: inline-flex; align-items: center; justify-content: center;
          background: rgba(255,255,255,.2); color: #fff; position: relative; z-index: 1;
        }
        .br-body { padding: 14px 16px 16px; display: flex; flex-direction: column; flex: 1; gap: 6px; }
        .br-cat { font-size: .7rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
        .br-body h3 { margin: 0; font-size: .95rem; font-weight: 700; color: var(--white); }
        .br-body p { margin: 0; font-size: .78rem; color: var(--gray2); line-height: 1.45; flex: 1; }
        .br-btn {
          margin-top: 8px;
          display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          padding: 8px 12px; border-radius: 10px; border: 0;
          font-size: .78rem; font-weight: 700; color: #fff; cursor: pointer;
          text-decoration: none;
          transition: opacity .15s ease;
        }
        .br-btn:hover { opacity: .92; }

        .br-modal-bg {
          position: fixed; inset: 0; z-index: 9990;
          background: rgba(9, 9, 15, .62); backdrop-filter: blur(4px);
          display: flex; align-items: center; justify-content: center; padding: 18px;
        }
        .br-modal {
          width: min(460px, 100%);
          background: var(--card); border: 1px solid var(--border);
          border-radius: 20px; overflow: hidden; box-shadow: var(--sh3);
        }
        .br-modal-head { padding: 20px; color: #fff; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
        .br-modal-head h3 { margin: 4px 0 0; font-size: 1.15rem; color: #fff; }
        .br-modal-close {
          width: 32px; height: 32px; border-radius: 10px; border: 0;
          background: rgba(255,255,255,.2); color: #fff;
          display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
        }
        .br-modal-body { padding: 18px 20px 20px; }
        .br-list { list-style: none; margin: 12px 0 18px; padding: 0; display: grid; gap: 8px; }
        .br-list li { display: flex; align-items: center; gap: 8px; font-size: .84rem; color: var(--gray1); }
      `}</style>

      {/* Learning Pathways Banners */}
      <section className="lp-section" aria-label="Learning pathways">
        <div className="lp-head">
          <h2><Icon name="compass" size={18} /> Learning Pathways</h2>
          <span>Choose a structured track to explore matching study materials</span>
        </div>
        <div className="lp-grid">
          {pathways.map((p) => (
            <button
              key={p.id}
              type="button"
              className="lp-banner"
              style={{ background: p.gradient, boxShadow: `0 10px 24px -10px ${p.glow}` }}
              onClick={() => {
                if (p.subject) {
                  void navigateTo(`/resources?subject=${encodeURIComponent(p.subject)}`);
                }
              }}
            >
              <div className="lp-banner-top">
                <span className="lp-pill">{p.level}</span>
                <span className="lp-ico"><Icon name={p.icon} size={20} /></span>
              </div>
              <div className="lp-banner-body">
                <h3>{p.title}</h3>
                <p>{p.subtitle}</p>
              </div>
              <div className="lp-banner-foot">
                <span>{p.modules}</span>
                <span>Explore pathway →</span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Colored Brochures */}
      <section className="lp-section" aria-label="Program brochures">
        <div className="lp-head">
          <h2><Icon name="resources" size={18} /> Brochures &amp; Guides</h2>
          <span>Quick colorful overviews for tracks, workshops &amp; portal guides</span>
        </div>
        <div className="br-grid">
          {brochures.map((b) => (
            <article key={b.id} className="br-card" style={{ borderTop: `3px solid ${b.accent}` }}>
              <div className="br-top" style={{ background: b.gradient }}>
                <span className="br-ico"><Icon name={b.icon} size={19} /></span>
                <span className="br-badge">{b.badge}</span>
              </div>
              <div className="br-body">
                <span className="br-cat" style={{ color: b.accent }}>{b.category}</span>
                <h3>{b.title}</h3>
                <p>{b.summary}</p>
                {b.href ? (
                  <a href={b.href} target="_blank" rel="noopener noreferrer" data-no-spa className="br-btn" style={{ background: b.gradient }}>
                    Open Brochure ↗
                  </a>
                ) : (
                  <button type="button" className="br-btn" style={{ background: b.gradient }} onClick={() => setSelectedBrochure(b)}>
                    View Brochure →
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Existing Subject Filter Folders */}
      <div className="folder-row">
        <div className={`folder-btn${!activeSubject ? " active" : ""}`} onClick={() => void navigateTo("/resources")}>
          <span className="f-ico"><span className="ic-plain"><Icon name="resources" size={18} /></span></span>
          <span className="f-nm">All</span>
        </div>
        {subjects.map((s) => (
          <div key={s} className={`folder-btn${activeSubject === s ? " active" : ""}`} onClick={() => void navigateTo(`/resources?subject=${encodeURIComponent(s)}`)}>
            <span className="f-ico"><CourseIcon course={s} size={18} /></span>
            <span className="f-nm">{s.slice(0, 10)}</span>
          </div>
        ))}
      </div>

      {/* Existing Resources List */}
      <div className="card">
        <div className="card-head">
          <div className="card-head-left">{activeSubject || "All Resources"}</div>
          <span style={{ fontSize: ".7rem", color: "var(--gray3)" }}><span className="ei"><Icon name="star" /></span> bookmark for revision</span>
        </div>
        {resources.length > 0 ? resources.map((r) => (
          <div key={r.id} className="res-item" data-search={`${r.title} ${r.subject} ${r.rtype}`}>
            <div className="res-ico"><span className="ic-plain"><Icon name="resources" size={18} /></span></div>
            <span className="res-name">{r.title}</span>
            <span className={`tag ${r.rtype === "Video" ? "tag-coral" : r.rtype === "Quiz" ? "tag-green" : r.rtype === "PDF" ? "tag-purple" : "tag-yellow"}`}>{r.rtype}</span>
            <a href={apiUrl(r.url)} target="_blank" rel="noopener noreferrer" data-no-spa className="btn btn-ghost btn-xs">Open ↗</a>
            <button type="button" className={`bm-btn${bookmarks[r.id] ? " on" : ""}`} onClick={() => void toggleBM(r.id)} aria-label="Bookmark" />
          </div>
        )) : (
          <p style={{ color: "var(--gray3)", textAlign: "center", padding: 20 }}>No resources here yet.</p>
        )}
      </div>

      {selectedBrochure && (
        <div className="br-modal-bg" role="dialog" aria-modal="true" aria-label={selectedBrochure.title} onClick={() => setSelectedBrochure(null)}>
          <div className="br-modal" onClick={(e) => e.stopPropagation()}>
            <div className="br-modal-head" style={{ background: selectedBrochure.gradient }}>
              <div>
                <span className="br-badge">{selectedBrochure.category}</span>
                <h3>{selectedBrochure.title}</h3>
              </div>
              <button type="button" className="br-modal-close" aria-label="Close" onClick={() => setSelectedBrochure(null)}>
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="br-modal-body">
              <p style={{ margin: 0, fontSize: ".88rem", color: "var(--gray2)", lineHeight: 1.5 }}>{selectedBrochure.summary}</p>
              <ul className="br-list">
                {selectedBrochure.highlights.map((h) => (
                  <li key={h}>
                    <span style={{ color: selectedBrochure.accent, display: "inline-flex" }}><Icon name="circle-check" size={16} /></span>
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className="br-btn" style={{ width: "100%", background: selectedBrochure.gradient }} onClick={() => setSelectedBrochure(null)}>
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </StudentLayout>
  );
}
