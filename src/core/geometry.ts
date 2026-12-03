import { at } from "./util.js";
import type { Face } from "./types.js";

export type Vec = readonly [number, number, number];

const NORMALS: readonly Vec[] = [
  [0, 1, 0], // U
  [1, 0, 0], // R
  [0, 0, 1], // F
  [0, -1, 0], // D
  [-1, 0, 0], // L
  [0, 0, -1], // B
];

export function normalOf(face: Face): Vec {
  return at(NORMALS, face);
}

/** Centre of sticker (face,row,col) in doubled coordinates (x right, y up, z towards the viewer). */
export function stickerPos(n: number, face: Face, row: number, col: number): Vec {
  const a = 2 * row - (n - 1);
  const b = 2 * col - (n - 1);
  switch (face) {
    case 0:
      return [b, n, a];
    case 1:
      return [n, -a, -b];
    case 2:
      return [b, -a, n];
    case 3:
      return [b, -n, -a];
    case 4:
      return [-n, -a, b];
    case 5:
      return [-b, -a, -n];
  }
}

const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Rotate v by -90 degrees about unit axis k, i.e. clockwise when looking at the origin from +k. */
function rotateClockwise(k: Vec, v: Vec): Vec {
  const kv = dot(k, v);
  const x = cross(k, v);
  return [k[0] * kv - x[0], k[1] * kv - x[1], k[2] * kv - x[2]];
}

function faceOfNormal(v: Vec): Face {
  for (let i = 0; i < 6; i++) if (dot(at(NORMALS, i), v) === 1) return i as Face;
  throw new Error("not an axis-aligned normal");
}

const quarterCache = new Map<string, Uint16Array>();
// Bounded by n <= 20: at most ~3.8k permutations, only those actually used.
const turnCache = new Map<number, Uint16Array>();

/** Permutation p of one clockwise quarter turn: new[i] = old[p[i]]. */
function quarterPerm(n: number, face: Face, lo: number, hi: number): Uint16Array {
  const cacheKey = `${String(n)}:${String(face)}:${String(lo)}:${String(hi)}`;
  const cached = quarterCache.get(cacheKey);
  if (cached) return cached;

  const area = n * n;
  const index = new Map<string, number>();
  for (let f = 0; f < 6; f++)
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const p = stickerPos(n, f as Face, r, c);
        index.set(`${String(p[0])},${String(p[1])},${String(p[2])}`, f * area + r * n + c);
      }

  const axis = normalOf(face);
  const perm = new Uint16Array(6 * area);
  for (let i = 0; i < perm.length; i++) perm[i] = i;
  for (let f = 0; f < 6; f++) {
    const nf = at(NORMALS, f);
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const i = f * area + r * n + c;
        const p = stickerPos(n, f as Face, r, c);
        // Depth of the cubie this sticker belongs to, counted from `face` (1 = outermost layer).
        const centre: Vec = [p[0] - nf[0], p[1] - nf[1], p[2] - nf[2]];
        const depth = (n + 1 - dot(centre, axis)) / 2;
        if (depth < lo || depth > hi) continue;
        const q = rotateClockwise(axis, p);
        const dest = index.get(`${String(q[0])},${String(q[1])},${String(q[2])}`);
        if (dest === undefined) throw new Error("rotation left the sticker grid");
        // The destination holds a sticker whose face is the rotated normal; a sanity check.
        const nq = rotateClockwise(axis, nf);
        if (Math.floor(dest / area) !== faceOfNormal(nq)) throw new Error("normal mismatch");
        perm[dest] = i;
      }
  }
  quarterCache.set(cacheKey, perm);
  return perm;
}

/** Permutation for `turns` (1..3) clockwise quarter turns of layers lo..hi of `face`. */
export function movePerm(
  n: number,
  face: Face,
  lo: number,
  hi: number,
  turns: 1 | 2 | 3,
): Uint16Array {
  const cacheKey = (((n * 6 + face) * 21 + lo) * 21 + hi) * 4 + turns;
  const cached = turnCache.get(cacheKey);
  if (cached) return cached;
  const q = quarterPerm(n, face, lo, hi);
  let perm = q;
  for (let t = 1; t < turns; t++) {
    const prev = perm;
    perm = new Uint16Array(q.length);
    for (let i = 0; i < q.length; i++) perm[i] = at(prev, at(q, i));
  }
  turnCache.set(cacheKey, perm);
  return perm;
}
