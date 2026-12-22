/** Local date as "YYYY-MM-DD" (toISOString would use UTC and be a day off in India before 5:30 AM). */
export function toLocalISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
// ── School clock ────────────────────────────────────────────────────────────
// Timetable times and attendance dates are the SCHOOL's (e.g. India, IST), so "today"
// and "is this class live?" are worked out on the school's clock, not this device's.
let SCHOOL_TZ = (typeof document !== "undefined" && (document.querySelector('meta[name="school-tz"]') as HTMLMetaElement | null)?.content) || "Asia/Kolkata";
export const setSchoolTz = (tz) => {
  if (tz) SCHOOL_TZ = tz;
};
export const getSchoolTz = () => SCHOOL_TZ;
const DAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
/** {iso, day (1=Mon..7=Sun), mins} for right now on the school's clock. */
export function schoolNow(now = new Date()) {
  const p: Record<string, string> = {};
  new Intl.DateTimeFormat("en-GB", {
    timeZone: SCHOOL_TZ, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).forEach((x) => (p[x.type] = x.value));
  return { iso: `${p.year}-${p.month}-${p.day}`, day: DAYS[p.weekday], mins: (+p.hour % 24) * 60 + +p.minute };
}
export const todayISO = () => schoolNow().iso;
export const schoolDay = () => schoolNow().day;
/** True when this device is in a different time zone from the school. */
export function awayFromSchool() {
  const off = (tz: string) => {
    const p: Record<string, string> = {};
    const d = new Date();
    new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d).forEach((x) => (p[x.type] = x.value));
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  };
  try {
    return off(SCHOOL_TZ) !== off(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return false;
  }
}

// "YYYY-MM-DD" parsed as a local date (new Date("2026-12-03") would be UTC midnight).
const parseLocal = (iso) => (typeof iso === "string" && iso.length === 10 ? new Date(`${iso}T00:00:00`) : new Date(iso));

export function formatDate(iso: any, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
  if (!iso) return "—";
  return parseLocal(iso).toLocaleDateString("en-IN", opts);
}

/** "Today", "Tomorrow", "in 3 days", "2 days ago". */
export function relativeDay(iso) {
  if (!iso) return "No due date";
  const ms = parseLocal(iso).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0);
  const days = Math.round(ms / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

export function timeAgo(ts) {
  if (typeof ts === "string") ts = new Date(ts.includes("T") || ts.endsWith("Z") ? ts : ts.replace(" ", "T") + "Z").getTime();
  if (!ts || Number.isNaN(ts)) return "";
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(ts).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good Morning" : h < 17 ? "Good Afternoon" : "Good Evening";
}

export const initials = (name = "") =>
  name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");

export const pct = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

/** Compares "HH:MM" strings to the current time. */
export function periodStatus(start, end) {
  if (!start || !end) return "upcoming";
  const cur = schoolNow().mins; // the school's clock
  const toMin = (t) => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
  if (cur < toMin(start)) return "upcoming";
  if (cur > toMin(end)) return "done";
  return "live";
}

export function downloadCSV(filename, rows) {
  const csv = rows
    .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  // BOM so Excel opens Indian names / ₹ correctly
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  a.click();
  URL.revokeObjectURL(url);
}

/** Who needs a teacher's attention. Missing data never counts against a student. */
export function studentStatus(s) {
  const lowAtt = s.attendance != null && s.sessions >= 3 && s.attendance < 75;
  const lowScore = s.avgScore != null && s.avgScore < 50;
  const lowHw = s.homework != null && s.homeworkTotal >= 3 && s.homework < 40;
  if (lowAtt || lowScore || lowHw) {
    const why = [lowAtt && "low attendance", lowScore && "low test scores", lowHw && "homework missing"].filter(Boolean).join(", ");
    return { key: "risk", label: "Needs attention", tone: "danger", why };
  }
  if ((s.avgScore != null && s.avgScore >= 85) || (s.avgScore == null && s.homework != null && s.homeworkTotal >= 3 && s.homework >= 90 && (s.attendance ?? 100) >= 90))
    return { key: "top", label: "Top performer", tone: "success", why: "" };
  return { key: "ok", label: "On track", tone: "info", why: "" };
}

/** Status of a piece of work: open, waiting for the teacher's review, or completed. */
export function workStatus(a) {
  const toReview = a.submitted - a.graded;
  if (toReview > 0) return { key: "grading", label: "To review", tone: "warning" };
  const allIn = a.total > 0 && a.submitted >= a.total;
  const past = a.dueDate && a.dueDate < todayISO();
  if (a.type === "Project" ? a.total > 0 && a.graded >= a.total : allIn || past) return { key: "done", label: "Completed", tone: "success" };
  return { key: "open", label: "Open", tone: "info" };
}

// ── Joining an online class ─────────────────────────────────────────────────
/** Join opens this many minutes before a class starts (same rule as the other portals). */
export const EARLY_JOIN_MIN = 10;
const hm = (t) => {
  const [h, m] = String(t || "").split(":").map(Number);
  return Number.isFinite(h) ? h * 60 + (m || 0) : null;
};
/** Minutes from now (school clock) until this weekly period next starts: negative while it is on. */
export function minutesUntil(p, now = schoolNow()) {
  const s = hm(p.start), e = hm(p.end) ?? (s == null ? null : s + 60);
  if (s == null || !p.day) return null;
  let diff = (p.day - now.day + 7) % 7;
  if (diff === 0 && now.mins >= e) diff = 7;          // today's class is over: next week
  return diff * 1440 + s - now.mins;
}
/** { state: "live" | "soon" | "later", joinable, opensAt, minutes } for a period. */
export function joinInfo(p, now = schoolNow()) {
  const m = minutesUntil(p, now);
  if (m == null) return { state: "later", joinable: false, minutes: null };
  const live = m <= 0;
  const joinable = !!(p.online && p.meetingLink) && m <= EARLY_JOIN_MIN;
  const o = (hm(p.start) - EARLY_JOIN_MIN + 1440) % 1440;
  const opensAt = `${String(Math.floor(o / 60)).padStart(2, "0")}:${String(o % 60).padStart(2, "0")}`;
  return { state: live ? "live" : m <= EARLY_JOIN_MIN ? "soon" : "later", joinable, opensAt, minutes: m };
}
/** "in 25 min", "in 2 h 5 min", "tomorrow at 09:00", "Thu at 16:30". */
export function startsIn(p, minutes) {
  if (minutes <= 0) return "Live now";
  if (minutes < 60) return `Starts in ${minutes} min`;
  if (minutes < 12 * 60) {
    const h = Math.floor(minutes / 60), m = minutes % 60;
    return `Starts in ${h} h${m ? ` ${m} min` : ""}`;
  }
  const days = Math.floor((minutes + schoolNow().mins) / 1440);
  const names = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return days === 0 ? `Today at ${p.start}` : days === 1 ? `Tomorrow at ${p.start}` : `${names[p.day]} at ${p.start}`;
}
