import { lazy } from "react";
import type React from "react";
import type { SpaPayload } from "@/types/spa";

// Auth
import {
  StudentLoginPage,
  TeacherLoginPage,
  ParentLoginPage,
  AdminLoginPage,
  VerifyOtpPage,
  ForgotPasswordPage,
  SetPasswordPage,
} from "./auth/AuthPages";

// Student
const DashboardPage = lazy(() => import("./student/StudentDashboard").then(module => ({ default: module.DashboardPage })));
const HomeworkPage = lazy(() => import("./student/HomeworkPages").then(module => ({ default: module.HomeworkPage })));
const HomeworkDetailPage = lazy(() => import("./student/HomeworkPages").then(module => ({ default: module.HomeworkDetailPage })));
const ProjectsPage = lazy(() => import("./student/ProjectsPage").then(module => ({ default: module.ProjectsPage })));
const ResourcesPage = lazy(() => import("./student/ResourcesPage").then(module => ({ default: module.ResourcesPage })));
const ExamListPage = lazy(() => import("./student/ExamListPage").then(module => ({ default: module.ExamListPage })));
const ExamTakePage = lazy(() => import("./student/ExamTakePage").then(module => ({ default: module.ExamTakePage })));
const TimetablePage = lazy(() => import("./student/TimetablePage").then(module => ({ default: module.TimetablePage })));
const StudentAttendancePage = lazy(() => import("./student/StudentAttendancePage").then(module => ({ default: module.StudentAttendancePage })));
const ProgressPage = lazy(() => import("./student/ProgressPage").then(module => ({ default: module.ProgressPage })));
const LeaderboardPage = lazy(() => import("./student/LeaderboardPage").then(module => ({ default: module.LeaderboardPage })));
const NotificationsPage = lazy(() => import("./student/NotificationsPage").then(module => ({ default: module.NotificationsPage })));
const CommunityPage = lazy(() => import("./student/CommunityPage").then(module => ({ default: module.CommunityPage })));
const ProfilePage = lazy(() => import("./student/ProfilePage").then(module => ({ default: module.ProfilePage })));
const HelpdeskPage = lazy(() => import("./student/HelpdeskPages").then(module => ({ default: module.HelpdeskPage })));
const HelpdeskDetailPage = lazy(() => import("./student/HelpdeskPages").then(module => ({ default: module.HelpdeskDetailPage })));
const AiTutorPage = lazy(() => import("./student/AiTutorPage").then(module => ({ default: module.AiTutorPage })));
const AiTutorSoonPage = lazy(() => import("./student/AiTutorSoonPage").then(module => ({ default: module.AiTutorSoonPage })));

// Teacher
const TeacherProfilePage = lazy(() => import("./teacher/TeacherProfilePage").then(module => ({ default: module.TeacherProfilePage })));
const TeacherAttendancePage = lazy(() => import("./teacher/TeacherAttendancePage").then(module => ({ default: module.TeacherAttendancePage })));
const TeacherHelpdeskPage = lazy(() => import("./teacher/TeacherHelpdeskPages").then(module => ({ default: module.TeacherHelpdeskPage })));
const TeacherHelpdeskDetailPage = lazy(() => import("./teacher/TeacherHelpdeskPages").then(module => ({ default: module.TeacherHelpdeskDetailPage })));
const TeacherPtmPage = lazy(() => import("./teacher/TeacherPtmPage").then(module => ({ default: module.TeacherPtmPage })));

// Parent
const ParentDashboardPage = lazy(() => import("./parent/ParentDashboardPage").then(module => ({ default: module.ParentDashboardPage })));
const ParentAttendancePage = lazy(() => import("./parent/ParentDashboardPage").then(module => ({ default: module.ParentAttendancePage })));
const ParentBillsPage = lazy(() => import("./parent/ParentBillsPage").then(module => ({ default: module.ParentBillsPage })));
const ParentHelpdeskPage = lazy(() => import("./parent/ParentHelpdeskPages").then(module => ({ default: module.ParentHelpdeskPage })));
const ParentHelpdeskDetailPage = lazy(() => import("./parent/ParentHelpdeskPages").then(module => ({ default: module.ParentHelpdeskDetailPage })));

// Admin
const AdminDashboardPage = lazy(() => import("./admin/AdminDashboardPage").then(module => ({ default: module.AdminDashboardPage })));
const AdminAnalyticsPage = lazy(() => import("./admin/AdminAnalyticsPage").then(module => ({ default: module.AdminAnalyticsPage })));
const AdminStudentsPage = lazy(() => import("./admin/AdminStudentsPages").then(module => ({ default: module.AdminStudentsPage })));
const AdminStudentDetailPage = lazy(() => import("./admin/AdminStudentsPages").then(module => ({ default: module.AdminStudentDetailPage })));
const AdminTeachersPage = lazy(() => import("./admin/AdminTeachersPage").then(module => ({ default: module.AdminTeachersPage })));
const AdminParentsPage = lazy(() => import("./admin/AdminParentsPages").then(module => ({ default: module.AdminParentsPage })));
const AdminParentDetailPage = lazy(() => import("./admin/AdminParentsPages").then(module => ({ default: module.AdminParentDetailPage })));
const AdminAdminsPage = lazy(() => import("./admin/AdminAdminsPage").then(module => ({ default: module.AdminAdminsPage })));
const AdminClassesPage = lazy(() => import("./admin/AdminClassesPage").then(module => ({ default: module.AdminClassesPage })));
const AdminPeriodsPage = lazy(() => import("./admin/AdminPeriodsPage").then(module => ({ default: module.AdminPeriodsPage })));
const AdminTimetablePage = lazy(() => import("./admin/AdminTimetablePage").then(module => ({ default: module.AdminTimetablePage })));
const AdminTeacherTimetablePage = lazy(() => import("./admin/AdminTeacherTimetablePage").then(module => ({ default: module.AdminTeacherTimetablePage })));
const AdminTeacherAttendancePage = lazy(() => import("./admin/AdminTeacherAttendancePage").then(module => ({ default: module.AdminTeacherAttendancePage })));
const AdminAttendanceReportPage = lazy(() => import("./admin/AdminAttendanceReportPage").then(module => ({ default: module.AdminAttendanceReportPage })));
const AdminBillsPage = lazy(() => import("./admin/AdminBillsPage").then(module => ({ default: module.AdminBillsPage })));
const AdminNotificationsPage = lazy(() => import("./admin/AdminNotificationsPage").then(module => ({ default: module.AdminNotificationsPage })));
const AdminTicketsPage = lazy(() => import("./admin/AdminTicketsPages").then(module => ({ default: module.AdminTicketsPage })));
const AdminTicketDetailPage = lazy(() => import("./admin/AdminTicketsPages").then(module => ({ default: module.AdminTicketDetailPage })));
const AdminActivityPage = lazy(() => import("./admin/AdminActivityPage").then(module => ({ default: module.AdminActivityPage })));
const AdminSystemPage = lazy(() => import("./admin/AdminSystemPage").then(module => ({ default: module.AdminSystemPage })));
const AdminProfilePage = lazy(() => import("./admin/AdminProfilePage").then(module => ({ default: module.AdminProfilePage })));
const AdminChangePasswordPage = lazy(() => import("./admin/AdminChangePasswordPage").then(module => ({ default: module.AdminChangePasswordPage })));
const AdminDeniedPage = lazy(() => import("./admin/AdminDeniedPage").then(module => ({ default: module.AdminDeniedPage })));

export type SpaPageComponent = React.ComponentType<{ payload: SpaPayload }>;

export const PAGE_REGISTRY: Record<string, SpaPageComponent> = {
  // Auth
  "login.html": StudentLoginPage,
  "teacher_login.html": TeacherLoginPage,
  "parent_login.html": ParentLoginPage,
  "admin_login.html": AdminLoginPage,
  "verify_otp.html": VerifyOtpPage,
  "forgot_password.html": ForgotPasswordPage,
  "set_password.html": SetPasswordPage,

  // Student
  "dashboard.html": DashboardPage,
  "homework.html": HomeworkPage,
  "homework_detail.html": HomeworkDetailPage,
  "projects.html": ProjectsPage,
  "resources.html": ResourcesPage,
  "exam_list.html": ExamListPage,
  "exam_take.html": ExamTakePage,
  "timetable.html": TimetablePage,
  "student_attendance.html": StudentAttendancePage,
  "progress.html": ProgressPage,
  "leaderboard.html": LeaderboardPage,
  "notifications.html": NotificationsPage,
  "community.html": CommunityPage,
  "profile.html": ProfilePage,
  "helpdesk.html": HelpdeskPage,
  "helpdesk_detail.html": HelpdeskDetailPage,
  "aitutor.html": AiTutorPage,
  "aitutor_soon.html": AiTutorSoonPage,

  // Teacher
  "teacher_profile.html": TeacherProfilePage,
  "teacher_attendance.html": TeacherAttendancePage,
  "teacher_helpdesk.html": TeacherHelpdeskPage,
  "teacher_helpdesk_detail.html": TeacherHelpdeskDetailPage,
  "teacher_ptm.html": TeacherPtmPage,

  // Parent
  "parent_attendance.html": ParentAttendancePage,
  "parent_dashboard.html": ParentDashboardPage,
  "parent_bills.html": ParentBillsPage,
  "parent_helpdesk.html": ParentHelpdeskPage,
  "parent_helpdesk_detail.html": ParentHelpdeskDetailPage,

  // Admin
  "admin_dashboard.html": AdminDashboardPage,
  "admin_analytics.html": AdminAnalyticsPage,
  "admin_students.html": AdminStudentsPage,
  "admin_student_detail.html": AdminStudentDetailPage,
  "admin_teachers.html": AdminTeachersPage,
  "admin_parents.html": AdminParentsPage,
  "admin_parent_detail.html": AdminParentDetailPage,
  "admin_admins.html": AdminAdminsPage,
  "admin_classes.html": AdminClassesPage,
  "admin_periods.html": AdminPeriodsPage,
  "admin_timetable.html": AdminTimetablePage,
  "admin_teacher_timetable.html": AdminTeacherTimetablePage,
  "admin_teacher_attendance.html": AdminTeacherAttendancePage,
  "admin_attendance_report.html": AdminAttendanceReportPage,
  "admin_bills.html": AdminBillsPage,
  "admin_notifications.html": AdminNotificationsPage,
  "admin_tickets.html": AdminTicketsPage,
  "admin_ticket_detail.html": AdminTicketDetailPage,
  "admin_activity.html": AdminActivityPage,
  "admin_system.html": AdminSystemPage,
  "admin_profile.html": AdminProfilePage,
  "admin_change_password.html": AdminChangePasswordPage,
  "admin_denied.html": AdminDeniedPage,
};
