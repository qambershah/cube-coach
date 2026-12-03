import { at } from "./util.js";
import { assertCube, equals } from "./cube.js";
import { centreColour } from "./orient.js";
import {
  CORNER_STICKERS,
  EDGE_STICKERS,
  matchCorner,
  matchEdge,
  permParity as parity,
  type Cubie,
} from "./cubie3.js";
import { EMPTY, type Cube, type Face, type Issue } from "./types.js";

/**
 * Issue codes (the UI turns these into friendly text):
 *  empty-sticker, invalid-colour, duplicate-centre            (input problems, checked first)
 *  bad-edge, bad-corner, mirror-corner                        (a piece that can't exist; stickers = that piece)
 *  duplicate-edge, duplicate-corner                           (same piece twice; stickers = all places it appears)
 *  edge-flip, corner-twist, parity                            (solvability; can't be pinned to stickers)
 */
export type Validation =
  | { readonly ok: true; readonly cubie: Cubie }
  | { readonly ok: false; readonly issues: readonly Issue[] };

export function validate3(c: Cube): Validation {
  assertCube(c);
  if (c.n !== 3) throw new RangeError("validate3 needs a 3x3");
  const f = c.f;

  const empty: number[] = [];
  const bad: number[] = [];
  for (let i = 0; i < 54; i++) {
    const v = at(f, i);
    if (v === EMPTY) empty.push(i);
    else if (v > 5) bad.push(i);
  }
  if (empty.length > 0) return { ok: false, issues: [{ code: "empty-sticker", stickers: empty }] };
  if (bad.length > 0) return { ok: false, issues: [{ code: "invalid-colour", stickers: bad }] };

  // The colour scheme comes from the centres: colour -> the face whose centre has that colour.
  const faceOfColour: number[] = [-1, -1, -1, -1, -1, -1];
  const dup: number[] = [];
  for (let face = 0; face < 6; face++) {
    const col = centreColour(c, face as Face);
    const prev = at(faceOfColour, col);
    if (prev >= 0) dup.push(prev * 9 + 4, face * 9 + 4);
    else faceOfColour[col] = face;
  }
  if (dup.length > 0)
    return { ok: false, issues: [{ code: "duplicate-centre", stickers: [...new Set(dup)] }] };
  const face = (sticker: number): number => at(faceOfColour, at(f, sticker));

  const issues: Issue[] = [];
  const cp: number[] = [];
  const co: number[] = [];
  const ep: number[] = [];
  const eo: number[] = [];
  const seenEdge = new Map<number, number[]>();
  const seenCorner = new Map<number, number[]>();

  for (let i = 0; i < 12; i++) {
    const st = at(EDGE_STICKERS, i);
    const m = matchEdge([face(at(st, 0)), face(at(st, 1))]);
    if (m.kind !== "ok") {
      issues.push({ code: "bad-edge", stickers: st });
      ep.push(0);
      eo.push(0);
      continue;
    }
    ep.push(m.piece);
    eo.push(m.ori);
    seenEdge.set(m.piece, [...(seenEdge.get(m.piece) ?? []), ...st]);
  }
  for (let i = 0; i < 8; i++) {
    const st = at(CORNER_STICKERS, i);
    const m = matchCorner([face(at(st, 0)), face(at(st, 1)), face(at(st, 2))]);
    if (m.kind !== "ok") {
      issues.push({ code: m.kind === "mirror" ? "mirror-corner" : "bad-corner", stickers: st });
      cp.push(0);
      co.push(0);
      continue;
    }
    cp.push(m.piece);
    co.push(m.ori);
    seenCorner.set(m.piece, [...(seenCorner.get(m.piece) ?? []), ...st]);
  }
  for (const [, st] of seenEdge)
    if (st.length > 2) issues.push({ code: "duplicate-edge", stickers: st });
  for (const [, st] of seenCorner)
    if (st.length > 3) issues.push({ code: "duplicate-corner", stickers: st });
  if (issues.length > 0) return { ok: false, issues };

  const sum = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0);
  if (sum(eo) % 2 !== 0) issues.push({ code: "edge-flip", stickers: [] });
  if (sum(co) % 3 !== 0) issues.push({ code: "corner-twist", stickers: [] });
  if (parity(cp) !== parity(ep)) issues.push({ code: "parity", stickers: [] });
  if (issues.length > 0) return { ok: false, issues };

  return { ok: true, cubie: { cp, co, ep, eo } };
}

/** The piece view of a valid 3x3, or null if the cube is not valid. */
export function toCubie(c: Cube): Cubie | null {
  const v = validate3(c);
  return v.ok ? v.cubie : null;
}

export interface FixSuggestion {
  readonly face: Face;
  /** Clockwise quarter turns applied to that face's stickers (1..3). */
  readonly quarter: 1 | 2 | 3;
  readonly cube: Cube;
}

function rotateFaceStickers(c: Cube, face: Face): Cube {
  const out = c.f.slice();
  for (let r = 0; r < 3; r++)
    for (let col = 0; col < 3; col++)
      out[face * 9 + r * 3 + col] = at(c.f, face * 9 + (2 - col) * 3 + r);
  return { n: 3, f: out };
}

/**
 * Most common mistake: one face entered rotated. If exactly one (face, rotation) makes an invalid
 * cube valid, return it; otherwise null (nothing found, or ambiguous).
 */
export function suggestFix(c: Cube): FixSuggestion | null {
  if (validate3(c).ok) return null;
  const found: FixSuggestion[] = [];
  for (let face = 0; face < 6; face++) {
    let cur = c;
    for (const quarter of [1, 2, 3] as const) {
      cur = rotateFaceStickers(cur, face as Face);
      if (equals(cur, c)) break; // rotating this face changes nothing (e.g. all one colour)
      // Symmetric faces: quarters 1 and 3 can give the same cube; keep the first (smallest quarter).
      if (validate3(cur).ok && !found.some((x) => x.face === face && equals(x.cube, cur)))
        found.push({ face: face as Face, quarter, cube: cur });
    }
  }
  return found.length === 1 ? (found[0] ?? null) : null;
}
