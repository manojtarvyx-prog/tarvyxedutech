import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "@/services/spaClient";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { AccountMenu } from "@/components/AccountMenu";
import { useTheme } from "@/context/ThemeContext";
import { useBodyClass, usePageTitle, useStylesheets } from "@/hooks/usePortalHead";

interface ParentLayoutProps {
  title: string;
  page: string;
  context: Record<string, any>;
  assetV?: string;
  children: React.ReactNode;
}

type Notice = { title: string; body?: string; posted_on?: string };

function ParentNotifications() {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setFailed(false);
    fetch(apiUrl("/parent/api/notices"), { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!Array.isArray(data.notices)) throw new Error();
        if (!controller.signal.aborted) setNotices(data.notices);
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  return (
    <div ref={container} onKeyDown={(event) => {
      if (event.key === "Escape") { setOpen(false); button.current?.focus(); }
    }}>
      <button ref={button} type="button" className="icon-btn" title="Notifications"
        aria-label="Notifications" aria-expanded={open} aria-controls="parent-notices"
        onClick={() => { if (!open) setRefresh((n) => n + 1); setOpen(!open); }}>
        <Icon name="bell" />
        {!!notices?.length && <span className="notif-dot" />}
      </button>
      <div id="parent-notices" className={`notif-panel${open ? " open" : ""}`} role="region" aria-label="Notifications">
        <div className="notif-panel-head"><Icon name="bell" size={16} /> Notifications</div>
        <div className="notif-list" aria-live="polite">
          {failed ? <div className="notif-item">Couldn’t load notifications. Reopen to retry.</div>
            : !notices ? <div className="notif-item">Loading…</div>
            : !notices.length ? <div className="notif-item">No notifications yet.</div>
            : notices.map((notice, index) => (
              <div className="notif-item" key={index}>
                <strong>{notice.title}</strong>
                {notice.body && <div>{notice.body}</div>}
                <small>{notice.posted_on}</small>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

export function ParentLayout({
  title,
  page,
  context,
  assetV = "3.21.0",
  children,
}: ParentLayoutProps) {
  const { toggleTheme, mobileNavOpen, setMobileNavOpen, toggleSidebarMini, sidebarMini } = useTheme();
  const parent = context.parent || {};
  const childrenList: any[] = context.children || [];
  const sel = context.sel || null;

  usePageTitle(`${title ? `${title} · ` : ""}Parent Portal · TarvyX`);
  useBodyClass("parent-portal");
  useStylesheets([
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/app.css?v=${assetV}`,
    `/static/css/tt-status.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
  ]);

  return (
    <div className="shell parent-shell">
      {mobileNavOpen && <div className="sb-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar${mobileNavOpen ? " open" : ""}`} id="sidebar" aria-label="Parent navigation">
        <div className="sb-logo-row has-brand">
          <a className="sb-brand-wrap" href="/parent/dashboard" aria-label="Parent Portal home">
            <Brand size="sm" />
            <span className="sb-portal">Parent Portal</span>
          </a>
          <button className="sb-close" type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
            <Icon name="x" size={18} />
          </button>
        </div>
        <nav className="sb-nav">
          <div className="nav-label">My children</div>
          {childrenList.length > 0 ? (
            childrenList.map((c) => (
              <a
                key={c.id}
                href={`/parent/${page === "attendance" ? "attendance" : "dashboard"}?student_id=${c.id}`}
                className={`nav-child${sel && sel.id === c.id ? " on" : ""}`}
              >
                <span className="sb-avatar" style={{ width: 32, height: 32 }}>
                  {(c.full_name || "?").slice(0, 1).toUpperCase()}
                </span>
                <span style={{ minWidth: 0 }}>
                  <span className="nc-name" style={{ display: "block" }}>{c.full_name || `Unnamed #${c.id}`}</span>
                  <span className="nc-sub">{c.grade || "No grade set"}</span>
                </span>
              </a>
            ))
          ) : (
            <p className="nav-empty">No children linked yet. Please contact the school admin.</p>
          )}

          <div className="nav-label">Menu</div>
          <a href={`/parent/dashboard${sel ? `?student_id=${sel.id}` : ""}`} className={`nav-a${page === "dashboard" ? " on" : ""}`}>
            <Icon name="progress-report" /><span className="nav-tip">Progress Report</span>
          </a>
          <a href={`/parent/attendance${sel ? `?student_id=${sel.id}` : ""}`} className={`nav-a${page === "attendance" ? " on" : ""}`}>
            <Icon name="recent-attendance" size={18} /><span className="nav-tip">Attendance</span>
          </a>
          <a href="/parent/bills" className={`nav-a${page === "bills" ? " on" : ""}`}>
            <Icon name="parent-bills" /><span className="nav-tip">Fees &amp; Bills</span>
          </a>
          <a href="/parent/helpdesk" className={`nav-a${page === "helpdesk" ? " on" : ""}`}>
            <Icon name="help-desk" /><span className="nav-tip">Help Desk</span>
          </a>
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
            <button className="icon-btn mob-btn" id="mob-btn" type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open menu">
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-title">{title}</div>
          </div>
          <div className="tb-right">
            <ParentNotifications key={parent.id} />
            <button className="icon-btn" type="button" id="themeToggle" onClick={toggleTheme} aria-label="Switch light or dark mode" title="Light / dark mode">
              <Icon name="moon" size={18} className="theme-ic-moon" />
              <Icon name="sun" size={18} className="theme-ic-sun" />
            </button>
            <AccountMenu
              id="acct-top"
              name={parent.full_name || "Parent"}
              role="Parent / Guardian"
              email={parent.email}
              items={[
                { href: "/parent/dashboard", label: "Progress report", icon: "trending-up" },
                { href: "/parent/bills", label: "Fees & bills", icon: "parent-bills" },
                { href: "/parent/helpdesk", label: "Help Desk", icon: "help-desk" },
              ]}
              logoutHref="/parent/logout"
              place="top"
            />
          </div>
        </header>
        <div className="page fade-in">{children}</div>
      </main>
    </div>
  );
}
