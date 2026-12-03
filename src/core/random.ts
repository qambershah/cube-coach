import { at } from "./util.js";
import { assertSize } from "./cube.js";
import { fromCubie, permParity as parity } from "./cubie3.js";
import type { Cube, Face, Move } from "./types.js";

export type Rng = () => number;

/** Small deterministic PRNG (mulberry32) for reproducible tests. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (rng: Rng, n: number): number => Math.floor(rng() * n);

function shuffled(rng: Rng, n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = int(rng, i + 1);
    const t = at(a, i);
    a[i] = at(a, j);
    a[j] = t;
  }
  return a;
}

/** Uniformly random solvable 3x3 (facelet colour = face index). */
export function randomState3(rng: Rng): Cube {
  const cp = shuffled(rng, 8);
  const ep = shuffled(rng, 12);
  if (parity(cp) !== parity(ep)) {
    const t = at(ep, 0);
    ep[0] = at(ep, 1);
    ep[1] = t;
  }
  const co = Array.from({ length: 8 }, () => int(rng, 3));
  co[7] = (3 - (co.slice(0, 7).reduce((x, y) => x + y, 0) % 3)) % 3;
  const eo = Array.from({ length: 12 }, () => int(rng, 2));
  eo[11] = eo.slice(0, 11).reduce((x, y) => x + y, 0) % 2;
  return fromCubie({ cp, co, ep, eo });
}

/** Random move sequence: outer or wide turns, never two turns of the same axis in a row. */
export function randomMoves(n: number, length: number, rng: Rng): Move[] {
  assertSize(n);
  if (!Number.isInteger(length) || length < 0 || length > 10_000)
    throw new RangeError("bad scramble length");
  const out: Move[] = [];
  let lastAxis = -1;
  for (let i = 0; i < length; i++) {
    const axis = lastAxis < 0 ? int(rng, 3) : (lastAxis + 1 + int(rng, 2)) % 3;
    lastAxis = axis;
    out.push({
      face: (axis + 3 * int(rng, 2)) as Face,
      lo: 1,
      hi: 1 + int(rng, Math.max(1, n >> 1)),
      turns: (1 + int(rng, 3)) as 1 | 2 | 3,
    });
  }
  return out;
}
