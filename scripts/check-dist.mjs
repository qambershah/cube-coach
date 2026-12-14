// Fails the build if the output could not run under our strict CSP (no inline script/style/handlers).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const html = readFileSync(join(dist, "index.html"), "utf8");
const problems = [];
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push("inline <script>");
if (/<style[\s>]/i.test(html)) problems.push("inline <style>");
if (/\sstyle\s*=/i.test(html)) problems.push("style= attribute");
if (/\son[a-z]+\s*=/i.test(html)) problems.push("inline event handler");
if (/https?:\/\//i.test(html)) problems.push("external URL in index.html");
for (const f of readdirSync(join(dist, "assets"))) {
  if (!/\.(js|css)$/.test(f)) continue;
  const text = readFileSync(join(dist, "assets", f), "utf8");
  if (
    /\binnerHTML\b|\bouterHTML\b|\binsertAdjacentHTML\b|\beval\(|new Function\(|document\.write|\bsrcdoc\b/.test(
      text,
    )
  )
    problems.push(`${f}: html/eval sink`);
}

// Offline support: the worker and its precache manifest must exist and agree with what was built.
if (!existsSync(join(dist, "sw.js"))) problems.push("sw.js missing");
else {
  const sw = readFileSync(join(dist, "sw.js"), "utf8");
  if (/\bimportScripts\b|\beval\(|new Function\(/.test(sw))
    problems.push("sw.js: importScripts/eval");
  if (/skipWaiting\(\)/.test(sw) && !/SKIP_WAITING/.test(sw))
    problems.push("sw.js: skipWaiting without the update prompt");
}
if (!existsSync(join(dist, "precache-manifest.json")))
  problems.push("precache-manifest.json missing");
else {
  const manifest = JSON.parse(readFileSync(join(dist, "precache-manifest.json"), "utf8"));
  const urls = manifest.urls ?? [];
  if (!manifest.version || urls.length === 0) problems.push("precache manifest empty");
  for (const required of ["/", "/index.html", "/manifest.webmanifest"])
    if (!urls.includes(required)) problems.push(`precache lacks ${required}`);
  for (const u of urls) {
    if (u !== "/" && !existsSync(join(dist, u))) problems.push(`precache lists missing file ${u}`);
  }
  if (urls.some((u) => u.endsWith(".map") || u === "/sw.js"))
    problems.push("precache includes sw.js or a source map");
  const sw = existsSync(join(dist, "sw.js")) ? readFileSync(join(dist, "sw.js"), "utf8") : "";
  if (manifest.version && !sw.includes(manifest.version))
    problems.push("sw.js does not embed the manifest version");
}
if (problems.length > 0) {
  console.error("dist check failed:\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log("dist check ok");
