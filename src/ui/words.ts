import { apply, type Cube, type Move } from "../core/index.js";
import { colourName } from "./palette.js";

const FACE_WORDS = ["top", "right", "front", "bottom", "left", "back"] as const;

/** Colour of the centre sticker of a face on a 3x3 right now (what you can actually see on the real cube). */
export function centreOf(cube: Cube, face: number): number {
  const n = cube.n;
  return cube.f[face * n * n + Math.floor(n / 2) * n + Math.floor(n / 2)] ?? 255;
}

/** How to hold the cube: described by centre colours, so it can be matched against the real cube. */
export function holdLine(cube: Cube): string {
  return `Hold your cube with the ${colourName(centreOf(cube, 0))} centre on top and the ${colourName(centreOf(cube, 2))} centre facing you.`;
}

function dirWords(turns: 1 | 2 | 3): string {
  return turns === 2
    ? "a half turn"
    : turns === 1
      ? "a quarter turn clockwise"
      : "a quarter turn anticlockwise";
}

/**
 * One plain-English line per move, naming each face by the colour of its centre as the cube is at that
 * moment (so you can find it without working out which side is "right" or "front").
 * Also returns, per move, the centre colour of the face that turns (for a colour dot on the move chip).
 */
export function wordsFor(
  cube: Cube,
  moves: readonly Move[],
): { lines: string[]; faceColours: (number | null)[] } {
  const lines: string[] = [];
  const faceColours: (number | null)[] = [];
  let cur = cube;
  for (const m of moves) {
    const n = cur.n;
    const name = FACE_WORDS[m.face];
    const after = apply(cur, m);
    if (m.lo === 1 && m.hi === n) {
      lines.push(
        `Turn the whole cube ${dirWords(m.turns)}, as if turning the ${name} face. Afterwards the ${colourName(centreOf(after, 0))} centre should be on top and the ${colourName(centreOf(after, 2))} centre facing you.`,
      );
      faceColours.push(null);
    } else if (m.lo === 1 && m.hi === 1) {
      const c = centreOf(cur, m.face);
      lines.push(
        `Turn the ${colourName(c)}-centre layer (${name}) ${dirWords(m.turns)}, as you look at that face.`,
      );
      faceColours.push(c);
    } else {
      lines.push(
        `Turn layers ${String(m.lo)}-${String(m.hi)} from the ${name} ${dirWords(m.turns)}.`,
      );
      faceColours.push(null);
    }
    cur = after;
  }
  return { lines, faceColours };
}

/** The moves that undo a sequence (reverse order, each inverted). */
export function inverseMoves(moves: readonly Move[]): Move[] {
  return [...moves].reverse().map((m) => ({ ...m, turns: (4 - m.turns) as 1 | 2 | 3 }));
}
