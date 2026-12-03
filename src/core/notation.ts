import { FACE_LETTERS } from "./types.js";
import type { Face, Move } from "./types.js";
import { rotation } from "./moves.js";

export class ParseError extends Error {
  readonly pos: number;
  readonly token: string;
  constructor(message: string, pos: number, token: string) {
    super(`${message} at position ${String(pos)}: "${token.slice(0, 20)}"`);
    this.name = "ParseError";
    this.pos = pos;
    this.token = token;
  }
}

const MAX_INPUT = 10_000;
const MOVE_RE = /^(?:(\d+)(?:-(\d+))?)?([URFDLB])(w)?(2'?|')?$/;
const ROT_RE = /^([xyz])(2'?|')?$/;

function turnsOf(suffix: string | undefined): 1 | 2 | 3 {
  if (suffix === undefined) return 1;
  return suffix === "'" ? 3 : 2;
}

/**
 * WCA notation: R, R', R2, Rw (layers 1-2), 3Rw (1-3), 2R (layer 2 only), 2-3Rw (layers 2-3),
 * and whole-cube x y z. "2-3R" (without w) is accepted as layers 2-3. Slice moves M/E/S are not supported.
 */
export function parse(input: string, n: number): Move[] {
  if (input.length > MAX_INPUT) throw new ParseError("input too long", 0, input.slice(0, 20));
  // Typographic primes from phones/copy-paste, and parentheses used to group algorithms.
  const s = input.replace(/[\u2019\u2032\u02bc]/g, "'").replace(/[()]/g, " ");
  const out: Move[] = [];
  const re = /\S+/g;
  for (let m = re.exec(s); m !== null; m = re.exec(s)) {
    const tok = m[0];
    const pos = m.index;
    const rot = ROT_RE.exec(tok);
    if (rot) {
      out.push(rotation(n, rot[1] as "x" | "y" | "z", turnsOf(rot[2])));
      continue;
    }
    const mv = MOVE_RE.exec(tok);
    if (!mv) {
      const why = /^[MES]/.test(tok)
        ? "slice moves are not supported"
        : /^[urfdlb]w?[2']*$/.test(tok)
          ? "lowercase wide moves are not supported, write Rw"
          : "unknown move";
      throw new ParseError(why, pos, tok);
    }
    const [, a, b, letter, wide, suffix] = mv;
    const face = FACE_LETTERS.indexOf(letter as string) as Face;
    let lo = 1;
    let hi = 1;
    if (wide) {
      hi = a === undefined ? 2 : Number(b ?? a);
      lo = a !== undefined && b !== undefined ? Number(a) : 1;
    } else if (a !== undefined) {
      lo = Number(a);
      hi = Number(b ?? a);
    }
    if (lo < 1 || lo > hi || hi > n)
      throw new ParseError(`layer out of range for a ${String(n)}x${String(n)} cube`, pos, tok);
    out.push({ face, lo, hi, turns: turnsOf(suffix) });
  }
  return out;
}

const suffixOf = (t: 1 | 2 | 3): string => (t === 1 ? "" : t === 2 ? "2" : "'");

export function formatMove(m: Move, n: number): string {
  const letter = FACE_LETTERS.charAt(m.face);
  if (m.lo === 1 && m.hi === n && n > 1) {
    // Whole-cube turn: normalise D/L/B to the opposite-direction x/y/z.
    const flip = m.face >= 3;
    const axis = m.face % 3 === 1 ? "x" : m.face % 3 === 0 ? "y" : "z";
    const turns = flip ? ((4 - m.turns) as 1 | 2 | 3) : m.turns;
    return axis + suffixOf(turns);
  }
  if (m.lo === 1 && m.hi === 1) return letter + suffixOf(m.turns);
  if (m.lo === 1) return `${m.hi === 2 ? "" : String(m.hi)}${letter}w${suffixOf(m.turns)}`;
  if (m.lo === m.hi) return `${String(m.lo)}${letter}${suffixOf(m.turns)}`;
  return `${String(m.lo)}-${String(m.hi)}${letter}w${suffixOf(m.turns)}`;
}

export function format(ms: readonly Move[], n: number): string {
  return ms.map((m) => formatMove(m, n)).join(" ");
}
