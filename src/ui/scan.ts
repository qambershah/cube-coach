import { classify, type Classification } from "../vision/classify.js";
import type { Rgb } from "../vision/color.js";
import { SCAN_STEPS, type ScanStep } from "../vision/sequence.js";

/** Collects the six shots in order and turns them into a cube. Pure logic, no camera or DOM. */
export class ScanSession {
  private readonly shots: (readonly Rgb[] | null)[] = [null, null, null, null, null, null];
  private current = 0;

  constructor(readonly n: number) {
    if (n % 2 === 0) throw new RangeError("scanning needs an odd-sized cube");
  }

  /** 0-based index of the shot to take next (6 when all are taken). */
  get index(): number {
    return this.current;
  }

  get step(): ScanStep | null {
    return SCAN_STEPS[this.current] ?? null;
  }

  get done(): boolean {
    return this.current >= SCAN_STEPS.length;
  }

  /** Samples taken so far for a step (for the little previews). */
  shot(i: number): readonly Rgb[] | null {
    const s = SCAN_STEPS[i];
    return s ? (this.shots[s.face] ?? null) : null;
  }

  capture(samples: readonly Rgb[]): void {
    const s = this.step;
    if (!s) throw new Error("all shots already taken");
    if (samples.length !== this.n * this.n) throw new RangeError("wrong number of samples");
    this.shots[s.face] = samples;
    this.current++;
  }

  /** Go back one shot so it can be taken again. */
  retake(): void {
    if (this.current === 0) return;
    this.current--;
    const s = SCAN_STEPS[this.current];
    if (s) this.shots[s.face] = null;
  }

  result(): Classification {
    if (!this.done) throw new Error("scan not finished");
    return classify(this.n, this.shots as (readonly Rgb[])[]);
  }
}
