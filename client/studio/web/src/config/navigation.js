import {
  LayoutDashboard, BookOpen, Users, FileText, ClipboardList, ClipboardCheck, CalendarDays, Presentation, BarChart3, Trophy, Library, LifeBuoy,
} from "lucide-react";

/**
 * The Teacher Portal menu. It is the same menu as the server-rendered teacher pages
 * (templates/_teacher_sidebar.html): keep the two in step.
 * `to`   = a screen inside this app (add a matching <Route> in App.jsx)
 * `href` = a page served by the TarvyX app itself (opens in the same tab)
 */
export const NAV_SECTIONS = [
  {
    title: "Main",
    items: [
      { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/classes", label: "Classes", icon: BookOpen },
      { to: "/students", label: "Students", icon: Users },
    ],
  },
  {
    title: "Teaching",
    items: [
      { to: "/assignments", label: "Homework & projects", icon: FileText },
      { to: "/exams", label: "Exams", icon: ClipboardList },
      { to: "/attendance", label: "Attendance", icon: ClipboardCheck },
      { to: "/schedule", label: "Timetable", icon: CalendarDays },
      { to: "/boards", label: "TarvyxBoard", icon: Presentation },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/teacher/ptm?tab=analytics", label: "Analytics", icon: BarChart3 },
      { href: "/teacher/ptm?tab=scorecard", label: "Scorecard", icon: Trophy },
    ],
  },
  {
    title: "Support",
    items: [
      { href: "/teacher/ptm?tab=resources", label: "Resources", icon: Library },
      { href: "/teacher/helpdesk", label: "Help Desk", icon: LifeBuoy },
    ],
  },
];

/** Bottom tab bar on phones: the five things a teacher opens most. */
export const MOBILE_TABS = [
  { to: "/", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/attendance", label: "Attendance", icon: ClipboardCheck },
  { to: "/assignments", label: "Work", icon: FileText },
  { to: "/students", label: "Students", icon: Users },
  { to: "/boards", label: "Boards", icon: Presentation },
];
