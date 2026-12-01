import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    // No inline polyfill script, so the CSP can forbid inline scripts.
    modulePreload: { polyfill: false },
    sourcemap: true,
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
