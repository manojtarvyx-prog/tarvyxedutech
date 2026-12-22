import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useSpa } from "@/context/SpaContext";
import { API_BASE } from "@/services/spaClient";

const EXCLUDED_TEMPLATES = /login|password|denied|exam_take|verify/;
const EXCLUDED_PATHS = /\/classroom\/|\/career-compass|\/simulations\/humanx/i;

export function openKyro(tab: "Chat" | "Today" | "Plans" | "Pages" = "Chat"): boolean {
  const el = document.querySelector("kyro-assistant") as (HTMLElement & { open?: (t?: string) => void }) | null;
  if (el?.open) {
    el.open(tab);
    return true;
  }
  return false;
}

export function KyroMount() {
  const { payload, pageReady, error, navigateTo } = useSpa();
  const { pathname } = useLocation();
  const [studioTeacherId, setStudioTeacherId] = useState<string>("");

  useEffect(() => {
    window.__KYRO_API_BASE__ = API_BASE;
    window.__KYRO_NAVIGATE__ = (href: string) => {
      void navigateTo(href);
    };
    return () => {
      delete window.__KYRO_NAVIGATE__;
    };
  }, [navigateTo]);

  useEffect(() => {
    const id = payload?.context?.teacher?.id;
    if (id != null) setStudioTeacherId(String(id));
  }, [payload]);

  useEffect(() => {
    const onAccount = (e: Event) => {
      const detail = (e as CustomEvent<{ role?: string; id?: number | string }>).detail;
      if (detail?.role === "teacher" && detail.id != null) {
        setStudioTeacherId(String(detail.id));
      }
    };
    window.addEventListener("kyro-account", onAccount);
    return () => window.removeEventListener("kyro-account", onAccount);
  }, []);

  if (!pageReady || !payload || error || EXCLUDED_TEMPLATES.test(payload.template) || EXCLUDED_PATHS.test(pathname)) {
    return null;
  }

  const role = /^\/(admin|parent|teacher)(?:\/|$)/.exec(pathname)?.[1] || "student";
  const isStudio = payload.template === "__studio__";
  const rawAccount = payload.context?.[role]?.id ?? (isStudio && role === "teacher" ? studioTeacherId || undefined : undefined);
  if (rawAccount == null) {
    return null;
  }
  const account = String(rawAccount);

  return <kyro-assistant portal={role} account={account} key={role + account} />;
}
