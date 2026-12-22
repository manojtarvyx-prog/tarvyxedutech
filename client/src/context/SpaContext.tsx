import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { SpaPayload } from "@/types/spa";
import { DEFAULT_GLOBALS } from "@/types/spa";
import { standaloneStudio, fetchSpaPage, isDownloadOrExternalUrl, readInitialPayload, submitSpaForm } from "@/services/spaClient";
import { useTheme } from "@/context/ThemeContext";

interface ToastItem {
  id: number;
  message: string;
  tone?: "ok" | "err" | "info";
}

interface SpaContextValue {
  payload: SpaPayload | null;
  loading: boolean;
  error: string | null;
  navigateTo: (href: string, opts?: { replace?: boolean }) => Promise<void>;
  submitForm: (form: HTMLFormElement, submitter?: HTMLElement | null) => Promise<void>;
  postUrl: (url: string, data?: FormData | Record<string, string>) => Promise<void>;
  reload: () => Promise<void>;
  toast: (message: string, tone?: "ok" | "err" | "info") => void;
}

const SpaContext = createContext<SpaContextValue | null>(null);

const OFFLINE_AUTH_TEMPLATES: Record<string, string> = {
  "/login": "login.html",
  "/teacher/login": "teacher_login.html",
  "/parent/login": "parent_login.html",
  "/admin/login": "admin_login.html",
  "/forgot-password": "forgot_password.html",
};

function offlineAuthPayload(href: string, message: string): SpaPayload | null {
  const [pathname, rawQuery = ""] = href.split("?");
  const tpl = OFFLINE_AUTH_TEMPLATES[pathname];
  if (!tpl) return null;
  const qs = new URLSearchParams(rawQuery);
  return {
    template: tpl,
    path: pathname,
    query: rawQuery,
    context: {
      error: message,
      role: qs.get("role") || "student",
      step: "email",
    },
    globals: DEFAULT_GLOBALS,
  };
}

export function SpaProvider({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { setMobileNavOpen } = useTheme();
  const initialRef = useRef<SpaPayload | null | undefined>(undefined);
  if (initialRef.current === undefined) {
    initialRef.current = readInitialPayload();
  }

  const [payload, setPayload] = useState<SpaPayload | null>(initialRef.current ?? null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const skipNextFetchRef = useRef<string | null>(
    initialRef.current ? location.pathname + location.search : null
  );
  const activeReqRef = useRef(0);
  const initialPath = useRef(window.location.pathname);

  const toast = useCallback((message: string, tone: "ok" | "err" | "info" = "ok") => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const loadUrl = useCallback(
    async (href: string, opts?: { replace?: boolean; updateHistory?: boolean }) => {
      if (isDownloadOrExternalUrl(href)) {
        window.location.href = href;
        return;
      }
      const reqId = ++activeReqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await fetchSpaPage(href);
        if (reqId !== activeReqRef.current) return;
        if (res.payload) {
          setPayload(res.payload);
          setMobileNavOpen(false);
          const target = res.finalUrl || href;
          if (opts?.updateHistory !== false) {
            const cur = window.location.pathname + window.location.search + window.location.hash;
            if (target !== cur) {
              skipNextFetchRef.current = target.split("#")[0];
              navigate(target, { replace: opts?.replace ?? false });
            }
          }
          if (!target.includes("#")) {
            window.scrollTo({ top: 0 });
          }
        } else if (res.isHtmlFallback) {
          window.location.href = res.finalUrl || href;
        } else {
          setError(`Unexpected response (${res.status}) while loading ${href}.`);
        }
      } catch (e: any) {
        if (reqId !== activeReqRef.current) return;
        const msg = e?.message || "Could not load this page. Please check your connection.";
        const fallback = offlineAuthPayload(href, msg);
        if (fallback) {
          setPayload(fallback);
          setError(null);
        } else {
          setError(msg);
        }
      } finally {
        if (reqId === activeReqRef.current) setLoading(false);
      }
    },
    [navigate, setMobileNavOpen]
  );

  // Sync on browser back/forward or react-router navigation
  useEffect(() => {
    const cur = location.pathname + location.search;
    if (standaloneStudio(cur) && initialPath.current !== location.pathname) {
      window.location.reload();
      return;
    }
    if (skipNextFetchRef.current === cur) {
      skipNextFetchRef.current = null;
      return;
    }
    // Studio handles its own sub-routes via /teacher/api/studio/*
    if (location.pathname.startsWith("/teacher/studio")) {
      setPayload((prev) =>
        prev?.template === "__studio__"
          ? prev
          : {
              template: "__studio__",
              path: location.pathname,
              query: location.search.replace(/^\?/, ""),
              context: {},
              globals: prev?.globals || DEFAULT_GLOBALS,
            }
      );
      return;
    }
    void loadUrl(cur, { updateHistory: false });
  }, [location.pathname, location.search, loadUrl]);

  const navigateTo = useCallback(
    async (href: string, opts?: { replace?: boolean }) => {
      if (isDownloadOrExternalUrl(href)) {
        window.location.href = href;
        return;
      }
      if (standaloneStudio(href)) {
        window.location.assign(href);
        return;
      }
      if (href.startsWith("/teacher/studio")) {
        setMobileNavOpen(false);
        navigate(href, { replace: opts?.replace ?? false });
        return;
      }
      await loadUrl(href, { replace: opts?.replace, updateHistory: true });
    },
    [loadUrl, navigate, setMobileNavOpen]
  );

  const handleSubmitForm = useCallback(
    async (form: HTMLFormElement, submitter?: HTMLElement | null) => {
      const action = submitter?.getAttribute("formaction") || form.getAttribute("action") || "";
      if (action && isDownloadOrExternalUrl(action)) {
        form.submit();
        return;
      }
      const reqId = ++activeReqRef.current;
      setLoading(true);
      setError(null);
      try {
        const res = await submitSpaForm(form, submitter);
        if (reqId !== activeReqRef.current) return;
        if (res.payload) {
          setPayload(res.payload);
          setMobileNavOpen(false);
          const cur = window.location.pathname + window.location.search + window.location.hash;
          if (res.finalUrl && res.finalUrl !== cur) {
            skipNextFetchRef.current = res.finalUrl.split("#")[0];
            navigate(res.finalUrl, { replace: false });
            window.scrollTo({ top: 0 });
          }
        } else if (res.isHtmlFallback) {
          window.location.href = res.finalUrl;
        }
      } catch (e: any) {
        if (reqId !== activeReqRef.current) return;
        toast(e?.message || "Action failed. Please try again.", "err");
      } finally {
        if (reqId === activeReqRef.current) setLoading(false);
      }
    },
    [navigate, setMobileNavOpen, toast]
  );

  const postUrl = useCallback(
    async (url: string, data?: FormData | Record<string, string>) => {
      const reqId = ++activeReqRef.current;
      setLoading(true);
      try {
        let body: BodyInit | undefined;
        let headers: Record<string, string> | undefined;
        if (data instanceof FormData) {
          body = data;
        } else if (data) {
          body = new URLSearchParams(data).toString();
          headers = { "Content-Type": "application/x-www-form-urlencoded" };
        }
        const res = await fetchSpaPage(url, { method: "POST", body, headers });
        if (reqId !== activeReqRef.current) return;
        if (res.payload) {
          setPayload(res.payload);
          const cur = window.location.pathname + window.location.search;
          if (res.finalUrl && res.finalUrl !== cur) {
            skipNextFetchRef.current = res.finalUrl.split("#")[0];
            navigate(res.finalUrl);
          }
        }
      } catch (e: any) {
        if (reqId !== activeReqRef.current) return;
        toast(e?.message || "Request failed.", "err");
      } finally {
        if (reqId === activeReqRef.current) setLoading(false);
      }
    },
    [navigate, toast]
  );

  const reload = useCallback(async () => {
    const cur = window.location.pathname + window.location.search;
    if (cur.startsWith("/teacher/studio")) {
      window.location.reload();
      return;
    }
    await loadUrl(cur, { updateHistory: false });
  }, [loadUrl]);

  // Intercept normal same-origin link clicks & form submits across all converted pages
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const a = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download") || a.hasAttribute("data-no-spa")) return;
      const href = a.getAttribute("href") || "";
      if (isDownloadOrExternalUrl(href)) return;
      // Preserve in-page hash anchors
      if (href.startsWith("#")) return;
      // Let react-router handle internal Teaching Studio links directly
      if (a.hasAttribute("data-router-link")) return;
      if (a.closest("[data-studio-root]") && (href === "/teacher/studio" || href.startsWith("/teacher/studio/"))) return;
      e.preventDefault();
      void navigateTo(href);
    };

    const onSubmit = (e: SubmitEvent) => {
      if (e.defaultPrevented) return;
      const form = e.target as HTMLFormElement | null;
      if (!form || form.hasAttribute("data-no-spa") || form.target === "_blank") return;
      const confirmMsg = form.getAttribute("data-confirm");
      if (confirmMsg && !window.confirm(confirmMsg)) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      void handleSubmitForm(form, e.submitter as HTMLElement | null);
    };

    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
    };
  }, [navigateTo, handleSubmitForm]);

  return (
    <SpaContext.Provider value={{ payload, loading, error, navigateTo, submitForm: handleSubmitForm, postUrl, reload, toast }}>
      {loading && <div className="tx-top-loader" role="progressbar" aria-label="Loading" />}
      {children}
      {toasts.length > 0 && (
        <div className="tx-toast-stack" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast--${t.tone || "ok"}`}>
              {t.message}
            </div>
          ))}
        </div>
      )}
    </SpaContext.Provider>
  );
}

export function useSpa<T = Record<string, any>>() {
  const ctx = useContext(SpaContext);
  if (!ctx) throw new Error("useSpa must be used inside SpaProvider");
  return ctx as Omit<SpaContextValue, "payload"> & { payload: SpaPayload<T> | null };
}
