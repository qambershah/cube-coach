import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BADGES, earnedIds, newlyEarned } from "../../src/stats/badges.js";
import {
  averageOf,
  averageOfLast,
  best,
  bestAverage,
  effective,
  formatSolve,
  formatTime,
  mean,
  type Solve,
} from "../../src/stats/solves.js";
import { HOLD_MS, TimerMachine } from "../../src/stats/timer.js";
import {
  MAX_SOLVES,
  STORAGE_KEY,
  load,
  merge,
  parseSolves,
  save,
  serialise,
  type Backing,
} from "../../src/stats/storage.js";
import { makeScramble, scrambleLength } from "../../src/stats/scramble.js";
import { parse, seededRng } from "../../src/core/index.js";

let counter = 0;
const solve = (ms: number, extra: Partial<Solve> = {}): Solve => ({
  id: `s${String(counter++)}`,
  ms,
  n: 3,
  at: 1_700_000_000_000 + counter * 1000,
  scramble: "R U",
  penalty: "none",
  ...extra,
});

describe("times", () => {
  it("applies penalties", () => {
    expect(effective(solve(10_000))).toBe(10_000);
    expect(effective(solve(10_000, { penalty: "+2" }))).toBe(12_000);
    expect(effective(solve(10_000, { penalty: "dnf" }))).toBe(Infinity);
  });
  it("formats like a stopwatch", () => {
    expect(formatTime(0)).toBe("0.00");
    expect(formatTime(12_345)).toBe("12.34");
    expect(formatTime(59_999)).toBe("59.99");
    expect(formatTime(65_320)).toBe("1:05.32");
    expect(formatTime(600_000)).toBe("10:00.00");
    expect(formatTime(null)).toBe("DNF");
    expect(formatTime(Infinity)).toBe("DNF");
    expect(formatSolve(solve(10_000, { penalty: "+2" }))).toBe("12.00+");
    expect(formatSolve(solve(10_000, { penalty: "dnf" }))).toBe("DNF");
  });
  it("best and mean ignore DNFs", () => {
    const list = [solve(30_000), solve(20_000), solve(1, { penalty: "dnf" })];
    expect(best(list)).toBe(20_000);
    expect(mean(list)).toBe(25_000);
    expect(best([solve(1, { penalty: "dnf" })])).toBeNull();
    expect(mean([])).toBeNull();
  });
});

describe("averages (WCA style)", () => {
  it("drops best and worst of 5 and averages the middle three", () => {
    expect(averageOf([9, 10, 11, 12, 100])).toBe(11);
    expect(averageOf([1, 2, 3])).toBe(2); // k=3: trim 1 each side -> the middle one
  });
  it("one DNF is the dropped worst; two DNFs make a DNF", () => {
    expect(averageOf([10, 11, 12, 13, Infinity])).toBe(12);
    expect(averageOf([10, 11, 12, Infinity, Infinity])).toBeNull();
  });
  it("needs enough solves", () => {
    expect(averageOfLast([solve(1), solve(2), solve(3), solve(4)], 5)).toBeNull();
    expect(averageOf([1, 2])).toBeNull();
  });
  it("matches a plain re-implementation (property)", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 5, maxLength: 40 }),
        (times) => {
          const list = times.map((t) => solve(t));
          const k = 5;
          const last = times.slice(-k).sort((a, b) => a - b);
          const want = ((last[1] ?? 0) + (last[2] ?? 0) + (last[3] ?? 0)) / 3;
          expect(averageOfLast(list, k)).toBeCloseTo(want, 6);
          const ba = bestAverage(list, k);
          expect(ba).not.toBeNull();
          expect(ba ?? Infinity).toBeLessThanOrEqual((averageOfLast(list, k) ?? -Infinity) + 1e-6);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("badges", () => {
  it("are earned from the solves alone", () => {
    expect(earnedIds([]).size).toBe(0);
    const one = [solve(100_000)];
    const ids = earnedIds(one);
    expect(ids.has("first-solve")).toBe(true);
    expect(ids.has("under-2")).toBe(true);
    expect(ids.has("under-1")).toBe(false);
    expect(earnedIds([solve(5000, { penalty: "dnf" })]).has("first-solve")).toBe(false);
  });
  it("time badges are for 3x3 only; +2 counts against you", () => {
    expect(earnedIds([solve(10_000, { n: 5 })]).has("under-30")).toBe(false);
    expect(earnedIds([solve(29_000, { penalty: "+2" })]).has("under-30")).toBe(false);
    expect(earnedIds([solve(27_000, { penalty: "+2" })]).has("under-30")).toBe(true);
  });
  it("reports only the newly earned ones", () => {
    const before = [solve(100_000)];
    const after = [...before, solve(50_000)];
    expect(newlyEarned(before, after).map((b) => b.id)).toEqual(["under-1"]);
    expect(newlyEarned(after, after)).toEqual([]);
  });
  it("an accidental 0.3 second tap earns no time badge (but is still a solve)", () => {
    const ids = earnedIds([solve(300)]);
    expect(ids.has("first-solve")).toBe(true);
    expect(ids.has("under-30")).toBe(false);
    expect(ids.has("under-2")).toBe(false);
  });
  it("count thresholds and the streak badge", () => {
    expect(earnedIds(Array.from({ length: 10 }, () => solve(90_000))).has("ten-solves")).toBe(true);
    expect(earnedIds(Array.from({ length: 5 }, () => solve(90_000))).has("five-in-a-row")).toBe(
      true,
    );
    const accidental = Array.from({ length: 5 }, () => solve(300));
    expect(earnedIds(accidental).has("five-in-a-row")).toBe(false); // five accidental taps are not a streak
    const broken = [90_000, 90_000, 200_000, 90_000, 90_000].map((t) => solve(t));
    expect(earnedIds(broken).has("five-in-a-row")).toBe(false);
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });
});

describe("timer machine", () => {
  it("hold, release after the hold time, run, press to stop", () => {
    const t = new TimerMachine();
    expect(t.press(0)).toBeNull();
    expect(t.state).toBe("holding");
    t.tick(HOLD_MS);
    expect(t.state).toBe("ready");
    t.release(HOLD_MS + 10);
    expect(t.state).toBe("running");
    expect(t.elapsed(HOLD_MS + 10 + 1234)).toBe(1234);
    expect(t.press(HOLD_MS + 10 + 5000)).toBe(5000);
    expect(t.state).toBe("stopped");
    expect(t.elapsed(99_999)).toBe(5000);
    t.release(HOLD_MS + 10 + 5050); // the finger lifting after the stop does not start a new run
    expect(t.state).toBe("stopped");
  });
  it("a quick tap does not start it", () => {
    const t = new TimerMachine();
    t.press(0);
    t.release(100);
    expect(t.state).toBe("idle");
  });
  it("an interrupted press (cancel, blur, hidden tab) never starts a run, even once it is ready", () => {
    const t = new TimerMachine();
    t.press(0);
    t.tick(HOLD_MS + 50);
    expect(t.state).toBe("ready");
    t.cancel();
    expect(t.state).toBe("idle");
    t.release(5000); // the late release must not start anything
    expect(t.state).toBe("idle");
    // cancel leaves a running timer alone
    t.press(6000);
    t.release(6400);
    expect(t.state).toBe("running");
    t.cancel();
    expect(t.state).toBe("running");
  });
  it("another run after a stop needs a fresh hold; reset clears the time", () => {
    const t = new TimerMachine();
    t.press(0);
    t.release(400);
    t.press(1400);
    t.release(1450);
    t.press(2000);
    expect(t.state).toBe("holding");
    t.release(2100);
    expect(t.state).toBe("stopped"); // too short: back to showing the last time
    t.reset();
    expect(t.state).toBe("idle");
    expect(t.elapsed(5)).toBe(0);
  });
});

describe("storage", () => {
  const memory = (): Backing & { map: Map<string, string> } => {
    const map = new Map<string, string>();
    return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
  };
  it("round-trips", () => {
    const b = memory();
    const list = [solve(12_345), solve(20_000, { penalty: "+2", n: 4 })];
    expect(save(list, b)).toBe(true);
    expect(load(b)).toEqual(list);
    expect(b.map.has(STORAGE_KEY)).toBe(true);
  });
  it("survives missing, full or blocked storage", () => {
    expect(load(null)).toEqual([]);
    expect(save([solve(1)], null)).toBe(false);
    const full: Backing = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(save([solve(1)], full)).toBe(false);
    const blocked: Backing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => undefined,
    };
    expect(load(blocked)).toEqual([]);
  });
  it("never trusts what it reads: junk, wrong types and hostile values are dropped", () => {
    expect(parseSolves("not json")).toEqual([]);
    expect(parseSolves("null")).toEqual([]);
    expect(parseSolves('{"solves": 5}')).toEqual([]);
    const good = solve(10_000);
    const bad = [
      { ...good, id: "" },
      { ...good, id: "x".repeat(65) },
      { ...good, ms: -1 },
      { ...good, ms: Number.NaN },
      { ...good, ms: 1e12 },
      { ...good, n: 0 },
      { ...good, n: 99 },
      { ...good, n: 2.5 },
      { ...good, penalty: "bogus" },
      { ...good, scramble: "x".repeat(3000) },
      { ...good, at: "yesterday" },
      "string",
      null,
      { __proto__: { polluted: true }, ...good, id: "proto" },
    ];
    const parsed = parseSolves(JSON.stringify([good, ...bad, good]));
    expect(parsed.map((s) => s.id)).toEqual([good.id, "proto"]); // duplicate id dropped, junk dropped
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
    expect(Object.keys(parsed[1] ?? {}).sort()).toEqual([
      "at",
      "id",
      "ms",
      "n",
      "penalty",
      "scramble",
    ]);
  });
  it("a penalty cannot rescue an implausibly short tap for a time badge", () => {
    expect(earnedIds([solve(600, { penalty: "+2" })]).has("under-20")).toBe(false);
  });
  it("when an import has too many solves, the newest are kept", () => {
    const huge = Array.from({ length: MAX_SOLVES + 20 }, (_, i) =>
      solve(1000, { id: `n${String(i)}`, at: i }),
    );
    const parsed = parseSolves(JSON.stringify(huge));
    expect(parsed).toHaveLength(MAX_SOLVES);
    expect(parsed[parsed.length - 1]?.id).toBe(`n${String(MAX_SOLVES + 19)}`);
    expect(parsed[0]?.id).toBe("n20");
  });
  it("accepts both a bare list and the saved format; caps the size", () => {
    const list = Array.from({ length: 20 }, () => solve(1000));
    expect(parseSolves(JSON.stringify(list))).toHaveLength(20);
    expect(parseSolves(serialise(list))).toHaveLength(20);
    const huge = Array.from({ length: MAX_SOLVES + 50 }, (_, i) =>
      solve(1000, { id: `h${String(i)}` }),
    );
    expect(parseSolves(JSON.stringify(huge))).toHaveLength(MAX_SOLVES);
  });
  it("merges imports without duplicates, oldest first", () => {
    const a = solve(1000, { at: 100 });
    const b = solve(2000, { at: 50 });
    expect(merge([a], [a, b]).map((s) => s.id)).toEqual([b.id, a.id]);
  });
});

describe("scrambles", () => {
  it("have competition-like lengths and parse back", () => {
    expect(scrambleLength(3)).toBe(25);
    for (const n of [2, 3, 4, 5, 7]) {
      const s = makeScramble(n, seededRng(n));
      expect(s.moves).toHaveLength(scrambleLength(n));
      expect(parse(s.text, n)).toHaveLength(s.moves.length);
    }
    expect(makeScramble(3, seededRng(1)).text).not.toBe(makeScramble(3, seededRng(2)).text);
  });
});
