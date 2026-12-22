import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import { setSchoolTz } from "../utils/format";

const AppContext = createContext(null);
const THEME_KEY = "tarvyx_theme"; // shared with the classic Teacher Portal

function readTheme() {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

/**
 * App-wide state: the signed-in teacher, their classes (needed on almost every
 * page), announcements, theme and toast messages. Loaded with ONE request.
 */
export function AppProvider({ children }) {
  const [teacher, setTeacher] = useState(null);
  const [classes, setClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [ready, setReady] = useState(false);
  const [bootError, setBootError] = useState(null);
  const [theme, setTheme] = useState(readTheme);
  const [toasts, setToasts] = useState([]);

  const load = useCallback(() => {
    setBootError(null);
    return api
      .bootstrap()
      .then((d) => {
        setSchoolTz(d.schoolTz);
        setTeacher(d.teacher);
        if (d.teacher?.id != null) {
          window.dispatchEvent(new CustomEvent("kyro-account", { detail: { role: "teacher", id: d.teacher.id } }));
        }
        setClasses(d.classes);
        setAnnouncements(d.announcements);
        setReady(true);
      })
      .catch((e) => setBootError(e));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* private mode */
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0F0B1F" : "#FFFFFF");
  }, [theme]);

  const notify = useCallback((message, tone = "success") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "danger" ? 6000 : 3400);
  }, []);

  const classById = useCallback((id) => (id == null ? undefined : classes.find((c) => String(c.id) === String(id))), [classes]);

  const value = useMemo(
    () => ({
      teacher,
      setTeacher,
      classes,
      classById,
      announcements,
      ready,
      bootError,
      reloadBoot: load,
      theme,
      toggleTheme: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
      notify,
      toasts,
    }),
    [teacher, classes, classById, announcements, ready, bootError, load, theme, notify, toasts]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}
