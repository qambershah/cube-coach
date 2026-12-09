import { apply, format, solved, type Cube, type Face, type Move } from "../core/index.js";
import type { Level } from "./level.js";
import { colourName } from "./palette.js";
import { FACE_WORDS, centreOf } from "./words.js";

const OPTIONS = 4;
export const OPTION_COUNT = OPTIONS;

export interface Choices {
  /** Four different moves, the right one among them. */
  readonly moves: readonly Move[];
  /** Index of the right one in `moves`. */
  readonly correct: number;
}

/** The k-th of the 24 orderings of four things (k is any non-negative integer). */
function arrange<T>(items: readonly T[], k: number): T[] {
  const rest = [...items];
  const out: T[] = [];
  let r = k % 24;
  for (let size = rest.length; size > 0; size--) {
    const base = size - 1 > 0 ? factorial(size - 1) : 1;
    const i = Math.floor(r / base);
    r %= base;
    const [x] = rest.splice(i, 1);
    if (x !== undefined) out.push(x);
  }
  return out;
}

function factorial(n: number): number {
  return n <= 1 ? 1 : n * factorial(n - 1);
}

/**
 * The right move and three wrong ones laid out as a grid: two faces by two directions, with the right
 * move in one cell. Every option then shares exactly one thing (its face or its direction) with the
 * right one, so the shape of the list says nothing about which is right. The order is fixed by the
 * position in the step, so the same question always looks the same (and tests can rely on it).
 */
export function choices(move: Move, index: number, n: number): Choices {
  // The second direction is one of the two that are not the answer, so no direction (a half turn
  // included) is a tell.
  const spare = ([1, 2, 3] as const).filter((t) => t !== move.turns);
  const other = spare[(index + move.face) % 2] ?? 1;
  // Two options can look different yet be the same turn (a whole-cube turn named from either side, or
  // the two ends of a middle slice), so options are compared by what they do to a cube.
  const effect = (m: Move): string => apply(solved(n), m).f.join("");
  const faceAt = (k: number): Face => ((move.face + 1 + ((index + k) % 5)) % 6) as Face;
  let grid: Move[] = [];
  for (let k = 0; k < 5; k++) {
    const g = faceAt(k);
    grid = [
      move,
      { ...move, turns: other },
      { ...move, face: g },
      { ...move, face: g, turns: other },
    ];
    if (new Set(grid.map(effect)).size === OPTIONS) break;
  }
  const moves = arrange(grid, index * 7 + move.face * 3 + move.turns);
  return { moves, correct: moves.indexOf(move) };
}

const DIRECTION = { 1: "clockwise", 2: "half turn", 3: "anticlockwise" } as const;

/** How an answer reads on its button: words for beginners, letters (with a hint) above that. */
export function optionLabel(m: Move, cube: Cube, level: Level): string {
  const n = cube.n;
  const letters = format([m], n);
  if (level === "pro") return letters;
  const wholeCube = m.lo === 1 && m.hi === n;
  const outer = m.lo === 1 && m.hi === 1;
  if (wholeCube)
    return level === "beginner"
      ? `Whole cube, as if turning the ${FACE_WORDS[m.face]} face, ${DIRECTION[m.turns]}`
      : `${letters} (whole cube)`;
  if (!outer)
    return level === "beginner"
      ? `${m.lo === m.hi ? `Layer ${String(m.lo)}` : `Layers ${String(m.lo)}-${String(m.hi)}`} from the ${FACE_WORDS[m.face]}, ${DIRECTION[m.turns]}`
      : letters;
  const colour = colourName(centreOf(cube, m.face));
  return level === "beginner"
    ? `${colour}-centre layer, ${DIRECTION[m.turns]}`
    : `${letters} (${colour}-centre)`;
}
