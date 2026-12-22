/**
 * The Teaching Studio's single data layer. Every call goes to the TarvyX app's
 * Teacher API (/teacher/api/studio/...) using the Teacher Portal's own sign-in
 * cookie, so there is no separate login or token.
 */
const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
const BASE = `${API_BASE}/teacher/api/studio`;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request(path: string, { method = "GET", body, signal }: { method?: string; body?: any; signal?: AbortSignal } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      credentials: API_BASE ? "include" : "same-origin",
      headers: body !== undefined && !(body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e.name === "AbortError") throw e;
    throw new ApiError("You seem to be offline. Check your internet connection and try again.", 0);
  }
  if (res.status === 401) {
    // Session ended: back to the Teacher Portal sign-in.
    window.location.assign("/teacher/login");
    throw new ApiError("Please sign in again.", 401);
  }
  if (!res.ok) {
    let message = `Something went wrong (${res.status}).`;
    try {
      const data = await res.json();
      if (data?.password_required) window.location.assign("/account/set-password?role=teacher");
      if (data?.error) message = data.error;
    } catch {
      /* not JSON */
    }
    throw new ApiError(message, res.status);
  }
  return res.status === 204 ? null : res.json();
}

const q = (params: Record<string, any>) => {
  const s = new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== "all")
      .map(([k, v]) => [k, String(v)])
  );
  const str = s.toString();
  return str ? `?${str}` : "";
};

export const api = {
  bootstrap: () => request("/bootstrap"),
  overview: () => request("/overview"),
  updateTeacher: (patch) => request("/me", { method: "PATCH", body: patch }),

  getStudents: ({ classId }: { classId?: any } = {}) => request(`/students${q({ class_id: classId })}`),
  getStudent: (id) => request(`/students/${id}`),
  award: (id, data) => request(`/students/${id}/award`, { method: "POST", body: data }),
  addNote: (id, data) => request(`/students/${id}/notes`, { method: "POST", body: data }),
  deleteNote: (id, noteId) => request(`/students/${id}/notes/${noteId}`, { method: "DELETE" }),
  answerDoubt: (id, answer) => request(`/doubts/${id}/answer`, { method: "POST", body: { answer } }),
  getSchedule: () => request("/schedule"),
  getAnnouncements: () => request("/announcements"),

  getAssignments: ({ classId }: { classId?: any } = {}) => request(`/assignments${q({ class_id: classId })}`),
  getAssignment: (id) => request(`/assignments/${encodeURIComponent(id)}`),
  createAssignment: (data, file) => {
    if (!file) return request("/assignments", { method: "POST", body: data });
    const fd = new FormData();
    fd.append("data", JSON.stringify(data));
    fd.append("file", file);
    return request("/assignments", { method: "POST", body: fd });
  },
  deleteAssignment: (id) => request(`/assignments/${encodeURIComponent(id)}`, { method: "DELETE" }),
  reviewProject: (id, data) => request(`/assignments/${encodeURIComponent(id)}/review`, { method: "POST", body: data }),

  getExams: () => request("/exams"),
  getExam: (id) => request(`/exams/${id}`),
  gradeExam: (exam, attempt, grades) => request(`/exams/${exam}/attempts/${attempt}/grade`, { method: "POST", body: grades }),
  createExam: (data) => request("/exams", { method: "POST", body: data }),
  deleteExam: (id) => request(`/exams/${id}`, { method: "DELETE" }),

  getAttendance: (date) => request(`/attendance${q({ d: date })}`),
  submitAttendance: (data) => request("/attendance", { method: "POST", body: data }),

  listBoards: () => request("/boards"),
  getBoard: (id) => request(`/boards/${encodeURIComponent(id)}`),
  createBoard: (data) => request("/boards", { method: "POST", body: data }),
  updateBoard: (id: any, data: any, opts?: any) => request(`/boards/${encodeURIComponent(id)}`, { method: "PATCH", body: data, ...opts }),
  deleteBoard: (id) => request(`/boards/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

/** Where the classic Teacher Portal pages live. */
export const PORTAL = {
  home: "/teacher/studio",
  analytics: "/teacher/ptm?tab=analytics",
  attendance: "/teacher/attendance",
  profile: "/teacher/profile",
  helpdesk: "/teacher/helpdesk",
  logout: "/teacher/logout",
  student: (id) => `/teacher/ptm?student_id=${id}&tab=students`,
};
