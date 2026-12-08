import { browserBacking, type Backing } from "../stats/storage.js";

/** How much hand-holding the wording gives: plain words, notation with a hint, or notation only. */
export const LEVELS = ["beginner", "confident", "pro"] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_LABELS: Record<Level, string> = {
  beginner: "Beginner: plain words",
  confident: "Confident: letters with a hint",
  pro: "Pro: letters only",
};

export const LEVEL_KEY = "cube-coach:level:v1";

/** Only ever returns a known level, whatever was stored. */
export function parseLevel(text: string | null): Level {
  return LEVELS.find((l) => l === text) ?? "beginner";
}

export function loadLevel(backing: Backing | null = browserBacking()): Level {
  try {
    return parseLevel(backing?.getItem(LEVEL_KEY) ?? null);
  } catch {
    return "beginner";
  }
}

export function saveLevel(level: Level, backing: Backing | null = browserBacking()): void {
  try {
    backing?.setItem(LEVEL_KEY, level);
  } catch {
    /* the choice just won't be remembered */
  }
}
