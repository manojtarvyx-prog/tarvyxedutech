import { Suspense, useEffect, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar.jsx";
import Topbar from "./Topbar.jsx";
import MobileTabs from "./MobileTabs.jsx";
import { ErrorBoundary, Spinner, EmptyState } from "../ui/index.jsx";
import { useApp } from "../../context/AppContext.jsx";
import { CloudOff } from "lucide-react";

const COLLAPSE_KEY = "tx-sb-mini"; // shared with the classic portal pages, so the menu stays folded everywhere

export default function AppLayout() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const { toasts, ready, bootError, reloadBoot } = useApp();

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);
  useEffect(() => {
    // Braces matter: newer Chrome returns a Promise from scrollTo, and an effect must not return one.
    document.getElementById("main")?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  return (
    <div className={`shell ${collapsed ? "is-collapsed" : ""}`}>
      <a href="#main" className="skip-link">Skip to content</a>
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} />
      <div className="shell-main">
        <Topbar onMenu={() => setMobileOpen(true)} />
        <main id="main" className="content">
          {bootError ? (
            <div className="page">
              <EmptyState
                icon={CloudOff}
                title="Couldn't load your Teacher Portal"
                text={bootError.message}
                action={<button className="btn btn-primary" onClick={reloadBoot}>Try again</button>}
              />
            </div>
          ) : !ready ? (
            <Spinner label="Loading your classes…" />
          ) : (
            <ErrorBoundary key={pathname}>
              <Suspense fallback={<Spinner />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          )}
        </main>
      </div>
      <MobileTabs />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role={t.tone === "danger" ? "alert" : "status"}>{t.message}</div>
        ))}
      </div>
    </div>
  );
}
