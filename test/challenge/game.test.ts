import { describe, expect, it } from "vitest";
import { HINT_PENALTY_MS, MAX_HINTS, ChallengeGame } from "../../src/challenge/game.js";
import { applyAll, invert, isSolved, parse, randomMoves, seededRng } from "../../src/core/index.js";
import {
  CHALLENGE_KEY,
  bestScore,
  loadResults,
  parseResults,
  saveResults,
  scoreOf,
  type ChallengeResult,
} from "../../src/stats/challenge.js";
import type { Backing } from "../../src/stats/storage.js";

const scramble = (seed: number) => randomMoves(3, 25, seededRng(seed));

describe("challenge game", () => {
  it("starts the clock on the first layer turn only, not on whole-cube turns", () => {
    const t = { now: 1000 };
    const g = new ChallengeGame(scramble(1), () => t.now);
    expect(g.started).toBe(false);
    g.turn(parse("x y", 3)[0] as never);
    expect(g.started).toBe(false);
    expect(g.elapsed()).toBe(0);
    t.now = 5000;
    g.turn(parse("R", 3)[0] as never);
    expect(g.started).toBe(true);
    t.now = 7500;
    expect(g.elapsed()).toBe(2500);
    expect(g.moveCount).toBe(1);
  });
  it("finishes when solved, freezes the time and refuses further moves", () => {
    const t = { now: 0 };
    const sc = scramble(2);
    const g = new ChallengeGame(sc, () => t.now);
    t.now = 100;
    let first = true;
    for (const m of invert(sc)) {
      g.turn(m);
      if (first) first = false;
      t.now += 1000;
    }
    expect(g.finished).toBe(true);
    expect(isSolved(g.cube)).toBe(true);
    const frozen = g.elapsed();
    t.now += 99_999;
    expect(g.elapsed()).toBe(frozen);
    expect(g.turn(parse("R", 3)[0] as never)).toBe(false);
    expect(g.moveCount).toBe(sc.length);
  });
  it("hints cost time, are limited, and describe a real next step", () => {
    const t = { now: 0 };
    const g = new ChallengeGame(scramble(3), () => t.now);
    g.turn(parse("U", 3)[0] as never);
    t.now = 10_000;
    for (let i = 1; i <= MAX_HINTS; i++) {
      const h = g.hint();
      expect(h?.kind === "solve" || h?.kind === "turn").toBe(true);
      expect(h?.moves.length).toBeGreaterThan(0);
      expect(g.hintsLeft).toBe(MAX_HINTS - i);
    }
    expect(g.hint()).toBeNull();
    expect(g.score()).toBe(10_000 + MAX_HINTS * HINT_PENALTY_MS);
  });
  it("a hint that only says how to hold the cube is free", () => {
    const g = new ChallengeGame(parse("D", 3), () => 0); // only the bottom layer is off: the next advice is a whole-cube turn
    const h = g.hint();
    expect(h?.kind).toBe("turn");
    expect(g.hintsUsed).toBe(0);
    expect(g.hintsLeft).toBe(MAX_HINTS);
  });
  it("following the hints' own moves makes progress (the hint is the solver's next step)", () => {
    const g = new ChallengeGame(scramble(4), () => 0);
    const h = g.hint();
    expect(h).not.toBeNull();
    if (!h) return;
    const before = g.cube;
    for (const m of h.moves) g.turn(m);
    expect(g.cube).not.toBe(before);
  });
  it("only allows outer face turns and whole-cube turns", () => {
    const g = new ChallengeGame(scramble(5), () => 0);
    expect(g.turn({ face: 1, lo: 2, hi: 2, turns: 1 })).toBe(false);
    expect(g.turn({ face: 1, lo: 1, hi: 2, turns: 1 })).toBe(false);
    expect(g.moveCount).toBe(0);
  });
  it("refuses a scramble that leaves the cube solved", () => {
    expect(() => new ChallengeGame(parse("R R'", 3), () => 0)).toThrow(RangeError);
    expect(isSolved(applyAll(new ChallengeGame(scramble(6), () => 0).cube, []))).toBe(false);
  });
});

describe("challenge results storage", () => {
  const good: ChallengeResult = { id: "a", ms: 90_000, hints: 1, moves: 120, at: 1000 };
  it("scores time plus 10s per hint and finds the best", () => {
    expect(scoreOf(good)).toBe(100_000);
    expect(bestScore([])).toBeNull();
    expect(bestScore([good, { ...good, id: "b", ms: 50_000, hints: 0 }])).toBe(50_000);
  });
  it("round-trips and survives blocked or full storage", () => {
    const map = new Map<string, string>();
    const b: Backing = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
    };
    expect(saveResults([good], b)).toBe(true);
    expect(map.has(CHALLENGE_KEY)).toBe(true);
    expect(loadResults(b)).toEqual([good]);
    expect(saveResults([good], null)).toBe(false);
    const full: Backing = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(saveResults([good], full)).toBe(false);
    expect(
      loadResults({
        getItem: () => {
          throw new Error("x");
        },
        setItem: () => undefined,
      }),
    ).toEqual([]);
  });
  it("the best score survives the 200-result trim", () => {
    const many: ChallengeResult[] = Array.from({ length: 230 }, (_, i) => ({
      id: `r${String(i)}`,
      ms: i === 3 ? 5_000 : 100_000 + i,
      hints: 0,
      moves: 100,
      at: 1000 + i,
    }));
    const parsed = parseResults(JSON.stringify(many));
    expect(parsed).toHaveLength(200);
    expect(bestScore(parsed)).toBe(5_000); // an old record is kept even though it is not among the newest 200
    expect(parsed.some((r) => r.id === "r229")).toBe(true);
  });
  it("never trusts saved data", () => {
    expect(parseResults("junk")).toEqual([]);
    expect(parseResults('{"a":1}')).toEqual([]);
    const bad = [
      { ...good, id: "" },
      { ...good, ms: -1 },
      { ...good, ms: Number.NaN },
      { ...good, hints: 9 },
      { ...good, hints: 1.5 },
      { ...good, moves: "x" },
      null,
      "str",
      { ...good, id: "<img src=x onerror=alert(1)>", hints: 0 },
    ];
    const parsed = parseResults(JSON.stringify([good, ...bad, good]));
    expect(parsed.map((r) => r.id)).toEqual(["a", "<img src=x onerror=alert(1)>"]);
  });
});
