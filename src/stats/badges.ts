import { effective, forSize, type Solve } from "./solves.js";

export interface Badge {
  readonly id: string;
  readonly title: string;
  readonly how: string;
  readonly earned: (solves: readonly Solve[]) => boolean;
}

/** No one solves a 3x3 in under 2.5 seconds, so a time that short is an accidental tap: it earns no time badge. */
const MIN_PLAUSIBLE_MS = 2500;

const under =
  (limitMs: number, n = 3) =>
  (solves: readonly Solve[]): boolean =>
    forSize(solves, n).some((s) => s.ms >= MIN_PLAUSIBLE_MS && effective(s) < limitMs); // the tap itself must be plausible, a penalty cannot rescue it

/** Badges are earned from the saved solves alone (nothing else is stored). */
export const BADGES: readonly Badge[] = [
  {
    id: "first-solve",
    title: "First solve",
    how: "Finish any solve with the timer.",
    earned: (s) => s.some((x) => x.penalty !== "dnf"),
  },
  {
    id: "five-solves",
    title: "Warming up",
    how: "Finish 5 solves.",
    earned: (s) => s.filter((x) => x.penalty !== "dnf").length >= 5,
  },
  {
    id: "ten-solves",
    title: "Getting the hang of it",
    how: "Finish 10 solves.",
    earned: (s) => s.filter((x) => x.penalty !== "dnf").length >= 10,
  },
  {
    id: "fifty-solves",
    title: "Dedicated",
    how: "Finish 50 solves.",
    earned: (s) => s.filter((x) => x.penalty !== "dnf").length >= 50,
  },
  {
    id: "under-5",
    title: "Under 5 minutes",
    how: "A 3x3 solve under 5:00.",
    earned: under(300_000),
  },
  {
    id: "under-2",
    title: "Under 2 minutes",
    how: "A 3x3 solve under 2:00.",
    earned: under(120_000),
  },
  { id: "under-1", title: "Under 1 minute", how: "A 3x3 solve under 1:00.", earned: under(60_000) },
  {
    id: "under-30",
    title: "Under 30 seconds",
    how: "A 3x3 solve under 30 seconds.",
    earned: under(30_000),
  },
  {
    id: "under-20",
    title: "Under 20 seconds",
    how: "A 3x3 solve under 20 seconds.",
    earned: under(20_000),
  },
  {
    id: "big-cube",
    title: "Bigger puzzle",
    how: "Finish a solve on a 4x4 or larger.",
    earned: (s) => s.some((x) => x.n >= 4 && x.penalty !== "dnf"),
  },
  {
    id: "small-cube",
    title: "Pocket cube",
    how: "Finish a 2x2 solve.",
    earned: (s) => s.some((x) => x.n === 2 && x.penalty !== "dnf"),
  },
  {
    id: "five-in-a-row",
    title: "Consistent",
    how: "Five 3x3 solves in a row, each under 2:00.",
    earned: (s) => {
      const t = forSize(s, 3);
      let run = 0;
      for (const x of t) {
        run = x.ms >= MIN_PLAUSIBLE_MS && effective(x) < 120_000 ? run + 1 : 0;
        if (run >= 5) return true;
      }
      return false;
    },
  },
];

export function earnedIds(solves: readonly Solve[]): Set<string> {
  return new Set(BADGES.filter((b) => b.earned(solves)).map((b) => b.id));
}

/** Badges earned by adding `after` that weren't earned before. */
export function newlyEarned(before: readonly Solve[], after: readonly Solve[]): Badge[] {
  const had = earnedIds(before);
  return BADGES.filter((b) => !had.has(b.id) && b.earned(after));
}
