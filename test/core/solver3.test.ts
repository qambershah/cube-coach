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

describe("english", () => {
  it("describes moves", () => {
    expect(describeMove(parse("R'", 3)[0] as Move)).toMatch(/right.*anticlockwise/);
    expect(describeMove(parse("U2", 3)[0] as Move)).toMatch(/top.*half turn/);
    expect(describeMove(parse("x", 3)[0] as Move)).toMatch(/whole cube/);
  });
});
