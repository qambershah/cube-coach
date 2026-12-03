import { fromFacelets, type Cube } from "../../src/core/index.js";

/** Build a cube from a facelet string in URFDLB letters, e.g. golden strings from Kociemba tools. */
export function fromLetters(s: string): Cube {
  const compact = s.replace(/\s+/g, "");
  return fromFacelets(
    3,
    Array.from(compact, (ch) => "URFDLB".indexOf(ch)),
  );
}
