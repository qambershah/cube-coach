import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyAll,
  applyCubieAll,
  SOLVED_CUBIE,
  centreColour,
  describeMove,
  detectStage,
  isSolved,
  nextStep,
  parse,
  randomMoves,
  randomState3,
  seededRng,
  solveAll,
  solved,
  validate3,
  type Cube,
  type Move,
  type Step,
} from "../../src/core/index.js";

const scrambled = (seed: number): Cube => randomState3(seededRng(seed));
const shortScramble = (seed: number, len: number): Cube =>
  applyAll(solved(3), randomMoves(3, len, seededRng(seed)));
const quarterTurns = (ms: readonly Move[]): number =>
  ms.reduce((n, m) => n + (m.turns === 2 ? 2 : 1), 0);

/** Run the solver to the end, checking the invariants at every step. Returns per-stage move counts. */
function checkedSolve(cube: Cube, firstColour: number): Map<number, number> {
  const perStage = new Map<number, number>();
  let cur = cube;
  let lastStage = detectStage(cur, firstColour) as number;
  for (let i = 0; i < 80; i++) {
    const s = nextStep(cur, firstColour);
    if (s.kind === "solved") {
      expect(isSolved(cur)).toBe(true);
      return perStage;
    }
    if (s.kind === "invalid") throw new Error(`invalid state: ${JSON.stringify(s.issues)}`);
    cur = applyAll(cur, s.moves);
    expect(validate3(cur).ok).toBe(true);
    const now = detectStage(cur, firstColour) as number;
    expect(now).toBeGreaterThanOrEqual(lastStage); // never goes backwards
    if (s.kind === "solve") {
      // Stages 1-3 place one piece per step; from stage 4 a step completes its whole stage.
      if (s.stage >= 4) expect(now).toBeGreaterThanOrEqual(s.stage);
      perStage.set(s.stage, (perStage.get(s.stage) ?? 0) + quarterTurns(s.moves));
    }
    lastStage = now;
  }
  throw new Error("did not finish");
}

describe("cubie moves agree with sticker moves", () => {
  it("random sequences", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e9 }), (seed) => {
        const ms = randomMoves(3, 20, seededRng(seed));
        const v = validate3(applyAll(solved(3), ms));
        expect(v.ok).toBe(true);
        if (v.ok) expect(applyCubieAll(SOLVED_CUBIE, ms)).toEqual(v.cubie);
      }),
      { numRuns: 100 },
    );
  });
});

describe("stage detection", () => {
  it("solved cube is stage 7; scrambled is low; invalid is null", () => {
    expect(detectStage(solved(3), 0)).toBe(7);
    expect(nextStep(solved(3), 0).kind).toBe("solved");
    expect(detectStage(scrambled(1), 0)).toBeLessThanOrEqual(1);
    const bad = solved(3);
    bad.f[5] = 3;
    expect(detectStage(bad, 0)).toBeNull();
    expect(nextStep(bad, 0).kind).toBe("invalid");
  });
  it("is independent of how the cube is held", () => {
    for (let seed = 0; seed < 20; seed++) {
      const c = shortScramble(seed, 6);
      const held = applyAll(c, parse("x y z'", 3));
      const first = centreColour(c, 3);
      expect(detectStage(held, first)).toBe(detectStage(c, first));
    }
  });
  it("matches the stage a solution has reached", () => {
    let c = scrambled(3);
    let lastReported = 0;
    for (let i = 0; i < 40; i++) {
      const st = nextStep(c, 1);
      if (st.kind === "solved") break;
      if (st.kind === "invalid") throw new Error("invalid");
      c = applyAll(c, st.moves);
      const d = detectStage(c, 1) as number;
      expect(d).toBeGreaterThanOrEqual(lastReported);
      lastReported = d;
    }
    expect(lastReported).toBe(7);
  });
});

describe("beginner solver: complete solves", () => {
  it("solves random states from any hold, never going backwards", () => {
    const stats = new Map<number, number>();
    for (let seed = 0; seed < 150; seed++) {
      const c = scrambled(seed);
      const per = checkedSolve(c, seed % 6);
      for (const [stage, n] of per) stats.set(stage, Math.max(stats.get(stage) ?? 0, n));
    }
    // Per-stage bounds, set from a 3000-state measurement (worst seen: 6, 17, 17, 14, 19, 18, 54 quarter turns
    // per step; summed per stage here, so a little looser).
    const bound: Record<number, number> = { 1: 24, 2: 70, 3: 70, 4: 20, 5: 28, 6: 26, 7: 60 };
    for (const [stage, n] of stats)
      expect(n, `stage ${String(stage)}`).toBeLessThanOrEqual(bound[stage] ?? 0);
  });
  it("solves short scrambles (near-solved states)", () => {
    for (let seed = 0; seed < 150; seed++)
      checkedSolve(shortScramble(seed, 1 + (seed % 12)), (seed * 5) % 6);
  });
  it("solveAll ends solved with a bounded number of steps", () => {
    const sol = solveAll(scrambled(42), 2);
    const last = sol.steps[sol.steps.length - 1] as Step;
    expect(last.kind).toBe("solved");
    expect(sol.steps.length).toBeLessThan(60);
  });
  it("tells the user to hold the cube right before stage 1 and stage 2", () => {
    const c = scrambled(9);
    const first = centreColour(c, 3);
    const s = nextStep(c, first);
    expect(s.kind).toBe("turn"); // white is on the bottom: flip it up for the cross
  });
});

const KNOWN_CASES = new Set([
  "edge-in-cross-layer",
  "edge-in-middle-layer",
  "edge-in-far-layer",
  "corner-in-top-layer",
  "corner-in-wrong-slot",
  "corner-twisted-in-slot",
  "edge-in-top-layer",
  "edge-in-wrong-slot",
  "edge-flipped-in-slot",
  "dot",
  "l-shape",
  "line",
  "two-edges-adjacent",
  "two-edges-opposite",
  "one-corner-correct",
  "no-corner-correct",
  "corner-twist",
  "final-auf",
]);

describe("step details", () => {
  it("every named case shows up, only known cases are produced, highlights are valid stickers", () => {
    const seen = new Set<string>();
    let slowest = 0;
    for (let seed = 0; seed < 400; seed++) {
      let c = scrambled(5000 + seed);
      for (let i = 0; i < 60; i++) {
        const t0 = performance.now();
        const st = nextStep(c, seed % 6);
        slowest = Math.max(slowest, performance.now() - t0);
        if (st.kind === "solved") break;
        if (st.kind === "invalid") throw new Error("invalid");
        if (st.kind === "solve") {
          seen.add(st.case);
          expect(KNOWN_CASES.has(st.case), st.case).toBe(true);
          expect(st.moves.length).toBeGreaterThan(0);
          for (const h of st.highlights) expect(h >= 0 && h < 54).toBe(true);
          expect(st.atomic).toBe(st.case === "corner-twist");
        } else expect(st.moves).toHaveLength(1);
        c = applyAll(c, st.moves);
      }
    }
    // "final-auf" only arises from states typed in (a solved cube with the top turned), checked below.
    expect([...KNOWN_CASES].filter((k) => !seen.has(k) && k !== "final-auf")).toEqual([]);
    const auf = nextStep(applyAll(solved(3), parse("U", 3)), 3);
    expect(auf).toMatchObject({ kind: "solve", stage: 7, case: "final-auf", atomic: false });
    expect(slowest).toBeLessThan(500); // includes the very first (cold) call
  });
  it("later stages done but an earlier one broken counts as the earlier stage", () => {
    // R U R' U' disturbs the first two layers of a solved cube while the top-layer cube stays plausible.
    const c = applyAll(solved(3), parse("R U R' U'", 3));
    expect(detectStage(c, 3)).toBeLessThanOrEqual(2);
    // Half of a stage-7 twist: the lower layers look broken, so the solver restarts from an early stage.
    const half = applyAll(solved(3), parse("R' D' R D R' D' R D U", 3));
    expect(detectStage(half, 3)).toBeLessThanOrEqual(2);
    expect(solveAll(half, 3).steps.at(-1)?.kind).toBe("solved");
  });
  it("asks for the flip between the cross (white up) and the first-layer corners (white down)", () => {
    let c = scrambled(77);
    const first = centreColour(c, 0); // white starts on top, as the cross needs
    let sawFlip = false;
    for (let i = 0; i < 60; i++) {
      const st = nextStep(c, first);
      if (st.kind === "solved") break;
      if (st.kind === "invalid") throw new Error("invalid");
      if (st.kind === "turn" && st.stage === 2) {
        sawFlip = true;
        expect(st.moves).toHaveLength(1);
        expect(st.moves[0]).toMatchObject({ face: 2, turns: 2 }); // z2: green stays in front
      }
      c = applyAll(c, st.moves);
    }
    expect(sawFlip).toBe(true);
  });
  it("detection ignores how the cube is held, for fully scrambled cubes too", () => {
    const rots = ["x", "y", "z", "x2", "y'", "z' x", "x y z", "y2 x'"];
    for (let seed = 0; seed < 30; seed++) {
      const c = scrambled(300 + seed);
      const solvedUpTo = applyAll(c, parse(seed % 2 ? "R U R' U'" : "y", 3)); // mix of states
      const first = centreColour(solvedUpTo, 3);
      const base = detectStage(solvedUpTo, first);
      for (const r of rots)
        expect(detectStage(applyAll(solvedUpTo, parse(r, 3)), first)).toBe(base);
    }
  });
});

describe("english", () => {
  it("describes moves", () => {
    expect(describeMove(parse("R'", 3)[0] as Move)).toMatch(/right.*anticlockwise/);
    expect(describeMove(parse("U2", 3)[0] as Move)).toMatch(/top.*half turn/);
    expect(describeMove(parse("x", 3)[0] as Move)).toMatch(/whole cube/);
  });
});
