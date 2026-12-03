import { EMPTY, type Cube } from "../core/index.js";
import { at } from "../core/util.js";
import { TYPICAL_RGB, distance, linearToLab, srgbToLinear, type Lab, type Rgb } from "./color.js";
import { assignCapacity } from "./capacity.js";

export interface Classification {
  readonly cube: Cube;
  /** Per sticker: distance to the next-best colour minus distance to the chosen one (bigger = surer). */
  readonly margin: readonly number[];
  /** Per sticker: distance to each of the six colours (empty for centres). Lets a repair step try the runner-up colour. */
  readonly distances: readonly (readonly number[])[];
  /** Stickers the user should double-check (assigned colour differs from the nearest, or too close to call). */
  readonly doubtful: readonly number[];
}

/** A sticker is doubtful when the best two colours are closer together than this. */
export const MIN_MARGIN = 10;

const TYPICAL_LINEAR = TYPICAL_RGB.map((c): [number, number, number] => [
  srgbToLinear(c[0]),
  srgbToLinear(c[1]),
  srgbToLinear(c[2]),
]);

function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  return at(v, v.length >> 1);
}

/**
 * Turn the sampled colours of all six faces (U R F D L B, each n*n in reading order, as RGB 0-255) into a
 * cube. The centres of an odd-sized cube say which colour is which. Every shot is lit differently, so
 * each shot first gets its own white balance and brightness estimated (starting from its centre, then refined
 * using the stickers matched so far). Then every non-centre sticker is matched to a colour with each colour
 * used exactly n*n - 1 times (the "capacity" rule), which fixes most near-miss confusions.
 */
export function classify(n: number, faces: readonly (readonly Rgb[])[]): Classification {
  if (n % 2 === 0) throw new RangeError("scanning needs an odd-sized cube (it uses the centres)");
  if (faces.length !== 6) throw new RangeError("need all six faces");
  const area = n * n;
  const mid = (n >> 1) * n + (n >> 1);
  const perColour = area - 1;
  for (const f of faces)
    if (f.length !== area) throw new RangeError("wrong number of samples on a face");

  const linear = faces.map((f) =>
    f.map((c): [number, number, number] => [
      srgbToLinear(c[0]),
      srgbToLinear(c[1]),
      srgbToLinear(c[2]),
    ]),
  );
  // Per-shot light: linear gain per channel. Start from the centre's overall brightness only (saturated centres
  // have near-zero channels, which would make per-channel ratios mostly noise), then refine below.
  const luma = (c: readonly number[]): number =>
    0.2126 * at(c, 0) + 0.7152 * at(c, 1) + 0.0722 * at(c, 2);
  const gains: [number, number, number][] = linear.map((f, face) => {
    const g = luma(at(f, mid)) / Math.max(luma(at(TYPICAL_LINEAR, face)), 1e-4);
    return [g, g, g];
  });

  const stickers: { face: number; k: number }[] = [];
  faces.forEach((f, face) => {
    for (let k = 0; k < f.length; k++) if (k !== mid) stickers.push({ face, k });
  });

  const normalise = (face: number, k: number): Lab => {
    const c = at(at(linear, face), k);
    const g = at(gains, face);
    return linearToLab(
      c[0] / Math.max(g[0], 1e-4),
      c[1] / Math.max(g[1], 1e-4),
      c[2] / Math.max(g[2], 1e-4),
    );
  };
  const refs: Lab[] = TYPICAL_LINEAR.map((t) => linearToLab(t[0], t[1], t[2]));

  let colours: number[] = [];
  let dist: number[][] = [];
  for (let iter = 0; iter < 4; iter++) {
    dist = stickers.map(({ face, k }) => {
      const lab = normalise(face, k);
      return refs.map((r) => distance(lab, r));
    });
    colours = assignCapacity(dist, 6, perColour);
    // Re-estimate each shot's light from the stickers matched so far (robust: median of ratios).
    for (let face = 0; face < 6; face++) {
      const ratios: number[][] = [[], [], []];
      const add = (k: number, colour: number): void => {
        const c = at(at(linear, face), k);
        const t = at(TYPICAL_LINEAR, colour);
        // Channels where the typical colour is nearly black say little about the light: skip them.
        for (let ch = 0; ch < 3; ch++)
          if (at(t, ch) >= 0.05) at(ratios, ch).push(at(c, ch) / at(t, ch));
      };
      add(mid, face);
      stickers.forEach((s, i) => {
        if (s.face === face) add(s.k, at(colours, i));
      });
      const old = at(gains, face);
      gains[face] = [0, 1, 2].map((ch) =>
        at(ratios, ch).length > 0 ? median(at(ratios, ch)) : at(old, ch),
      ) as [number, number, number];
    }
  }

  // Final pass with the refined light.
  dist = stickers.map(({ face, k }) => {
    const lab = normalise(face, k);
    return refs.map((r) => distance(lab, r));
  });
  const finalColours = assignCapacity(dist, 6, perColour);

  const f = new Uint8Array(6 * area).fill(EMPTY);
  for (let face = 0; face < 6; face++) f[face * area + mid] = face;
  const margin = new Array<number>(6 * area).fill(Number.POSITIVE_INFINITY);
  const doubtful: number[] = [];
  stickers.forEach(({ face, k }, s) => {
    const index = face * area + k;
    const colour = at(finalColours, s);
    f[index] = colour;
    const row = at(dist, s);
    const chosen = at(row, colour);
    let other = Number.POSITIVE_INFINITY;
    let nearest = 0;
    for (let c = 0; c < 6; c++) {
      if (at(row, c) < at(row, nearest)) nearest = c;
      if (c !== colour && at(row, c) < other) other = at(row, c);
    }
    const m = other - chosen;
    margin[index] = m;
    if (nearest !== colour || m < MIN_MARGIN) doubtful.push(index);
  });
  const distances: number[][] = Array.from({ length: 6 * area }, () => []);
  stickers.forEach(({ face, k }, s) => {
    distances[face * area + k] = at(dist, s);
  });
  return { cube: { n, f }, margin, distances, doubtful };
}
