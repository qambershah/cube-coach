import { browserBacking, type Backing } from "./storage.js";

export const CHALLENGE_KEY = "cube-coach:challenge:v1";
const MAX_RESULTS = 200;

export interface ChallengeResult {
  readonly id: string;
  /** Time on the clock, milliseconds. */
  readonly ms: number;
  readonly hints: number;
  readonly moves: number;
  /** When it finished (epoch milliseconds). */
  readonly at: number;
}

/** Each hint adds this much to the score. */
export const HINT_PENALTY_MS = 10_000;

export const scoreOf = (r: ChallengeResult): number => r.ms + r.hints * HINT_PENALTY_MS;

/** Keep the newest MAX_RESULTS, but never drop the best score. */
function trim(sorted: ChallengeResult[]): ChallengeResult[] {
  if (sorted.length <= MAX_RESULTS) return sorted;
  let best = sorted[0];
  for (const r of sorted) if (best && scoreOf(r) < scoreOf(best)) best = r;
  const newest = sorted.slice(sorted.length - (MAX_RESULTS - 1));
  return best && !newest.includes(best)
    ? [best, ...newest]
    : sorted.slice(sorted.length - MAX_RESULTS);
}

function isResult(v: unknown): v is ChallengeResult {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  const num = (x: unknown, min: number, max: number): boolean =>
    typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
  return (
    typeof o["id"] === "string" &&
    o["id"].length > 0 &&
    o["id"].length <= 64 &&
    num(o["ms"], 0, 86_400_000) &&
    num(o["hints"], 0, 3) &&
    Number.isInteger(o["hints"]) &&
    num(o["moves"], 0, 100_000) &&
    num(o["at"], 0, 1e15)
  );
}

/** Parse saved results without trusting them: bad entries are dropped, nothing throws. */
export function parseResults(text: string): ChallengeResult[] {
  try {
    const data: unknown = JSON.parse(text);
    if (!Array.isArray(data)) return [];
    const out: ChallengeResult[] = [];
    const seen = new Set<string>();
    for (const v of data as unknown[]) {
      if (!isResult(v) || seen.has(v.id)) continue;
      seen.add(v.id);
      out.push({ id: v.id, ms: v.ms, hints: v.hints, moves: v.moves, at: v.at });
    }
    out.sort((a, b) => a.at - b.at);
    return trim(out);
  } catch {
    return [];
  }
}

export function loadResults(backing: Backing | null = browserBacking()): ChallengeResult[] {
  try {
    const t = backing?.getItem(CHALLENGE_KEY);
    return t ? parseResults(t) : [];
  } catch {
    return [];
  }
}

/** Returns false if the browser refused to store it. */
export function saveResults(
  results: readonly ChallengeResult[],
  backing: Backing | null = browserBacking(),
): boolean {
  try {
    if (!backing) return false;
    backing.setItem(CHALLENGE_KEY, JSON.stringify(trim([...results].sort((a, b) => a.at - b.at))));
    return true;
  } catch {
    return false;
  }
}

export function bestScore(results: readonly ChallengeResult[]): number | null {
  let b: number | null = null;
  for (const r of results) {
    const s = scoreOf(r);
    if (b === null || s < b) b = s;
  }
  return b;
}
