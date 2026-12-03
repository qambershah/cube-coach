import { validate3, type Cube } from "../core/index.js";
import { classify } from "../vision/classify.js";
import { repair3 } from "../vision/repair.js";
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

  /**
   * The scanned cube and the stickers worth double-checking. A possible cube (valid 3x3) is almost always
   * right, so nothing is outlined; an impossible one is repaired where a swap of colours among the least
   * certain stickers makes it possible (those stickers are outlined), otherwise the doubtful ones are outlined.
   */
  result(): { cube: Cube; doubtful: readonly number[]; repaired: boolean } {
    if (!this.done) throw new Error("scan not finished");
    const c = classify(this.n, this.shots as (readonly Rgb[])[]);
    if (this.n !== 3) return { cube: c.cube, doubtful: c.doubtful, repaired: false };
    if (validate3(c.cube).ok) return { cube: c.cube, doubtful: [], repaired: false };
    const fixed = repair3(c);
    if (fixed) return { cube: fixed.cube, doubtful: fixed.changed, repaired: true };
    // Not repairable: outline the unsure stickers plus the least certain few, so there is somewhere to start looking.
    const weakest = Array.from({ length: c.cube.f.length }, (_, i) => i)
      .filter((i) => i % 9 !== 4)
      .sort((a, b) => (c.margin[a] ?? 0) - (c.margin[b] ?? 0))
      .slice(0, 8);
    return { cube: c.cube, doubtful: [...new Set([...c.doubtful, ...weakest])], repaired: false };
  }
}
