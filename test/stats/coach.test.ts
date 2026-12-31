import { describe, expect, it } from "vitest";
import { READINGS } from "../../src/ui/readings.js";
import { nextSuggestion } from "../../src/stats/coach.js";
import type { Penalty, Solve } from "../../src/stats/solves.js";

let id = 0;
const solve = (ms: number, penalty: Penalty = "none", n = 3): Solve => ({
  id: String(id++),
  ms,
  n,
  at: id,
  scramble: "R U",
  penalty,
});
const five = (ms: number): Solve[] => Array.from({ length: 5 }, () => solve(ms));
const text = (s: Solve[]): string => nextSuggestion(s).text;

describe("nextSuggestion", () => {
  it("only ever links to readings that exist, and says where", () => {
    const sets: Solve[][] = [
      [solve(80_000), solve(80_000), solve(80_000, "dnf"), solve(80_000), solve(80_000, "dnf")],
      five(130_000),
      five(90_000),
      five(40_000),
    ];
    const expected = ["wrong", "method", "faster", "after"];
    sets.forEach((s, i) => {
      const r = nextSuggestion(s);
      expect(r.target).toBe("read");
      expect(r.reading).toBe(expected[i]);
      expect(READINGS.some((x) => x.id === r.reading)).toBe(true);
    });
  });

  it("starts with Learn when there is nothing to go on, ignoring other sizes and slips", () => {
    expect(nextSuggestion([]).target).toBe("learn");
    expect(nextSuggestion([solve(60_000, "none", 2), solve(1000)]).target).toBe("learn");
    expect(nextSuggestion([solve(60_000, "dnf")]).target).toBe("learn");
  });

  it("asks for five solves before judging speed", () => {
    const s = nextSuggestion([solve(90_000), solve(80_000)]);
    expect(s.target).toBe("timer");
    expect(s.text).toMatch(/five solves/);
  });

  it("points to the lost-your-place reading after two DNFs in the last five", () => {
    const s = [
      solve(80_000),
      solve(80_000),
      solve(80_000, "dnf"),
      solve(80_000),
      solve(80_000, "dnf"),
    ];
    expect(text(s)).toMatch(/lose your place/);
    expect(text([...five(80_000), solve(80_000, "dnf")])).not.toMatch(/lose your place/);
  });

  it("uses the best time to pick learning by heart at five minutes or more", () => {
    expect(text(five(300_000))).toMatch(/Quiz me/);
    expect(text(five(299_000))).not.toMatch(/Quiz me/);
  });

  it("chooses by the average of five at its boundaries", () => {
    expect(text(five(120_000))).toMatch(/one-page method/);
    expect(text(five(119_999))).toMatch(/Pauses/);
    expect(text(five(60_000))).toMatch(/Pauses/);
    expect(text(five(59_999))).toMatch(/beyond the beginner method/);
  });

  it("counts a +2 penalty in the time", () => {
    const s = Array.from({ length: 5 }, () => solve(119_000, "+2"));
    expect(text(s)).toMatch(/one-page method/);
  });
});
