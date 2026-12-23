import { useEffect, useState } from "react";

export type StyleGroup = "portal" | "studio";

const LOAD_TIMEOUT_MS = 4000;
const loadedSheets = new Set<string>();
const sheetPromises = new Map<string, Promise<void>>();
let initialSheetsPromise: Promise<void> | null = null;

function isExternalUrl(href: string): boolean {
  return /^https?:\/\//i.test(href) && !href.startsWith(window.location.origin);
}

function findLinkByHref(href: string): HTMLLinkElement | null {
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
  for (const link of links) {
    if (link.getAttribute("href") === href || link.href === href) return link;
  }
  return null;
}

function waitForLink(link: HTMLLinkElement, cacheKey?: string): Promise<void> {
  if (link.dataset.txLoaded === "1") {
    if (cacheKey) loadedSheets.add(cacheKey);
    return Promise.resolve();
  }
  try {
    if (link.sheet) {
      link.dataset.txLoaded = "1";
      if (cacheKey) loadedSheets.add(cacheKey);
      return Promise.resolve();
    }
  } catch {
    // Accessing .sheet on cross-origin stylesheets without CORS throws; rely on load event.
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      link.removeEventListener("load", finish);
      link.removeEventListener("error", finish);
      link.dataset.txLoaded = "1";
      if (cacheKey) loadedSheets.add(cacheKey);
      resolve();
    };
    const timer = window.setTimeout(finish, LOAD_TIMEOUT_MS);
    link.addEventListener("load", finish, { once: true });
    link.addEventListener("error", finish, { once: true });
  });
}

function ensureStylesheet(href: string, group: StyleGroup): Promise<void> {
  if (loadedSheets.has(href)) return Promise.resolve();
  const existingPromise = sheetPromises.get(href);
  if (existingPromise) return existingPromise;

  const existingLink = findLinkByHref(href);
  if (existingLink) {
    if (!existingLink.dataset.txStyle) {
      existingLink.setAttribute("data-tx-style", group);
    }
    const p = waitForLink(existingLink, href);
    sheetPromises.set(href, p);
    return p;
  }

  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute("data-tx-style", group);
  const p = waitForLink(link, href);
  sheetPromises.set(href, p);
  document.head.appendChild(link);
  return p;
}

/** Load stylesheets in exact cascade order and resolve only once all are ready. */
export function loadStylesheets(hrefs: string[], group: StyleGroup = "portal"): Promise<void> {
  if (!hrefs.length) return Promise.resolve();
  return Promise.all(hrefs.map((href) => ensureStylesheet(href, group))).then(() => undefined);
}

/** Synchronous check: true when every stylesheet URL is already loaded in the DOM. */
export function areStylesheetsLoaded(hrefs: string[]): boolean {
  for (const href of hrefs) {
    if (loadedSheets.has(href)) continue;
    const link = findLinkByHref(href);
    if (!link) return false;
    if (link.dataset.txLoaded === "1") {
      loadedSheets.add(href);
      continue;
    }
    try {
      if (link.sheet) {
        link.dataset.txLoaded = "1";
        loadedSheets.add(href);
        continue;
      }
    } catch {
      return false;
    }
    return false;
  }
  return true;
}

/** Wait for same-origin shell stylesheets declared in index.html (never blocks on slow external fonts). */
export function waitForInitialStylesheets(): Promise<void> {
  if (initialSheetsPromise) return initialSheetsPromise;
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).filter((link) => {
    const href = link.getAttribute("href") || "";
    if (!href || isExternalUrl(href)) return false;
    if (link.media === "print") return false;
    return true;
  });
  initialSheetsPromise = Promise.all(links.map((link) => waitForLink(link, link.getAttribute("href") || undefined))).then(
    () => undefined
  );
  return initialSheetsPromise;
}

/**
 * Remove conflicting stylesheets from the opposite group (portal <-> studio).
 * Call ONLY after the new group's stylesheets have finished loading to prevent FOUC.
 */
export function activateStyleGroup(activeGroup: StyleGroup): void {
  const dropGroup: StyleGroup = activeGroup === "studio" ? "portal" : "studio";
  const stale = document.querySelectorAll<HTMLLinkElement>(`link[data-tx-style="${dropGroup}"]`);
  for (const link of stale) {
    const href = link.getAttribute("href") || "";
    if (href) {
      loadedSheets.delete(href);
      sheetPromises.delete(href);
    }
    link.remove();
  }
}

/**
 * Ensures the exact existing TarvyX stylesheets are loaded in identical cascade order.
 * Returns `true` once all requested stylesheets are loaded. Shared portal CSS stays cached
 * across navigations so pages never flash unstyled or re-download stylesheets.
 */
export function useStylesheets(hrefs: string[], group: StyleGroup = "portal"): boolean {
  const key = `${group}:${hrefs.join("|")}`;
  const [ready, setReady] = useState<boolean>(() => areStylesheetsLoaded(hrefs));

  useEffect(() => {
    let active = true;
    if (areStylesheetsLoaded(hrefs)) {
      setReady(true);
      return;
    }
    setReady(false);
    void loadStylesheets(hrefs, group).then(() => {
      if (active) setReady(true);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return ready;
}

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useBodyClass(className: string) {
  useEffect(() => {
    if (!className) return;
    const classes = className.split(/\s+/).filter(Boolean);
    document.body.classList.add(...classes);
    return () => {
      document.body.classList.remove(...classes);
    };
  }, [className]);
}
