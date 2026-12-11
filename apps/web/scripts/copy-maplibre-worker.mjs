// Copies MapLibre's module worker (+ shared chunk) to /public so the bundler-independent URL resolves.
import fs from "node:fs";
const src = "node_modules/maplibre-gl/dist/";
fs.mkdirSync("public/maplibre", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) if (fs.existsSync(src + f)) fs.copyFileSync(src + f, "public/maplibre/" + f);
