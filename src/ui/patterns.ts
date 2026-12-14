import { applyAll, parse, solved, type Cube, type Move } from "../core/index.js";

/** A look you can make on a real cube by turning it, starting from solved (white on top, green in front). */
export interface Pattern {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  /** What to look for on your own cube, and why it comes out that way. The facts here were checked by hand against the real final states; the tests pin each pattern's structure. */
  readonly look: string;
  /** Moves in the usual letters, e.g. "R2 L2 U2 D2 F2 B2". */
  readonly moves: string;
}

/**
 * Classic patterns. Each one is checked against what it must look like in test/ui/patterns.test.ts, so a
 * wrong sequence can't ship; the moves themselves are the well-known community ones.
 */
export const PATTERNS: readonly Pattern[] = [
  {
    id: "checkerboard",
    name: "Checkerboard",
    look: "Only half turns are used, and a half turn never twists a piece: every sticker stays on its own axis (up/down, left/right, front/back). Each edge on a face is swapped with the one on the opposite face, so the edges show the opposite colour while the corners and centre keep the face colour.",
    blurb:
      "Every face alternates its own colour with the opposite colour. Cubers also call it Pons asinorum.",
    moves: "R2 L2 U2 D2 F2 B2",
  },
  {
    id: "six-spots",
    name: "Six spots",
    look: "Opposite faces are turned together, the same way in space: U with D' (both clockwise as seen from above), R with L', F with B'. Check each face: the centre is one colour and all eight stickers around it are one other colour, like a dot on a square.",
    blurb: "Each centre sits in a ring of one other colour, like a dot on every face.",
    moves: "U D' R L' F B' U D'",
  },
  {
    id: "cube-in-cube",
    name: "Cube in a cube",
    look: "Check each face: four stickers of the centre's colour form a 2 by 2 block with the centre, in one corner, and the other five stickers are all one colour. The six blocks together look like a small cube sitting inside a bigger one.",
    blurb: "A smaller cube seems to sit inside a shell of one colour per face.",
    moves: "F L F U' R U F2 L2 U' L' B D' B' L2 U",
  },
  {
    id: "cross",
    name: "Plus signs",
    look: "Check each face: the centre and the four edge stickers next to it are the face's own colour, which makes a plus sign. The four corner stickers are all one other colour.",
    blurb: "Every face shows a plus sign of its own colour on a background of one other colour.",
    moves: "U F B' L2 U2 L2 F' B U2 L2 U",
  },
  {
    id: "three-colour-mirror",
    name: "Three-colour mirror",
    look: "Check each face: it has three colours, and it reads the same left to right and top to bottom, so you can fold it in half either way and the colours match.",
    blurb: "Three colours on every face, mirrored left to right and top to bottom.",
    moves: "F B' R L' U D' F' B U2 D2",
  },
  {
    id: "python",
    name: "Python",
    look: "Check the top and bottom: the top shows three vertical stripes, and the bottom shows horizontal bands. Every face has exactly two colours.",
    blurb: "Two colours on every face, in stripes down the top and bottom.",
    moves: "F2 R' B' U R' L F' L F' B D' R B L2",
  },
  {
    id: "stripes",
    name: "Stripes",
    look: "Check the faces: the top and bottom are one solid colour, and each side shows three stripes of three colours, with the same three rows repeated down the face.",
    blurb: "Top and bottom stay solid; the four sides show three stripes each.",
    moves: "F U F R L2 B D' R D2 L D' B R2 L F U F",
  },
  {
    id: "superflip",
    name: "Superflip",
    look: "Every corner is solved and every edge is in its own place, but every edge is flipped, so each shows its two colours the wrong way round. It takes 20 moves (counting a half turn as one move), the most any position on a 3 by 3 ever needs.",
    blurb:
      "Every piece is in its place, but every edge is flipped. One of the hardest-to-reach looks.",
    moves: "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2",
  },
];

/** The moves of a pattern, and the cube before each one (states[i]) and at the end. */
export function playthrough(p: Pattern): { moves: Move[]; states: Cube[] } {
  const moves = parse(p.moves, 3);
  const states: Cube[] = [solved(3)];
  let cur = solved(3);
  for (const m of moves) {
    cur = applyAll(cur, [m]);
    states.push(cur);
  }
  return { moves, states };
}
