import { apply, rotation } from "./moves.js";
import { at } from "./util.js";
import type { Cube, Face, Move } from "./types.js";

/** Colour of a face's centre sticker (odd sizes only). */
export function centreColour(c: Cube, face: Face): number {
  if (c.n % 2 === 0) throw new RangeError("even-sized cubes have no fixed centres");
  const mid = c.n >> 1;
  return at(c.f, face * c.n * c.n + mid * c.n + mid);
}

const AXES = ["x", "y", "z"] as const;
const TURNS = [1, 2, 3] as const;

/**
 * Whole-cube rotation (at most two moves) that brings the centre of colour `up` to U and the
 * centre of colour `front` to F. Returns null if no such rotation exists (e.g. opposite colours).
 */
export function orientationMoves(c: Cube, up: number, front: number): Move[] | null {
  const ok = (cube: Cube): boolean =>
    centreColour(cube, 0) === up && centreColour(cube, 2) === front;
  if (ok(c)) return [];
  const single: Move[] = AXES.flatMap((a) => TURNS.map((t) => rotation(c.n, a, t)));
  for (const m of single) if (ok(apply(c, m))) return [m];
  for (const m of single) {
    const mid = apply(c, m);
    for (const m2 of single) if (ok(apply(mid, m2))) return [m, m2];
  }
  return null;
}
