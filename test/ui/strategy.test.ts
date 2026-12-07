import { describe, expect, it } from "vitest";
import { applyAll, nextStep, randomState3, seededRng, type Cube } from "../../src/core/index.js";
import { strategyFor } from "../../src/ui/strategy.js";

/** Every step the guide would show for a scramble, with the cube at the start of that step. */
function walk(seed: number): { cube: Cube; step: NonNullable<ReturnType<typeof nextStep>> }[] {
  let cube = randomState3(seededRng(seed));
  const out: { cube: Cube; step: NonNullable<ReturnType<typeof nextStep>> }[] = [];
  for (let i = 0; i < 80; i++) {
    const step = nextStep(cube, 0);
    if (step.kind === "solved" || step.kind === "invalid") break;
    out.push({ cube, step });
    cube = applyAll(cube, step.moves);
  }
  return out;
}

describe("strategyFor", () => {
  it("explains every step of many scrambles, with real counts and no empty text", () => {
    let steps = 0;
    for (let seed = 1; seed <= 60; seed++)
      for (const { cube, step } of walk(seed)) {
        const s = strategyFor(cube, step);
        expect(s, `seed ${String(seed)}`).not.toBeNull();
        if (!s) continue;
        steps++;
        for (const t of [s.question, ...s.situation, ...s.plan, ...s.cost, ...s.result])
          expect(t.trim().length).toBeGreaterThan(8);
        if (step.kind === "solve")
          expect(s.result[0]).toMatch(/^Afterwards: \d of \d .* \(before: \d\)\.$/);
        expect(JSON.stringify(s)).not.toMatch(/undefined|NaN|null/);
      }
    expect(steps).toBeGreaterThan(500);
  });

  it("every stage ends with the whole stage in place (the 'afterwards' count reaches the total)", () => {
    // the last step of a stage must report that it completes the stage
    for (let seed = 1; seed <= 40; seed++) {
      const w = walk(seed).filter((x) => x.step.kind === "solve");
      for (let i = 0; i < w.length; i++) {
        const cur = w[i];
        const nxt = w[i + 1];
        if (!cur || cur.step.kind !== "solve") continue;
        if (nxt && nxt.step.kind === "solve" && nxt.step.stage === cur.step.stage) continue;
        const s = strategyFor(cur.cube, cur.step);
        expect(s?.result.join(" ")).toMatch(/completes this stage/);
      }
    }
  });

  it("names the pieces and where they are in colour words, never move letters", () => {
    for (let seed = 1; seed <= 20; seed++)
      for (const { cube, step } of walk(seed)) {
        const text = JSON.stringify(strategyFor(cube, step));
        expect(text).not.toMatch(/\b[URFDLB]['2]|\b[URFDLB] [URFDLB]\b/);
      }
  });

  it("says nothing for sizes other than 3x3", () => {
    expect(strategyFor(randomState3(seededRng(1)), null)).toBeNull();
  });
});
