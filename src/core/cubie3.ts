import { at } from "./util.js";
import type { Cube } from "./types.js";

/** Piece-level view of a 3x3 (Kociemba convention). Corners: URF UFL ULB UBR DFR DLF DBL DRB.
 * Edges: UR UF UL UB DR DF DL DB FR FL BL BR. */
export interface Cubie {
  readonly cp: readonly number[];
  readonly co: readonly number[];
  readonly ep: readonly number[];
  readonly eo: readonly number[];
}

const [U, R, F, D, L, B] = [0, 1, 2, 3, 4, 5] as const;
const s = (face: number, k: number): number => face * 9 + k - 1; // k is 1..9

/** Sticker indices of each corner position, clockwise as seen from outside. */
export const CORNER_STICKERS: readonly (readonly number[])[] = [
  [s(U, 9), s(R, 1), s(F, 3)],
  [s(U, 7), s(F, 1), s(L, 3)],
  [s(U, 1), s(L, 1), s(B, 3)],
  [s(U, 3), s(B, 1), s(R, 3)],
  [s(D, 3), s(F, 9), s(R, 7)],
  [s(D, 1), s(L, 9), s(F, 7)],
  [s(D, 7), s(B, 9), s(L, 7)],
  [s(D, 9), s(R, 9), s(B, 7)],
];
/** Faces of each corner piece (a solved cube's corner at that position), same order. */
export const CORNER_FACES: readonly (readonly number[])[] = [
  [U, R, F],
  [U, F, L],
  [U, L, B],
  [U, B, R],
  [D, F, R],
  [D, L, F],
  [D, B, L],
  [D, R, B],
];
export const EDGE_STICKERS: readonly (readonly number[])[] = [
  [s(U, 6), s(R, 2)],
  [s(U, 8), s(F, 2)],
  [s(U, 4), s(L, 2)],
  [s(U, 2), s(B, 2)],
  [s(D, 6), s(R, 8)],
  [s(D, 2), s(F, 8)],
  [s(D, 4), s(L, 8)],
  [s(D, 8), s(B, 8)],
  [s(F, 6), s(R, 4)],
  [s(F, 4), s(L, 6)],
  [s(B, 6), s(L, 4)],
  [s(B, 4), s(R, 6)],
];
export const EDGE_FACES: readonly (readonly number[])[] = [
  [U, R],
  [U, F],
  [U, L],
  [U, B],
  [D, R],
  [D, F],
  [D, L],
  [D, B],
  [F, R],
  [F, L],
  [B, L],
  [B, R],
];

export type PieceMatch =
  | { readonly kind: "ok"; readonly piece: number; readonly ori: number }
  | { readonly kind: "mirror" }
  | { readonly kind: "invalid" };

/** Identify the corner showing faces (f0,f1,f2) clockwise at a position. */
export function matchCorner(f: readonly [number, number, number]): PieceMatch {
  let ori = -1;
  for (let i = 0; i < 3; i++) {
    const v = f[i] as number;
    if (v === U || v === D) {
      ori = i;
      break;
    }
  }
  if (ori < 0) return { kind: "invalid" };
  const a = f[(ori + 1) % 3] as number;
  const b = f[(ori + 2) % 3] as number;
  const first = f[ori] as number;
  for (let j = 0; j < 8; j++) {
    const cf = at(CORNER_FACES, j);
    if (cf[0] === first && cf[1] === a && cf[2] === b) return { kind: "ok", piece: j, ori };
  }
  // Same three faces in the opposite handedness: a corner that cannot exist on a real cube.
  for (let j = 0; j < 8; j++) {
    const cf = at(CORNER_FACES, j);
    if (cf[0] === first && cf[1] === b && cf[2] === a) return { kind: "mirror" };
  }
  return { kind: "invalid" };
}

export function matchEdge(f: readonly [number, number]): PieceMatch {
  for (let j = 0; j < 12; j++) {
    const ef = at(EDGE_FACES, j);
    if (ef[0] === f[0] && ef[1] === f[1]) return { kind: "ok", piece: j, ori: 0 };
    if (ef[0] === f[1] && ef[1] === f[0]) return { kind: "ok", piece: j, ori: 1 };
  }
  return { kind: "invalid" };
}

/** Facelets (colour = face index) of a cubie state; inverse of reading pieces off a valid cube. */
function isPermutation(p: readonly number[], len: number): boolean {
  return (
    p.length === len &&
    new Set(p).size === len &&
    p.every((v) => Number.isInteger(v) && v >= 0 && v < len)
  );
}

/** Throws RangeError if the pieces are not a permutation with in-range orientations. */
export function fromCubie(k: Cubie): Cube {
  const oriOk = (o: readonly number[], len: number, mod: number): boolean =>
    o.length === len && o.every((v) => Number.isInteger(v) && v >= 0 && v < mod);
  if (
    !isPermutation(k.cp, 8) ||
    !isPermutation(k.ep, 12) ||
    !oriOk(k.co, 8, 3) ||
    !oriOk(k.eo, 12, 2)
  )
    throw new RangeError("invalid cubie state");
  const f = new Uint8Array(54);
  for (let i = 0; i < 8; i++) {
    const cf = at(CORNER_FACES, at(k.cp, i));
    for (let n = 0; n < 3; n++) f[at(at(CORNER_STICKERS, i), (n + at(k.co, i)) % 3)] = at(cf, n);
  }
  for (let i = 0; i < 12; i++) {
    const ef = at(EDGE_FACES, at(k.ep, i));
    for (let n = 0; n < 2; n++) f[at(at(EDGE_STICKERS, i), (n + at(k.eo, i)) % 2)] = at(ef, n);
  }
  for (let face = 0; face < 6; face++) f[face * 9 + 4] = face;
  return { n: 3, f };
}

export function permParity(p: readonly number[]): number {
  let inv = 0;
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) if (at(p, i) > at(p, j)) inv++;
  return inv % 2;
}
