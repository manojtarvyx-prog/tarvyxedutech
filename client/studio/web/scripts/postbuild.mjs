import { cpSync, mkdirSync, writeFileSync } from "node:fs";

const studio = "dist/teacher/studio";
cpSync("node_modules/@excalidraw/excalidraw/dist/prod/fonts", studio + "/fonts", { recursive: true });
const output = ".vercel/output";
mkdirSync(output, { recursive: true });
cpSync("dist", output + "/static", { recursive: true });
writeFileSync(output + "/config.json", JSON.stringify({
  version: 3,
  routes: [
    { handle: "filesystem" },
    { src: "^/teacher/studio(?:/.*)?$", dest: "/teacher/studio/index.html" }
  ]
}, null, 2));
