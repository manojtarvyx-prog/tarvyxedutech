import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { Spinner } from "./components/ui/index";
import { AppProvider } from "./context/AppContext";
import AppLayout from "./components/layout/AppLayout";
import Overview from "./pages/Overview";
import Classes from "./pages/Classes";
import ClassDetail from "./pages/ClassDetail";
import Students from "./pages/Students";
import StudentDetail from "./pages/StudentDetail";
import Assignments from "./pages/Assignments";
import Exams from "./pages/Exams";
import Attendance from "./pages/Attendance";
import Schedule from "./pages/Schedule";
import Boards from "./pages/Boards";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";
import { usePageTitle, useStylesheets } from "@/hooks/usePortalHead";
import studioTokensUrl from "./styles/tokens.css?url";
import studioAppUrl from "./styles/app.css?url";

// The whiteboard (Excalidraw) is big, so it is only downloaded when a board is opened.
const BoardEditor = lazy(() => import("./pages/BoardEditor"));

export default function StudioApp() {
  usePageTitle("Teacher Portal · TarvyX");
  const stylesReady = useStylesheets([studioTokensUrl, studioAppUrl], "studio");

  if (!stylesReady) {
    return <Spinner label="Opening Teaching Studio…" />;
  }

  return (
    <div data-studio-root="1">
      <AppProvider>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<Overview />} />
            <Route path="classes" element={<Classes />} />
            <Route path="classes/:classId" element={<ClassDetail />} />
            <Route path="students" element={<Students />} />
            <Route path="students/:studentId" element={<StudentDetail />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="exams" element={<Exams />} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="boards" element={<Boards />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          {/* The board opens full screen, outside the sidebar layout. */}
          <Route
            path="boards/:boardId"
            element={
              <Suspense fallback={<Spinner label="Opening the board…" />}>
                <BoardEditor />
              </Suspense>
            }
          />
        </Routes>
      </AppProvider>
    </div>
  );
}
