export type Penalty = "none" | "+2" | "dnf";

export interface Solve {
  readonly id: string;
  /** Raw time in milliseconds, before any penalty. */
  readonly ms: number;
  /** Cube size this solve was for. */
  readonly n: number;
  /** When it was finished (epoch milliseconds). */
  readonly at: number;
  /** The scramble that was shown, in standard notation. */
  readonly scramble: string;
  readonly penalty: Penalty;
}

/** Time counted for a solve: +2 adds two seconds, DNF has no time (Infinity). */
export function effective(s: Solve): number {
  if (s.penalty === "dnf") return Number.POSITIVE_INFINITY;
  return s.ms + (s.penalty === "+2" ? 2000 : 0);
}

export function forSize(solves: readonly Solve[], n: number): Solve[] {
  return solves.filter((s) => s.n === n);
}

export function best(solves: readonly Solve[]): number | null {
  let b = Number.POSITIVE_INFINITY;
  for (const s of solves) b = Math.min(b, effective(s));
  return Number.isFinite(b) ? b : null;
}

/** Mean of all finished (non-DNF) solves, or null if there are none. */
export function mean(solves: readonly Solve[]): number | null {
  const ok = solves.map(effective).filter(Number.isFinite);
  return ok.length === 0 ? null : ok.reduce((a, b) => a + b, 0) / ok.length;
}

/**
 * WCA-style average of the last `k` solves (k >= 3): drop the best and the worst (the worst 5% rounded up, at
 * least one), average the rest. Two or more DNFs among the `k` make it a DNF (null). Fewer than `k` solves: null.
 */
export function averageOfLast(solves: readonly Solve[], k: number): number | null {
  if (solves.length < k) return null;
  return averageOf(solves.slice(solves.length - k).map(effective));
}

export function averageOf(times: readonly number[]): number | null {
  const k = times.length;
  if (k < 3) return null;
  const trim = Math.max(1, Math.ceil(k * 0.05));
  const sorted = [...times].sort((a, b) => a - b);
  const kept = sorted.slice(trim, k - trim);
  if (kept.some((t) => !Number.isFinite(t))) return null; // too many DNFs
  return kept.reduce((a, b) => a + b, 0) / kept.length;
}

/** Best average of `k` over any run of `k` consecutive solves, or null. */
export function bestAverage(solves: readonly Solve[], k: number): number | null {
  let b: number | null = null;
  for (let i = 0; i + k <= solves.length; i++) {
    const a = averageOf(solves.slice(i, i + k).map(effective));
    if (a !== null && (b === null || a < b)) b = a;
  }
  return b;
}

/** m:ss.cc below an hour (e.g. 1:05.32), plain s.cc below a minute (e.g. 12.34); "DNF" for no time. */
export function formatTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "DNF";
  const cs = Math.floor(ms / 10);
  const total = Math.floor(cs / 100);
  const sec = total % 60;
  const min = Math.floor(total / 60);
  const hund = String(cs % 100).padStart(2, "0");
  if (min === 0) return `${String(sec)}.${hund}`;
  return `${String(min)}:${String(sec).padStart(2, "0")}.${hund}`;
}

export function formatSolve(s: Solve): string {
  if (s.penalty === "dnf") return "DNF";
  return formatTime(effective(s)) + (s.penalty === "+2" ? "+" : "");
}
