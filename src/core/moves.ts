import { assertCube, isValidSize } from "./cube.js";
import { movePerm } from "./geometry.js";
import type { Cube, Face, Move } from "./types.js";

export function isValidMove(n: number, m: Move): boolean {
  // Widen to number: callers may pass unchecked values at runtime.
  const t: number = m.turns;
  const turnsOk = t === 1 || t === 2 || t === 3;
  return (
    isValidSize(n) &&
    turnsOk &&
    Number.isInteger(m.face) &&
    m.face >= 0 &&
    m.face <= 5 &&
    Number.isInteger(m.lo) &&
    Number.isInteger(m.hi) &&
    m.lo >= 1 &&
    m.lo <= m.hi &&
    m.hi <= n
  );
}

export function apply(c: Cube, m: Move): Cube {
  assertCube(c);
  if (!isValidMove(c.n, m)) throw new RangeError("invalid move for this cube size");
  const perm = movePerm(c.n, m.face, m.lo, m.hi, m.turns);
  const out = new Uint8Array(c.f.length);
  // perm entries are always in range, so the typed-array reads are safe.
  for (let i = 0; i < out.length; i++) out[i] = c.f[perm[i] as number] as number;
  return { n: c.n, f: out };
}

export function applyAll(c: Cube, ms: readonly Move[]): Cube {
  let cur = c;
  for (const m of ms) cur = apply(cur, m);
  return cur;
}

export function invert(ms: readonly Move[]): Move[] {
  return ms.map((m) => ({ ...m, turns: (4 - m.turns) as 1 | 2 | 3 })).reverse();
}

/** Whole-cube rotation: x turns like R, y like U, z like F (all layers). */
export function rotation(n: number, axis: "x" | "y" | "z", turns: 1 | 2 | 3): Move {
  const face: Face = axis === "x" ? 1 : axis === "y" ? 0 : 2;
  return { face, lo: 1, hi: n, turns };
}
