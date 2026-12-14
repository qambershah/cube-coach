import { apply, parse, solved, type Cube, type Move } from "../core/index.js";

/** The pure side of the free-turn sandbox: its move history and the share link. */

export const MAX_MOVES = 100;

/** The eighteen face turns, three per face, so that each row of the grid is one face. */
export const TURNS: readonly string[] = ["U", "R", "F", "D", "L", "B"].flatMap((f) => [
  f,
  `${f}'`,
  `${f}2`,
]);

export function moveOf(token: string): Move {
  const m = parse(token, 3)[0];
  if (!m) throw new Error(`not a move: ${token}`);
  return m;
}

export function cubeAfter(tokens: readonly string[]): Cube {
  return tokens.reduce((c, t) => apply(c, moveOf(t)), solved(3));
}

// In a link the prime is written "i": apostrophes get mangled by chat apps and word processors.
const LINK = /^#m=([URFDLB][i2]?(?:\.[URFDLB][i2]?)*)$/;

/** The part after the page address. It carries the moves only: nothing about the person or their cube. */
export function toHash(tokens: readonly string[]): string {
  return `#m=${tokens.map((t) => t.replaceAll("'", "i")).join(".")}`;
}

/** The moves in a link, or null if it is not exactly a move list of a sensible length. Untrusted input. */
export function fromHash(hash: string): string[] | null {
  if (hash.length > 3 + MAX_MOVES * 3) return null;
  const body = LINK.exec(hash)?.[1];
  if (body === undefined) return null;
  const tokens = body.split(".").map((t) => t.replaceAll("i", "'"));
  return tokens.length <= MAX_MOVES ? tokens : null;
}

export interface Experiment {
  readonly id: string;
  readonly title: string;
  readonly moves: string;
  /** What to notice afterwards. Each claim is checked in test/ui/sandbox.test.ts. */
  readonly notice: string;
}

export const EXPERIMENTS: readonly Experiment[] = [
  {
    id: "two-half-turns",
    title: "Two opposite half turns",
    moves: "R2 L2",
    notice:
      "The left and right faces look untouched, while the other four now show three stripes. Two moves already make a pattern.",
  },
  {
    id: "back-to-start",
    title: "A loop that comes home",
    moves: "R2 U2 R2 U2 R2 U2 R2 U2 R2 U2 R2 U2",
    notice:
      "The same pair six times brings the cube back to solved. Repeating a short sequence always gets you home eventually.",
  },
  {
    id: "do-undo",
    title: "Do, then undo",
    moves: "R U R' U'",
    notice:
      "Each move is later reversed, yet the cube is not solved: order matters. Do these four moves five more times and it is solved again.",
  },
];
