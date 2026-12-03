import { validate3, type Cube } from "../core/index.js";
import { at } from "../core/util.js";
import type { Classification } from "./classify.js";

export interface Repaired {
  readonly cube: Cube;
  /** Stickers whose colour was changed to make the cube possible. */
  readonly changed: readonly number[];
}

const CANDIDATES = 14;

/**
 * A scan that isn't a possible cube has a few mis-read stickers. Because every colour appears exactly n*n
 * times, mistakes come in swaps (one colour too many here, one too few there). Among the least certain
 * stickers, find the cheapest swap or three-way rotation of colours that makes a valid 3x3 and use that.
 * Returns null if the scan is already valid or nothing among the candidates fixes it.
 */
export function repair3(c: Classification): Repaired | null {
  const { cube, margin, distances } = c;
  if (cube.n !== 3 || validate3(cube).ok) return null;
  const centre = (i: number): boolean => i % 9 === 4;
  const cands = Array.from({ length: 54 }, (_, i) => i)
    .filter((i) => !centre(i))
    .sort((a, b) => at(margin, a) - at(margin, b))
    .slice(0, CANDIDATES);
  const cost = (i: number, to: number): number =>
    at(at(distances, i), to) - at(at(distances, i), at(cube.f, i));

  let best: { cost: number; changes: [number, number][] } | null = null;
  const tryChange = (changes: [number, number][]): void => {
    const total = changes.reduce((s, [i, to]) => s + cost(i, to), 0);
    if (best && total >= best.cost) return;
    const f = cube.f.slice();
    for (const [i, to] of changes) f[i] = to;
    if (validate3({ n: 3, f }).ok) best = { cost: total, changes };
  };
  for (let x = 0; x < cands.length; x++)
    for (let y = x + 1; y < cands.length; y++) {
      const i = at(cands, x);
      const j = at(cands, y);
      const a = at(cube.f, i);
      const b = at(cube.f, j);
      if (a !== b)
        tryChange([
          [i, b],
          [j, a],
        ]);
    }
  if (!best) {
    for (let x = 0; x < cands.length; x++)
      for (let y = x + 1; y < cands.length; y++)
        for (let z = y + 1; z < cands.length; z++) {
          const i = at(cands, x);
          const j = at(cands, y);
          const k = at(cands, z);
          const a = at(cube.f, i);
          const b = at(cube.f, j);
          const d = at(cube.f, k);
          if (a === b || b === d || a === d) continue;
          tryChange([
            [i, b],
            [j, d],
            [k, a],
          ]);
          tryChange([
            [i, d],
            [j, a],
            [k, b],
          ]);
        }
  }
  if (!best) return null;
  const fixed = cube.f.slice();
  for (const [i, to] of (best as { changes: [number, number][] }).changes) fixed[i] = to;
  return {
    cube: { n: 3, f: fixed },
    changed: (best as { changes: [number, number][] }).changes.map(([i]) => i),
  };
}
