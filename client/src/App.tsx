import React, { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { SpaProvider, useSpa } from "@/context/SpaContext";
import { PAGE_REGISTRY } from "@/pages/registry";
import { KyroMount } from "@/components/KyroMount";

const StudioApp = lazy(() => import("@/studio/App"));

function SpaLoaderScreen({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="tx-spa-splash" role="status" aria-live="polite">
      <div className="tx-spa-spinner" />
      <span>{label}</span>
    </div>
  );
}

function SpaPageRenderer() {
  const { payload, error, reload } = useSpa();

  if (error) {
    return (
      <div className="tx-spa-splash">
        <p style={{ fontWeight: 700, marginBottom: 8 }}>Could not load this page</p>
        <p style={{ opacity: 0.75, marginBottom: 16 }}>{error}</p>
        <button type="button" className="btn btn-purple" onClick={() => void reload()}>
          Try again
        </button>
      </div>
    );
  }

  if (!payload) {
    return <SpaLoaderScreen label="Loading TarvyX…" />;
  }

  const Page = PAGE_REGISTRY[payload.template];
  if (!Page) {
    return (
      <div className="tx-spa-splash">
        <p style={{ fontWeight: 700, marginBottom: 8 }}>Page not registered: {payload.template}</p>
        <a href={`${window.location.pathname}${window.location.search}${window.location.search ? "&" : "?"}ssr=1`} data-no-spa>
          Open server-rendered page
        </a>
      </div>
    );
  }

  return <Suspense fallback={<SpaLoaderScreen />}><Page payload={payload} /></Suspense>;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[TarvyX] Unhandled UI error:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const ssrHref = `${window.location.pathname}${window.location.search}${window.location.search ? "&" : "?"}ssr=1`;
    return (
      <div className="tx-spa-splash" style={{ padding: 24, textAlign: "center" }}>
        <p style={{ fontWeight: 700, fontSize: "1.1rem", marginBottom: 8 }}>Something went wrong rendering this page</p>
        <p style={{ opacity: 0.78, marginBottom: 16, maxWidth: 520, wordBreak: "break-word" }}>
          {this.state.error.message || "Unexpected error"}
        </p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            type="button"
            className="btn btn-purple"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
          <a href={ssrHref} className="btn btn-ghost" data-no-spa>
            Open server-rendered page
          </a>
        </div>
      </div>
    );
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <BrowserRouter>
        <ThemeProvider>
          <SpaProvider>
            <Routes>
              <Route
                path="/teacher/studio/*"
                element={
                  <Suspense fallback={<SpaLoaderScreen label="Opening Teaching Studio…" />}>
                    <StudioApp />
                  </Suspense>
                }
              />
              <Route path="*" element={<SpaPageRenderer />} />
            </Routes>
            <KyroMount />
          </SpaProvider>
        </ThemeProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  );
}
