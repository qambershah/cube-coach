import { at } from "../core/util.js";
import type { Rgb } from "./color.js";

/** Plain pixel buffer (RGBA), so this works on ImageData in the browser and on synthetic images in tests. */
export interface Pixels {
  readonly data: ArrayLike<number>;
  readonly width: number;
  readonly height: number;
}

/** Square region of the frame that holds the cube face, in pixels. */
export interface Region {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

/** The overlay square: centred, 70% of the shorter side. */
export function defaultRegion(width: number, height: number): Region {
  const size = Math.floor(0.7 * Math.min(width, height));
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size };
}

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return at(values, values.length >> 1);
}

/**
 * Colour of each of the n*n cells of the face inside `region` (reading order), measured as the median of
 * the middle 40% of each cell (avoids sticker edges and most of the glare/logo clutter).
 * `mirror` flips left-right, for front-facing cameras that show a mirror image.
 */
export function sampleFace(img: Pixels, region: Region, n: number, mirror = false): Rgb[] {
  const cell = region.size / n;
  const out: Rgb[] = [];
  for (let row = 0; row < n; row++)
    for (let col = 0; col < n; col++) {
      const c = mirror ? n - 1 - col : col;
      const x0 = Math.floor(region.x + (c + 0.3) * cell);
      const x1 = Math.max(x0 + 1, Math.floor(region.x + (c + 0.7) * cell));
      const y0 = Math.floor(region.y + (row + 0.3) * cell);
      const y1 = Math.max(y0 + 1, Math.floor(region.y + (row + 0.7) * cell));
      const rs: number[] = [];
      const gs: number[] = [];
      const bs: number[] = [];
      for (let y = Math.max(0, y0); y < Math.min(img.height, y1); y++)
        for (let x = Math.max(0, x0); x < Math.min(img.width, x1); x++) {
          const i = (y * img.width + x) * 4;
          rs.push(at(img.data, i));
          gs.push(at(img.data, i + 1));
          bs.push(at(img.data, i + 2));
        }
      if (rs.length === 0) out.push([0, 0, 0]);
      else out.push([median(rs), median(gs), median(bs)]);
    }
  return out;
}
