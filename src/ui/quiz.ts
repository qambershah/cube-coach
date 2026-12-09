import { format, type Cube, type Face, type Move } from "../core/index.js";
import type { Level } from "./level.js";
import { colourName } from "./palette.js";
import { centreOf } from "./words.js";

const OPTIONS = 4;

export interface Choices {
  /** Four different moves, the right one among them. */
  readonly moves: readonly Move[];
  /** Index of the right one in `moves`. */
  readonly correct: number;
}

/**
 * The right move plus three that differ from it by direction or by face. The order is fixed by the
 * position in the step, so the same question always looks the same (and tests can rely on it).
 */
export function choices(move: Move, index: number, n: number): Choices {
  const seen = new Set<string>([format([move], n)]);
  const wrong: Move[] = [];
  const add = (m: Move): void => {
    const key = format([m], n);
    if (wrong.length < OPTIONS - 1 && !seen.has(key)) {
      seen.add(key);
      wrong.push(m);
    }
  };
  for (const turns of [1, 3, 2] as const) add({ ...move, turns });
  for (let k = 1; k < 6; k++) add({ ...move, face: ((move.face + k) % 6) as Face });
  for (let k = 1; k < 6; k++)
    for (const turns of [1, 3, 2] as const)
      add({ ...move, face: ((move.face + k) % 6) as Face, turns });
  const at = (index + move.face) % OPTIONS;
  const moves = [...wrong.slice(0, at), move, ...wrong.slice(at)];
  return { moves, correct: at };
}

const DIRECTION = { 1: "clockwise", 2: "half turn", 3: "anticlockwise" } as const;

/** How an answer reads on its button: words for beginners, letters (with a hint) above that. */
export function optionLabel(m: Move, cube: Cube, level: Level): string {
  const n = cube.n;
  const letters = format([m], n);
  if (level === "pro") return letters;
  const wholeCube = m.lo === 1 && m.hi === n;
  const outer = m.lo === 1 && m.hi === 1;
  if (wholeCube) return `${letters} (whole cube)`;
  if (!outer) return letters;
  const colour = colourName(centreOf(cube, m.face));
  return level === "beginner"
    ? `${colour}-centre layer, ${DIRECTION[m.turns]}`
    : `${letters} (${colour}-centre)`;
}
