import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  EMPTY,
  apply,
  applyAll,
  clone,
  fromFacelets,
  key,
  toCubie,
  type Move,
  equals,
  fromCubie,
  orientationMoves,
  parse,
  randomMoves,
  randomState3,
  rotation,
  seededRng,
  solved,
  suggestFix,
  validate3,
  type Cube,
  type Face,
} from "../../src/core/index.js";
import { CORNER_STICKERS, EDGE_STICKERS } from "../../src/core/cubie3.js";

const scramble = (seed: number): Cube => applyAll(solved(3), randomMoves(3, 25, seededRng(seed)));
const codes = (c: Cube): string[] => {
  const v = validate3(c);
  return v.ok ? [] : v.issues.map((i) => i.code);
};
const swap = (c: Cube, a: number, b: number): Cube => {
  const out = clone(c);
  out.f[a] = c.f[b] as number;
  out.f[b] = c.f[a] as number;
  return out;
};

describe("validate3: valid cubes pass", () => {
  it("solved and move-reached states are valid (cross-checks the piece tables against the geometry)", () => {
    expect(validate3(solved(3)).ok).toBe(true);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e9 }), (seed) => {
        expect(codes(scramble(seed))).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });
  it("random solvable states are valid and round-trip through the piece view", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e9 }), (seed) => {
        const c = randomState3(seededRng(seed));
        const v = validate3(c);
        expect(v.ok).toBe(true);
        if (v.ok) expect(equals(fromCubie(v.cubie), c)).toBe(true);
      }),
      { numRuns: 200 },
    );
  });
  it("works with any colour scheme (colours are only labels)", () => {
    const c = scramble(7);
    const relabelled: Cube = { n: 3, f: c.f.map((v) => (v + 2) % 6) };
    expect(validate3(relabelled).ok).toBe(true);
  });
});

describe("validate3: injected errors give the right code and stickers", () => {
  const base = scramble(11);
  it("empty sticker", () => {
    const c = clone(base);
    c.f[13] = EMPTY;
    const v = validate3(c);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.issues[0]).toEqual({ code: "empty-sticker", stickers: [13] });
  });
  it("duplicate centre", () => {
    const c = clone(base);
    c.f[2 * 9 + 4] = base.f[4] as number;
    expect(codes(c)).toEqual(["duplicate-centre"]);
  });
  it("one wrong sticker names the edge or corner it belongs to", () => {
    const c = clone(base);
    // Edge sticker U6 set to the colour of the U centre's opposite (D): an impossible edge or corner.
    c.f[5] = base.f[3 * 9 + 4] as number;
    const v = validate3(c);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.issues.some((i) => i.stickers.includes(5))).toBe(true);
  });
  it("a flipped edge", () => {
    const [a, b] = EDGE_STICKERS[3] as number[];
    expect(codes(swap(base, a as number, b as number))).toEqual(["edge-flip"]);
  });
  it("a twisted corner", () => {
    const [a, b, c3] = CORNER_STICKERS[2] as number[];
    const c = clone(base);
    c.f[a as number] = base.f[b as number] as number;
    c.f[b as number] = base.f[c3 as number] as number;
    c.f[c3 as number] = base.f[a as number] as number;
    expect(codes(c)).toEqual(["corner-twist"]);
  });
  it("a mirrored corner names that corner", () => {
    const st = CORNER_STICKERS[5] as number[];
    const c = swap(base, st[0] as number, st[1] as number);
    const v = validate3(c);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.issues).toEqual([{ code: "mirror-corner", stickers: st }]);
    }
  });
  it("two swapped edges (parity)", () => {
    const e1 = EDGE_STICKERS[0] as number[];
    const e2 = EDGE_STICKERS[1] as number[];
    const c = swap(swap(base, e1[0] as number, e2[0] as number), e1[1] as number, e2[1] as number);
    expect(codes(c)).toEqual(["parity"]);
  });
  it("the same edge twice is reported as a duplicate", () => {
    const e1 = EDGE_STICKERS[0] as number[];
    const e2 = EDGE_STICKERS[1] as number[];
    const c = clone(base);
    c.f[e2[0] as number] = base.f[e1[0] as number] as number;
    c.f[e2[1] as number] = base.f[e1[1] as number] as number;
    expect(codes(c)).toContain("duplicate-edge");
  });
});

describe("suggestFix", () => {
  const rotateFace = (c: Cube, face: Face, quarters: number): Cube => {
    let out = c;
    for (let q = 0; q < quarters; q++) {
      const next = out.f.slice();
      for (let r = 0; r < 3; r++)
        for (let col = 0; col < 3; col++)
          next[face * 9 + r * 3 + col] = out.f[face * 9 + (2 - col) * 3 + r] as number;
      out = { n: 3, f: next };
    }
    return out;
  };
  it("finds a face that was entered rotated", () => {
    let found = 0;
    let total = 0;
    for (let seed = 0; seed < 40; seed++) {
      const good = scramble(1000 + seed);
      const broken = rotateFace(good, (seed % 6) as Face, 1 + (seed % 3));
      if (validate3(broken).ok) continue;
      total++;
      const fix = suggestFix(broken);
      if (fix) {
        found++;
        expect(equals(fix.cube, good)).toBe(true);
      }
    }
    expect(total).toBeGreaterThan(20);
    expect(found / total).toBeGreaterThan(0.8);
  });
  it("returns null for a valid cube", () => {
    expect(suggestFix(solved(3))).toBeNull();
  });
});

describe("orientationMoves", () => {
  it("brings the requested centres to U and F", () => {
    const base = scramble(5);
    for (let a = 0; a < 6; a++)
      for (let b = 0; b < 6; b++) {
        const moves = orientationMoves(base, a, b);
        if (a === b || (a % 3 === b % 3 && a !== b)) {
          expect(moves).toBeNull();
          continue;
        }
        expect(moves).not.toBeNull();
        const c = applyAll(base, moves ?? []);
        expect([c.f[4], c.f[2 * 9 + 4]]).toEqual([a, b]);
      }
    expect(apply(solved(3), rotation(3, "y", 1)).f[2 * 9 + 4]).toBe(1);
    expect(parse("x", 3)).toHaveLength(1);
  });
});

describe("review fixes", () => {
  it("rejects malformed moves", () => {
    const bad = { face: 1, lo: 1, hi: 1 } as const;
    expect(() => apply(solved(3), { ...bad, turns: 0 } as unknown as Move)).toThrow(RangeError);
    expect(() => apply(solved(3), { ...bad, turns: 4 } as unknown as Move)).toThrow(RangeError);
    expect(() => apply(solved(3), { ...bad, face: 6 as Face, turns: 1 })).toThrow(RangeError);
  });
  it("key() distinguishes out-of-range colour values", () => {
    const a: Cube = { n: 1, f: Uint8Array.from([25, 5, 0, 0, 0, 0]) };
    const b: Cube = { n: 1, f: Uint8Array.from([2, 55, 0, 0, 0, 0]) };
    expect(key(a)).not.toBe(key(b));
  });
  it("suggestFix stays silent when the fix is ambiguous", () => {
    // After R2 L2 the U and D faces look alike: turning either one gives a valid cube.
    const c = applyAll(solved(3), parse("R2 L2", 3));
    const broken = clone(c);
    const u = Array.from(c.f.slice(0, 9));
    [6, 3, 0, 7, 4, 1, 8, 5, 2].forEach((src, i) => (broken.f[i] = u[src] as number));
    expect(validate3(broken).ok).toBe(false);
    expect(suggestFix(broken)).toBeNull();
  });
  it("toCubie returns null for invalid cubes", () => {
    expect(toCubie(solved(3))).not.toBeNull();
    const c = clone(solved(3));
    c.f[5] = 3;
    expect(toCubie(c)).toBeNull();
  });
});

describe("input hardening", () => {
  it("rejects bad sizes and bad sticker values", () => {
    expect(() => fromFacelets(0, [])).toThrow(RangeError);
    expect(() => fromFacelets(21, new Array<number>(6 * 21 * 21).fill(0))).toThrow(RangeError);
    for (const bad of [-1, 300, 1.5, Number.NaN, 6]) {
      const f = new Array<number>(54).fill(0);
      f[3] = bad;
      expect(() => fromFacelets(3, f)).toThrow(RangeError);
    }
    expect(() => fromFacelets(3, new Array<number>(54).fill(EMPTY))).not.toThrow();
  });
  it("rejects cubes with the wrong sticker count", () => {
    const short: Cube = { n: 3, f: new Uint8Array(60) };
    expect(() => validate3(short)).toThrow(RangeError);
    expect(() => apply(short, { face: 0, lo: 1, hi: 1, turns: 1 })).toThrow(RangeError);
  });
  it("randomMoves refuses silly lengths; fromCubie refuses impossible pieces", () => {
    expect(() => randomMoves(3, Number.POSITIVE_INFINITY, seededRng(1))).toThrow(RangeError);
    expect(randomMoves(3, 50, seededRng(1))).toHaveLength(50);
    expect(() =>
      fromCubie({
        cp: [0, 0, 2, 3, 4, 5, 6, 7],
        co: Array<number>(8).fill(0),
        ep: Array.from({ length: 12 }, (_, i) => i),
        eo: Array<number>(12).fill(0),
      }),
    ).toThrow(RangeError);
  });
  it("orientationMoves is null for opposite colours; centreColour needs odd sizes", () => {
    expect(orientationMoves(solved(3), 0, 3)).toBeNull();
    expect(() => orientationMoves(solved(4), 0, 2)).toThrow(RangeError);
  });
});
