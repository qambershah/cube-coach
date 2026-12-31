import { describe, expect, it } from "vitest";
import { applyAll, isSolved, parse, solved, type Cube } from "../../src/core/index.js";
import { ALGS, READINGS, type Block } from "../../src/ui/readings.js";
import { inverseMoves } from "../../src/ui/words.js";

const S = solved(3);
const run = (s: string, times = 1): Cube => {
  let c = S;
  for (let i = 0; i < times; i++) c = applyAll(c, parse(s, 3));
  return c;
};
/** The cube as it must have been so that the sequence solves it. */
const before = (s: string): Cube => applyAll(S, inverseMoves(parse(s, 3)));
const changed = (c: Cube): number[] => [...c.f.keys()].filter((i) => c.f[i] !== S.f[i]);
// Faces are U R F D L B, nine stickers each, row by row.
const TOP_LAYER = new Set([
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 18, 19, 20, 36, 37, 38, 45, 46, 47,
]);
const W = 0;
const BOTTOM = 3;
const RED = 1;
const GREEN = 2;
const ORANGE = 4;

describe("every sequence in the readings is used as the text says", () => {
  it("quotes only sequences that parse, and every quoted sequence is in ALGS", () => {
    const quoted = READINGS.flatMap((r) =>
      r.blocks.filter((b): b is Extract<Block, { alg: string }> => "alg" in b),
    ).map((b) => b.alg);
    expect(new Set(quoted)).toEqual(new Set(Object.values(ALGS)));
    for (const a of quoted) expect(parse(a, 3).length).toBeGreaterThan(0);
  });

  it("step 2: the corner move returns to solved after exactly six repeats, so a corner drops in after 1, 3 or 5", () => {
    for (let k = 1; k < 6; k++) expect(isSolved(run(ALGS.cornerDrop, k))).toBe(false);
    expect(isSolved(run(ALGS.cornerDrop, 6))).toBe(true);
    // In this model the bottom layer is yellow (D). The corner that belongs at the bottom front-right sits at the
    // top front-right (stickers 8, 9, 20) after undoing 1, 3 or 5 repeats, and its bottom-layer sticker shows on a
    // different one of those three places each time: the three ways a corner can face.
    const whiteAt = [1, 3, 5].map((k) => {
      const c = applyAll(S, inverseMoves(parse(Array(k).fill(ALGS.cornerDrop).join(" "), 3)));
      const place = [8, 9, 20];
      expect(place.map((i) => c.f[i]).sort()).toEqual([RED, GREEN, BOTTOM].sort());
      return place.find((i) => c.f[i] === BOTTOM);
    });
    expect(new Set(whiteAt).size).toBe(3);
  });

  it("step 3: the edge at the top front with its front colour right goes to the right or the left slot", () => {
    const right = before(ALGS.edgeRight);
    expect([right.f[7], right.f[19]]).toEqual([RED, GREEN]);
    const left = before(ALGS.edgeLeft);
    expect([left.f[7], left.f[19]]).toEqual([ORANGE, GREEN]);
  });

  it("step 4: the line move wants a left-to-right line, the L move an L at the back and left", () => {
    const yellowEdges = (c: Cube): number[] => [1, 3, 5, 7].filter((i) => c.f[i] === W);
    expect(yellowEdges(before(ALGS.crossLine))).toEqual([3, 5]);
    expect(yellowEdges(before(ALGS.crossL))).toEqual([1, 3]);
  });

  it("steps 4 to 6 only touch the top layer: the lower two layers stay as they were", () => {
    for (const a of [ALGS.crossLine, ALGS.crossL, ALGS.edgesSwap, ALGS.cornersCycle])
      for (const i of changed(run(a)))
        expect(TOP_LAYER.has(i), `${a}: sticker ${String(i)}`).toBe(true);
  });

  it("step 5: swaps exactly the front and left top edges and leaves the back and right ones", () => {
    const c = run(ALGS.edgesSwap);
    expect(c.f[19]).toBe(S.f[37]);
    expect(c.f[37]).toBe(S.f[19]);
    expect(c.f[10]).toBe(S.f[10]);
    expect(c.f[46]).toBe(S.f[46]);
  });

  it("step 6: keeps the front-right top corner where it is", () => {
    const c = run(ALGS.cornersCycle);
    for (const i of [8, 9, 20]) expect(c.f[i]).toBe(S.f[i]);
    expect(changed(c).length).toBeGreaterThan(0);
  });

  it("step 7: three pairs of the twist moves in a row put everything back", () => {
    const pair = `${ALGS.cornerTwist} ${ALGS.cornerTwist}`;
    expect(isSolved(run(pair, 1))).toBe(false);
    expect(isSolved(run(pair, 2))).toBe(false);
    expect(isSolved(run(pair, 3))).toBe(true);
  });
});

describe("readings", () => {
  it("have unique ids and sensible lengths", () => {
    expect(new Set(READINGS.map((r) => r.id)).size).toBe(READINGS.length);
    for (const r of READINGS) {
      expect(r.minutes).toBeLessThanOrEqual(3);
      expect(r.blocks.length).toBeGreaterThan(0);
    }
  });
});
