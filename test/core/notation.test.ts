import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applyAll,
  equals,
  format,
  parse,
  ParseError,
  randomMoves,
  seededRng,
  solved,
} from "../../src/core/index.js";

describe("notation", () => {
  it("parses turns, wide moves, slices and rotations", () => {
    expect(parse("R R' R2 R2'", 3).map((m) => m.turns)).toEqual([1, 3, 2, 2]);
    expect(parse("Rw", 4)[0]).toMatchObject({ face: 1, lo: 1, hi: 2 });
    expect(parse("3Rw", 5)[0]).toMatchObject({ lo: 1, hi: 3 });
    expect(parse("2R", 5)[0]).toMatchObject({ lo: 2, hi: 2 });
    expect(parse("2-3Rw", 6)[0]).toMatchObject({ lo: 2, hi: 3 });
    expect(parse("x y' z2", 3)).toMatchObject([
      { face: 1 },
      { face: 0, turns: 3 },
      { face: 2, turns: 2 },
    ]);
  });
  it("reports the position of errors and rejects slice moves", () => {
    expect(() => parse("R U Q", 3)).toThrow(ParseError);
    try {
      parse("R U Q", 3);
    } catch (e) {
      expect((e as ParseError).pos).toBe(4);
    }
    expect(() => parse("M", 3)).toThrow(/slice/);
    expect(() => parse("4R", 3)).toThrow(/out of range/);
    expect(() => parse("R3", 3)).toThrow(ParseError);
  });
  it("format then parse gives an equivalent sequence (property)", () => {
    for (const n of [2, 3, 4, 5, 7])
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 1e9 }), (seed) => {
          const seq = randomMoves(n, 20, seededRng(seed));
          const again = parse(format(seq, n), n);
          expect(equals(applyAll(solved(n), again), applyAll(solved(n), seq))).toBe(true);
        }),
        { numRuns: 25 },
      );
  });
});

describe("notation: user-typed text", () => {
  it("accepts typographic primes and parentheses", () => {
    expect(parse("(R U R’ U′)", 3).map((m) => m.turns)).toEqual([1, 1, 3, 3]);
  });
  it("gives specific errors", () => {
    expect(() => parse("r", 3)).toThrow(/Rw/);
    expect(() => parse("x".repeat(20_000), 3)).toThrow(/too long/);
    try {
      parse("R U R' Q", 3);
    } catch (e) {
      expect((e as ParseError).pos).toBe(7);
    }
  });
  it("allows 2-3R and normalises whole-cube turns when formatting", () => {
    expect(parse("2-3R", 5)[0]).toMatchObject({ lo: 2, hi: 3 });
    expect(format(parse("3Rw2'", 3), 3)).toBe("x2");
    expect(format(parse("Lw", 2), 2)).toBe("x'");
  });
});
