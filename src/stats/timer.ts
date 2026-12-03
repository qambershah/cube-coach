/** How long to hold before the timer is "ready" (so a quick tap doesn't start it by accident). */
export const HOLD_MS = 300;

export type TimerState = "idle" | "holding" | "ready" | "running" | "stopped";

/**
 * The stopwatch's behaviour, with the clock passed in so it can be tested exactly.
 * Press and hold -> (after HOLD_MS) ready -> release starts. While running, any press stops it.
 * After stopping, a press is ignored until it is released (so the stop tap can't start a new run).
 */
export class TimerMachine {
  private st: TimerState = "idle";
  private pressedAt = 0;
  private startedAt = 0;
  private elapsedMs = 0;
  private swallowRelease = false;

  get state(): TimerState {
    return this.st;
  }

  /** Time to show: running time so far, or the final time once stopped. */
  elapsed(now: number): number {
    return this.st === "running" ? Math.max(0, now - this.startedAt) : this.elapsedMs;
  }

  /** True once the hold is long enough (call as time passes to turn the display green). */
  tick(now: number): void {
    if (this.st === "holding" && now - this.pressedAt >= HOLD_MS) this.st = "ready";
  }

  /** Finger/space down. Returns the finished time if this press stopped the run. */
  press(now: number): number | null {
    if (this.st === "running") {
      this.elapsedMs = Math.max(0, now - this.startedAt);
      this.st = "stopped";
      this.swallowRelease = true;
      return this.elapsedMs;
    }
    if (this.st === "idle" || this.st === "stopped") {
      this.st = "holding";
      this.pressedAt = now;
      this.swallowRelease = false;
    }
    return null;
  }

  /** Finger/space up. Starts the run if it was held long enough. */
  release(now: number): void {
    if (this.swallowRelease) {
      this.swallowRelease = false;
      return;
    }
    if (this.st === "holding") {
      this.tick(now);
    }
    if (this.st === "ready") {
      this.st = "running";
      this.startedAt = now;
    } else if (this.st === "holding") {
      // let go too early: go back to where we were
      this.st = this.elapsedMs > 0 ? "stopped" : "idle";
    }
  }

  /** The press was interrupted (touch cancelled, focus lost, tab hidden): abandon a hold, never start a run. */
  cancel(): void {
    if (this.st === "holding" || this.st === "ready")
      this.st = this.elapsedMs > 0 ? "stopped" : "idle";
    this.swallowRelease = false;
  }

  /** Forget the last time (new scramble, deleted solve). */
  reset(): void {
    this.st = "idle";
    this.elapsedMs = 0;
    this.swallowRelease = false;
  }
}
