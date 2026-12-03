import { linearToLab, srgbToLinear, type Rgb } from "./color.js";
import { at } from "../core/util.js";

/** Hue angle (degrees, 0-360) and chroma of an sRGB colour. */
function hueChroma(c: Rgb): { hue: number; chroma: number } {
  const [, a, b] = linearToLab(srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]));
  return { hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, chroma: Math.hypot(a, b) };
}

const angle = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** Rough colour family of each face's centre sticker (white red green yellow orange blue, ids 0-5). */
const FAMILY_HUE = [null, 40, 150, 95, 55, 270] as const;

/**
 * Sanity-check a shot before accepting it. Returns a plain-English reason to retake, or null if it looks fine.
 * Catches a blown-out or dark picture, a blank wall, and the wrong face being shown (the centre isn't the
 * colour it should be). It is deliberately loose: real light shifts hues, and red/orange count as one family.
 */
export function checkShot(
  samples: readonly Rgb[],
  centreIndex: number,
  face: number,
): string | null {
  // Blown out = all three channels clipped to (almost) white. A white face is allowed to be mostly white (a solved
  // white side in bright light really does clip), and a blown-out picture of any coloured side is caught below by its
  // centre looking white instead of coloured.
  const bright = samples.filter((c) => Math.min(...c) >= 252).length;
  if (face !== 0 && bright / samples.length > 0.6)
    return "That picture is too bright or has glare. Move away from the light and tilt the cube a little.";
  if (Math.max(...samples.flatMap((c) => [...c])) <= 40)
    return "That picture is too dark. Find more light and try again.";
  const centre = at(samples, centreIndex);
  const { hue, chroma } = hueChroma(centre);
  const expected = at(FAMILY_HUE, face);
  if (expected === null) {
    // Warm light makes white look cream (yellowish, hue ~55-115) with some chroma; any other tint is the wrong side.
    if (chroma > 55 || (chroma > 30 && (hue < 55 || hue > 115)))
      return "The centre of this side should be white, but it looks coloured. Check you're showing the right side, or reduce the coloured light.";
  } else {
    if (chroma < 18)
      return "The centre of this side should be coloured, but it looks white or grey. Check you're showing the right side.";
    const tolerance = face === 1 || face === 4 ? 40 : 55; // red and orange are close; allow either
    const centreHue = face === 1 || face === 4 ? 47 : expected;
    if (angle(hue, centreHue) > tolerance)
      return "The centre of this side doesn't look the right colour. Check you're showing the right side and that the whole square is in view.";
  }
  return null;
}
