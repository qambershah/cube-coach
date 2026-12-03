import { describe, expect, it } from "vitest";
import {
  applyAll,
  detectStage,
  isSolved,
  nextStep,
  randomState3,
  seededRng,
} from "../../src/core/index.js";

// Slow soak test: HEAVY=1 npm run test:heavy
describe.skipIf(!process.env["HEAVY"])("beginner solver soak", () => {
  it("solves 5000 random states, within the per-stage move bounds", { timeout: 600_000 }, () => {
    const bound: Record<number, number> = { 1: 8, 2: 24, 3: 24, 4: 20, 5: 28, 6: 26, 7: 60 };
    for (let seed = 0; seed < 5000; seed++) {
      let c = randomState3(seededRng(900_000 + seed));
      let total = 0;
      let stage = detectStage(c, seed % 6) as number;
      for (let i = 0; i < 60; i++) {
        const s = nextStep(c, seed % 6);
        if (s.kind === "solved") break;
        if (s.kind === "invalid") throw new Error(`invalid at seed ${String(seed)}`);
        const q = s.moves.reduce((n, m) => n + (m.turns === 2 ? 2 : 1), 0);
        total += q;
        if (s.kind === "solve")
          expect(q, `seed ${String(seed)} stage ${String(s.stage)}`).toBeLessThanOrEqual(
            bound[s.stage] ?? 0,
          );
        c = applyAll(c, s.moves);
        const now = detectStage(c, seed % 6) as number;
        expect(now, `seed ${String(seed)} went backwards`).toBeGreaterThanOrEqual(stage);
        stage = now;
      }
      expect(isSolved(c), `seed ${String(seed)}`).toBe(true);
      expect(total).toBeLessThan(240);
    }
  });
});
