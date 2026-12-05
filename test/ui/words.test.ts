import { describe, expect, it } from "vitest";
import {
  applyAll,
  equals,
  nextStep,
  parse,
  randomState3,
  seededRng,
  solved,
} from "../../src/core/index.js";
import { centreOf, groupSizes, holdLine, inverseMoves, wordsFor } from "../../src/ui/words.js";

describe("words", () => {
  it("describes how to hold a solved cube by centre colours", () => {
    expect(holdLine(solved(3))).toBe(
      "Hold your cube with the white centre on top and the green centre facing you.",
    );
  });
  it("names the layer by the centre colour of the face that turns", () => {
    const { lines, faceColours } = wordsFor(solved(3), parse("R U' F2", 3));
    expect(lines[0]).toMatch(/red-centre layer \(right\) a quarter turn clockwise/);
    expect(lines[1]).toMatch(/white-centre layer \(top\) a quarter turn anticlockwise/);
    expect(lines[2]).toMatch(/green-centre layer \(front\) a half turn/);
    expect(faceColours).toEqual([1, 0, 2]);
  });
  it("follows the cube as whole-cube turns change which centre is where", () => {
    // After z2 the orange centre is on the right and the white one on the bottom.
    const { lines } = wordsFor(solved(3), parse("z2 R", 3));
    expect(lines[0]).toMatch(/white centre should be on the bottom|yellow centre should be on top/);
    expect(lines[0]).toMatch(/green centre facing you/);
    expect(lines[1]).toMatch(/orange-centre layer \(right\)/);
  });
  it("matches the real centre colours at every move of every solver step", () => {
    for (let seed = 0; seed < 40; seed++) {
      let c = randomState3(seededRng(seed));
      for (let i = 0; i < 40; i++) {
        const s = nextStep(c, 0);
        if (s.kind === "solved" || s.kind === "invalid") break;
        const { lines, faceColours } = wordsFor(c, s.moves);
        expect(lines).toHaveLength(s.moves.length);
        let cur = c;
        s.moves.forEach((m, j) => {
          if (!(m.lo === 1 && m.hi === 1)) {
            expect(faceColours[j]).toBeNull();
          } else {
            expect(faceColours[j]).toBe(centreOf(cur, m.face));
          }
          cur = applyAll(cur, [m]);
        });
        c = cur;
      }
    }
  });
  it("inverse moves undo a sequence", () => {
    const c = randomState3(seededRng(5));
    const seq = parse("R U R' U' F2 D L' z2", 3);
    expect(equals(applyAll(applyAll(c, seq), inverseMoves(seq)), c)).toBe(true);
  });
  it("groups sequences at their trigger boundaries", () => {
    const sizes = (t: string): number[] => groupSizes(parse(t, 3));
    expect(sizes("R U R' U'")).toEqual([4]);
    expect(sizes("U' L U L' U'")).toEqual([4, 1]);
    expect(sizes("R' D' R D R' D' R D U R' D' R D U2")).toEqual([4, 4, 1, 4, 1]);
    expect(sizes("U2 F U R U' R' F'")).toEqual([2, 4, 1]);
    expect(sizes("")).toEqual([]);
    for (let seed = 0; seed < 40; seed++) {
      let c = randomState3(seededRng(seed));
      for (let i = 0; i < 40; i++) {
        const s = nextStep(c, 0);
        if (s.kind === "solved" || s.kind === "invalid") break;
        const g = groupSizes(s.moves);
        expect(g.reduce((a, b) => a + b, 0)).toBe(s.moves.length);
        for (const x of g) expect(x).toBeGreaterThan(0);
        c = applyAll(c, s.moves);
      }
    }
  });
});
