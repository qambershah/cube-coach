import { describe, expect, it } from "vitest";
import { NET_COLUMNS, NET_ROWS, netCell } from "../../src/ui/layout.js";

describe("net layout", () => {
  for (const n of [2, 3, 5, 7]) {
    it(`places every sticker of a ${String(n)}x${String(n)} on its own cell inside the net`, () => {
      const seen = new Set<string>();
      for (let face = 0; face < 6; face++)
        for (let r = 0; r < n; r++)
          for (let c = 0; c < n; c++) {
            const cell = netCell(n, face, r, c);
            expect(cell.row).toBeGreaterThanOrEqual(1);
            expect(cell.row).toBeLessThanOrEqual(NET_ROWS(n));
            expect(cell.col).toBeGreaterThanOrEqual(1);
            expect(cell.col).toBeLessThanOrEqual(NET_COLUMNS(n));
            seen.add(`${String(cell.row)},${String(cell.col)}`);
          }
      expect(seen.size).toBe(6 * n * n);
    });
  }
  it("is the usual cross: U above F, L F R B in a row, D below F", () => {
    expect(netCell(3, 0, 0, 0)).toEqual({ row: 1, col: 4 }); // U top-left
    expect(netCell(3, 2, 0, 0)).toEqual({ row: 4, col: 4 }); // F top-left
    expect(netCell(3, 4, 0, 0)).toEqual({ row: 4, col: 1 }); // L
    expect(netCell(3, 1, 0, 0)).toEqual({ row: 4, col: 7 }); // R
    expect(netCell(3, 5, 0, 0)).toEqual({ row: 4, col: 10 }); // B
    expect(netCell(3, 3, 0, 0)).toEqual({ row: 7, col: 4 }); // D
  });
});
