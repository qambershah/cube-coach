import { EMPTY, apply, fromFacelets, solved, type Cube } from "../core/index.js";
import type { Backing } from "../stats/storage.js";
import { initialState, isCentre, type AppState } from "./store.js";

/** Browser storage as this module needs it. */
export type CubeBacking = Backing & { removeItem(key: string): void };

function browserCubeBacking(): CubeBacking | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null; // access itself can throw (blocked storage)
  }
}

/**
 * The entered cube is kept on this device only (last tab to change it wins; tabs do not sync).
 * Old note: the entered cube is kept on this device only (browser storage), so a refresh doesn't lose it. */
export const CUBE_KEY = "cube-coach:cube:v1";
const MIN_N = 2;
const MAX_N = 7;
const MAX_TEXT = 4000; // 7x7 is 294 stickers; anything bigger is not ours

function centres(cube: Cube): string {
  let out = "";
  for (let i = 0; i < cube.f.length; i++) if (isCentre(cube.n, i)) out += String(cube.f[i]);
  return out;
}

const ORIENTATIONS = new Map<number, ReadonlySet<string>>();

/** Centre colours of a cube held in each of the 24 whole-cube orientations. */
function orientations(n: number): ReadonlySet<string> {
  const known = ORIENTATIONS.get(n);
  if (known) return known;
  const seen = new Set<string>();
  const queue: Cube[] = [solved(n)];
  while (queue.length > 0) {
    const c = queue.pop();
    if (!c) break;
    const key = centres(c);
    if (seen.has(key)) continue;
    seen.add(key);
    for (const face of [0, 1, 2] as const) queue.push(apply(c, { face, lo: 1, hi: n, turns: 1 }));
  }
  ORIENTATIONS.set(n, seen);
  return seen;
}

/** Stickers as one string: digits 0-5 for colours and "." for empty. */
export function serialiseCube(cube: Cube): string {
  let f = "";
  for (const v of cube.f) f += v === EMPTY ? "." : String(v);
  return JSON.stringify({ v: 1, n: cube.n, f });
}

/**
 * Reads a saved cube back. Anything that is not exactly what we wrote (wrong size, odd characters,
 * moved centres, huge text, bad JSON) gives null, so tampered or stale data can never break the page.
 */
export function parseCube(text: string): Cube | null {
  if (text.length > MAX_TEXT) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const rec = data as Record<string, unknown>;
  const { v, n, f } = rec;
  if (v !== 1 || typeof n !== "number" || !Number.isInteger(n) || n < MIN_N || n > MAX_N)
    return null;
  if (typeof f !== "string" || f.length !== 6 * n * n || !/^[0-5.]+$/.test(f)) return null;
  const stickers = Array.from(f, (ch) => (ch === "." ? EMPTY : Number(ch)));
  let cube: Cube;
  try {
    cube = fromFacelets(n, stickers);
  } catch {
    return null;
  }
  // On odd sizes the centres never change relative to each other, so they must be one of the 24 ways the
  // standard scheme can be held (the guide turns the whole cube, so they are not always where they started).
  if (n % 2 === 1 && !orientations(n).has(centres(cube))) return null;
  return cube;
}

/** The state to start the page with: the saved cube if there is a good one, else an empty 3x3. */
export function restoreState(backing: CubeBacking | null = browserCubeBacking()): AppState {
  try {
    const text = backing?.getItem(CUBE_KEY);
    const cube = text ? parseCube(text) : null;
    return cube ? { ...initialState(cube.n), cube } : initialState();
  } catch {
    return initialState();
  }
}

/** True when nothing but the fixed centres is filled in (nothing worth keeping). */
function isBlank(cube: Cube): boolean {
  for (let i = 0; i < cube.f.length; i++)
    if (cube.f[i] !== EMPTY && !isCentre(cube.n, i)) return false;
  return true;
}

/** Saves the cube (or forgets it when blank). Returns false if the browser refused. */
export function persistCube(
  cube: Cube,
  backing: CubeBacking | null = browserCubeBacking(),
): boolean {
  try {
    if (!backing) return false;
    if (isBlank(cube)) {
      backing.removeItem(CUBE_KEY);
      return true;
    }
    backing.setItem(CUBE_KEY, serialiseCube(cube));
    return true;
  } catch {
    return false;
  }
}
