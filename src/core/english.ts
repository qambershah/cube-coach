import type { Move } from "./types.js";

const FACE_NAMES = ["top", "right", "front", "bottom", "left", "back"] as const;

/** Plain-English instruction for one move, generated from the move itself so it can't drift. */
export function describeMove(m: Move, n = 3): string {
  const name = FACE_NAMES[m.face];
  const whole = m.lo === 1 && m.hi === n;
  const dir =
    m.turns === 2
      ? "a half turn"
      : m.turns === 1
        ? "a quarter turn clockwise"
        : "a quarter turn anticlockwise";
  if (whole) return `Turn the whole cube: ${dir}, as if turning the ${name} face`;
  if (m.lo === 1 && m.hi === 1) return `Turn the ${name} layer ${dir} (as you look at that face)`;
  return `Turn layers ${String(m.lo)}-${String(m.hi)} from the ${name} ${dir}`;
}

export function describeMoves(ms: readonly Move[], n = 3): string[] {
  return ms.map((m) => describeMove(m, n));
}
