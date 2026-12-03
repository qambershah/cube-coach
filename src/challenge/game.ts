import {
  apply,
  isSolved,
  nextStep,
  solved,
  applyAll,
  type Cube,
  type Move,
} from "../core/index.js";
import { viewOf, type StepView } from "../ui/tips.js";

import { HINT_PENALTY_MS } from "../stats/challenge.js";

export { HINT_PENALTY_MS };
/** Hints allowed per challenge. */
export const MAX_HINTS = 3;
/** White is colour 0 on the virtual cube, wherever it ends up. */
const FIRST_COLOUR = 0;

/**
 * One challenge: a scrambled virtual 3x3 to solve against the clock. The clock starts on the first face turn
 * (whole-cube turns are free and don't start it) and stops when every face is one colour. Pure logic: the clock
 * is passed in.
 */
export class ChallengeGame {
  private current: Cube;
  private startedAt: number | null = null;
  private finishedAt: number | null = null;
  private turns = 0;
  private hints = 0;

  constructor(
    readonly scramble: readonly Move[],
    private readonly now: () => number,
  ) {
    this.current = applyAll(solved(3), scramble);
    if (isSolved(this.current)) throw new RangeError("the scramble leaves the cube solved");
  }

  get cube(): Cube {
    return this.current;
  }
  get started(): boolean {
    return this.startedAt !== null;
  }
  get finished(): boolean {
    return this.finishedAt !== null;
  }
  get moveCount(): number {
    return this.turns;
  }
  get hintsUsed(): number {
    return this.hints;
  }
  get hintsLeft(): number {
    return MAX_HINTS - this.hints;
  }

  /** Milliseconds on the clock so far (0 before the first turn). */
  elapsed(): number {
    if (this.startedAt === null) return 0;
    return (this.finishedAt ?? this.now()) - this.startedAt;
  }

  /** Time plus the hint penalties: lower is better. */
  score(): number {
    return this.elapsed() + this.hints * HINT_PENALTY_MS;
  }

  /** Apply a face turn or a whole-cube turn. Returns false if the game is over or the move isn't allowed. */
  turn(m: Move): boolean {
    if (this.finished) return false;
    const whole = m.lo === 1 && m.hi === 3;
    const face = m.lo === 1 && m.hi === 1;
    if (!whole && !face) return false;
    const turns: number = m.turns; // guard against unchecked values at runtime
    if (turns !== 1 && turns !== 2 && turns !== 3) return false;
    if (face && this.startedAt === null) this.startedAt = this.now();
    this.current = apply(this.current, m);
    if (face) this.turns++;
    if (face && isSolved(this.current)) this.finishedAt = this.now();
    return true;
  }

  /** Reveal the next step. Costs a hint; null when none are left or the game is over. */
  hint(): StepView | null {
    if (this.finished || this.hints >= MAX_HINTS) return null;
    const view = viewOf(nextStep(this.current, FIRST_COLOUR));
    // Only "how to hold the cube" is free: it's not a step, and the whole-cube keys are free anyway.
    if (view.kind !== "turn") this.hints++;
    return view;
  }
}
