import { EMPTY, type Cube } from "./types.js";

export const MAX_SIZE = 20;

export function isValidSize(n: number): boolean {
  return Number.isInteger(n) && n >= 1 && n <= MAX_SIZE;
}

export function assertSize(n: number): void {
  if (!isValidSize(n))
    throw new RangeError(`unsupported cube size ${String(n)} (1..${String(MAX_SIZE)})`);
}

/** Throws unless the cube has a supported size and exactly 6*n*n stickers. */
export function assertCube(c: Cube): void {
  assertSize(c.n);
  if (c.f.length !== 6 * c.n * c.n) throw new RangeError("wrong number of stickers");
}

export function solved(n: number): Cube {
  if (!Number.isInteger(n) || n < 1 || n > 20)
    throw new RangeError(`unsupported cube size ${String(n)}`);
  const area = n * n;
  const f = new Uint8Array(6 * area);
  for (let i = 0; i < f.length; i++) f[i] = Math.floor(i / area);
  return { n, f };
}

export function fromFacelets(n: number, facelets: ArrayLike<number>): Cube {
  assertSize(n);
  if (facelets.length !== 6 * n * n) throw new RangeError("wrong number of stickers");
  for (let i = 0; i < facelets.length; i++) {
    const v = facelets[i];
    if (v === undefined || !Number.isInteger(v) || ((v < 0 || v > 5) && v !== EMPTY))
      throw new RangeError(`sticker ${String(i)} must be a colour 0..5 or EMPTY`);
  }
  return { n, f: Uint8Array.from(facelets) };
}

export function clone(c: Cube): Cube {
  return { n: c.n, f: c.f.slice() };
}

export function equals(a: Cube, b: Cube): boolean {
  if (a.n !== b.n) return false;
  for (let i = 0; i < a.f.length; i++) if (a.f[i] !== b.f[i]) return false;
  return true;
}

/** Solved in any orientation: every face is one colour. */
export function isSolved(c: Cube): boolean {
  const area = c.n * c.n;
  for (let face = 0; face < 6; face++) {
    const first = c.f[face * area];
    for (let i = 1; i < area; i++) if (c.f[face * area + i] !== first) return false;
  }
  return true;
}

export function key(c: Cube): string {
  return `${String(c.n)}:${Array.from(c.f).join(",")}`;
}

/** How many stickers of each colour 0..5 (index 6 = empty/other). For the live counters in the UI. */
export function colourCounts(c: Cube): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const v of c.f) {
    const slot = v < 6 ? v : 6;
    counts[slot] = (counts[slot] ?? 0) + 1;
  }
  return counts;
}
