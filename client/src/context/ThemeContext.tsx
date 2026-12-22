import React, { createContext, useContext, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light";

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  toggleTheme: () => void;
  sidebarMini: boolean;
  toggleSidebarMini: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem("tarvyx_theme");
    return saved === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function readInitialMini(): boolean {
  try {
    return localStorage.getItem("tx-sb-mini") === "1";
  } catch {
    return false;
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [sidebarMini, setSidebarMini] = useState<boolean>(readInitialMini);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("tarvyx_theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.classList.toggle("sb-mini", sidebarMini);
    try {
      localStorage.setItem("tx-sb-mini", sidebarMini ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [sidebarMini]);

  const setTheme = (t: ThemeMode) => setThemeState(t);
  const toggleTheme = () => setThemeState((t) => (t === "dark" ? "light" : "dark"));
  const toggleSidebarMini = () => setSidebarMini((m) => !m);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        toggleTheme,
        sidebarMini,
        toggleSidebarMini,
        mobileNavOpen,
        setMobileNavOpen,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
