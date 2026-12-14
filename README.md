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

Status: deployed from `main` after approval; the camera scan and installation still need real-phone testing.
Plan: [PLAN.md](PLAN.md). Presenting the project: [docs/walkthrough.md](docs/walkthrough.md).

## Develop

Requires Node 24 LTS (`.nvmrc`).

```sh
npm ci
npm run dev        # local dev server
npm run check      # typecheck, lint, format, tests, build (same as CI)
```

## Offline / PWA

Cube Coach can be installed (it has a web manifest and icons) and keeps working with no network after the first visit.

- A small hand-written service worker (`src/sw/`, built to `dist/sw.js` by `scripts/build-sw.mjs`) precaches the built
  files under a cache named after a hash of their names and contents. Static files are served cache-first; page
  loads try the network first and fall back to the cached app shell when offline. Old caches are deleted when a new
  version activates.
- Updates never swap in silently: when a new version has installed, a small "Update available" banner offers
  **Reload** (or **Later**). Only that click makes the new worker take over.
- The worker is registered in production builds only. `public/_headers` serves `sw.js`, `index.html` and the manifest
  with `Cache-Control: no-cache` and allows `worker-src 'self'`; the page registers the worker through a named Trusted
  Types policy because the CSP requires Trusted Types.
- Limits: you need to open the app once online first; the camera scan does not go through the worker (it uses
  `getUserMedia`) and still needs HTTPS and permission, but works offline; there is no background sync; an installed
  copy only updates when you open the app and accept the banner; iOS may evict site data after a period of disuse.
  The precache is the whole app (~0.2 MB), so there is no partial-offline mode.

## Layout

- `src/core/` pure cube logic (state, moves, validation, solvers); no DOM, compiled with `lib: ES2022` only
- `src/` UI (from P3)
- `src/sw/` the service worker and its pure helpers (no DOM); `src/pwa/` page-side registration
- `test/` Vitest unit and property tests
- `public/_headers` security headers (CSP etc.) for the static host

## Tests

- `npm test` unit + property tests (Vitest; UI logic under happy-dom)
- `HEAVY=1 npm run test:heavy` 5,000-state solver soak test
- `npm run e2e` Playwright end-to-end tests on a phone and a desktop viewport, run against the built app
  under the production Content-Security-Policy (uses the Chrome already installed; also runs axe accessibility checks)
