import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");

/** The indented header lines under one path rule. */
function rule(path: string): string[] {
  const lines = headers.split("\n");
  const start = lines.indexOf(path);
  if (start < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (!l.startsWith(" ")) break;
    out.push(l.trim());
  }
  return out;
}

describe("public/_headers", () => {
  it("serves the worker and the app shell revalidated, so a deploy is noticed", () => {
    expect(rule("/sw.js")).toContain("Cache-Control: no-cache");
    expect(rule("/index.html")).toContain("Cache-Control: no-cache");
    // The shell is requested as "/" (Cloudflare redirects /index.html there), and rules match the request path.
    expect(rule("/")).toContain("Cache-Control: no-cache");
  });
  it("lets the worker and manifest load under the CSP, still same-origin only", () => {
    const csp = rule("/*").find((l) => l.startsWith("Content-Security-Policy")) ?? "";
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("require-trusted-types-for 'script'");
  });
});
