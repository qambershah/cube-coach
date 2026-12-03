export type Lab = readonly [number, number, number];
export type Rgb = readonly [number, number, number];

export const srgbToLinear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** Linear-light RGB (0-1) to CIELAB, D65 white point. */
export function linearToLab(lr: number, lg: number, lb: number): Lab {
  const x = (0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb) / 0.95047;
  const y = 0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb;
  const z = (0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb) / 1.08883;
  const f = (t: number): number =>
    t > 216 / 24389 ? Math.cbrt(Math.max(t, 0)) : ((24389 / 27) * Math.max(t, 0) + 16) / 116;
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** sRGB (0-255) to CIELAB. */
export function rgbToLab(r: number, g: number, b: number): Lab {
  return linearToLab(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));
}

/**
 * Distance used to compare sticker colours. Lightness is down-weighted: even after we correct for the
 * light, brightness varies across a face, while hue/chroma (a, b) stay informative.
 */
export function distance(p: Lab, q: Lab, lightnessWeight = 0.6): number {
  const dl = (p[0] - q[0]) * lightnessWeight;
  const da = p[1] - q[1];
  const db = p[2] - q[2];
  return Math.sqrt(dl * dl + da * da + db * db);
}

/** Typical sticker colours (sRGB) under neutral light, by colour id (U R F D L B = white red green yellow orange blue). */
export const TYPICAL_RGB: readonly Rgb[] = [
  [232, 232, 226],
  [186, 26, 36],
  [22, 138, 72],
  [236, 206, 32],
  [236, 108, 26],
  [26, 72, 188],
];
