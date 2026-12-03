// Fails the build if the output could not run under our strict CSP (no inline script/style/handlers).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
const html = readFileSync(join(dist, "index.html"), "utf8");
const problems = [];
if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) problems.push("inline <script>");
if (/<style[\s>]/i.test(html)) problems.push("inline <style>");
if (/\sstyle\s*=/i.test(html)) problems.push("style= attribute");
if (/\son[a-z]+\s*=/i.test(html)) problems.push("inline event handler");
if (/https?:\/\//i.test(html.replace(/<!--[\s\S]*?-->/g, "")))
  problems.push("external URL in index.html");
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
if (problems.length > 0) {
  console.error("dist check failed:\n - " + problems.join("\n - "));
  process.exit(1);
}
console.log("dist check ok");
