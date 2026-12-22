import { cpSync, mkdirSync, writeFileSync } from "node:fs";

const origin = (process.env.BACKEND_URL || "").trim().replace(/\/+$/, "");
if (!origin.startsWith("https://") || new URL(origin).origin !== origin) {
  throw Error("Set BACKEND_URL to the FastAPI HTTPS origin without a path");
}
if (process.env.VITE_API_BASE_URL) throw Error("Unset VITE_API_BASE_URL for same-origin routing");

const out = ".vercel/output";
mkdirSync(out, { recursive: true });
cpSync("dist", out + "/static", { recursive: true });
cpSync("public/teacher/studio/fonts", out + "/static/teacher/studio/fonts", { recursive: true });

const backend = { src: "^/(.*)$", dest: origin + "/$1" };
const routes = [
  { ...backend, methods: ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"] },
  { ...backend, has: [{ type: "header", key: "x-tarvyx-spa", value: "1" }] },
  { ...backend, src: "^/((?:static|api|teacher/api|parent/api|healthz|favicon[.]ico|aitutor|internal)(?:/.*)?)$" },
  { ...backend, src: "^/((?:.*(?:export|download).*|(?:.*/)?logout/?))$" },
  { handle: "filesystem" },
  { src: "^/.*$", dest: "/index.html" },
];
writeFileSync(out + "/config.json", JSON.stringify({ version: 3, routes }, null, 2));
