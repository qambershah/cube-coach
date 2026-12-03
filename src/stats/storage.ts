import type { Solve } from "./solves.js";

export const STORAGE_KEY = "cube-coach:v1";
export const MAX_SOLVES = 5000;

interface Saved {
  readonly version: 1;
  readonly solves: readonly Solve[];
}

const PENALTIES: readonly string[] = ["none", "+2", "dnf"];

function isSolve(v: unknown): v is Solve {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o["id"] === "string" &&
    o["id"].length > 0 &&
    o["id"].length <= 64 &&
    typeof o["ms"] === "number" &&
    Number.isFinite(o["ms"]) &&
    o["ms"] >= 0 &&
    o["ms"] < 1000 * 60 * 60 * 24 &&
    typeof o["n"] === "number" &&
    Number.isInteger(o["n"]) &&
    o["n"] >= 1 &&
    o["n"] <= 20 &&
    typeof o["at"] === "number" &&
    Number.isFinite(o["at"]) &&
    typeof o["scramble"] === "string" &&
    o["scramble"].length <= 2000 &&
    typeof o["penalty"] === "string" &&
    PENALTIES.includes(o["penalty"])
  );
}

/** Parse saved or imported JSON. Never trusts it: bad entries are dropped, nothing throws. */
export function parseSolves(text: string): Solve[] {
  try {
    const data: unknown = JSON.parse(text);
    const list = Array.isArray(data)
      ? data
      : typeof data === "object" && data !== null
        ? (data as { solves?: unknown }).solves
        : undefined;
    if (!Array.isArray(list)) return [];
    const out: Solve[] = [];
    const seen = new Set<string>();
    for (const v of list as unknown[]) {
      if (!isSolve(v) || seen.has(v.id)) continue;
      seen.add(v.id);
      out.push({
        id: v.id,
        ms: v.ms,
        n: v.n,
        at: v.at,
        scramble: v.scramble,
        penalty: v.penalty,
      });
    }
    // Keep the newest if there are too many (the same rule merge() uses).
    out.sort((a, b) => a.at - b.at);
    return out.slice(Math.max(0, out.length - MAX_SOLVES));
  } catch {
    return [];
  }
}

export function serialise(solves: readonly Solve[]): string {
  const saved: Saved = { version: 1, solves };
  return JSON.stringify(saved);
}

/** Add imported solves to existing ones, skipping ids we already have, oldest first. */
export function merge(existing: readonly Solve[], incoming: readonly Solve[]): Solve[] {
  const ids = new Set(existing.map((s) => s.id));
  const all = [...existing, ...incoming.filter((s) => !ids.has(s.id))];
  all.sort((a, b) => a.at - b.at);
  return all.slice(Math.max(0, all.length - MAX_SOLVES));
}

/** Where solves live. Browser storage can be missing, full or blocked: every call is guarded. */
export interface Backing {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function browserBacking(): Backing | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // access itself can throw (blocked storage)
  }
}

export function load(backing: Backing | null = browserBacking()): Solve[] {
  try {
    const text = backing?.getItem(STORAGE_KEY);
    return text ? parseSolves(text) : [];
  } catch {
    return [];
  }
}

/** Returns false if the browser refused to store it (full or blocked). */
export function save(
  solves: readonly Solve[],
  backing: Backing | null = browserBacking(),
): boolean {
  try {
    if (!backing) return false;
    backing.setItem(STORAGE_KEY, serialise(solves));
    return true;
  } catch {
    return false;
  }
}
