import { describe, expect, it } from "vitest";
import { EDGE_STICKERS, CORNER_STICKERS } from "../../src/core/cubie3.js";
import { solved, type Cube } from "../../src/core/index.js";
import { PATTERNS, playthrough } from "../../src/ui/patterns.js";

const final = (id: string): Cube => {
  const p = PATTERNS.find((x) => x.id === id);
  if (!p) throw new Error(`no pattern ${id}`);
  const { states } = playthrough(p);
  const last = states[states.length - 1];
  if (!last) throw new Error("no states");
  return last;
};
/** The nine stickers of a face, row by row. */
const face = (c: Cube, f: number): number[] =>
  Array.from({ length: 9 }, (_, i) => c.f[f * 9 + i] ?? 255);
const centre = (c: Cube, f: number): number => c.f[f * 9 + 4] ?? 255;
const OPPOSITE = [3, 4, 5, 0, 1, 2]; // U R F D L B

describe("patterns", () => {
  it("have unique ids and valid, non-empty move lists", () => {
    expect(new Set(PATTERNS.map((p) => p.id)).size).toBe(PATTERNS.length);
    for (const p of PATTERNS) expect(playthrough(p).moves.length).toBeGreaterThan(0);
  });

  it("never move a centre (so 'white on top, green in front' always holds)", () => {
    for (const p of PATTERNS) {
      const end = final(p.id);
      for (let f = 0; f < 6; f++) expect(centre(end, f)).toBe(centre(solved(3), f));
    }
  });

  it("checkerboard: corners and centre keep the face colour, edges take the opposite colour", () => {
    const c = final("checkerboard");
    for (let f = 0; f < 6; f++) {
      const g = face(c, f);
      for (const i of [0, 2, 4, 6, 8]) expect(g[i]).toBe(centre(c, f));
      for (const i of [1, 3, 5, 7]) expect(g[i]).toBe(centre(c, OPPOSITE[f] ?? 0));
    }
  });

  it("six spots: eight stickers of one other colour round each centre", () => {
    const c = final("six-spots");
    for (let f = 0; f < 6; f++) {
      const g = face(c, f);
      const ring = g.filter((_, i) => i !== 4);
      expect(new Set(ring).size).toBe(1);
      expect(ring[0]).not.toBe(centre(c, f));
    }
  });

  it("cube in a cube: four stickers of the centre colour in a 2x2 with the centre, five of one other colour", () => {
    const c = final("cube-in-cube");
    const blocks = [
      [0, 1, 3, 4],
      [1, 2, 4, 5],
      [3, 4, 6, 7],
      [4, 5, 7, 8],
    ];
    for (let f = 0; f < 6; f++) {
      const g = face(c, f);
      const mine = g.map((v, i) => (v === centre(c, f) ? i : -1)).filter((i) => i >= 0);
      expect(mine).toHaveLength(4);
      expect(blocks.some((b) => b.every((i) => mine.includes(i)))).toBe(true);
      expect(new Set(g.filter((v) => v !== centre(c, f))).size).toBe(1);
    }
  });

  it("plus signs: the plus is the centre colour, the four corners are one other colour", () => {
    const c = final("cross");
    for (let f = 0; f < 6; f++) {
      const g = face(c, f);
      for (const i of [1, 3, 4, 5, 7]) expect(g[i]).toBe(centre(c, f));
      const corners = [0, 2, 6, 8].map((i) => g[i]);
      expect(new Set(corners).size).toBe(1);
      expect(corners[0]).not.toBe(centre(c, f));
    }
  });

  it("three-colour mirror: three colours on every face, mirrored both ways", () => {
    const c = final("three-colour-mirror");
    for (let f = 0; f < 6; f++) {
      const g = face(c, f);
      expect(new Set(g).size).toBe(3);
      for (let r = 0; r < 3; r++) expect(g[r * 3]).toBe(g[r * 3 + 2]); // left = right
      for (let k = 0; k < 3; k++) expect(g[k]).toBe(g[6 + k]); // top = bottom
    }
  });

  it("python: two colours on every face; vertical stripes on top, horizontal bands underneath", () => {
    const c = final("python");
    for (let f = 0; f < 6; f++) expect(new Set(face(c, f)).size).toBe(2);
    const top = face(c, 0);
    expect(top.slice(0, 3)).toEqual(top.slice(3, 6));
    expect(top.slice(3, 6)).toEqual(top.slice(6, 9));
    const bottom = face(c, 3);
    for (const r of [0, 1, 2]) expect(new Set(bottom.slice(r * 3, r * 3 + 3)).size).toBe(1);
    expect(bottom.slice(0, 3)).toEqual(bottom.slice(6, 9));
  });

  it("stripes: top and bottom solid, each side three identical rows of three colours", () => {
    const c = final("stripes");
    for (const f of [0, 3]) expect(new Set(face(c, f)).size).toBe(1);
    for (const f of [1, 2, 4, 5]) {
      const g = face(c, f);
      expect(new Set(g).size).toBe(3);
      expect(g.slice(0, 3)).toEqual(g.slice(3, 6));
      expect(g.slice(3, 6)).toEqual(g.slice(6, 9));
    }
  });

  it("superflip: every corner solved, every edge in place but flipped", () => {
    const c = final("superflip");
    const s = solved(3);
    for (const st of CORNER_STICKERS) for (const i of st) expect(c.f[i]).toBe(s.f[i]);
    for (const [a, b] of EDGE_STICKERS) {
      expect(c.f[a ?? 0]).toBe(s.f[b ?? 0]);
      expect(c.f[b ?? 0]).toBe(s.f[a ?? 0]);
    }
  });
});
