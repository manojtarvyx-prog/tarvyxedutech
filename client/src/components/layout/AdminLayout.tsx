import React, { useEffect, useRef } from "react";
import { Brand } from "@/components/Brand";
import { Icon } from "@/components/Icon";
import { AccountMenu } from "@/components/AccountMenu";
import { useTheme } from "@/context/ThemeContext";
import { useBodyClass, usePageTitle, useStylesheets } from "@/hooks/usePortalHead";

interface AdminLayoutProps {
  title: string;
  page: string;
  context: Record<string, any>;
  assetV?: string;
  children: React.ReactNode;
}

export function AdminLayout({
  title,
  page,
  context,
  assetV = "3.20.1",
  children,
}: AdminLayoutProps) {
  const { toggleTheme, mobileNavOpen, setMobileNavOpen, toggleSidebarMini, sidebarMini } = useTheme();
  const pageRef = useRef<HTMLDivElement>(null);
  const admin = context.admin || {};
  const perms = context.perms || {};
  const isMaster = Boolean(context.is_master_admin);
  const viewOnly = Boolean(context.view_only);
  const viewOnlyArea = context.view_only_area || "this area";

  usePageTitle(`${title ? `${title} · ` : ""}Admin Console · TarvyX`);
  useBodyClass("admin-portal");
  useStylesheets([
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/app.css?v=${assetV}`,
    `/static/css/tt-status.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
  ]);

  useEffect(() => {
    if (!viewOnly || !pageRef.current) return;
    const root = pageRef.current;
    root.querySelectorAll("form").forEach((f) => {
      if ((f.getAttribute("method") || "get").toLowerCase() !== "post" || f.hasAttribute("data-vo-keep")) return;
      f.classList.add("vo-off");
      f.querySelectorAll("input, select, textarea, button").forEach((el) => {
        const input = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | HTMLButtonElement;
        if (input.type === "hidden") return;
        input.disabled = true;
        input.title = "View only";
      });
    });
    root.querySelectorAll("[data-modal-open], [data-open-modal], [data-vo-hide]").forEach((el) => {
      el.setAttribute("hidden", "");
    });
  }, [viewOnly, page, children]);

  const can = (k: string) => perms[k] !== "none";
  const showPeople = can("students") || can("teachers") || can("parents");
  const showAcademics = can("classes") || can("timetable") || can("attendance");
  const showOps = isMaster || can("bills") || can("notifications") || can("tickets") || can("activity");

  return (
    <div className="shell">
      {mobileNavOpen && <div className="sb-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar admin-sidebar${mobileNavOpen ? " open" : ""}`} id="sidebar" aria-label="Admin navigation">
        <div className="sb-logo-row has-brand">
          <a className="sb-brand-wrap" href="/admin" aria-label="Admin Console home">
            <Brand size="sm" />
            <span className="sb-portal">Admin Console</span>
          </a>
          <button className="sb-close" type="button" onClick={() => setMobileNavOpen(false)} aria-label="Close menu">
            <Icon name="x" size={18} />
          </button>
        </div>

        <nav className="sb-nav">
          <div className="nav-label">Overview</div>
          <a href="/admin" className={`nav-a${page === "dashboard" ? " on" : ""}`}><Icon name="dashboard" /><span className="nav-tip">Dashboard</span></a>
          {can("analytics") && <a href="/admin/analytics" className={`nav-a${page === "analytics" ? " on" : ""}`}><Icon name="analytics" /><span className="nav-tip">Analytics</span></a>}
          {isMaster && <a href="/admin/admins" className={`nav-a${page === "admins" ? " on" : ""}`}><Icon name="admin-management" /><span className="nav-tip">Admin Management</span></a>}

          {showPeople && <div className="nav-label">People</div>}
          {can("students") && <a href="/admin/students" className={`nav-a${page === "students" ? " on" : ""}`}><Icon name="student" /><span className="nav-tip">Students</span></a>}
          {can("teachers") && <a href="/admin/teachers" className={`nav-a${page === "teachers" ? " on" : ""}`}><Icon name="teacher" /><span className="nav-tip">Teachers</span></a>}
          {can("parents") && <a href="/admin/parents" className={`nav-a${page === "parents" ? " on" : ""}`}><Icon name="parents" /><span className="nav-tip">Parents</span></a>}

          {showAcademics && <div className="nav-label">Academics</div>}
          {can("classes") && <a href="/admin/classes" className={`nav-a${page === "classes" ? " on" : ""}`}><Icon name="classes" /><span className="nav-tip">Classes</span></a>}
          {can("timetable") && <a href="/admin/timetable" className={`nav-a${page === "timetable" ? " on" : ""}`}><Icon name="timetable" /><span className="nav-tip">Timetable</span></a>}
          {can("timetable") && <a href="/admin/teacher-timetable" className={`nav-a${page === "teacher_timetable" ? " on" : ""}`}><Icon name="teacher-timetable" /><span className="nav-tip">Teacher Timetable</span></a>}
          {can("attendance") && <a href="/admin/teacher-attendance" className={`nav-a${page === "teacher_attendance" ? " on" : ""}`}><Icon name="teacher-attendance" /><span className="nav-tip">Teacher Attendance</span></a>}
          {can("attendance") && <a href="/admin/attendance-report" className={`nav-a${page === "attendance_report" ? " on" : ""}`}><Icon name="chart-column" /><span className="nav-tip">Attendance Reports</span></a>}

          {showOps && <div className="nav-label">Operations</div>}
          {can("bills") && <a href="/admin/bills" className={`nav-a${page === "bills" ? " on" : ""}`}><Icon name="parent-bills" /><span className="nav-tip">Parent Bills</span></a>}
          {can("notifications") && <a href="/admin/notifications" className={`nav-a${page === "notifications" ? " on" : ""}`}><Icon name="megaphone" /><span className="nav-tip">Notifications</span></a>}
          {can("tickets") && <a href="/admin/tickets" className={`nav-a${page === "tickets" ? " on" : ""}`}><Icon name="tickets" /><span className="nav-tip">Support Tickets</span></a>}
          {can("activity") && <a href="/admin/activity" className={`nav-a${page === "activity" ? " on" : ""}`}><Icon name="activity" /><span className="nav-tip">Activity Log</span></a>}
          {isMaster && <a href="/admin/system" className={`nav-a${page === "system" ? " on" : ""}`}><Icon name="system" /><span className="nav-tip">System &amp; Backups</span></a>}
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
            <button className="icon-btn" type="button" id="themeToggle" onClick={toggleTheme} aria-label="Switch light or dark mode" title="Light / dark mode">
              <Icon name="moon" size={18} className="theme-ic-moon" />
              <Icon name="sun" size={18} className="theme-ic-sun" />
            </button>
            <AccountMenu
              id="acct-top"
              name={admin.full_name || "Admin"}
              role={isMaster ? "Master Admin" : admin.designation || "Administrator"}
              email={admin.email}
              items={[
                { href: "/admin/profile", label: "My profile", icon: "user-round" },
                { href: "/admin/change-password", label: "Change password", icon: "key-round" },
              ]}
              logoutHref="/admin/logout"
              place="top"
            />
          </div>
        </header>

        <div className={`page fade-in${viewOnly ? " is-view-only" : ""}`} ref={pageRef}>
          {viewOnly && (
            <div className="vo-note" role="status">
              <Icon name="eye" size={16} />{" "}
              <span>
                <b>View only.</b> You can see {viewOnlyArea} but not change it. Ask a Master Admin if you need full access.
              </span>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
