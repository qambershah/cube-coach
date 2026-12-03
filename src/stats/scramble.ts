import { format, randomMoves, type Move, type Rng } from "../core/index.js";

/** Moves in a scramble, roughly the lengths used in competitions. */
export function scrambleLength(n: number): number {
  const table: Record<number, number> = { 1: 0, 2: 11, 3: 25, 4: 40, 5: 60, 6: 80, 7: 100 };
  return table[n] ?? Math.min(150, 20 * n);
}

export interface Scramble {
  readonly moves: Move[];
  readonly text: string;
}

export function makeScramble(n: number, rng: Rng): Scramble {
  const moves = randomMoves(n, scrambleLength(n), rng);
  return { moves, text: format(moves, n) };
}
