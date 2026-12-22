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
      { to: "/teacher/studio", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/teacher/studio/classes", label: "Classes", icon: BookOpen },
      { to: "/teacher/studio/students", label: "Students", icon: Users },
    ],
  },
  {
    title: "Teaching",
    items: [
      { to: "/teacher/studio/assignments", label: "Homework & projects", icon: FileText },
      { to: "/teacher/studio/exams", label: "Exams", icon: ClipboardList },
      { to: "/teacher/studio/attendance", label: "Attendance", icon: ClipboardCheck },
      { to: "/teacher/studio/schedule", label: "Timetable", icon: CalendarDays },
      { to: "/teacher/studio/boards", label: "TarvyxBoard", icon: Presentation },
    ],
  },
  {
    title: "Insights",
    items: [
      { href: "/teacher/ptm?tab=analytics", page: "analytics", label: "Analytics", icon: BarChart3 },
      { href: "/teacher/ptm?tab=scorecard", page: "scorecard", label: "Scorecard", icon: Trophy },
    ],
  },
  {
    title: "Support",
    items: [
      { href: "/teacher/ptm?tab=resources", page: "resources", label: "Resources", icon: Library },
      { href: "/teacher/helpdesk", page: "helpdesk", label: "Help Desk", icon: LifeBuoy },
    ],
  },
];

/** Bottom tab bar on phones: the five things a teacher opens most. */
export const MOBILE_TABS = [
  { to: "/teacher/studio", label: "Home", icon: LayoutDashboard, end: true },
  { to: "/teacher/studio/attendance", label: "Attendance", icon: ClipboardCheck },
  { to: "/teacher/studio/assignments", label: "Work", icon: FileText },
  { to: "/teacher/studio/students", label: "Students", icon: Users },
  { to: "/teacher/studio/boards", label: "Boards", icon: Presentation },
];
