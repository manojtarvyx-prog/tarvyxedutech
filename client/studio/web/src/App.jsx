import { lazy, Suspense } from "react";
import { Spinner } from "./components/ui/index.jsx";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AppProvider } from "./context/AppContext.jsx";
import AppLayout from "./components/layout/AppLayout.jsx";
import Overview from "./pages/Overview.jsx";
import Classes from "./pages/Classes.jsx";
import ClassDetail from "./pages/ClassDetail.jsx";
import Students from "./pages/Students.jsx";
import StudentDetail from "./pages/StudentDetail.jsx";
import Assignments from "./pages/Assignments.jsx";
import Exams from "./pages/Exams.jsx";
import Attendance from "./pages/Attendance.jsx";
import Schedule from "./pages/Schedule.jsx";
import Boards from "./pages/Boards.jsx";
import Settings from "./pages/Settings.jsx";
import NotFound from "./pages/NotFound.jsx";

// The whiteboard (Excalidraw) is big, so it is only downloaded when a board is opened.
const BoardEditor = lazy(() => import("./pages/BoardEditor.jsx"));

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter basename="/teacher/studio">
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
          <Route path="boards/:boardId" element={<Suspense fallback={<Spinner label="Opening the board…" />}><BoardEditor /></Suspense>} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}
