/** Face index in Kociemba order: U=0 R=1 F=2 D=3 L=4 B=5. */
export type Face = 0 | 1 | 2 | 3 | 4 | 5;
export const FACE_LETTERS = "URFDLB";
export const FACES: readonly Face[] = [0, 1, 2, 3, 4, 5];

/** Colour id meaning "not entered yet". Real colours are 0..5. */
export const EMPTY = 255;

/**
 * A cube of size n: f has 6*n*n stickers, index = face*n*n + row*n + col.
 * Reading order per face (Kociemba): U seen from above with B at the top; R, F, L with U at the
 * top; B seen from behind with U at the top (so R is on its left); D seen from below with F at the top.
 */
export interface Cube {
  readonly n: number;
  readonly f: Uint8Array;
}

/** Turn layers lo..hi (1 = outermost, counted from `face`) clockwise as seen from `face`. */
export interface Move {
  readonly face: Face;
  readonly lo: number;
  readonly hi: number;
  readonly turns: 1 | 2 | 3;
}

export interface Issue {
  readonly code: string;
  /** Sticker indices to highlight in the UI (may be empty when the problem can't be localised). */
  readonly stickers: readonly number[];
}
