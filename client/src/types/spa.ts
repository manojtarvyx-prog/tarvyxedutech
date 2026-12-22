export interface SpaGlobals {
  asset_v: string;
  school_tz: string;
  school_tz_short: string;
  ai_tutor_on: boolean;
  email_ready: boolean;
  avatar_ids: string[];
  moods: Record<string, [string, string] | string[]>;
}

export interface SpaPayload<T = Record<string, any>> {
  template: string;
  path: string;
  query: string;
  context: T;
  globals: SpaGlobals;
}

export const DEFAULT_GLOBALS: SpaGlobals = {
  asset_v: "3.20.1",
  school_tz: "Asia/Kolkata",
  school_tz_short: "IST",
  ai_tutor_on: false,
  email_ready: false,
  avatar_ids: ["fox", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8", "a9", "a10", "a11", "a12"],
  moods: {},
};

export function avatarSrc(code: string | null | undefined, avatarIds = DEFAULT_GLOBALS.avatar_ids): string | null {
  if (!code) return null;
  return avatarIds.includes(code) ? `/static/img/avatars/${code}.png` : null;
}

export function avatarFullSrc(code: string | null | undefined, avatarIds = DEFAULT_GLOBALS.avatar_ids): string | null {
  if (!code) return null;
  return avatarIds.includes(code) ? `/static/img/avatars/${code}_full.png` : null;
}

export function moodLabel(code: string | null | undefined, moods: SpaGlobals["moods"]): string {
  const m = code ? moods[code] : undefined;
  return m ? String(m[0] ?? "") : "";
}

export function moodIcon(code: string | null | undefined, moods: SpaGlobals["moods"]): string {
  const m = code ? moods[code] : undefined;
  return m ? String(m[1] ?? "smile") : "smile";
}

export function safeText(v: any, fallback = ""): string {
  if (v === null || v === undefined) return fallback;
  return String(v);
}

export function isSafeHref(url: string | null | undefined): boolean {
  if (!url) return false;
  const s = url.trim().toLowerCase();
  return s.startsWith("/") || s.startsWith("http://") || s.startsWith("https://") || s.startsWith("mailto:") || s.startsWith("tel:");
}
