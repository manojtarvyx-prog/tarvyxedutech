// Copies Excalidraw's self-hosted fonts into client/public/teacher/studio/fonts
// after `vite build` so whiteboards never fetch fonts from an external CDN.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fontsSrc = join(here, "../node_modules/@excalidraw/excalidraw/dist/prod/fonts");
const fontsOut = join(here, "../public/teacher/studio/fonts");

if (existsSync(fontsSrc)) {
  if (existsSync(fontsOut)) rmSync(fontsOut, { recursive: true });
  mkdirSync(fontsOut, { recursive: true });
  for (const name of readdirSync(fontsSrc)) {
    cpSync(join(fontsSrc, name), join(fontsOut, name), { recursive: true });
  }
  console.log("fonts  -> client/public/teacher/studio/fonts");
} else {
  console.log("fonts  -> skipped (@excalidraw/excalidraw not installed)");
}
