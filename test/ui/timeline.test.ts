import { describe, expect, it } from "vitest";
import { applyAll, isSolved, randomState3, seededRng, solved } from "../../src/core/index.js";
import { buildTimeline, positionOf, stageAt } from "../../src/ui/timeline.js";

describe("timeline", () => {
  it("is null for a solved cube and for other sizes", () => {
    expect(buildTimeline(solved(3))).toBeNull();
    expect(buildTimeline(solved(4))).toBeNull();
  });

  it("follows many random cubes to solved, with seven consecutive stages", () => {
    const rng = seededRng(7);
    for (let k = 0; k < 40; k++) {
      const cube = randomState3(rng);
      const t = buildTimeline(cube);
      if (!t) {
        expect(isSolved(cube)).toBe(true);
        continue;
      }
      expect(t.states).toHaveLength(t.moves.length + 1);
      expect(t.states[0]).toBe(cube);
      expect(isSolved(t.states[t.moves.length] ?? cube)).toBe(true);
      expect(isSolved(applyAll(cube, t.moves))).toBe(true);
      expect(t.stages).toHaveLength(7);
      let cursor = 0;
      for (const s of t.stages) {
        expect(s.start).toBe(cursor);
        expect(s.end).toBeGreaterThanOrEqual(s.start);
        cursor = s.end;
        expect(s.after.done).toBe(s.after.total); // each stage ends with its job complete
        expect(s.after.done).toBeGreaterThanOrEqual(s.before.done);
      }
      expect(cursor).toBe(t.moves.length);
    }
  });

  it("finds a cube on its own path and rejects one that is not", () => {
    const rng = seededRng(3);
    const cube = randomState3(rng);
    const t = buildTimeline(cube);
    if (!t) throw new Error("expected a timeline");
    for (const i of [0, 5, t.moves.length]) {
      const c = t.states[i];
      if (!c) throw new Error("no state");
      expect(positionOf(t, c, 0)).toBe(i);
      expect(positionOf(t, c, t.moves.length)).toBe(i);
    }
    expect(positionOf(t, randomState3(seededRng(99)))).toBe(-1);
  });

  it("maps positions to stages, ending on the last stage", () => {
    const t = buildTimeline(randomState3(seededRng(11)));
    if (!t) throw new Error("expected a timeline");
    expect(stageAt(t, 0)).toBeGreaterThanOrEqual(1);
    expect(stageAt(t, t.moves.length)).toBeGreaterThanOrEqual(stageAt(t, 0));
    let last = 0;
    for (let p = 0; p <= t.moves.length; p++) {
      const s = stageAt(t, p);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
  });
});
