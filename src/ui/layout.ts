/** Where each face sits in the unfolded net (4 columns x 3 rows of faces):  .U.. / LFRB / .D.. */
const FACE_CELL: readonly (readonly [number, number])[] = [
  [0, 1], // U
  [1, 2], // R
  [1, 1], // F
  [2, 1], // D
  [1, 0], // L
  [1, 3], // B
];

/** 1-based CSS grid row/column of a sticker in the net. */
export function netCell(
  n: number,
  face: number,
  row: number,
  col: number,
): { row: number; col: number } {
  const [fr, fc] = FACE_CELL[face] ?? [0, 0];
  return { row: fr * n + row + 1, col: fc * n + col + 1 };
}

export const NET_COLUMNS = (n: number): number => 4 * n;
export const NET_ROWS = (n: number): number => 3 * n;
