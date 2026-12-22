import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Excalidraw falls back to the esm.sh CDN for fonts. The site's security policy blocks
// outside font hosts, so point that fallback at the Studio's own copy instead.
const selfHostExcalidrawFonts = {
  name: "self-host-excalidraw-fonts",
  transform(code, id) {
    if (!id.includes("@excalidraw/excalidraw") || !code.includes("ASSETS_FALLBACK_URL")) return null;
    const out = code.replace(
      /`https:\/\/esm\.sh\/\$\{[\w$]+\.PKG_NAME\?`[^`]*`:"@excalidraw\/excalidraw"\}\/dist\/prod\/`/,
      "`${window.location.origin}/teacher/studio/`"
    );
    if (out === code) this.warn("Excalidraw font fallback not found: fonts may try esm.sh");
    return { code: out, map: null };
  },
};

export default defineConfig({
  base: "/teacher/studio/",
  plugins: [react(), selfHostExcalidrawFonts],
  build: {
    outDir: "dist/teacher/studio",
    emptyOutDir: true,
    chunkSizeWarningLimit: 2600, // the whiteboard (Excalidraw) is its own lazy-loaded chunk
    rollupOptions: {
      output: {
        manualChunks: { react: ["react", "react-dom", "react-router-dom"] },
      },
    },
  },
  server: {
    port: 5174,
    // npm run dev: talk to the FastAPI app running on your PC (python server.py)
    proxy: {
      "/teacher/api": process.env.BACKEND_URL || "http://127.0.0.1:8000",
      "/teacher/login": process.env.BACKEND_URL || "http://127.0.0.1:8000",
      "/teacher/logout": process.env.BACKEND_URL || "http://127.0.0.1:8000",
      "/static": process.env.BACKEND_URL || "http://127.0.0.1:8000",
    },
  },
});
