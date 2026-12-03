import { applyCubieAll, moveTable } from "./cubiemoves.js";
import { CORNER_STICKERS, EDGE_STICKERS, type Cubie } from "./cubie3.js";
import { applyAll, rotation } from "./moves.js";
import { parse } from "./notation.js";
import { centreColour } from "./orient.js";
import { solved as solvedCube } from "./cube.js";
import { at } from "./util.js";
import { validate3 } from "./validate3.js";
import type { Cube, Face, Issue, Move } from "./types.js";

/**
 * Beginner layer-by-layer guidance for a 3x3 (pure logic, no UI).
 *
 * Stages (1-7): white cross, white corners, middle edges, last-layer cross, last-layer edges,
 * last-layer corner positions, last-layer corner orientation. White goes on top for stage 1 and on
 * the bottom afterwards; the solver emits explicit "turn the cube" steps for that.
 * Piece ids follow the Kociemba order (see cubie3.ts); positions 0-3 top edges/corners,
 * 4-7 bottom, 8-11 middle edges.
 */

const seq = (s: string): Move[] => parse(s, 3);
const U_TURNS: readonly Move[][] = [[], seq("U"), seq("U2"), seq("U'")];

const eOk = (k: Cubie, i: number): boolean => at(k.ep, i) === i && at(k.eo, i) === 0;
const cOk = (k: Cubie, i: number): boolean => at(k.cp, i) === i && at(k.co, i) === 0;
const all = (ids: readonly number[], f: (i: number) => boolean): boolean => ids.every(f);
const TOP = [0, 1, 2, 3];
const BOTTOM = [4, 5, 6, 7];
const MIDDLE = [8, 9, 10, 11];

const crossDone = (k: Cubie): boolean => all(BOTTOM, (i) => eOk(k, i));
const firstLayerDone = (k: Cubie): boolean => crossDone(k) && all(BOTTOM, (i) => cOk(k, i));
const f2lDone = (k: Cubie): boolean => firstLayerDone(k) && all(MIDDLE, (i) => eOk(k, i));
const topEdgesOriented = (k: Cubie): boolean => all(TOP, (i) => at(k.eo, i) === 0);
const edgesAligned = (k: Cubie): boolean => all(TOP, (i) => at(k.ep, i) === i);
const cornersPositioned = (k: Cubie): boolean => all(TOP, (i) => at(k.cp, i) === i);

/** Number of U turns (0-3) that line the top edges up with the centres, or -1. */
function alignTurns(k: Cubie): number {
  let cur = k;
  for (let t = 0; t < 4; t++) {
    if (edgesAligned(cur)) return t;
    cur = applyCubieAll(cur, U_TURNS[1] as Move[]);
  }
  return -1;
}

/** Stages completed (0-7) for a cube held with the first-layer colour at the bottom. */
export function completedStages(k: Cubie): number {
  if (!crossDone(k)) return 0;
  if (!firstLayerDone(k)) return 1;
  if (!f2lDone(k)) return 2;
  if (!topEdgesOriented(k)) return 3;
  const t = alignTurns(k);
  if (t < 0) return 4;
  const aligned = applyCubieAll(k, U_TURNS[t] as Move[]);
  if (!cornersPositioned(aligned)) return 5;
  if (t !== 0 || !all([0, 1, 2, 3], (i) => cOk(aligned, i))) return 6;
  return 7;
}

function simplify(ms: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of ms) {
    const last = out[out.length - 1];
    if (last && last.face === m.face && last.lo === m.lo && last.hi === m.hi) {
      const turns = (last.turns + m.turns) % 4;
      out.pop();
      if (turns !== 0) out.push({ ...last, turns: turns as 1 | 2 | 3 });
    } else out.push(m);
  }
  return out;
}

// ---- stage 1: cross (white on top), optimal per edge via a small breadth-first table ----------

const ALL_MOVES: Move[] = [];
for (let face = 0; face < 6; face++)
  for (const turns of [1, 2, 3] as const)
    ALL_MOVES.push({ face: face as Face, lo: 1, hi: 1, turns });

interface EdgeMotion {
  readonly dest: number[][]; // dest[move][pos]
  readonly dori: number[][];
}
let motion: EdgeMotion | undefined;
function edgeMotion(): EdgeMotion {
  if (motion) return motion;
  const dest: number[][] = [];
  const dori: number[][] = [];
  for (const m of ALL_MOVES) {
    const c = at(at(moveTable(), m.face), m.turns - 1);
    const d = new Array<number>(12).fill(0);
    const o = new Array<number>(12).fill(0);
    for (let q = 0; q < 12; q++) {
      const p = at(c.ep, q);
      d[p] = q;
      o[p] = at(c.eo, q);
    }
    dest.push(d);
    dori.push(o);
  }
  motion = { dest, dori };
  return motion;
}

interface EdgeTable {
  readonly pieces: readonly number[];
  readonly dist: Int8Array;
}
const edgeTables = new Map<string, EdgeTable>();

const encode = (pos: readonly number[], ori: readonly number[]): number => {
  let idx = 0;
  for (let i = 0; i < pos.length; i++) idx = idx * 24 + at(pos, i) * 2 + at(ori, i);
  return idx;
};

function edgeTable(pieces: readonly number[]): EdgeTable {
  const key = pieces.join(",");
  const cached = edgeTables.get(key);
  if (cached) return cached;
  const s = pieces.length;
  const size = 24 ** s;
  const dist = new Int8Array(size).fill(-1);
  const { dest, dori } = edgeMotion();
  const start = encode(pieces, new Array<number>(s).fill(0));
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  dist[start] = 0;
  const pos = new Array<number>(s).fill(0);
  const ori = new Array<number>(s).fill(0);
  const npos = new Array<number>(s).fill(0);
  const nori = new Array<number>(s).fill(0);
  while (head < tail) {
    const cur = queue[head++] as number;
    let rest = cur;
    for (let i = s - 1; i >= 0; i--) {
      const v = rest % 24;
      rest = Math.floor(rest / 24);
      pos[i] = v >> 1;
      ori[i] = v & 1;
    }
    const d = dist[cur] as number;
    for (let m = 0; m < ALL_MOVES.length; m++) {
      const dm = at(dest, m);
      const om = at(dori, m);
      for (let i = 0; i < s; i++) {
        const p = at(pos, i);
        npos[i] = at(dm, p);
        nori[i] = (at(ori, i) + at(om, p)) & 1;
      }
      const n = encode(npos, nori);
      if (dist[n] === -1) {
        dist[n] = d + 1;
        queue[tail++] = n;
      }
    }
  }
  const t = { pieces, dist };
  edgeTables.set(key, t);
  return t;
}

function edgeState(k: Cubie, pieces: readonly number[]): { pos: number[]; ori: number[] } {
  const pos = pieces.map((p) => k.ep.indexOf(p));
  const ori = pos.map((p) => at(k.eo, p));
  return { pos, ori };
}

const MAX_CROSS_DEPTH = 12;

/**
 * Next white edge for the cross: the nearest unsolved one, placed in the fewest turns without
 * disturbing the cross edges already done (IDA* guided by 24-entry single-edge tables).
 */
function crossEdge(k: Cubie): { moves: Move[]; target: number } {
  const done = TOP.filter((i) => eOk(k, i));
  let target = -1;
  let nearest = Number.POSITIVE_INFINITY;
  for (const e of TOP.filter((i) => !done.includes(i))) {
    const { pos, ori } = edgeState(k, [e]);
    const d = edgeTable([e]).dist[encode(pos, ori)] as number;
    if (d < nearest) {
      nearest = d;
      target = e;
    }
  }
  if (target < 0) throw new Error("cross already done");
  const pieces = [...done, target];
  const tables = pieces.map((p) => edgeTable([p]).dist);
  const { dest, dori } = edgeMotion();
  const start = edgeState(k, pieces);
  const path: number[] = [];
  const h = (pos: readonly number[], ori: readonly number[]): number => {
    let m = 0;
    for (let i = 0; i < pos.length; i++)
      m = Math.max(m, at(at(tables, i), at(pos, i) * 2 + at(ori, i)));
    return m;
  };
  const dfs = (pos: number[], ori: number[], g: number, bound: number, prev: number): boolean => {
    const hh = h(pos, ori);
    if (hh === 0) return true;
    if (g + hh > bound) return false;
    for (let m = 0; m < ALL_MOVES.length; m++) {
      const face = at(ALL_MOVES, m).face;
      if (prev >= 0 && (face === prev || (face % 3 === prev % 3 && face < prev))) continue;
      const np = pos.map((p) => at(at(dest, m), p));
      const no = ori.map((o, i) => (o + at(at(dori, m), at(pos, i))) & 1);
      path.push(m);
      if (dfs(np, no, g + 1, bound, face)) return true;
      path.pop();
    }
    return false;
  };
  for (let bound = h(start.pos, start.ori); bound <= MAX_CROSS_DEPTH; bound++) {
    path.length = 0;
    if (dfs(start.pos, start.ori, 0, bound, -1))
      return { moves: path.map((m) => at(ALL_MOVES, m)), target };
  }
  throw new Error("cross edge search failed");
}

// ---- stage 2: first-layer corners (white on bottom) ------------------------------------------

const SLOT_SIDES: readonly (readonly [string, string])[] = [
  ["R", "F"],
  ["F", "L"],
  ["L", "B"],
  ["B", "R"],
]; // slots 4..7 = DFR DLF DBL DRB
const trigger1 = (slot: number): Move[] => {
  const a = at(at(SLOT_SIDES, slot - 4), 0);
  return seq(`${a} U ${a}' U'`);
};
const trigger2 = (slot: number): Move[] => {
  const b = at(at(SLOT_SIDES, slot - 4), 1);
  return seq(`${b}' U' ${b} U`);
};
const repeat = (ms: readonly Move[], n: number): Move[] =>
  Array.from({ length: n }, () => ms).flat();

function cornerPlan(k: Cubie, c: number): Move[] {
  const keep = BOTTOM.filter((i) => i !== c && cOk(k, i));
  const intact = (s: Cubie): boolean => crossDone(s) && all(keep, (i) => cOk(s, i));
  let cur = k;
  const pre: Move[] = [];
  const pos = cur.cp.indexOf(c);
  if (pos >= 4) {
    const t = trigger1(pos);
    cur = applyCubieAll(cur, t);
    pre.push(...t);
    if (cur.cp.indexOf(c) >= 4 || !intact(cur)) throw new Error("corner extraction failed");
  }
  let best: Move[] | null = null;
  for (const prefix of U_TURNS)
    for (const trig of [trigger1(c), trigger2(c)])
      for (let r = 1; r <= 5; r++) {
        const s = [...prefix, ...repeat(trig, r)];
        const out = applyCubieAll(cur, s);
        if (cOk(out, c) && intact(out) && (!best || s.length < best.length)) best = s;
      }
  if (!best) throw new Error("no corner insertion found");
  return simplify([...pre, ...best]);
}

// ---- stage 3: middle-layer edges (white on bottom) -------------------------------------------

const MID_SLOTS: readonly (readonly [string, string])[] = [
  ["F", "R"],
  ["L", "F"],
  ["B", "L"],
  ["R", "B"],
]; // slots 8..11 = FR FL BL BR as (front face, the face to its right)
const algRight = (f: string, r: string): Move[] => seq(`U ${r} U' ${r}' U' ${f}' U ${f}`);
const algLeft = (f: string, l: string): Move[] => seq(`U' ${l}' U ${l} U ${f} U' ${f}'`);

function edgePlan(k: Cubie, e: number): Move[] {
  const keep = MIDDLE.filter((i) => i !== e && eOk(k, i));
  const intact = (s: Cubie): boolean => firstLayerDone(s) && all(keep, (i) => eOk(s, i));
  let cur = k;
  const pre: Move[] = [];
  const pos = cur.ep.indexOf(e);
  if (pos >= 8) {
    const [f, r] = at(MID_SLOTS, pos - 8);
    const t = algRight(f, r);
    cur = applyCubieAll(cur, t);
    pre.push(...t);
    if (cur.ep.indexOf(e) >= 8 || !intact(cur)) throw new Error("edge extraction failed");
  }
  const [f, r] = at(MID_SLOTS, e - 8);
  let best: Move[] | null = null;
  for (const prefix of U_TURNS)
    for (const alg of [algRight(f, r), algLeft(r, f)]) {
      const s = [...prefix, ...alg];
      const out = applyCubieAll(cur, s);
      if (eOk(out, e) && intact(out) && (!best || s.length < best.length)) best = s;
    }
  if (!best) throw new Error("no edge insertion found");
  return simplify([...pre, ...best]);
}

// ---- stages 4-6: last layer, by searching short sequences of teachable algorithms -------------

function searchMacros(
  k: Cubie,
  macros: readonly Move[][],
  goal: (c: Cubie) => boolean,
  maxDepth: number,
  trailing: boolean,
): Move[] {
  for (let depth = 0; depth <= maxDepth; depth++) {
    const found: { best: Move[] | null } = { best: null };
    const rec = (cur: Cubie, acc: readonly Move[], left: number): void => {
      if (left === 0) {
        for (const t of trailing ? [0, 1, 2, 3] : [0]) {
          const fin = applyCubieAll(cur, at(U_TURNS, t));
          if (goal(fin)) {
            const s = [...acc, ...at(U_TURNS, t)];
            if (!found.best || s.length < found.best.length) found.best = s;
          }
        }
        return;
      }
      for (const p of U_TURNS)
        for (const m of macros) {
          const s = [...p, ...m];
          rec(applyCubieAll(cur, s), [...acc, ...s], left - 1);
        }
    };
    rec(k, [], depth);
    if (found.best) return simplify(found.best);
  }
  throw new Error("no last-layer sequence found");
}

const LL_CROSS = [seq("F R U R' U' F'"), seq("F U R U' R' F'")];
const LL_EDGES = [seq("R U R' U R U2 R' U")];
const LL_CORNERS = [seq("U R U' L' U R' U' L")];
// Two repetitions put the pieces back in their slots and twist the corner at UFR by one step.
const TWIST = seq("R' D' R D R' D' R D");

function lastLayerCross(k: Cubie): Move[] {
  return searchMacros(k, LL_CROSS, (c) => f2lDone(c) && topEdgesOriented(c), 3, false);
}
function lastLayerEdges(k: Cubie): Move[] {
  return searchMacros(
    k,
    LL_EDGES,
    (c) => f2lDone(c) && topEdgesOriented(c) && edgesAligned(c),
    3,
    true,
  );
}
function lastLayerCorners(k: Cubie): Move[] {
  return searchMacros(
    k,
    LL_CORNERS,
    (c) => f2lDone(c) && topEdgesOriented(c) && edgesAligned(c) && cornersPositioned(c),
    3,
    true,
  );
}
/** One atomic block: the lower layers look scrambled until the last corner is turned. */
function lastLayerTwist(k: Cubie): Move[] {
  const t = alignTurns(k);
  if (t < 0) throw new Error("edges not aligned");
  const moves: Move[] = [...at(U_TURNS, t)];
  let cur = applyCubieAll(k, moves);
  const u = at(U_TURNS, 1);
  for (let i = 0; i < 4; i++) {
    for (let guard = 0; at(cur.co, 0) !== 0; guard++) {
      if (guard > 3) throw new Error("corner twist did not converge");
      moves.push(...TWIST);
      cur = applyCubieAll(cur, TWIST);
    }
    moves.push(...u);
    cur = applyCubieAll(cur, u);
  }
  return simplify(moves);
}

// ---- public API ---------------------------------------------------------------------------------

export type Step =
  | { readonly kind: "invalid"; readonly issues: readonly Issue[] }
  | { readonly kind: "solved" }
  | { readonly kind: "turn"; readonly stage: number; readonly moves: Move[] }
  | {
      readonly kind: "solve";
      readonly stage: number;
      /** Which stage's job this is (see STAGE_CODES). */
      readonly code: string;
      /** Which situation the cube is in, so the UI can pick the right tip (e.g. "dot", "line", "final-auf"). */
      readonly case: string;
      readonly moves: Move[];
      /** Don't re-check or re-enter the cube in the middle of this step (stage 7 scrambles the lower layers). */
      readonly atomic: boolean;
      /** Sticker indices the step is about (before the moves). */
      readonly highlights: readonly number[];
    };

/** Every `case` a solve step can report (the UI has a tip for each). */
export const STEP_CASES = [
  "edge-in-cross-layer",
  "edge-in-middle-layer",
  "edge-in-far-layer",
  "corner-in-top-layer",
  "corner-in-wrong-slot",
  "corner-twisted-in-slot",
  "edge-in-top-layer",
  "edge-in-wrong-slot",
  "edge-flipped-in-slot",
  "dot",
  "l-shape",
  "line",
  "two-edges-adjacent",
  "two-edges-opposite",
  "one-corner-correct",
  "no-corner-correct",
  "corner-twist",
  "final-auf",
] as const;

export const STAGE_CODES = [
  "cross-edge",
  "corner-insert",
  "middle-edge",
  "last-layer-cross",
  "last-layer-edges",
  "last-layer-corner-position",
  "last-layer-corner-twist",
] as const;

/** Single whole-cube turn that brings the centre currently on `face` to `target`, or []. */
function holdMoves(face: number, target: number): Move[] {
  if (face === target) return [];
  const s = solvedCube(3);
  for (const axis of ["z", "x"] as const)
    for (const turns of [1, 3, 2] as const) {
      const m = rotation(3, axis, turns);
      if (at(applyAll(s, [m]).f, target * 9 + 4) === face) return [m];
    }
  throw new Error("no single rotation");
}

function whiteFace(cube: Cube, firstColour: number): number {
  for (let f = 0; f < 6; f++) if (centreColour(cube, f as Face) === firstColour) return f;
  return -1;
}

/** How many stages are done, whatever way the cube is held. null if the cube is invalid. */
export function detectStage(cube: Cube, firstColour: number): number | null {
  if (!validate3(cube).ok) return null;
  const wf = whiteFace(cube, firstColour);
  if (wf < 0) return null;
  const inD = applyAll(cube, holdMoves(wf, 3));
  const v = validate3(inD);
  return v.ok ? completedStages(v.cubie) : null;
}

export function nextStep(cube: Cube, firstColour: number): Step {
  const v = validate3(cube);
  if (!v.ok) return { kind: "invalid", issues: v.issues };
  const wf = whiteFace(cube, firstColour);
  if (wf < 0) return { kind: "invalid", issues: [{ code: "unknown-first-colour", stickers: [] }] };
  const inD = validate3(applyAll(cube, holdMoves(wf, 3)));
  if (!inD.ok) throw new Error("rotation broke validity");
  const completed = completedStages(inD.cubie);
  if (completed === 7) return { kind: "solved" };
  const stage = completed + 1;
  const need = stage === 1 ? 0 : 3;
  if (wf !== need) return { kind: "turn", stage, moves: holdMoves(wf, need) };

  const k = v.cubie;
  const code = at(STAGE_CODES, stage - 1);
  const edgeStickers = (positions: readonly number[]): number[] =>
    positions.flatMap((p) => [...at(EDGE_STICKERS, p)]);
  const cornerStickers = (positions: readonly number[]): number[] =>
    positions.flatMap((p) => [...at(CORNER_STICKERS, p)]);
  const solve = (
    c: string,
    moves: Move[],
    highlights: readonly number[],
    atomic = false,
  ): Step => ({
    kind: "solve",
    stage,
    code,
    case: c,
    moves,
    atomic,
    highlights,
  });
  switch (stage) {
    case 1: {
      const r = crossEdge(k);
      const pos = k.ep.indexOf(r.target);
      const where =
        pos < 4 ? "edge-in-cross-layer" : pos >= 8 ? "edge-in-middle-layer" : "edge-in-far-layer";
      return solve(where, r.moves, edgeStickers([pos]));
    }
    case 2: {
      let best: { c: number; moves: Move[] } | null = null;
      for (const c of BOTTOM.filter((i) => !cOk(k, i))) {
        const moves = cornerPlan(k, c);
        if (!best || moves.length < best.moves.length) best = { c, moves };
      }
      if (!best) throw new Error("no corner to place");
      const pos = k.cp.indexOf(best.c);
      const where =
        pos < 4
          ? "corner-in-top-layer"
          : pos === best.c
            ? "corner-twisted-in-slot"
            : "corner-in-wrong-slot";
      return solve(where, best.moves, cornerStickers([pos]));
    }
    case 3: {
      let best: { e: number; moves: Move[] } | null = null;
      for (const e of MIDDLE.filter((i) => !eOk(k, i))) {
        const moves = edgePlan(k, e);
        if (!best || moves.length < best.moves.length) best = { e, moves };
      }
      if (!best) throw new Error("no edge to place");
      const pos = k.ep.indexOf(best.e);
      const where =
        pos < 4
          ? "edge-in-top-layer"
          : pos === best.e
            ? "edge-flipped-in-slot"
            : "edge-in-wrong-slot";
      return solve(where, best.moves, edgeStickers([pos]));
    }
    case 4: {
      const on = TOP.filter((i) => at(k.eo, i) === 0);
      const opposite = on.length === 2 && at(on, 1) - at(on, 0) === 2;
      const shape = on.length === 0 ? "dot" : opposite ? "line" : "l-shape";
      return solve(shape, lastLayerCross(k), edgeStickers(TOP.filter((i) => at(k.eo, i) !== 0)));
    }
    case 5: {
      // Not just a turn away, so at least two edges are right after the best turn. Are they neighbours?
      let cur = k;
      let shape = "two-edges-adjacent";
      let most = 0;
      for (let t = 0; t < 4; t++) {
        const right = TOP.filter((i) => at(cur.ep, i) === i);
        if (right.length >= 2 && right.length > most) {
          most = right.length;
          shape =
            (at(right, 1) - at(right, 0)) % 2 === 0 ? "two-edges-opposite" : "two-edges-adjacent";
        }
        cur = applyCubieAll(cur, at(U_TURNS, 1));
      }
      return solve(shape, lastLayerEdges(k), edgeStickers(TOP));
    }
    case 6: {
      const aligned = applyCubieAll(k, at(U_TURNS, alignTurns(k)));
      const right = TOP.filter((i) => at(aligned.cp, i) === i).length;
      return solve(
        right === 1 ? "one-corner-correct" : "no-corner-correct",
        lastLayerCorners(k),
        cornerStickers(TOP),
      );
    }
    default: {
      const twisted = TOP.filter((i) => at(k.co, i) !== 0);
      if (twisted.length === 0) return solve("final-auf", lastLayerTwist(k), []);
      return solve("corner-twist", lastLayerTwist(k), cornerStickers(twisted), true);
    }
  }
}

export interface Solution {
  readonly steps: Step[];
  readonly final: Cube;
}

/** Follow nextStep to the end (for tests and a "show everything" view). */
export function solveAll(cube: Cube, firstColour: number, maxSteps = 60): Solution {
  const steps: Step[] = [];
  let cur = cube;
  for (let i = 0; i < maxSteps; i++) {
    const s = nextStep(cur, firstColour);
    steps.push(s);
    if (s.kind === "invalid" || s.kind === "solved") return { steps, final: cur };
    cur = applyAll(cur, s.moves);
  }
  throw new Error("solver did not finish");
}
