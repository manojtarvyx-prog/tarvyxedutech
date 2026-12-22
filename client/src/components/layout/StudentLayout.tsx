import React, { useEffect, useRef, useState } from "react";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { AccountMenu } from "@/components/AccountMenu";
import { useTheme } from "@/context/ThemeContext";
import { useSpa } from "@/context/SpaContext";
import { API_BASE, apiUrl } from "@/services/spaClient";
import { usePageTitle, useStylesheets } from "@/hooks/usePortalHead";
import { avatarSrc } from "@/types/spa";

interface StudentLayoutProps {
  title: string;
  page: string;
  context: Record<string, any>;
  assetV?: string;
  aiTutorOn?: boolean;
  avatarIds?: string[];
  children: React.ReactNode;
}

function mdSimple(t: string): string {
  const esc = (s: string) =>
    s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c);
  return esc(t)
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/`([^`]+)`/g, '<code style="background:var(--purple-lt);padding:1px 5px;border-radius:4px;font-size:.8rem;">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\n/g, "<br>");
}

export function StudentLayout({
  title,
  page,
  context,
  assetV = "3.21.0",
  aiTutorOn = false,
  avatarIds,
  children,
}: StudentLayoutProps) {
  const { toggleTheme, mobileNavOpen, setMobileNavOpen, toggleSidebarMini, sidebarMini } = useTheme();
  const { toast } = useSpa();
  const student = context.student || {};
  const xpPct = context.xp_pct ?? 0;

  const [notifOpen, setNotifOpen] = useState(false);
  const [notices, setNotices] = useState<any[]>([]);
  const [noticesLoaded, setNoticesLoaded] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupInp, setPopupInp] = useState("");
  const [popupMsgs, setPopupMsgs] = useState<Array<{ role: "ai" | "user"; html?: string; text?: string; typing?: boolean }>>([
    { role: "ai", text: "Hi! Ask me anything about Python, ML, Data Science or LLMs." },
  ]);
  const popupMsgsRef = useRef<HTMLDivElement>(null);

  usePageTitle(`${title ? `${title} · ` : ""}Student Portal · TarvyX`);
  useStylesheets([
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/app.css?v=${assetV}`,
    `/static/css/tt-status.css?v=${assetV}`,
    `/static/css/mascot.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
  ]);

  useEffect(() => {
    if (!notifOpen || noticesLoaded) return;
    const controller = new AbortController();
    fetch(apiUrl("/api/notices"), { credentials: API_BASE ? "include" : "same-origin", signal: controller.signal })
      .then((r) => (r.ok ? r.json() : { notices: [] }))
      .then((d) => {
        if (!controller.signal.aborted) {
          setNotices(Array.isArray(d.notices) ? d.notices : []);
          setNoticesLoaded(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setNoticesLoaded(true);
      });
    return () => {
      controller.abort();
    };
  }, [notifOpen, noticesLoaded]);

  useEffect(() => {
    if (popupMsgsRef.current) {
      popupMsgsRef.current.scrollTop = popupMsgsRef.current.scrollHeight;
    }
  }, [popupMsgs, popupOpen]);

  const sendPopup = async () => {
    const msg = popupInp.trim();
    if (!msg) return;
    setPopupInp("");
    setPopupMsgs((prev) => [...prev, { role: "user", text: msg }, { role: "ai", typing: true }]);
    try {
      const fd = new FormData();
      fd.append("message", msg);
      fd.append("subject", "General");
      fd.append("history_json", "[]");
      const res = await fetch("/aitutor/chat", { method: "POST", body: fd, credentials: "same-origin" });
      const data = await res.json();
      setPopupMsgs((prev) => [
        ...prev.filter((m) => !m.typing),
        { role: "ai", html: mdSimple(data.reply || data.error || "Something went wrong.") },
      ]);
      if (data.xp_earned) toast("+5 XP earned");
    } catch {
      setPopupMsgs((prev) => [
        ...prev.filter((m) => !m.typing),
        { role: "ai", text: "The AI tutor is offline right now. Please try again later." },
      ]);
    }
  };

  const navItems: Array<{ section?: string; href?: string; icon?: string; label?: string; key?: string; soon?: boolean }> = [
    { section: "Learn" },
    { href: "/dashboard", icon: "dashboard", label: "Dashboard", key: "home" },
    { href: "/homework", icon: "homework", label: "Homework", key: "homework" },
    { href: "/projects", icon: "projects", label: "Projects", key: "projects" },
    { href: "/resources", icon: "resources", label: "Resources", key: "resources" },
    { href: "/exams", icon: "exams", label: "Exams", key: "exams" },
    { section: "Schedule" },
    { href: "/timetable", icon: "timetable", label: "Timetable", key: "timetable" },
    { href: "/attendance", icon: "attendance", label: "Attendance", key: "attendance" },
    { section: "Grow" },
    { href: "/progress", icon: "progress", label: "Progress", key: "progress" },
    { href: "/community", icon: "community", label: "Community", key: "community" },
    { href: "/aitutor", icon: "ai-tutor", label: "AI Tutor", key: "aitutor", soon: !aiTutorOn },
    { section: "Support" },
    { href: "/helpdesk", icon: "helpdesk", label: "Help Desk", key: "helpdesk" },
  ];

  const colors = ["var(--purple)", "var(--coral)", "var(--green)", "var(--blue)"];
  const hasPhoto = Boolean(avatarSrc(student.avatar_emoji, avatarIds));

  return (
    <div className="shell">
      {mobileNavOpen && <div className="sb-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar${mobileNavOpen ? " open" : ""}`} id="sidebar" aria-label="Main navigation">
        <div className="sb-logo-row has-brand">
          <a className="sb-brand-wrap" href="/dashboard" aria-label="Student Portal home">
            <Brand size="sm" />
            <span className="sb-portal">Student Portal</span>
          </a>
          <button
            className="sb-close"
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close menu"
          >
            <Icon name="x" size={18} />
          </button>
        </div>
        <nav className="sb-nav">
          {navItems.map((it, idx) =>
            it.section ? (
              <div key={it.section + idx} className="nav-label">{it.section}</div>
            ) : (
              <a key={it.key} href={it.href} className={`nav-a${page === it.key ? " on" : ""}`}>
                <Icon name={it.icon!} />
                <span className="nav-tip">{it.label}</span>
                {it.soon && <span className="nav-soon">Soon</span>}
              </a>
            )
          )}
        </nav>
        <button
          type="button"
          className="sb-collapse-btn"
          onClick={toggleSidebarMini}
          title={sidebarMini ? "Expand menu" : "Collapse menu"}
          aria-label={sidebarMini ? "Expand menu" : "Collapse menu"}
        >
          <Icon name={sidebarMini ? "chevron-right" : "chevron-left"} size={16} />
        </button>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="tb-left">
            <button
              className="icon-btn mob-btn"
              id="mob-btn"
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
            >
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-title">{title}</div>
          </div>
          <div className="tb-right">
            <div className="streak-chip" title={`${xpPct}% to the next level`}>
              <Icon name="fire" size={16} />
              <span className="sc-lvl">Level {student.level ?? 1}</span>
              <div className="sc-bar">
                <div className="sc-fill" style={{ width: `${xpPct}%` }} />
              </div>
              <span className="sc-xp">{student.total_points ?? 0} XP</span>
            </div>
            <button
              className="icon-btn"
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="Notifications"
              title="Notifications"
            >
              <Icon name="bell" />
              <span className="notif-dot" />
            </button>
            <button
              className="icon-btn"
              type="button"
              id="themeToggle"
              onClick={toggleTheme}
              aria-label="Switch light or dark mode"
              title="Light / dark mode"
            >
              <Icon name="moon" size={18} className="theme-ic-moon" />
              <Icon name="sun" size={18} className="theme-ic-sun" />
            </button>
            <AccountMenu
              id="acct-top"
              name={student.full_name || "Student"}
              role={`Student · Level ${student.level ?? 1} · ${student.total_points ?? 0} XP`}
              email={student.email}
              items={[
                { href: "/profile", label: "My profile", icon: "user-round" },
                { href: "/progress", label: "My progress", icon: "trending-up" },
                { href: "/helpdesk", label: "Help Desk", icon: "helpdesk" },
              ]}
              logoutHref="/logout"
              place="top"
              photo={hasPhoto ? <Avatar code={student.avatar_emoji} size={32} avatarIds={avatarIds} /> : undefined}
            />
          </div>

          <div className={`notif-panel${notifOpen ? " open" : ""}`} id="notifPanel" role="dialog" aria-label="Notifications">
            <div className="notif-panel-head">
              <Icon name="bell" size={16} /> Notifications{" "}
              {notices.length > 0 && (
                <span id="notifCount" style={{ fontSize: ".72rem", color: "var(--gray3)", fontWeight: 500 }}>
                  {notices.length} recent
                </span>
              )}
            </div>
            <div className="notif-list" id="notifList">
              {!noticesLoaded ? (
                <div className="notif-item">Loading…</div>
              ) : notices.length === 0 ? (
                <div className="notif-item">You&apos;re all caught up.</div>
              ) : (
                notices.map((n, i) => (
                  <div key={i} className="notif-item" style={{ ["--clr" as any]: colors[i % colors.length] }}>
                    <div style={{ fontWeight: 600, color: "var(--white)" }}>{n.title}</div>
                    {n.body && <div style={{ marginTop: 2, color: "var(--gray2)" }}>{n.body}</div>}
                    {n.posted_on && <div style={{ marginTop: 3, fontSize: ".7rem", color: "var(--gray3)" }}>{n.posted_on}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </header>

        <div className="page fade-in" data-page={page}>{children}</div>
      </main>

      {aiTutorOn && page !== "aitutor" && page !== "exams" && (
        <>
          <button
            className="ai-fab"
            id="aiFab"
            type="button"
            onClick={() => setPopupOpen((o) => !o)}
            aria-label="Ask the AI tutor"
          >
            <Icon name="bot" size={24} />
            <span className="ai-fab-badge">AI</span>
          </button>
          <div className={`ai-popup${popupOpen ? " open" : ""}`} id="aiPopup" role="dialog" aria-label="AI tutor">
            <div className="popup-head">
              <div className="popup-av"><Icon name="graduation" size={20} /></div>
              <div>
                <div className="popup-name">Prof. TarvyX</div>
                <div className="popup-st"><span className="st-dot" />Available 24/7</div>
              </div>
              <button className="popup-close" type="button" onClick={() => setPopupOpen(false)} aria-label="Close">
                <Icon name="x" size={16} />
              </button>
            </div>
            <div className="popup-msgs" id="popupMsgs" ref={popupMsgsRef}>
              {popupMsgs.map((m, i) => (
                <div key={i} className={`cmsg ${m.role === "user" ? "cmsg-user" : "cmsg-ai"}`}>
                  {m.typing ? (
                    <div className="typing-dots"><div className="dot" /><div className="dot" /><div className="dot" /></div>
                  ) : m.html ? (
                    <span dangerouslySetInnerHTML={{ __html: m.html }} />
                  ) : (
                    m.text
                  )}
                  {m.role === "ai" && !m.typing && (
                    <div className="cmsg-src">{i === 0 ? "Prof. TarvyX · AI Tutor" : "Prof. TarvyX"}</div>
                  )}
                </div>
              ))}
            </div>
            <div className="popup-inp-row">
              <textarea
                className="popup-inp"
                id="popupInp"
                placeholder="Ask a quick question…"
                rows={1}
                value={popupInp}
                onChange={(e) => setPopupInp(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendPopup();
                  }
                }}
              />
              <button className="popup-send" type="button" onClick={() => void sendPopup()} aria-label="Send">
                <Icon name="send" size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
