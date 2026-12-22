import { lazy } from "react";
import type React from "react";
import type { SpaPayload } from "@/types/spa";
import {
  activateStyleGroup,
  areStylesheetsLoaded,
  loadStylesheets,
  waitForInitialStylesheets,
  type StyleGroup,
} from "@/hooks/usePortalHead";
import teacherSidebarUrl from "@/components/layout/teacherSidebar.css?url";
import studioTokensUrl from "@/studio/styles/tokens.css?url";
import studioAppUrl from "@/studio/styles/app.css?url";

// Auth (statically bundled for instant login paint)
import {
  StudentLoginPage,
  TeacherLoginPage,
  ParentLoginPage,
  AdminLoginPage,
  VerifyOtpPage,
  ForgotPasswordPage,
  SetPasswordPage,
} from "./auth/AuthPages";

export const DEFAULT_ASSET_V = "3.21.0";

export type SpaPageComponent = React.ComponentType<{ payload: SpaPayload }>;

type PageLoader = () => Promise<{ default: SpaPageComponent }>;

const loadedTemplates = new Set<string>([
  "login.html",
  "teacher_login.html",
  "parent_login.html",
  "admin_login.html",
  "verify_otp.html",
  "forgot_password.html",
  "set_password.html",
]);
const templatePromises = new Map<string, Promise<void>>();

const PAGE_LOADERS: Record<string, PageLoader> = {
  // Student
  "dashboard.html": () => import("./student/StudentDashboard").then((m) => ({ default: m.DashboardPage })),
  "homework.html": () => import("./student/HomeworkPages").then((m) => ({ default: m.HomeworkPage })),
  "homework_detail.html": () => import("./student/HomeworkPages").then((m) => ({ default: m.HomeworkDetailPage })),
  "projects.html": () => import("./student/ProjectsPage").then((m) => ({ default: m.ProjectsPage })),
  "resources.html": () => import("./student/ResourcesPage").then((m) => ({ default: m.ResourcesPage })),
  "exam_list.html": () => import("./student/ExamListPage").then((m) => ({ default: m.ExamListPage })),
  "exam_take.html": () => import("./student/ExamTakePage").then((m) => ({ default: m.ExamTakePage })),
  "timetable.html": () => import("./student/TimetablePage").then((m) => ({ default: m.TimetablePage })),
  "student_attendance.html": () =>
    import("./student/StudentAttendancePage").then((m) => ({ default: m.StudentAttendancePage })),
  "progress.html": () => import("./student/ProgressPage").then((m) => ({ default: m.ProgressPage })),
  "leaderboard.html": () => import("./student/LeaderboardPage").then((m) => ({ default: m.LeaderboardPage })),
  "notifications.html": () => import("./student/NotificationsPage").then((m) => ({ default: m.NotificationsPage })),
  "community.html": () => import("./student/CommunityPage").then((m) => ({ default: m.CommunityPage })),
  "profile.html": () => import("./student/ProfilePage").then((m) => ({ default: m.ProfilePage })),
  "helpdesk.html": () => import("./student/HelpdeskPages").then((m) => ({ default: m.HelpdeskPage })),
  "helpdesk_detail.html": () => import("./student/HelpdeskPages").then((m) => ({ default: m.HelpdeskDetailPage })),
  "aitutor.html": () => import("./student/AiTutorPage").then((m) => ({ default: m.AiTutorPage })),
  "aitutor_soon.html": () => import("./student/AiTutorSoonPage").then((m) => ({ default: m.AiTutorSoonPage })),

  // Teacher
  "teacher_profile.html": () => import("./teacher/TeacherProfilePage").then((m) => ({ default: m.TeacherProfilePage })),
  "teacher_attendance.html": () =>
    import("./teacher/TeacherAttendancePage").then((m) => ({ default: m.TeacherAttendancePage })),
  "teacher_helpdesk.html": () =>
    import("./teacher/TeacherHelpdeskPages").then((m) => ({ default: m.TeacherHelpdeskPage })),
  "teacher_helpdesk_detail.html": () =>
    import("./teacher/TeacherHelpdeskPages").then((m) => ({ default: m.TeacherHelpdeskDetailPage })),
  "teacher_ptm.html": () => import("./teacher/TeacherPtmPage").then((m) => ({ default: m.TeacherPtmPage })),

  // Parent
  "parent_dashboard.html": () =>
    import("./parent/ParentDashboardPage").then((m) => ({ default: m.ParentDashboardPage })),
  "parent_attendance.html": () =>
    import("./parent/ParentDashboardPage").then((m) => ({ default: m.ParentAttendancePage })),
  "parent_bills.html": () => import("./parent/ParentBillsPage").then((m) => ({ default: m.ParentBillsPage })),
  "parent_helpdesk.html": () =>
    import("./parent/ParentHelpdeskPages").then((m) => ({ default: m.ParentHelpdeskPage })),
  "parent_helpdesk_detail.html": () =>
    import("./parent/ParentHelpdeskPages").then((m) => ({ default: m.ParentHelpdeskDetailPage })),

  // Admin
  "admin_dashboard.html": () => import("./admin/AdminDashboardPage").then((m) => ({ default: m.AdminDashboardPage })),
  "admin_analytics.html": () => import("./admin/AdminAnalyticsPage").then((m) => ({ default: m.AdminAnalyticsPage })),
  "admin_students.html": () => import("./admin/AdminStudentsPages").then((m) => ({ default: m.AdminStudentsPage })),
  "admin_student_detail.html": () =>
    import("./admin/AdminStudentsPages").then((m) => ({ default: m.AdminStudentDetailPage })),
  "admin_teachers.html": () => import("./admin/AdminTeachersPage").then((m) => ({ default: m.AdminTeachersPage })),
  "admin_parents.html": () => import("./admin/AdminParentsPages").then((m) => ({ default: m.AdminParentsPage })),
  "admin_parent_detail.html": () =>
    import("./admin/AdminParentsPages").then((m) => ({ default: m.AdminParentDetailPage })),
  "admin_admins.html": () => import("./admin/AdminAdminsPage").then((m) => ({ default: m.AdminAdminsPage })),
  "admin_classes.html": () => import("./admin/AdminClassesPage").then((m) => ({ default: m.AdminClassesPage })),
  "admin_periods.html": () => import("./admin/AdminPeriodsPage").then((m) => ({ default: m.AdminPeriodsPage })),
  "admin_timetable.html": () => import("./admin/AdminTimetablePage").then((m) => ({ default: m.AdminTimetablePage })),
  "admin_teacher_timetable.html": () =>
    import("./admin/AdminTeacherTimetablePage").then((m) => ({ default: m.AdminTeacherTimetablePage })),
  "admin_teacher_attendance.html": () =>
    import("./admin/AdminTeacherAttendancePage").then((m) => ({ default: m.AdminTeacherAttendancePage })),
  "admin_attendance_report.html": () =>
    import("./admin/AdminAttendanceReportPage").then((m) => ({ default: m.AdminAttendanceReportPage })),
  "admin_bills.html": () => import("./admin/AdminBillsPage").then((m) => ({ default: m.AdminBillsPage })),
  "admin_notifications.html": () =>
    import("./admin/AdminNotificationsPage").then((m) => ({ default: m.AdminNotificationsPage })),
  "admin_tickets.html": () => import("./admin/AdminTicketsPages").then((m) => ({ default: m.AdminTicketsPage })),
  "admin_ticket_detail.html": () =>
    import("./admin/AdminTicketsPages").then((m) => ({ default: m.AdminTicketDetailPage })),
  "admin_activity.html": () => import("./admin/AdminActivityPage").then((m) => ({ default: m.AdminActivityPage })),
  "admin_system.html": () => import("./admin/AdminSystemPage").then((m) => ({ default: m.AdminSystemPage })),
  "admin_profile.html": () => import("./admin/AdminProfilePage").then((m) => ({ default: m.AdminProfilePage })),
  "admin_change_password.html": () =>
    import("./admin/AdminChangePasswordPage").then((m) => ({ default: m.AdminChangePasswordPage })),
  "admin_denied.html": () => import("./admin/AdminDeniedPage").then((m) => ({ default: m.AdminDeniedPage })),
};

const studioLoader = () => import("@/studio/App");
export const StudioAppLazy = lazy(studioLoader);

export const PAGE_REGISTRY: Record<string, SpaPageComponent> = {
  // Auth
  "login.html": StudentLoginPage,
  "teacher_login.html": TeacherLoginPage,
  "parent_login.html": ParentLoginPage,
  "admin_login.html": AdminLoginPage,
  "verify_otp.html": VerifyOtpPage,
  "forgot_password.html": ForgotPasswordPage,
  "set_password.html": SetPasswordPage,
  ...Object.fromEntries(
    Object.entries(PAGE_LOADERS).map(([tpl, loader]) => [tpl, lazy(loader) as unknown as SpaPageComponent])
  ),
};

const AUTH_TEMPLATES = new Set([
  "login.html",
  "teacher_login.html",
  "parent_login.html",
  "admin_login.html",
  "verify_otp.html",
  "forgot_password.html",
  "set_password.html",
]);

export function getTemplateStyleGroup(template: string): StyleGroup {
  return template === "__studio__" ? "studio" : "portal";
}

export function getTemplateStylesheets(template: string, assetV = DEFAULT_ASSET_V): string[] {
  if (template === "__studio__") {
    return [studioTokensUrl, studioAppUrl];
  }
  if (AUTH_TEMPLATES.has(template)) {
    return [`/static/css/tokens.css?v=${assetV}`, `/static/css/theme.css?v=${assetV}`];
  }
  if (template.startsWith("teacher_")) {
    return [
      `/static/css/tokens.css?v=${assetV}`,
      `/static/css/app.css?v=${assetV}`,
      `/static/css/teacher-icons.css?v=${assetV}`,
      `/static/css/tt-status.css?v=${assetV}`,
      `/static/css/theme.css?v=${assetV}`,
      teacherSidebarUrl,
    ];
  }
  if (template.startsWith("parent_") || template.startsWith("admin_")) {
    return [
      `/static/css/tokens.css?v=${assetV}`,
      `/static/css/app.css?v=${assetV}`,
      `/static/css/tt-status.css?v=${assetV}`,
      `/static/css/theme.css?v=${assetV}`,
    ];
  }
  return [
    `/static/css/tokens.css?v=${assetV}`,
    `/static/css/app.css?v=${assetV}`,
    `/static/css/tt-status.css?v=${assetV}`,
    `/static/css/mascot.css?v=${assetV}`,
    `/static/css/theme.css?v=${assetV}`,
  ];
}

export function preloadTemplate(template: string): Promise<void> {
  if (loadedTemplates.has(template)) return Promise.resolve();
  const pending = templatePromises.get(template);
  if (pending) return pending;

  let p: Promise<void>;
  if (template === "__studio__") {
    p = studioLoader()
      .then(() => {
        loadedTemplates.add(template);
      })
      .catch(() => {
        templatePromises.delete(template);
      });
  } else {
    const loader = PAGE_LOADERS[template];
    if (!loader) return Promise.resolve();
    p = loader()
      .then(() => {
        loadedTemplates.add(template);
      })
      .catch(() => {
        templatePromises.delete(template);
      });
  }
  templatePromises.set(template, p);
  return p;
}

const EXACT_PATH_TEMPLATES: Record<string, string> = {
  "/": "dashboard.html",
  "/dashboard": "dashboard.html",
  "/login": "login.html",
  "/teacher/login": "teacher_login.html",
  "/parent/login": "parent_login.html",
  "/admin/login": "admin_login.html",
  "/verify-otp": "verify_otp.html",
  "/forgot-password": "forgot_password.html",
  "/account/set-password": "set_password.html",
  "/homework": "homework.html",
  "/projects": "projects.html",
  "/resources": "resources.html",
  "/exams": "exam_list.html",
  "/timetable": "timetable.html",
  "/attendance": "student_attendance.html",
  "/progress": "progress.html",
  "/leaderboard": "leaderboard.html",
  "/notifications": "notifications.html",
  "/community": "community.html",
  "/profile": "profile.html",
  "/helpdesk": "helpdesk.html",
  "/aitutor": "aitutor.html",
  "/teacher/profile": "teacher_profile.html",
  "/teacher/attendance": "teacher_attendance.html",
  "/teacher/helpdesk": "teacher_helpdesk.html",
  "/teacher/ptm": "teacher_ptm.html",
  "/parent/dashboard": "parent_dashboard.html",
  "/parent/attendance": "parent_attendance.html",
  "/parent/bills": "parent_bills.html",
  "/parent/helpdesk": "parent_helpdesk.html",
  "/admin": "admin_dashboard.html",
  "/admin/analytics": "admin_analytics.html",
  "/admin/students": "admin_students.html",
  "/admin/teachers": "admin_teachers.html",
  "/admin/parents": "admin_parents.html",
  "/admin/admins": "admin_admins.html",
  "/admin/classes": "admin_classes.html",
  "/admin/periods": "admin_periods.html",
  "/admin/timetable": "admin_timetable.html",
  "/admin/teacher-timetable": "admin_teacher_timetable.html",
  "/admin/teacher-attendance": "admin_teacher_attendance.html",
  "/admin/attendance-report": "admin_attendance_report.html",
  "/admin/bills": "admin_bills.html",
  "/admin/notifications": "admin_notifications.html",
  "/admin/tickets": "admin_tickets.html",
  "/admin/activity": "admin_activity.html",
  "/admin/system": "admin_system.html",
  "/admin/profile": "admin_profile.html",
  "/admin/change-password": "admin_change_password.html",
};

export function guessTemplateForPath(rawHref: string): string | null {
  const path = (rawHref.split("?")[0].split("#")[0] || "/").replace(/\/+$/, "") || "/";
  if (path === "/teacher/studio" || path.startsWith("/teacher/studio/")) return "__studio__";
  if (EXACT_PATH_TEMPLATES[path]) return EXACT_PATH_TEMPLATES[path];
  if (path.startsWith("/homework/")) return "homework_detail.html";
  if (path.startsWith("/exam/")) return "exam_take.html";
  if (path.startsWith("/helpdesk/")) return "helpdesk_detail.html";
  if (path.startsWith("/teacher/helpdesk/")) return "teacher_helpdesk_detail.html";
  if (path.startsWith("/parent/helpdesk/")) return "parent_helpdesk_detail.html";
  if (path.startsWith("/admin/students/")) return "admin_student_detail.html";
  if (path.startsWith("/admin/parents/")) return "admin_parent_detail.html";
  if (path.startsWith("/admin/tickets/")) return "admin_ticket_detail.html";
  return null;
}

export function guessStylesheetsForPath(
  rawHref: string,
  assetV = DEFAULT_ASSET_V
): { group: StyleGroup; hrefs: string[] } {
  const tpl = guessTemplateForPath(rawHref);
  if (tpl) {
    return { group: getTemplateStyleGroup(tpl), hrefs: getTemplateStylesheets(tpl, assetV) };
  }
  const path = (rawHref.split("?")[0].split("#")[0] || "/").toLowerCase();
  if (path.startsWith("/teacher/studio")) return { group: "studio", hrefs: getTemplateStylesheets("__studio__", assetV) };
  if (path.startsWith("/teacher/")) return { group: "portal", hrefs: getTemplateStylesheets("teacher_profile.html", assetV) };
  if (path.startsWith("/parent/")) return { group: "portal", hrefs: getTemplateStylesheets("parent_dashboard.html", assetV) };
  if (path.startsWith("/admin")) return { group: "portal", hrefs: getTemplateStylesheets("admin_dashboard.html", assetV) };
  return { group: "portal", hrefs: getTemplateStylesheets("dashboard.html", assetV) };
}

/** Check synchronously if a template or path already has its JS chunk and CSS loaded. */
export function arePageAssetsReady(templateOrPath: string, assetV = DEFAULT_ASSET_V, isPath = false): boolean {
  const tpl = isPath ? guessTemplateForPath(templateOrPath) : templateOrPath;
  if (!tpl) return false;
  if (PAGE_LOADERS[tpl] || tpl === "__studio__") {
    if (!loadedTemplates.has(tpl)) return false;
  }
  return areStylesheetsLoaded(getTemplateStylesheets(tpl, assetV));
}

/** Warm CSS + lazy JS chunk in parallel (safe on boot & link hover; zero backend load). */
export function preloadAssetsForPath(rawHref: string, assetV = DEFAULT_ASSET_V): void {
  const { group, hrefs } = guessStylesheetsForPath(rawHref, assetV);
  void loadStylesheets(hrefs, group);
  const tpl = guessTemplateForPath(rawHref);
  if (tpl) void preloadTemplate(tpl);
}

/**
 * Guarantees ALL CSS (shell + route) AND the lazy page component JS chunk are loaded
 * before revealing the page. Swaps opposite style group only after new CSS is ready.
 */
export async function preparePageAssets(template: string, assetV = DEFAULT_ASSET_V): Promise<void> {
  const group = getTemplateStyleGroup(template);
  const hrefs = getTemplateStylesheets(template, assetV);
  await Promise.all([waitForInitialStylesheets(), loadStylesheets(hrefs, group), preloadTemplate(template)]);
  activateStyleGroup(group);
}
