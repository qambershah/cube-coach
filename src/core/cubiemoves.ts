import { solved } from "./cube.js";
import { apply } from "./moves.js";
import { validate3 } from "./validate3.js";
import { at } from "./util.js";
import type { Cubie } from "./cubie3.js";
import type { Face, Move } from "./types.js";

export const SOLVED_CUBIE: Cubie = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7],
  co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

/** State s followed by move m (both as cubie states): position i takes the piece from m.cp[i]. */
export function compose(s: Cubie, m: Cubie): Cubie {
  const cp: number[] = [];
  const co: number[] = [];
  const ep: number[] = [];
  const eo: number[] = [];
  for (let i = 0; i < 8; i++) {
    const j = at(m.cp, i);
    cp.push(at(s.cp, j));
    co.push((at(s.co, j) + at(m.co, i)) % 3);
  }
  for (let i = 0; i < 12; i++) {
    const j = at(m.ep, i);
    ep.push(at(s.ep, j));
    eo.push((at(s.eo, j) + at(m.eo, i)) % 2);
  }
  return { cp, co, ep, eo };
}

let table: Cubie[][] | undefined;

/** Cubie-level quarter/half/inverse turns of each outer face, derived from the sticker model. */
export function moveTable(): Cubie[][] {
  if (table) return table;
  const t: Cubie[][] = [];
  for (let face = 0; face < 6; face++) {
    const v = validate3(apply(solved(3), { face: face as Face, lo: 1, hi: 1, turns: 1 }));
    if (!v.ok) throw new Error("move table derivation failed");
    const q = v.cubie;
    const h = compose(q, q);
    t.push([q, h, compose(h, q)]);
  }
  table = t;
  return t;
}

export function applyCubie(k: Cubie, m: Move): Cubie {
  if (m.lo !== 1 || m.hi !== 1) throw new RangeError("cubie moves are outer-layer turns only");
  return compose(k, at(at(moveTable(), m.face), m.turns - 1));
}

export function applyCubieAll(k: Cubie, ms: readonly Move[]): Cubie {
  let cur = k;
  for (const m of ms) cur = applyCubie(cur, m);
  return cur;
}
