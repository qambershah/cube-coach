import { describe, expect, it } from "vitest";
import { isSolved, solved } from "../../src/core/index.js";
import {
  EXPERIMENTS,
  MAX_MOVES,
  TURNS,
  cubeAfter,
  fromHash,
  toHash,
} from "../../src/ui/sandbox.js";

const run = (s: string) => cubeAfter(s.split(" "));

describe("share link", () => {
  it("round-trips every turn and writes primes as i", () => {
    expect(fromHash(toHash(TURNS))).toEqual(TURNS);
    expect(toHash(["R", "U'", "F2"])).toBe("#m=R.Ui.F2");
  });

  it("refuses anything that is not exactly a move list", () => {
    for (const bad of ["", "#m=", "#m=R.", "#m=R U", "#m=M", "#m=R3", "#m=R<script>", "#x=R"])
      expect(fromHash(bad), bad).toBeNull();
  });

  it("refuses over-long lists", () => {
    expect(fromHash(toHash(Array<string>(MAX_MOVES).fill("R")))).toHaveLength(MAX_MOVES);
    expect(fromHash(toHash(Array<string>(MAX_MOVES + 1).fill("R")))).toBeNull();
  });
});

describe("experiments say true things", () => {
  const moves = (id: string): string => {
    const x = EXPERIMENTS.find((e) => e.id === id);
    if (!x) throw new Error(id);
    return x.moves;
  };

  it("R2 L2: left and right untouched, the other four striped", () => {
    const c = run(moves("two-half-turns"));
    for (const f of [1, 4])
      expect(c.f.slice(f * 9, f * 9 + 9)).toEqual(solved(3).f.slice(f * 9, f * 9 + 9));
    for (const f of [0, 2, 3, 5]) {
      const g = Array.from(c.f.slice(f * 9, f * 9 + 9));
      expect(new Set(g).size).toBe(2);
      expect(g.slice(0, 3)).toEqual(g.slice(3, 6));
      expect(g.slice(3, 6)).toEqual(g.slice(6, 9));
    }
  });

  it("R2 U2 six times returns to solved, and not before", () => {
    const all = moves("back-to-start").split(" ");
    expect(all).toHaveLength(12);
    for (let i = 2; i < 12; i += 2) expect(isSolved(cubeAfter(all.slice(0, i)))).toBe(false);
    expect(isSolved(cubeAfter(all))).toBe(true);
  });

  it("R U R' U' is not solved after once, and is after six times", () => {
    const one = moves("do-undo");
    expect(isSolved(run(one))).toBe(false);
    expect(isSolved(run(Array<string>(6).fill(one).join(" ")))).toBe(true);
  });
});
