import { describe, expect, it } from "vitest";
import { equals, randomState3, seededRng, validate3 } from "../../src/core/index.js";
import { classify } from "../../src/vision/classify.js";
import { repair3 } from "../../src/vision/repair.js";
import { defaultRegion, sampleFace } from "../../src/vision/sample.js";
import { facesOf, randomBrand, randomLighting, renderFace } from "./synth.js";

describe("repair of an impossible scan", () => {
  it("leaves a valid scan alone", () => {
    const rng = seededRng(1);
    const cube = randomState3(rng);
    const samples = facesOf(cube).map((f) => {
      const img = renderFace(3, f, randomLighting(rng), rng);
      return sampleFace(img, defaultRegion(img.width, img.height), 3);
    });
    expect(repair3(classify(3, samples))).toBeNull();
  });
  it("fixes a swapped pair of stickers when the runner-up colours say so", () => {
    let fixed = 0;
    let tried = 0;
    for (let seed = 0; seed < 25; seed++) {
      const rng = seededRng(seed);
      const cube = randomState3(rng);
      const samples = facesOf(cube).map((f) => {
        const img = renderFace(3, f, randomLighting(rng), rng, { jitter: randomBrand(rng, 10) });
        return sampleFace(img, defaultRegion(img.width, img.height), 3);
      });
      const c = classify(3, samples);
      // Break the scan: swap two of the least certain stickers' colours.
      const order = Array.from({ length: 54 }, (_, i) => i)
        .filter((i) => i % 9 !== 4)
        .sort((a, b) => (c.margin[a] ?? 0) - (c.margin[b] ?? 0));
      const i = order[0] ?? 0;
      const j = order.find((k) => c.cube.f[k] !== c.cube.f[i]) ?? 1;
      const f = c.cube.f.slice();
      f[i] = c.cube.f[j] ?? 0;
      f[j] = c.cube.f[i] ?? 0;
      const broken = { ...c, cube: { n: 3, f } };
      if (validate3(broken.cube).ok) continue;
      tried++;
      const r = repair3(broken);
      if (r && validate3(r.cube).ok && equals(r.cube, cube)) fixed++;
    }
    expect(tried).toBeGreaterThan(15);
    expect(fixed / tried).toBeGreaterThan(0.8);
  });
});
