import { describe, expect, it } from "vitest";
import {
  STEP_CASES,
  applyAll,
  nextStep,
  randomState3,
  seededRng,
  solved,
} from "../../src/core/index.js";
import { CASE_TIPS, MATHS, STAGE_GOALS, STAGE_TITLES, WHY, viewOf } from "../../src/ui/tips.js";

describe("tips", () => {
  it("has a tip for every case the solver can report, and nothing else", () => {
    expect(Object.keys(CASE_TIPS).sort()).toEqual([...STEP_CASES].sort());
    for (const tip of Object.values(CASE_TIPS)) expect(tip.length).toBeGreaterThan(20);
  });
  it("only ever produces known cases across many solves", () => {
    const known = new Set<string>(STEP_CASES);
    for (let seed = 0; seed < 60; seed++) {
      let c = randomState3(seededRng(seed));
      for (let i = 0; i < 40; i++) {
        const s = nextStep(c, seed % 6);
        if (s.kind === "solved" || s.kind === "invalid") break;
        if (s.kind === "solve") expect(known.has(s.case)).toBe(true);
        c = applyAll(c, s.moves);
      }
    }
  });
  it("builds a view for each kind of step", () => {
    expect(viewOf(null).kind).toBe("none");
    expect(viewOf(nextStep(solved(3), 0)).title).toBe("Solved!");
    const scrambled = randomState3(seededRng(3));
    const v = viewOf(nextStep(scrambled, 0));
    expect(v.kind).toBe("solve");
    expect(v.title).toMatch(/^Step 1 of 7: White cross/);
    expect(v.notation.split(" ")).toHaveLength(v.moves.length);
    expect(v.lines).toHaveLength(v.moves.length);
    const flip = viewOf(nextStep(scrambled, 3)); // yellow is the bottom centre: flip it up first
    expect(flip.kind).toBe("turn");
    expect(flip.tip).toMatch(/white centre ends up on top/);
    expect(STAGE_TITLES).toHaveLength(7);
  });
  it("explains every stage: a goal, a reason and some maths", () => {
    for (const list of [STAGE_GOALS, WHY, MATHS]) {
      expect(list).toHaveLength(7);
      for (const t of list) expect(t.length).toBeGreaterThan(20);
    }
    const v = viewOf(nextStep(randomState3(seededRng(3)), 0));
    expect(v.why).toBe(WHY[0]);
    expect(v.maths).toBe(MATHS[0]);
  });
});
