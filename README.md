# Cube Coach (working name)

A browser app that teaches you to solve the twisty cube you are holding: enter it by tapping colours or with the
camera, follow animated step-by-step guidance from any stage, then time your solves. Runs entirely in the browser:
no accounts, no tracking, camera frames never leave the device.

Status: early development. Plan: [PLAN.md](PLAN.md).

## Develop

Requires Node 24 LTS (`.nvmrc`).

```sh
npm ci
npm run dev        # local dev server
npm run check      # typecheck, lint, format, tests, build (same as CI)
```

## Layout

- `src/core/` pure cube logic (state, moves, validation, solvers); no DOM, compiled with `lib: ES2022` only
- `src/` UI (from P3)
- `test/` Vitest unit and property tests
- `public/_headers` security headers (CSP etc.) for the static host

## Tests

- `npm test` unit + property tests (Vitest; UI logic under happy-dom)
- `HEAVY=1 npm run test:heavy` 5,000-state solver soak test
- `npm run e2e` Playwright end-to-end tests on a phone and a desktop viewport, run against the built app
  under the production Content-Security-Policy (uses the Chrome already installed; also runs axe accessibility checks)
