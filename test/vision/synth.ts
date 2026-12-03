import { type Cube } from "../../src/core/index.js";
import { TYPICAL_RGB } from "../../src/vision/color.js";
import { defaultRegion, type Pixels } from "../../src/vision/sample.js";
import { seededRng, type Rng } from "../../src/core/index.js";

export const STICKER_RGB = TYPICAL_RGB;

export interface Lighting {
  gain: [number, number, number]; // colour temperature of the light
  brightness: number;
  tilt: number; // brightness gradient across the picture (0 = flat)
  noise: number; // per-pixel noise (standard deviation, 0-255 scale)
  glare: number; // number of glare spots
}

export function randomLighting(rng: Rng, hard = false): Lighting {
  const warm = (rng() - 0.5) * (hard ? 0.7 : 0.4); // -0.35..0.35: cool .. warm
  return {
    gain: [1 + warm, 1, 1 - warm],
    brightness: (hard ? 0.45 : 0.65) + rng() * (hard ? 0.7 : 0.5),
    tilt: rng() * (hard ? 0.5 : 0.3),
    noise: 2 + rng() * (hard ? 10 : 6),
    glare: hard ? Math.floor(rng() * 3) : rng() < 0.3 ? 1 : 0,
  };
}

/** Render one face (n*n colour ids, reading order) as a camera picture. */
export function renderFace(
  n: number,
  face: readonly number[],
  light: Lighting,
  rng: Rng,
  opts: { jitter?: readonly (readonly [number, number, number])[]; shift?: number } = {},
  width = 320,
  height = 240,
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  const base = defaultRegion(width, height);
  const cell0 = base.size / n;
  // The cube is not held perfectly still: the picture is offset a little from the overlay the app samples.
  const sx = (opts.shift ?? 0) * cell0 * (rng() * 2 - 1);
  const sy = (opts.shift ?? 0) * cell0 * (rng() * 2 - 1);
  const region = { x: base.x + sx, y: base.y + sy, size: base.size };
  const cell = region.size / n;
  const glareSpots = Array.from({ length: light.glare }, () => ({
    x: region.x + rng() * region.size,
    y: region.y + rng() * region.size,
    r: cell * (0.25 + rng() * 0.3),
    s: 0.4 + rng() * 0.5,
  }));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      let rgb: readonly [number, number, number] = [60, 62, 66]; // background
      const cx = Math.floor((x - region.x) / cell);
      const cy = Math.floor((y - region.y) / cell);
      if (cx >= 0 && cy >= 0 && cx < n && cy < n) {
        const fx = (x - region.x) / cell - cx;
        const fy = (y - region.y) / cell - cy;
        if (fx > 0.08 && fx < 0.92 && fy > 0.08 && fy < 0.92) {
          const id = face[cy * n + cx] ?? 0;
          const b0 = STICKER_RGB[id] ?? rgb;
          const j = opts.jitter?.[id] ?? [0, 0, 0];
          rgb = [b0[0] + j[0], b0[1] + j[1], b0[2] + j[2]];
        } else rgb = [12, 12, 14]; // plastic between stickers
      }
      const shade = light.brightness * (1 + light.tilt * ((x / width) * 2 - 1) * 0.5);
      const out = [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        let v = (rgb[c] ?? 0) * (light.gain[c] ?? 1) * shade;
        for (const g of glareSpots) {
          const d = Math.hypot(x - g.x, y - g.y);
          if (d < g.r) v = v + (255 - v) * g.s * (1 - d / g.r);
        }
        v += (rng() - 0.5) * 2 * light.noise * 1.7;
        out[c] = v;
      }
      const i = (y * width + x) * 4;
      data[i] = out[0] ?? 0;
      data[i + 1] = out[1] ?? 0;
      data[i + 2] = out[2] ?? 0;
      data[i + 3] = 255;
    }
  return { data, width, height };
}

/** Per-cube sticker brand: each colour is a bit different from the typical one. */
export function randomBrand(rng: Rng, spread: number): [number, number, number][] {
  return Array.from({ length: 6 }, () => [
    (rng() - 0.5) * spread,
    (rng() - 0.5) * spread,
    (rng() - 0.5) * spread,
  ]);
}

export function facesOf(cube: Cube): number[][] {
  const area = cube.n * cube.n;
  return Array.from({ length: 6 }, (_, f) => Array.from(cube.f.slice(f * area, (f + 1) * area)));
}

export { seededRng };
