import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

/** The `/*` block of public/_headers, so the preview server (and e2e tests) run under the real CSP. */
function siteHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  let inGlobal = false;
  for (const line of readFileSync(new URL("./public/_headers", import.meta.url), "utf8").split(
    "\n",
  )) {
    if (line.trim() === "") inGlobal = false;
    else if (!line.startsWith(" ")) inGlobal = line.trim() === "/*";
    else if (inGlobal) {
      const i = line.indexOf(":");
      if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
  return out;
}

export default defineConfig({
  build: {
    // No inline polyfill script, so the CSP can forbid inline scripts.
    modulePreload: { polyfill: false },
    sourcemap: "hidden",
  },
  preview: { headers: siteHeaders() },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // The solver and camera simulations are CPU-heavy; a busy machine must not turn them into flaky failures.
    testTimeout: 30_000,
  },
});
