# Cube Coach: interview walkthrough

A guide for presenting this project. Read the 60-second pitch, then the part your interviewer pushes on.

## 60 seconds

Cube Coach teaches you to solve the twisty cube you are holding. You enter it by tapping colours or with the camera,
and it coaches you move by move. It also has a timer, a challenge mode, a letters tutorial, a whole-solve map and a
patterns playground. It runs entirely in the browser: no accounts, no tracking, no AI at runtime, and no runtime
npm dependencies (everything in `package.json` is a dev dependency). It installs as an app and works offline.

## Who did what (say this plainly)

The code was written with AI coding agents that I directed. My part was the product and the judgement calls:

- **Product:** who it is for (seven personas in [personas.md](personas.md)), and which features matter.
- **Constraints:** no accounts or tracking, no runtime AI, build on top of what works and don't rewrite it.
- **Process:** trunk-based, squash merges, my approval for every production deploy (a protected environment in the
  GitHub settings), and an independent model review for anything major. "Every check green before merge" became a
  firm rule after a pull request was once merged with a failed CodeQL check.
- **Design calls:** the separate Solve map that always lets you see every move; patterns you can learn from and try.

Only claim what you can explain. Before an interview, open each file named below and talk it through aloud.

## The path of one feature (tell it as a story)

1. Idea, then a short plan with the risk named.
2. Short-lived branch from a clean `main`.
3. Pure logic first (`src/core`, or a small module beside the UI), with tests; then the UI.
4. `npm run check`: typecheck, lint, format, unit tests, build, end-to-end tests with accessibility scans.
5. Independent review for major changes, fixes, pull request.
6. CI and CodeQL (GitHub default code scanning, not a workflow file) green, squash merge.
7. The deploy workflow waits for a human approval, then publishes to Cloudflare.

## Architecture

```
core/      cube model, moves, validation, solver (pure functions, no DOM)
vision/    camera frames to sticker colours, on the device
stats/     timer logic, scrambles, badges, results (browser storage)
challenge/ challenge game rules
ui/        panels built with a tiny DOM helper (text only, never innerHTML)
pwa/, sw/  service worker: versioned precache and an explicit update prompt
```

Decisions worth defending:

| Decision                                    | Why                                                           | What it costs                     | When I would change it                  |
| ------------------------------------------- | ------------------------------------------------------------- | --------------------------------- | --------------------------------------- |
| No framework, no runtime dependencies       | Small, fast, little supply-chain surface                      | Hand-written UI state             | Many shared, interacting screens        |
| No server                                   | No personal data to protect, nothing to run                   | No accounts, sync or leaderboards | A feature that truly needs shared state |
| Pure core, UI on top                        | The hard logic is testable without a browser                  | A little plumbing                 | Not likely                              |
| Share links carry moves in the URL fragment | The fragment is never sent to the server                      | Links are limited in length       | Saved galleries                         |
| Strict CSP, text-only rendering             | `script-src 'self'`, Trusted Types on DOM sinks, no innerHTML | The worker needs a named policy   | Add a policy allow-list                 |
| Deploy behind approval                      | A human gate between merge and users                          | Slower releases                   | Preview environments plus good rollback |

## Testing

- Unit tests (Vitest), including property-based tests (fast-check) for the cube maths.
- End-to-end tests (Playwright) at phone and desktop sizes, with axe accessibility scans and a 320px overflow check.
- Claims shown to learners are tested: each pattern's final stickers, and each experiment's "what to notice" line.

## Security, in plain words

- Content Security Policy with `require-trusted-types-for 'script'`, HSTS, `nosniff`, no referrer (`public/_headers`).
- A share link is untrusted input: it must match an exact pattern and a length limit (`src/ui/sandbox.ts`).
- CI actions are pinned to commit SHAs, installs use `npm ci --ignore-scripts`, CI runs `npm audit`, and GitHub
  default code scanning runs CodeQL.
- The deploy job has read-only repository permission; the Cloudflare token is a secret used only there.

## Stories to tell (real ones, with the lesson)

Stories 1, 3 and 4 were caught in review before merging. Story 2 reached `main` and was fixed in the next change.

**1. Losing the user's cube.** "Try to solve this pattern" replaces the cube you entered. Review found that trying a
second pattern overwrote the saved original, and that a later fix read stale state because of listener order.
_Fix:_ keep a stack of earlier cubes and record the real cube after the screen refreshes.
_Lesson:_ for anything destructive, ask what happens the second time, and test the saved data, not the message on screen.

**2. The hidden box that wasn't hidden.** A confirm box had `hidden` set, but its CSS `display: flex` won, so it was
always on screen. Unit tests checked the `hidden` property and several review rounds passed it. An end-to-end test
caught it only when a second, identical box appeared and the locator matched two buttons.
_Fix:_ a global `[hidden]` rule and an assertion about what is actually visible.
_Lesson:_ assert what the user sees, not the property you set.

**3. A quiz that gave away its answers.** In "guess the next move", the shape of the choices revealed the answer.
_Fix:_ lay the choices out as a grid of two faces by two directions.
_Lesson:_ test what an adversarial user can infer, not only what is correct.

**4. A wrong name.** A pattern was labelled "Pons asinorum", which cubers use for the checkerboard.
_Lesson:_ tests can prove what moves do, not that a label is right; domain facts need their own check.

## Questions to practise

1. Why no framework? Where would that decision start to hurt?
2. How does the solver work, and why a beginner method instead of an optimal one?
3. How do you know an entered cube is solvable? (`src/core/validate3.ts`)
4. How does the service worker avoid serving a half-updated app?
5. What happens if a user opens a malicious share link?
6. Which test would you delete first, and which would you never delete?
7. You used AI to write it. How do you know it is correct? (Answer with the gates, and with story 2: gates miss things.)
8. What would you build next, and what would make you add a backend?

## Honest limits

- Camera scanning and installation have not yet been tested on a range of real phones.
- The stash logic is covered end to end but has no unit test.
- The name "Cube Coach" is a placeholder.
