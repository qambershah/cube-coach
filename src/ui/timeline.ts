import { applyAll, equals, type Cube, type Move } from "../core/index.js";
import { solveAll } from "../core/solver3.js";
import { stageProgress } from "./strategy.js";
import { STAGE_GOALS, STAGE_TITLES } from "./tips.js";

const FIRST_COLOUR = 0;

/** One stage of the beginner method, as it plays out on this particular cube. */
export interface TimelineStage {
  /** 1 to 7. */
  readonly stage: number;
  readonly title: string;
  readonly goal: string;
  /** Index of its first move in the whole solve; equal to `end` when the stage is already done. */
  readonly start: number;
  /** One past its last move. */
  readonly end: number;
  /** The situations met along the way (e.g. "l-shape"), without repeats, in order. */
  readonly cases: readonly string[];
  /** How much of the stage's job was done before and after it. */
  readonly before: { done: number; total: number; noun: string };
  readonly after: { done: number; total: number; noun: string };
}

/** The whole solve from this cube to solved. */
export interface Timeline {
  readonly moves: readonly Move[];
  /** states[i] is the cube before move i; states[moves.length] is the solved cube. */
  readonly states: readonly Cube[];
  readonly stages: readonly TimelineStage[];
}

/**
 * Follows the solver from `cube` to the end and cuts the result into the seven stages. Returns null when
 * the cube is not a valid 3x3 (there is nothing to show), or when it is already solved.
 */
export function buildTimeline(cube: Cube): Timeline | null {
  if (cube.n !== 3) return null;
  let solution;
  try {
    solution = solveAll(cube, FIRST_COLOUR);
  } catch {
    return null;
  }
  const last = solution.steps[solution.steps.length - 1];
  if (last?.kind !== "solved") return null;
  const moves: Move[] = [];
  const states: Cube[] = [cube];
  const spans = new Map<number, { start: number; end: number; cases: string[] }>();
  let cur = cube;
  for (const step of solution.steps) {
    if (step.kind !== "solve" && step.kind !== "turn") continue;
    const span = spans.get(step.stage) ?? { start: moves.length, end: moves.length, cases: [] };
    if (step.kind === "solve" && !span.cases.includes(step.case)) span.cases.push(step.case);
    for (const m of step.moves) {
      cur = applyAll(cur, [m]);
      moves.push(m);
      states.push(cur);
    }
    span.end = moves.length;
    spans.set(step.stage, span);
  }
  if (moves.length === 0) return null;
  const stages: TimelineStage[] = [];
  let cursor = 0; // a stage that needs no moves sits where the previous one ended
  for (let stage = 1; stage <= STAGE_TITLES.length; stage++) {
    const span = spans.get(stage);
    const start = span?.start ?? cursor;
    const end = span?.end ?? cursor;
    cursor = end;
    const s0 = states[start] ?? cube;
    const s1 = states[end] ?? cube;
    stages.push({
      stage,
      title: STAGE_TITLES[stage - 1] ?? "",
      goal: STAGE_GOALS[stage - 1] ?? "",
      start,
      end,
      cases: span?.cases ?? [],
      before: stageProgress(s0, stage),
      after: stageProgress(s1, stage),
    });
  }
  return { moves, states, stages };
}

/** Which stage a position belongs to: the one whose moves contain it (a finished solve counts as the last). */
export function stageAt(t: Timeline, pos: number): number {
  if (pos >= t.moves.length) return t.stages.length;
  const at = pos;
  const hit = t.stages.find((s) => s.start <= at && at < s.end);
  return hit?.stage ?? t.stages.length;
}

/** Where a cube sits in an existing timeline, or -1 when it isn't on the path (the person changed it). */
export function positionOf(t: Timeline, cube: Cube, from = 0): number {
  for (let i = from; i < t.states.length; i++) {
    const s = t.states[i];
    if (s && equals(s, cube)) return i;
  }
  for (let i = 0; i < from; i++) {
    const s = t.states[i];
    if (s && equals(s, cube)) return i;
  }
  return -1;
}
