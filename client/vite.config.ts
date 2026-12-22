import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Keep Excalidraw font fallback self-hosted so the site's CSP is never violated.
const selfHostExcalidrawFonts = {
  name: "self-host-excalidraw-fonts",
  transform(code: string, id: string) {
    if (!id.includes("@excalidraw/excalidraw") || !code.includes("ASSETS_FALLBACK_URL")) return null;
    const out = code.replace(
      /`https:\/\/esm\.sh\/\$\{[\w$]+\.PKG_NAME\?`[^`]*`:"@excalidraw\/excalidraw"\}\/dist\/prod\/`/,
      "`${window.location.origin}/teacher/studio/`"
    );
    if (out === code) this.warn("Excalidraw font fallback not found: fonts may try esm.sh");
    return { code: out, map: null };
  },
};

const BACKEND = process.env.BACKEND_URL || "http://127.0.0.1:8000";

export default defineConfig({
  base: "/",
  define: { "import.meta.env.SPLIT_STUDIO": JSON.stringify(Boolean(process.env.VERCEL || process.env.BACKEND_URL)) },
  publicDir: false,
  plugins: [react(), selfHostExcalidrawFonts],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2600,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          charts: ["chart.js"],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "^/(static|api|teacher/api|parent/api|favicon\\.ico|healthz|internal|aitutor/chat|aitutor/health|aitutor/intro-audio|aitutor/intro-seen|exam/.*/submit)": {
        target: BACKEND,
        changeOrigin: false,
      },
      "^/": {
        target: BACKEND,
        changeOrigin: false,
        bypass(req) {
          // Only proxy SPA data requests (X-TarvyX-SPA: 1) or non-GET form submits / file downloads
          if (req.headers["x-tarvyx-spa"] === "1") return null;
          if (req.method && req.method !== "GET" && req.method !== "HEAD") return null;
          const url = req.url || "";
          if (/export|download|\/logout$/.test(url)) return null;
          return req.url;
        },
      },
    },
  },
});
