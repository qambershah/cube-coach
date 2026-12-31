import { averageOfLast, best, effective, forSize, type Solve } from "./solves.js";

export type CoachTarget = "learn" | "timer" | "read" | null;

export interface Suggestion {
  /** A short, kind next step. */
  readonly text: string;
  /** Where in the app to go to act on it, if anywhere. */
  readonly target: CoachTarget;
  readonly label: string;
  /** Which reading to open when the target is "read". */
  readonly reading?: string;
}

/** Times under this are almost certainly a slip of the finger, as in the badges. */
const MIN_REAL_MS = 2500;
const MINUTE = 60_000;

/**
 * What to practise next, from the saved 3x3 solves alone (nothing is sent anywhere). The first rule that matches
 * wins. The thresholds are coaching judgement, not standards, so the wording is a suggestion.
 */
export function nextSuggestion(all: readonly Solve[]): Suggestion {
  const mine = forSize(all, 3).filter((s) => s.ms >= MIN_REAL_MS);
  const finished = mine.filter((s) => Number.isFinite(effective(s)));
  const recentDnf = mine.slice(-5).filter((s) => s.penalty === "dnf").length;

  if (finished.length === 0)
    return {
      text: "Solve once with Learn, then come back and time one.",
      target: "learn",
      label: "Go to Learn",
    };
  if (recentDnf >= 2)
    return {
      text: "A couple of recent solves didn't finish. Read what to do when you lose your place.",
      target: "read",
      label: "Read: when it goes wrong",
      reading: "wrong",
    };
  if (finished.length < 5)
    return {
      text: "Do five solves to get your first average. Don't rush: finishing matters more than speed.",
      target: "timer",
      label: "Keep timing",
    };
  const bestMs = best(finished);
  if (bestMs !== null && bestMs >= 5 * MINUTE)
    return {
      text: "Learn one stage by heart. Turn on Quiz me and guess each move before it is shown.",
      target: "learn",
      label: "Practise with Quiz me",
    };
  const ao5 = averageOfLast(mine, 5);
  if (ao5 === null)
    return {
      text: "A couple of recent solves didn't finish. Read what to do when you lose your place.",
      target: "read",
      label: "Read: when it goes wrong",
      reading: "wrong",
    };
  if (ao5 >= 2 * MINUTE)
    return {
      text: "Try a solve using only the one-page method, without the app's moves.",
      target: "read",
      label: "Read: the method",
      reading: "method",
    };
  if (ao5 >= MINUTE)
    return {
      text: "Pauses probably cost you more than slow turning. Turn slowly, and look for the next piece while your hands finish this one.",
      target: "read",
      label: "Read: getting faster",
      reading: "faster",
    };
  return {
    text: "You're ready to look beyond the beginner method.",
    target: "read",
    label: "Read: what comes next",
    reading: "after",
  };
}
