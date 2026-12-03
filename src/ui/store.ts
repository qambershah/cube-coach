import {
  EMPTY,
  colourCounts,
  randomMoves,
  applyAll,
  seededRng,
  solved,
  type Cube,
} from "../core/index.js";

export interface AppState {
  readonly cube: Cube;
  /** Colour id chosen in the palette. */
  readonly selected: number;
  /** Stickers the camera scan was unsure about; they're outlined until the user taps them. */
  readonly doubt: ReadonlySet<number>;
}

/** Index of the centre sticker of a face on an odd-sized cube, or -1 (even sizes have no fixed centres). */
export function centreIndex(n: number, face: number): number {
  return n % 2 === 1 ? face * n * n + (n >> 1) * n + (n >> 1) : -1;
}

export function isCentre(n: number, index: number): boolean {
  if (n % 2 === 0) return false;
  const area = n * n;
  return centreIndex(n, Math.floor(index / area)) === index;
}

/** All stickers empty, except the centres of odd-sized cubes, which are fixed to the standard scheme. */
export function emptyCube(n: number): Cube {
  const f = new Uint8Array(6 * n * n).fill(EMPTY);
  for (let face = 0; face < 6; face++) {
    const c = centreIndex(n, face);
    if (c >= 0) f[c] = face;
  }
  return { n, f };
}

export function initialState(n = 3): AppState {
  return { cube: emptyCube(n), selected: 0, doubt: new Set() };
}

export function paint(state: AppState, index: number): AppState {
  const { cube } = state;
  if (!Number.isInteger(index) || index < 0 || index >= cube.f.length) return state;
  if (isCentre(cube.n, index)) return state;
  if (cube.f[index] === state.selected) {
    // Confirming a doubtful sticker (it was right) clears its outline.
    if (!state.doubt.has(index)) return state;
    return { ...state, doubt: new Set([...state.doubt].filter((i) => i !== index)) };
  }
  const f = cube.f.slice();
  f[index] = state.selected;
  const doubt = state.doubt.has(index)
    ? new Set([...state.doubt].filter((i) => i !== index))
    : state.doubt;
  return { ...state, cube: { n: cube.n, f }, doubt };
}

export function select(state: AppState, colour: number): AppState {
  return colour >= 0 && colour < 6 ? { ...state, selected: colour } : state;
}

export function resize(state: AppState, n: number): AppState {
  return n === state.cube.n ? state : { ...state, cube: emptyCube(n), doubt: new Set() };
}

export function clearAll(state: AppState): AppState {
  return { ...state, cube: emptyCube(state.cube.n), doubt: new Set() };
}

export function solvedState(state: AppState): AppState {
  return { ...state, cube: solved(state.cube.n), doubt: new Set() };
}

/** A random scrambled cube to try the app with (not used for scrambles in the timer). */
export function exampleState(state: AppState, seed: number): AppState {
  const n = state.cube.n;
  const moves = randomMoves(n, n === 2 ? 11 : 20 + 5 * (n - 3), seededRng(seed));
  return { ...state, cube: applyAll(solved(n), moves), doubt: new Set() };
}

/** Show the result of a camera scan, outlining the stickers it was unsure about. */
export function scanned(state: AppState, cube: Cube, doubt: readonly number[]): AppState {
  if (cube.n !== state.cube.n) return state; // the size was changed while scanning
  return { ...state, cube, doubt: new Set(doubt) };
}

export function filledCount(cube: Cube): number {
  return cube.f.length - (colourCounts(cube)[6] ?? 0);
}

export type Listener = (state: AppState) => void;

export class Store {
  private current: AppState;
  private readonly listeners = new Set<Listener>();
  constructor(initial: AppState) {
    this.current = initial;
  }
  get state(): AppState {
    return this.current;
  }
  update(fn: (s: AppState) => AppState): void {
    const next = fn(this.current);
    if (next === this.current) return;
    this.current = next;
    for (const l of this.listeners) l(next);
  }
  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
