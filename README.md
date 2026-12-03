# Cube Coach (working name)

A browser app that teaches you to solve the twisty cube you are holding: enter it by tapping colours or with the
camera, follow animated step-by-step guidance from any stage, then time your solves. Runs entirely in the browser:
no accounts, no tracking, camera frames never leave the device.

## What it does

- **Learn**: enter the cube you are holding (tap colours, or scan with the camera: on-device, nothing uploaded), get
  step-by-step beginner guidance for a 3x3 with animated moves on a 3D cube.
- **Timer**: hold-to-arm stopwatch, scrambles for 2x2 to 7x7, best/mean/ao5/ao12, +2/DNF, badges. Saved only in your browser.
- **Challenge**: solve a scrambled virtual 3x3 against the clock with three costly hints.

Everything runs in the browser: no accounts, no tracking, no server.

Status: feature-complete first version; needs real-phone testing of the camera scan and a public deploy.
Plan: [PLAN.md](PLAN.md).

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
