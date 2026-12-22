import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { sep } from "node:path";

const origin = (process.env.BACKEND_URL || "").trim().replace(/\/+$/, "");
if (!origin.startsWith("https://") || new URL(origin).origin !== origin) {
  throw Error("Set BACKEND_URL to the FastAPI HTTPS origin without a path");
}
if (process.env.VITE_API_BASE_URL) throw Error("Unset VITE_API_BASE_URL for same-origin routing");

const out = ".vercel/output";
mkdirSync(out, { recursive: true });
cpSync("dist", out + "/static", { recursive: true });
if (existsSync("public/teacher/studio/fonts")) {
  cpSync("public/teacher/studio/fonts", out + "/static/teacher/studio/fonts", { recursive: true });
}
if (existsSync("static")) {
  cpSync("static", out + "/static/static", {
    recursive: true,
    filter: (src) => {
      const normalized = src.split(sep).join("/");
      return !/(?:^|\/)static\/uploads(?:\/|$)/.test(normalized)
        && !/(?:^|\/)static\/audio\/intro_cache(?:\/|$)/.test(normalized);
    },
  });
}
if (existsSync("static/img/brand/favicon.ico")) {
  cpSync("static/img/brand/favicon.ico", out + "/static/favicon.ico");
}

const backend = { src: "^/(.*)$", dest: origin + "/$1" };
const routes = [
  { ...backend, methods: ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"] },
  { ...backend, has: [{ type: "header", key: "x-tarvyx-spa", value: "1" }] },
  { ...backend, src: "^/static/uploads/(.*)$" },
  { ...backend, src: "^/static/audio/intro_cache/(.*)$" },
  { ...backend, src: "^/((?:api|teacher/api|parent/api|healthz|aitutor|internal)(?:/.*)?)$" },
  { ...backend, src: "^/((?:.*(?:export|download).*|(?:.*/)?logout/?))$" },
  {
    src: "^/assets/(.*)$",
    headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    continue: true,
  },
  {
    src: "^/teacher/studio/fonts/(.*)$",
    headers: {
      "Cache-Control": "public, max-age=2592000, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": "*",
    },
    continue: true,
  },
  {
    src: "^/static/(?:css|js|img|audio|models|videos)/(.*)$",
    headers: { "Cache-Control": "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=604800" },
    continue: true,
  },
  { handle: "filesystem" },
  { src: "^/.*$", dest: "/index.html" },
];
writeFileSync(out + "/config.json", JSON.stringify({ version: 3, routes }, null, 2));
