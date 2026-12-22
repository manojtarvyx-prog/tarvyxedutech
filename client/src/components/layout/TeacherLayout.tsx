import React from "react";
import Sidebar from "@/studio/components/layout/Sidebar";
import sidebarStyles from "./teacherSidebar.css?url";
import { Icon } from "@/components/Icon";
import { AccountMenu } from "@/components/AccountMenu";
import { useTheme } from "@/context/ThemeContext";
import { usePageTitle, useStylesheets } from "@/hooks/usePortalHead";

interface TeacherLayoutProps {
  title: string;
  active: string;
  teacher?: Record<string, any>;
  assetV?: string;
  children: React.ReactNode;
  headerRight?: React.ReactNode;
}

export function TeacherLayout({
  title,
  active,
  teacher = {},
  assetV = "3.21.0",
  children,
  headerRight,
}: TeacherLayoutProps) {
  const { toggleTheme, mobileNavOpen, setMobileNavOpen, toggleSidebarMini, sidebarMini } = useTheme();
  usePageTitle(`${title ? `${title} · ` : ""}Teacher Portal · TarvyX`);
  useStylesheets([
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/app.css?v=${assetV}`,
    `/static/css/teacher-icons.css?v=${assetV}`,
    `/static/css/tt-status.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
    sidebarStyles,
  ]);

  return (
    <div className={`shell teacher-shell${sidebarMini ? " is-collapsed" : ""}`}>
      {mobileNavOpen && <div className="sb-scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />}
      <Sidebar collapsed={sidebarMini} onToggle={toggleSidebarMini} mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)} active={active} />

      <main className="main">
        <header className="topbar">
          <div className="tb-left">
            <button className="icon-btn mob-btn" id="mob-btn" type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open menu">
              <Icon name="menu" size={20} />
            </button>
            <div className="topbar-title">{title}</div>
          </div>
          <div className="tb-right">
            {headerRight}
            <button className="icon-btn" type="button" id="themeToggle" onClick={toggleTheme} aria-label="Switch light or dark mode" title="Light / dark mode">
              <Icon name="moon" size={18} className="theme-ic-moon" />
              <Icon name="sun" size={18} className="theme-ic-sun" />
            </button>
            <AccountMenu
              id="acct-top"
              name={teacher.full_name || "Teacher"}
              role={teacher.subject ? `${teacher.subject} Teacher` : "Teacher"}
              email={teacher.email}
              items={[
                { href: "/teacher/profile", label: "My profile", icon: "user-round" },
                { href: "/teacher/studio/settings", label: "Settings", icon: "settings" },
                { href: "/teacher/helpdesk", label: "Help Desk", icon: "helpdesk" },
              ]}
              logoutHref="/teacher/logout"
              place="top"
            />
          </div>
        </header>
        <div className="page fade-in">{children}</div>
      </main>
    </div>
  );
}
