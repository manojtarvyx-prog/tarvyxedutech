import type { SpaPayload } from "@/types/spa";

export function standaloneStudio(path: string): boolean {
  return (import.meta as any).env.SPLIT_STUDIO && /^\/teacher\/studio(?:[/?#]|$)/.test(path);
}

export const SPA_HEADER = "X-TarvyX-SPA";
export const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");

export function apiUrl(path: string): string {
  if (!API_BASE || /^https?:\/\//i.test(path)) return path;
  return `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Read initial server-injected payload if present (`<script id="__TARVYX_INITIAL__">`). */
export function readInitialPayload(): SpaPayload | null {
  const el = document.getElementById("__TARVYX_INITIAL__");
  if (!el || !el.textContent) return null;
  try {
    const parsed = JSON.parse(el.textContent) as SpaPayload;
    el.remove();
    return parsed;
  } catch {
    return null;
  }
}

export function isDownloadOrExternalUrl(href: string): boolean {
  if (!href) return true;
  if (/^(mailto:|tel:|javascript:|#)/i.test(href)) return true;
  if (/^https?:\/\//i.test(href)) {
    try {
      const u = new URL(href);
      if (u.origin !== window.location.origin) return true;
    } catch {
      return true;
    }
  }
  return /\/logout(\?|$)|\/export|\/download|\/static\/|\/internal\//i.test(href);
}

export interface SpaFetchResult {
  payload: SpaPayload | null;
  finalUrl: string;
  redirected: boolean;
  status: number;
  isHtmlFallback?: boolean;
}

export async function fetchSpaPage(url: string, init?: RequestInit): Promise<SpaFetchResult> {
  const headers = new Headers(init?.headers || {});
  headers.set(SPA_HEADER, "1");
  headers.set("Accept", "application/json, text/html");

  const res = await fetch(apiUrl(url), {
    credentials: API_BASE ? "include" : "same-origin",
    redirect: "follow",
    ...init,
    headers,
  });

  const ctype = (res.headers.get("content-type") || "").toLowerCase();
  const finalObj = new URL(res.url || apiUrl(url), window.location.origin);
  const finalUrl = finalObj.pathname + finalObj.search + finalObj.hash;

  // Cross-origin redirect only if not pointing to our configured API_BASE
  if (finalObj.origin !== window.location.origin && (!API_BASE || finalObj.origin !== new URL(API_BASE).origin)) {
    window.location.href = finalObj.href;
    return { payload: null, finalUrl, redirected: true, status: res.status };
  }

  if (standaloneStudio(finalUrl)) {
    window.location.assign(finalUrl);
    return { payload: null, finalUrl, redirected: true, isHtmlFallback: true, status: res.status };
  }

  if (ctype.includes("application/json")) {
    const data = (await res.json()) as SpaPayload & { redirect?: string };
    if (typeof data?.redirect === "string" && data.redirect) {
      window.location.assign(data.redirect);
      return { payload: null, finalUrl: data.redirect, redirected: true, isHtmlFallback: true, status: res.status };
    }
    return {
      payload: data,
      finalUrl: data.path ? data.path + (data.query ? `?${data.query}` : "") : finalUrl,
      redirected: res.redirected,
      status: res.status,
    };
  }

  if (!res.ok && !ctype.includes("application/json")) {
    throw new Error(
      res.status >= 500
        ? `Backend server returned ${res.status}. Make sure the FastAPI server is running on port 8000.`
        : `Request failed with status ${res.status}.`
    );
  }

  // Non-JSON response (e.g. file download or SSR HTML fallback)
  if (ctype.includes("text/html")) {
    const html = await res.text();
    // If we got our own Vite/SPA shell back (backend not intercepting X-TarvyX-SPA), don't loop!
    if (html.includes('id="root"') && !html.includes("id=\"__TARVYX_INITIAL__\"")) {
      throw new Error(
        "Backend API is not responding to SPA requests. Start the FastAPI server (uvicorn main:app --reload)."
      );
    }
    return {
      payload: null,
      finalUrl,
      redirected: res.redirected,
      status: res.status,
      isHtmlFallback: true,
    };
  }

  return {
    payload: null,
    finalUrl,
    redirected: res.redirected,
    status: res.status,
    isHtmlFallback: false,
  };
}

export async function submitSpaForm(
  form: HTMLFormElement,
  submitter?: HTMLElement | null
): Promise<SpaFetchResult> {
  const method = (submitter?.getAttribute("formmethod") || form.getAttribute("method") || "GET").toUpperCase();
  const rawAction = submitter?.getAttribute("formaction") || form.getAttribute("action") || window.location.pathname + window.location.search;
  const action = rawAction || window.location.pathname + window.location.search;
  const fd = new FormData(form);

  if (submitter && (submitter as HTMLButtonElement | HTMLInputElement).name) {
    const btn = submitter as HTMLButtonElement | HTMLInputElement;
    fd.append(btn.name, btn.value ?? "");
  }

  if (method === "GET") {
    const params = new URLSearchParams();
    fd.forEach((v, k) => {
      if (typeof v === "string") params.append(k, v);
    });
    const base = action.split("?")[0];
    const qs = params.toString();
    return fetchSpaPage(qs ? `${base}?${qs}` : base, { method: "GET" });
  }

  const enctype = (submitter?.getAttribute("formenctype") || form.getAttribute("enctype") || "").toLowerCase();
  if (enctype === "multipart/form-data") {
    return fetchSpaPage(action, { method: "POST", body: fd });
  }

  // Check if any file is attached; if so, always send multipart FormData
  let hasFile = false;
  fd.forEach((v) => {
    if (typeof File !== "undefined" && v instanceof File && v.name) hasFile = true;
  });
  if (hasFile) {
    return fetchSpaPage(action, { method: "POST", body: fd });
  }

  const urlParams = new URLSearchParams();
  fd.forEach((v, k) => {
    if (typeof v === "string") urlParams.append(k, v);
  });
  return fetchSpaPage(action, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: urlParams.toString(),
  });
}
