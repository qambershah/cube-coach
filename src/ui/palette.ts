import { EMPTY } from "../core/index.js";

export interface Colour {
  readonly id: number;
  readonly name: string;
  /** One letter shown on stickers so the app works without telling colours apart. */
  readonly letter: string;
}

/** Standard scheme: colour id = face id (U white, R red, F green, D yellow, L orange, B blue). */
export const COLOURS: readonly Colour[] = [
  { id: 0, name: "white", letter: "W" },
  { id: 1, name: "red", letter: "R" },
  { id: 2, name: "green", letter: "G" },
  { id: 3, name: "yellow", letter: "Y" },
  { id: 4, name: "orange", letter: "O" },
  { id: 5, name: "blue", letter: "B" },
];

export const FACE_NAMES = ["top", "right", "front", "bottom", "left", "back"] as const;

export function colourName(id: number): string {
  return id === EMPTY ? "empty" : (COLOURS[id]?.name ?? "unknown");
}

export function colourLetter(id: number): string {
  return id === EMPTY ? "" : (COLOURS[id]?.letter ?? "?");
}
