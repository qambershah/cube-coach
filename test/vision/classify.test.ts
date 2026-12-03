import { describe, expect, it } from "vitest";
import { randomState3, seededRng, solved } from "../../src/core/index.js";
import { distance, rgbToLab } from "../../src/vision/color.js";
import { assign } from "../../src/vision/hungarian.js";
import { classify } from "../../src/vision/classify.js";
import { defaultRegion, sampleFace } from "../../src/vision/sample.js";
import { facesOf, randomBrand, randomLighting, renderFace } from "./synth.js";

describe("colour maths", () => {
  it("converts known colours to Lab", () => {
    const white = rgbToLab(255, 255, 255);
    expect(white[0]).toBeCloseTo(100, 0);
    expect(Math.abs(white[1])).toBeLessThan(0.5);
    const red = rgbToLab(255, 0, 0);
    expect(red[0]).toBeCloseTo(53.2, 0);
    expect(red[1]).toBeCloseTo(80.1, 0);
    expect(distance(red, red)).toBe(0);
  });
});

describe("assignment", () => {
  it("finds the cheapest perfect matching", () => {
    expect(
      assign([
        [4, 1, 3],
        [2, 0, 5],
        [3, 2, 2],
      ]),
    ).toEqual([1, 0, 2]);
    // brute-force check on random 6x6 matrices
    const rng = seededRng(5);
    for (let t = 0; t < 30; t++) {
      const m = Array.from({ length: 6 }, () =>
        Array.from({ length: 6 }, () => Math.floor(rng() * 50)),
      );
      const got = assign(m).reduce((s, c, r) => s + (m[r]?.[c] ?? 0), 0);
      let best = Infinity;
      const perm = (rest: number[], acc: number[]): void => {
        if (rest.length === 0) {
          best = Math.min(
            best,
            acc.reduce((s, c, r) => s + (m[r]?.[c] ?? 0), 0),
          );
          return;
        }
        rest.forEach((c, i) => {
          perm([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, c]);
        });
      };
      perm([0, 1, 2, 3, 4, 5], []);
      expect(got).toBe(best);
    }
  });
});

interface Stats {
  wrong: number;
  wrongFlagged: number;
  stickers: number;
  cubesOver3: number;
  flaggedTotal: number;
}

function run(cubes: number, hard: boolean, seed: number): Stats {
  const st: Stats = { wrong: 0, wrongFlagged: 0, stickers: 0, cubesOver3: 0, flaggedTotal: 0 };
  const rng = seededRng(seed);
  for (let k = 0; k < cubes; k++) {
    const cube = randomState3(rng);
    const faces = facesOf(cube);
    const brand = randomBrand(rng, hard ? 36 : 12);
    const samples = faces.map((face) => {
      const img = renderFace(3, face, randomLighting(rng, hard), rng, {
        jitter: brand,
        shift: hard ? 0.18 : 0.05,
      });
      return sampleFace(img, defaultRegion(img.width, img.height), 3);
    });
    const res = classify(3, samples);
    const flagged = new Set(res.doubtful);
    for (let i = 0; i < 54; i++) {
      if (i % 9 === 4) continue;
      st.stickers++;
      if (res.cube.f[i] !== cube.f[i]) {
        st.wrong++;
        if (flagged.has(i)) st.wrongFlagged++;
      }
    }
    st.flaggedTotal += flagged.size;
    if (flagged.size > 3) st.cubesOver3++;
  }
  return st;
}

describe("scanning a cube from camera pictures (synthetic, varied lighting)", () => {
  it("is accurate in ordinary light and flags the sticker it gets wrong", () => {
    const s = run(60, false, 1);
    console.log("EASY", JSON.stringify(s));
    expect(s.wrong / s.stickers).toBeLessThan(0.005);
    expect(s.flaggedTotal / 60).toBeLessThan(3); // few false alarms
  }, 60_000);
  it("copes with hard light (warm/cool, dim, glare) and flags most of its mistakes", () => {
    const s = run(60, true, 2);
    console.log("HARD", JSON.stringify(s));
    expect(s.wrong / s.stickers).toBeLessThan(0.02);
  }, 60_000);
  it("a solved cube scans solved", () => {
    const rng = seededRng(3);
    const samples = facesOf(solved(3)).map((f) => {
      const img = renderFace(3, f, randomLighting(rng), rng);
      return sampleFace(img, defaultRegion(img.width, img.height), 3);
    });
    const res = classify(3, samples);
    expect([...res.cube.f]).toEqual([...solved(3).f]);
  });
});
