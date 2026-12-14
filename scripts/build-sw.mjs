// Builds dist/sw.js: bundles src/sw/sw.ts with the precache list (every file in dist) and a version hash injected.
// Runs after `vite build`. Also writes dist/precache-manifest.json (for scripts/check-dist.mjs and for humans).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { buildPrecache } from "../src/sw/precache.ts";

// fileURLToPath, not URL.pathname: the latter gives "/C:/..." on Windows and keeps %20 for spaces.
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = join(root, "dist");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

const entries = walk(dist).map((file) => ({
  url: "/" + relative(dist, file).split(sep).join("/"),
  hash: createHash("sha256").update(readFileSync(file)).digest("hex"),
}));
const precache = buildPrecache(entries);

await build({
  configFile: false,
  root,
  publicDir: false,
  logLevel: "warn",
  define: { __PRECACHE__: JSON.stringify(precache) },
  build: {
    outDir: dist,
    emptyOutDir: false,
    sourcemap: false,
    lib: { entry: "src/sw/sw.ts", formats: ["iife"], name: "cubeCoachSw", fileName: () => "sw.js" },
  },
});
writeFileSync(join(dist, "precache-manifest.json"), JSON.stringify(precache, null, 2) + "\n");
console.log(
  `sw.js built: version ${precache.version}, ${String(precache.urls.length)} precached URLs`,
);
