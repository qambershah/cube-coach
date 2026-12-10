# Cube trainer: plan (v3, 2026-12-01; v2 + user's new requirements, pending Opus review)

Working name: **Cube Coach** (placeholder; never "Rubik's"). Brief: `PLAN-BRIEF.md`.

## New requirements (user, 2026-12-01, v3)

- **Public + shareable + scales**: other people must be able to try it from a link; handle demand.
- **Any NxN cube**: 2x2, 3x3, 4x4 ... 6x6+ ("whatever they have").
- **Tap-colour and camera input always visible/available** in the UI.
- **Challenge mode**: limited hints only (later phase).
- Highly performant, secure, industry best practice, proper testing (unit, property, e2e, CI).
- Start small, phase by phase; more features will come.

## 0. Decisions (user OK'd defaults 2026-12-01; v3 changes marked)

| #       | Decision         | Default                                                                                                                                                                                                                                                                                                             | Why                                                                                                                                                         |
| ------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1 (v3) | Hosting          | **Static site on a CDN**: Cloudflare Pages (free, global CDN, unlimited bandwidth, private repo OK, custom domain later). GitHub Pages as alternative (needs public repo). Artifact only for private previews.                                                                                                      | No backend at runtime, so a CDN scales with no servers; HTTPS for the camera; nothing exposed on the homelab. Strict CSP + security headers via `_headers`. |
| D2      | 3D view          | **CSS 3D transforms**, DOM cubies, no library, up to ~5x5; **re-check at 6x6+** (6x6 = 218 cubies, 7x7 = 290) with a perf budget; fall back to a canvas/WebGL renderer (three.js, bundled, not CDN) if CSS misses 60 fps on a mid phone.                                                                            | Native tap + highlight; measured, not guessed.                                                                                                              |
| D3      | Solver           | Own rule-based teaching solvers: 3x3 LBL first; 2x2 (corners); NxN by **reduction** (centres → edge pairing → 3x3 + parity algs) in later phases.                                                                                                                                                                   | Teachable steps + stage detection.                                                                                                                          |
| D4      | Scrambles        | Random-move (3x3: 25; NxN: WCA-like lengths), no repeated face/axis                                                                                                                                                                                                                                                 | No solver tables.                                                                                                                                           |
| D5      | Method           | 3x3 layer by layer, white first, yellow last, 7 steps                                                                                                                                                                                                                                                               | Most common beginner method.                                                                                                                                |
| D6 (v3) | Stack + tests    | **TypeScript (strict) + Vite + Vitest** (unit + property via fast-check) + **Playwright** e2e (mobile viewport) + ESLint/Prettier; **GitHub Actions CI** (typecheck, lint, test, build, npm audit); pinned lockfile; Dependabot. Needs **Node 22/24 LTS** (machine has 17 in /usr/local and 18 from apt, both EOL). | Industry standard, small deps, fast builds.                                                                                                                 |
| D7      | Storage          | localStorage, every read/write in try/catch; app works if it is empty or throws                                                                                                                                                                                                                                     | No accounts. UI says data is per-browser.                                                                                                                   |
| D8 (v3) | Architecture     | Pure, framework-free core (`src/core`: state, moves, validation, solvers) with no DOM; UI layer separate (vanilla TS or a small framework like Preact/Lit, decided in P3). Solvers run in a Web Worker for big cubes.                                                                                               | Testable in Node, fast, UI swappable.                                                                                                                       |
| D9 (v3) | Privacy/security | No cookies, no analytics in v1 (later: cookieless, e.g. Cloudflare Web Analytics), camera frames never leave the device, CSP `default-src 'self'`, no third-party scripts at runtime, SRI not needed (all bundled).                                                                                                 | Secure by default.                                                                                                                                          |

## 1. State model

- **Facelets**: 54-char string, Kociemba order U R F D L B, 9 each. **Reading order per face documented and tested** (traps: B is read as seen from behind, i.e. R side on its left; D is read with F at the top). Golden test: one known scramble's facelet string checked against a reference (cubejs used in the test only, or a hand-verified string).
- **Colours are abstract** ids; the scheme (which colour is opposite which, corner handedness) is derived from the 6 centres. Tips name colours from the scheme, never assume white/yellow are opposite.
- **Cubie form** (cp, co, ep, eo) with fixed centres. Moves: U R F D L B (', 2) only. **No M/E/S.**
- **Whole-cube turns (x, y, z) are a frame relabel** (face↔colour map + view rotation), not a state change.
- Tests: move identities (X⁴ = id, (R U)¹⁰⁵ = id, sexy⁶ = id), facelet/cubie agreement after random sequences.

## 2. Validation (piece-level first, so the first error names a sticker)

Colour counts are shown live in the input UI as a counter, not as the first error.

1. All stickers filled; 6 distinct centres.
2. Each **edge**: 2 colours of adjacent centres (not same, not opposite) → highlight that edge.
3. Each **corner**: compute the 8 expected corners from the centres in clockwise order; colour set right but order reversed → "mirror: two stickers swapped" → highlight; unknown set → "can't exist".
4. Duplicate / missing pieces → name both.
5. Colour counts == 9 (by now usually already explained).
6. Edge flip sum even; corner twist sum % 3 == 0; corner parity == edge parity. These can't point at a sticker: message "a face was probably entered rotated, or the cube was reassembled".
7. **Auto-fix suggestion**: if piece checks fail, try 90°/180° rotations of the face with most errors; if one makes the cube valid, offer "did you mean this?".
   Camera input: also highlight low-confidence stickers first.

## 3. Frame (how the user holds the cube)

- Input: the user enters the net with whatever faces them as F and whatever is on top as U (suggest white on top, green in front).
- Stage predicates are **frame-independent** (found via centres). The solver picks the hold each stage needs and emits an explicit **turn-the-cube step** when the current hold differs:
  - stage 1 (cross): white on top (easiest to see); before stage 2: **z2** ("turn the cube over left-to-right: white at the bottom, keep green in front"). If the user's cube already has white on D, no turn.
  - stages 2-7: white on D, yellow on U.
- The 3D view always matches the hold (F toward viewer, U up) with a "you are holding" indicator.

## 4. Stage detection + beginner solver (core; pure logic, tested in Node)

Stages:

1. White cross (4 edges solved vs side centres)
2. White corners
3. Middle-layer edges
4. Yellow cross (top edge orientation)
5. Yellow edges positioned **up to AUF**
6. Yellow corners positioned (vs centres)
7. Yellow corners oriented, then final AUF

- `detectStage(state)` = highest consecutive stage done + per-piece status. States with later stages done but an earlier one broken count as the earlier stage. "I'm on step N" isn't needed: full entry + detection covers picking up anywhere.
- `nextStep(state)` → segment { stage, case, moves[], tip, highlights }. English is **generated from moves** ("right side up, top left, ...") plus a short case tip, so they can't drift.
  - Cross: per-edge **BFS distance table** (single edge, 24 states, precomputed) as heuristic for a short search that keeps solved cross edges; tip per case.
  - Corners: U moves to put the corner above its slot, repeat R U R' U' until solved (white on D); extract if stuck in the bottom.
  - Middle edges: AUF to match centre, right/left insert; extract wrong ones.
  - Yellow cross: dot / L / line with F R U R' U' F'.
  - Yellow edges: **R U R' U R U2 R' U**; adjacent correct pair at back and right; opposite: do once, re-check, again.
  - Corner positions: first emit the U that aligns the edges with centres; then U R U' L' U R' U' L (keeps UFR); if no corner correct, do it once from any angle.
  - Corner orientation: R' D' R D repeated per corner, U between corners. **Stage 7 is one atomic segment**: no detection or "does it look like this" mid-stage; warn the user that the lower layers look broken until it's done and not to re-enter the cube mid-stage.
- **Tests**: random cubie states (parity-valid generator, itself tested) + crafted states (later stages done, earlier broken; each named case). Assert: always solves, stages never go down between segments, earlier stages intact at each segment end (except inside stage 7). Measure the move-count distribution and assert **per-stage** bounds from it (no global 150 cap; worst case ~300).

## 5. Input UI

- **2D net tap entry** only (mobile-first): palette, tap stickers, live counters, undo, reset, errors outlined in place, letter labels on stickers (colour-blind friendly).

## 6. Camera

- getUserMedia, rear camera; never uploaded. If the front/laptop camera is used (`facingMode: user`), **flip x** (otherwise every corner is mirrored).
- 6 guided shots with fixed hold instructions; the overlay shows the **expected neighbour colour on each edge** of the frame ("green at the bottom of this picture"), so U/D rotation is unambiguous.
- Sample around the centre (avoid logo/glare), median, CIELAB. Centres are references.
- **Assignment**: centres fixed; the other 48 stickers assigned to 6 colours × 8 each by Hungarian on 48×48 (~10⁵ ops). Confidence from raw Lab distances; flag stickers whose assigned colour ≠ nearest colour. Then fix-up (same tap UI) and validation.

## 7. Player

- CSS 3D cube, quarter-turn animation, step forward/back, replay; notation + generated English + arrow on the turning face. Optional "does your cube look like this?" between segments (not inside stage 7).

## 7b. NxN (v3)

- State model is **size-generic from day one**: facelets `Uint8Array(6·N²)`, moves as (axis, layer range, turns) incl. wide moves (Rw, 3Rw) and WCA notation parsing/printing; whole-cube turns as frame relabel.
- Validation per size: odd N has fixed centres (3x3 checks extend); even N has no fixed centres (scheme from corners), centre pieces are interchangeable (only counts), edge "wings" have handedness; parity rules differ (4x4 OLL/PLL parity is legal). 2x2: corners only.
- Camera/tap input: N×N grid per face (tap targets get small at 6x6+: pinch-zoom on the net).
- Solvers: 3x3 LBL (P2), 2x2 (later), NxN reduction (later, own phase each: centres, edge pairing, parity).

## 7c. UI principles (v3)

- Input panel (tap net + camera button) is always on screen next to the cube; switching cube size keeps the same layout.
- Modes: **Learn** (full guidance), **Challenge** (limited hints, scored), **Timer**. Challenge comes after the 3x3 learn flow works.

## 8. Phases (each ends with an Opus review + fixes)

| Phase              | Scope                                                                                                                                           | Done when                                                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| P0 Setup           | Node LTS, repo (private GitHub), TS strict + Vite + Vitest + ESLint/Prettier, CI workflow, README, LICENSE choice, folder layout                | CI green on an empty-but-real pipeline                                            |
| P1 Core            | size-generic state + moves + notation, frame relabel, 3x3 validation + friendly errors + auto-fix (NxN validation stubs with tests marked todo) | Tests pass incl. golden facelet test, move identities for N=2..7, injected errors |
| P2 Guidance        | detectStage, nextStep for 7 stages, English generation, turn steps                                                                              | Property tests pass on 10k random + crafted states; per-stage bounds recorded     |
| P3 Spike + view    | Artifact page with ES modules as files, CSS 3D cube, camera permission check                                                                    | Renders and asks camera permission on phone                                       |
| P4 Input + player  | net entry, errors in place, animation player wired to guidance                                                                                  | Enter a real cube on phone and solve it by following the app                      |
| P5 Camera          | scan flow, calibration, assignment, fix-up                                                                                                      | Real cube in room light with ≤ 3 fixes                                            |
| P6 Timer           | hold/tap start-stop, scrambles, PB / ao5 / ao12, badges (first solve, < 2 min, < 1 min)                                                         | Works with storage empty/blocked                                                  |
| P7 Polish + launch | dark mode, help, a11y audit, perf budget (Lighthouse), security headers/CSP, Opus pre-publish review, deploy to CDN                             | Public link others can use                                                        |
| P8+                | 2x2 solver; Challenge mode; NxN validation; NxN reduction solver (several phases); camera for NxN                                               | One phase at a time                                                               |

## 9. Risks

- Camera/CSP/Trusted Types on real phones → P3 checklist: `vite preview` with the same headers, check the console for CSP/Trusted Types violations; add a narrow named policy only if needed.
- Beginner-solver bugs → P2 before any UI, heavy property tests.
- Camera in bad light → manual entry stays the reliable path.

## Changelog

- v2: Opus challenge applied: fixed yellow-edge alg (+U), x2→z2, white on D for corners, no M/E/S, x/y/z as relabel, stage 7 atomic, per-stage move bounds, camera mirroring + neighbour-colour overlay, BFS edge table, piece checks before counts, documented B/D reading order + golden test, 48×48 assignment, guidance phase moved before UI, cubejs/Kociemba dropped from v1, CSS 3D instead of three.js, no inliner, cut 3D tap / stage shortcut / auto-capture / speed slider.
- v3.1 (Opus review of v3, applied; these override earlier sections where they conflict):
  - **One state model**: `Cube = {n, f: Uint8Array(6n²)}`, index face·n²+row·n+col, URFDLB, Kociemba reading order; cubie view only for N=3 (validation/solver). x/y/z are ordinary all-layer moves + an `orient()` helper (no separate frame-relabel layer).
  - Generic moves only in P1 (permutations built from 3D sticker coordinates, cached `Uint16Array`); **no NxN validation stubs**. NxN validation notes for P8: scheme from corners on even N, centre orbits of 24 (4 per colour per orbit), wings have handedness and no flip, midges follow 3x3 rules, 2x2 only twist constraint.
  - Hosting: **Cloudflare** (Workers Static Assets or Pages; `_headers`), deploy from Actions with a project-scoped token behind an environment gate (no Cloudflare GitHub app). **First deploy moved to P3** (camera needs HTTPS); Artifact and homelab fallback dropped.
  - Renderer: stickers (6N²), not cubies, behind a `CubeView` interface; P3 spike tests N=7 fps on a mid phone + iOS Safari preserve-3d.
  - **No Web Worker** for now (measured need only). Playwright from P3/P4. `npm audit --omit=dev --audit-level=high`.
  - Security headers: CSP incl. `require-trusted-types-for 'script'`, `frame-ancestors 'none'`, `style-src 'self'` (set styles via `el.style`), Permissions-Policy camera=(self), immutable cache for hashed assets; no `innerHTML` (lint rule).
  - Core returns issue **codes + sticker indices**; the UI writes the friendly text.
- P0 scaffold written 2026-12-01 (TS 6.0 — typescript-eslint needs <6.1 —, Vite 8, Vitest 5, ESLint 10, Node 24.23 LTS, actions pinned by SHA). Waiting for Node 24 install + `npm install` + first `npm run check`.
- PWA/offline (feature/pwa-offline): [x] hand-written service worker with versioned precache, update banner, tests; see README "Offline / PWA". Needs a real-phone install check.
