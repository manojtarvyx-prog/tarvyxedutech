export type PortalRole = "student" | "teacher" | "parent" | "admin";

const PORTAL_HOST_RE = /^(student|teacher|parent|admin)\.(tarvyxedutech\.tarvyxmindsystems\.com)$/i;

const SHARED_PREFIXES = [
  "/static/",
  "/aggie",
  "/favicon.ico",
  "/healthz",
  "/internal/",
  "/api/",
  "/account/",
  "/forgot-password",
  "/verify-otp",
  "/logout",
  "/robots.txt",
];

const SHARED_TEMPLATES = new Set([
  "verify_otp.html",
  "forgot_password.html",
  "set_password.html",
]);

export function currentPortal(): { role: PortalRole; base: string } | null {
  const m = PORTAL_HOST_RE.exec(window.location.hostname);
  if (!m) return null;
  return { role: m[1].toLowerCase() as PortalRole, base: m[2].toLowerCase() };
}

export function portalLoginPath(role: PortalRole): string {
  return role === "student" ? "/login" : `/${role}/login`;
}

export function portalUrl(role: PortalRole, path = "/", base?: string): string {
  const b = base || currentPortal()?.base;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (!b) return normalized;
  return `${window.location.protocol}//${role}.${b}${normalized}`;
}

export function portalRoleForPath(rawHref: string): PortalRole | null {
  let pathname = rawHref;
  if (/^https?:\/\//i.test(rawHref)) {
    try {
      pathname = new URL(rawHref).pathname;
    } catch {
      return null;
    }
  } else {
    pathname = rawHref.split("?")[0].split("#")[0] || "/";
  }
  if (pathname === "/") return null;
  if (SHARED_PREFIXES.some((p) => pathname.startsWith(p))) return null;
  for (const role of ["admin", "teacher", "parent"] as const) {
    if (pathname === `/${role}` || pathname.startsWith(`/${role}/`)) return role;
  }
  return "student";
}

export function portalRoleForTemplate(template: string): PortalRole | null {
  if (!template || SHARED_TEMPLATES.has(template)) return null;
  if (template === "__studio__" || template.startsWith("teacher_")) return "teacher";
  if (template.startsWith("parent_")) return "parent";
  if (template.startsWith("admin_")) return "admin";
  return "student";
}

/**
 * If currently on a portal subdomain (student./teacher./parent./admin.) and `rawHref`
 * belongs to a different portal, returns the full URL on the owning portal's subdomain.
 */
export function redirectUrlForWrongPortal(rawHref: string): string | null {
  const cur = currentPortal();
  if (!cur || !rawHref) return null;
  let u: URL;
  try {
    u = new URL(rawHref, window.location.origin);
  } catch {
    return null;
  }
  if (u.origin !== window.location.origin) return null;
  const owner = portalRoleForPath(u.pathname);
  if (!owner || owner === cur.role) return null;
  return `${window.location.protocol}//${owner}.${cur.base}${u.pathname}${u.search}${u.hash}`;
}

/** Same check after a response payload returns its template name. */
export function redirectUrlForWrongPortalTemplate(template: string, rawHref: string): string | null {
  const cur = currentPortal();
  if (!cur) return null;
  const owner = portalRoleForTemplate(template);
  if (!owner || owner === cur.role) return null;
  let u: URL;
  try {
    u = new URL(rawHref, window.location.origin);
  } catch {
    return null;
  }
  return `${window.location.protocol}//${owner}.${cur.base}${u.pathname}${u.search}${u.hash}`;
}

/** Resolves a portal link (e.g. "/teacher/login") to its full subdomain URL when subdomains are active. */
export function portalLinkHref(href: string): string {
  return redirectUrlForWrongPortal(href) || href;
}

/** Default login path matching the current portal subdomain (fallback: "/login"). */
export function currentPortalLoginPath(): string {
  const cur = currentPortal();
  return cur ? portalLoginPath(cur.role) : "/login";
}
