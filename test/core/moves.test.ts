import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  apply,
  applyAll,
  colourCounts,
  equals,
  invert,
  isSolved,
  parse,
  randomMoves,
  seededRng,
  solved,
  type Face,
  type Move,
} from "../../src/core/index.js";
import { fromLetters } from "./helpers.js";

const SIZES = [2, 3, 4, 5, 6, 7];

describe("golden states (3x3)", () => {
  it("R on a solved cube", () => {
    const got = apply(solved(3), parse("R", 3)[0] as Move);
    expect(
      equals(got, fromLetters("UUFUUFUUF RRRRRRRRR FFDFFDFFD DDBDDBDDB LLLLLLLLL UBBUBBUBB")),
    ).toBe(true);
  });
  it("U on a solved cube", () => {
    const got = apply(solved(3), parse("U", 3)[0] as Move);
    expect(
      equals(got, fromLetters("UUUUUUUUU BBBRRRRRR RRRFFFFFF DDDDDDDDD FFFLLLLLL LLLBBBBBB")),
    ).toBe(true);
  });
  it("F and D and L and B each move the expected neighbours (letters of one sticker row)", () => {
    // F clockwise: U bottom row <- L right column; so U7..U9 become L.
    const f = apply(solved(3), parse("F", 3)[0] as Move);
    expect([...f.f.slice(6, 9)]).toEqual([4, 4, 4]);
    // D clockwise (from below): F bottom row <- L bottom row.
    const d = apply(solved(3), parse("D", 3)[0] as Move);
    expect([...d.f.slice(24, 27)]).toEqual([4, 4, 4]);
    // L clockwise: U left column <- B.
    const l = apply(solved(3), parse("L", 3)[0] as Move);
    expect([l.f[0], l.f[3], l.f[6]]).toEqual([5, 5, 5]);
    // B clockwise (from behind): U top row <- R right column.
    const b = apply(solved(3), parse("B", 3)[0] as Move);
    expect([...b.f.slice(0, 3)]).toEqual([1, 1, 1]);
  });
});

describe("move identities", () => {
  for (const n of SIZES) {
    it(`every single and wide turn to the 4th power is the identity (n=${String(n)})`, () => {
      for (let face = 0; face < 6; face++)
        for (let lo = 1; lo <= n; lo++)
          for (let hi = lo; hi <= n; hi++) {
            const m: Move = { face: face as Face, lo, hi, turns: 1 };
            const c = applyAll(solved(n), [m, m, m, m]);
            expect(isSolved(c) && equals(c, solved(n))).toBe(true);
          }
    });
    it(`a random sequence followed by its inverse is the identity (n=${String(n)})`, () => {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 1e9 }), (seed) => {
          const seq = randomMoves(n, 30, seededRng(seed));
          const scrambled = applyAll(solved(n), seq);
          expect(equals(applyAll(scrambled, invert(seq)), solved(n))).toBe(true);
          expect(colourCounts(scrambled).slice(0, 6)).toEqual(Array<number>(6).fill(n * n));
        }),
        { numRuns: 25 },
      );
    });
  }
  it("(R U)^105 and (R U R' U')^6 are the identity on a 3x3", () => {
    const ru = parse("R U", 3);
    let c = solved(3);
    for (let i = 0; i < 105; i++) c = applyAll(c, ru);
    expect(equals(c, solved(3))).toBe(true);
    const sexy = parse("R U R' U'", 3);
    c = solved(3);
    for (let i = 0; i < 6; i++) c = applyAll(c, sexy);
    expect(equals(c, solved(3))).toBe(true);
  });
  it("wide and whole-cube moves are the sum of their layers", () => {
    const rw = apply(solved(4), parse("Rw", 4)[0] as Move);
    expect(equals(rw, applyAll(solved(4), parse("R 2R", 4)))).toBe(true);
    const x = apply(solved(5), parse("x", 5)[0] as Move);
    expect(equals(x, applyAll(solved(5), parse("R 2R 3R 4R 5R", 5)))).toBe(true);
    // x equals L' on the far side: all layers counted from L, opposite direction.
    expect(equals(x, apply(solved(5), { face: 4, lo: 1, hi: 5, turns: 3 }))).toBe(true);
  });
  it("rejects moves outside the cube", () => {
    expect(() => apply(solved(3), { face: 0, lo: 1, hi: 4, turns: 1 })).toThrow(RangeError);
  });
});
