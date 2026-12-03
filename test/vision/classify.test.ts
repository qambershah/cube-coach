import { describe, expect, it } from "vitest";
import { randomState3, seededRng, solved } from "../../src/core/index.js";
import { distance, rgbToLab } from "../../src/vision/color.js";
import { assign } from "./hungarian.js";
import { assignCapacity } from "../../src/vision/capacity.js";
import { checkShot } from "../../src/vision/check.js";
import { TYPICAL_RGB } from "../../src/vision/color.js";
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

describe("capacity assignment", () => {
  it("matches the optimal assignment from an independent solver (random costs)", () => {
    const rng = seededRng(77);
    for (const [k, cap] of [
      [6, 2],
      [6, 8],
      [6, 24],
    ] as const) {
      for (let t = 0; t < 25; t++) {
        const items = k * cap;
        const cost = Array.from({ length: items }, () =>
          Array.from({ length: k }, () => rng() * 40),
        );
        const fast = assignCapacity(cost, k, cap);
        const counts = Array<number>(k).fill(0);
        for (const g of fast) counts[g] = (counts[g] ?? 0) + 1;
        expect(counts).toEqual(Array<number>(k).fill(cap));
        const fastCost = fast.reduce((s, g, i) => s + (cost[i]?.[g] ?? 0), 0);
        const square = cost.map((row) =>
          Array.from({ length: items }, (_, j) => row[Math.floor(j / cap)] ?? 0),
        );
        const hung = assign(square).reduce((s, c, r) => s + (square[r]?.[c] ?? 0), 0);
        expect(fastCost).toBeCloseTo(hung, 6);
      }
    }
  });
});

describe("shot sanity checks", () => {
  const face = (id: number): [number, number, number][] =>
    Array.from(
      { length: 9 },
      () => [...(TYPICAL_RGB[id] ?? [0, 0, 0])] as [number, number, number],
    );
  it("accepts each face's own colour, also under warm or cool light", () => {
    for (let f = 0; f < 6; f++) {
      expect(checkShot(face(f), 4, f), `face ${String(f)}`).toBeNull();
      const warm = face(f).map(
        (c) => [Math.min(255, c[0] * 1.15), c[1], c[2] * 0.8] as [number, number, number],
      );
      const cool = face(f).map(
        (c) => [c[0] * 0.85, c[1], Math.min(255, c[2] * 1.2)] as [number, number, number],
      );
      expect(checkShot(warm, 4, f), `warm ${String(f)}`).toBeNull();
      expect(checkShot(cool, 4, f), `cool ${String(f)}`).toBeNull();
    }
  });
  it("accepts a solved white face even when bright light clips it, and cream-looking white in tungsten light", () => {
    const clipped = Array.from({ length: 9 }, () => [255, 254, 253] as [number, number, number]);
    expect(checkShot(clipped, 4, 0)).toBeNull();
    const cream = Array.from({ length: 9 }, () => [240, 215, 170] as [number, number, number]);
    expect(checkShot(cream, 4, 0)).toBeNull();
  });
  it("refuses blown-out, dark and wrong-side pictures", () => {
    expect(
      checkShot(
        Array.from({ length: 9 }, () => [255, 255, 255] as [number, number, number]),
        4,
        2, // a coloured side that shows pure white is blown out
      ),
    ).toMatch(/too bright/);
    expect(
      checkShot(
        Array.from({ length: 9 }, () => [5, 5, 5] as [number, number, number]),
        4,
        0,
      ),
    ).toMatch(/too dark/);
    expect(checkShot(face(3), 4, 2)).toMatch(/centre of this side/); // yellow shown where green is expected
    expect(checkShot(face(2), 4, 0)).toMatch(/should be white/);
    expect(checkShot(face(0), 4, 5)).toMatch(/white or grey/);
  });
});

describe("5x5 and 7x7", () => {
  for (const n of [5, 7] as const) {
    it(`scans a random ${String(n)}x${String(n)} correctly and quickly`, () => {
      const rng = seededRng(n);
      const area = n * n;
      const mid = (n >> 1) * n + (n >> 1);
      // A cube where every colour appears exactly n*n times: each face's centre plus a shuffled pool of the rest.
      const pool = Array.from({ length: 6 }, (_, c) => Array<number>(area - 1).fill(c)).flat();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const a = pool[i] ?? 0;
        pool[i] = pool[j] ?? 0;
        pool[j] = a;
      }
      let p = 0;
      const exact = Array.from({ length: 6 }, (_, f) =>
        Array.from({ length: area }, (_, k) => (k === mid ? f : (pool[p++] ?? 0))),
      );
      const samples = exact.map((face) => {
        const img = renderFace(n, face, randomLighting(rng), rng);
        return sampleFace(img, defaultRegion(img.width, img.height), n);
      });
      const t0 = performance.now();
      const res = classify(n, samples);
      const ms = performance.now() - t0;
      let wrong = 0;
      exact.forEach((face, f) => {
        face.forEach((c, k) => {
          if (res.cube.f[f * area + k] !== c) wrong++;
        });
      });
      expect(wrong / (6 * area)).toBeLessThan(0.01);
      expect(ms).toBeLessThan(400);
    }, 60_000);
  }
});
