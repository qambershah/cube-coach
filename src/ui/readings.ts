/**
 * Short readings that live inside the app, so they work offline (they are part of the built page, which the service
 * worker keeps). Every move sequence quoted here is checked against the real cube in test/ui/readings.test.ts.
 */

export type Block =
  | { readonly p: string }
  | { readonly steps: readonly string[] }
  | { readonly alg: string; readonly note: string };

export interface Reading {
  readonly id: string;
  readonly title: string;
  readonly minutes: number;
  readonly summary: string;
  readonly blocks: readonly Block[];
}

/** The sequences quoted in the readings, by name (the tests use these same strings). */
export const ALGS = {
  cornerDrop: "R U R' U'",
  edgeRight: "U R U' R' U' F' U F",
  edgeLeft: "U' L' U L U F U' F'",
  crossLine: "F R U R' U' F'",
  crossL: "F U R U' R' F'",
  edgesSwap: "R U R' U R U2 R' U",
  cornersCycle: "U R U' L' U R' U' L",
  cornerTwist: "R' D' R D",
} as const;

export const READINGS: readonly Reading[] = [
  {
    id: "how",
    title: "How the cube works",
    minutes: 2,
    summary: "Centres, edges, corners, and what the letters mean.",
    blocks: [
      {
        p: "A 3x3 cube has 6 centres, 12 edges and 8 corners. The centres each have one colour and never move relative to each other, so they tell you which colour belongs on which face. An edge piece has two colours and a corner piece has three.",
      },
      {
        p: "A turn moves a whole layer, so you can never move one piece on its own. Every way of solving is about moving the pieces you want without spoiling the ones you have already placed.",
      },
      {
        p: "Moves are written with letters: U (up), D (down), R (right), L (left), F (front) and B (back). A letter alone is a quarter turn clockwise as you look at that face, a letter with ' is a quarter turn the other way, and a 2 is a half turn. The Letters tab lets you practise this.",
      },
    ],
  },
  {
    id: "method",
    title: "The seven steps on one page",
    minutes: 3,
    summary: "The whole method, so you can solve without the app. Same seven steps as Learn.",
    blocks: [
      {
        p: "Hold the cube with white on top for step 1. After the white cross, flip the cube over so white is on the bottom and yellow on top, and keep it that way from step 2 to the end. Learn also keeps white at the bottom from step 2, but it often works on other gaps instead of turning the whole cube, so its moves can differ from this page. Both work.",
      },
      {
        steps: [
          "White cross. Make a plus on the white face. Each edge's other colour must match the centre of the side it touches.",
          "White corners. Find a white corner in the top layer. Its gap is between the two centres that match its other two colours. Hold that gap at the bottom front-right, and turn the top layer until the corner is above it. Then repeat the moves below until it drops in. It takes one, three or five repeats, depending on which way the corner faces. No white corner left on top? Hold a wrong one (in the wrong place, or twisted) at the bottom front-right, do the moves once to bring it up to the top, then carry on.",
          "Middle layer. Look at the top layer for an edge with no yellow on it. Turn the top layer until the edge's side colour matches the centre below it, then turn the whole cube so that side faces you. If its top colour matches the right centre, use the first set of moves below; if it matches the left, use the second. No such edge on top? Hold a wrong edge of the middle layer (in the wrong place, or flipped) at the front-right, do the first set once to bring it out to the top, then carry on.",
          "Yellow cross. Look at the yellow on top: a dot, an L, or a line. For a line or an L, use the moves below. From a dot, use either set once, then look again. Repeat until you have a cross.",
          "Yellow edges. Turn the top layer until two edges match their centres. If they are neighbours, hold them at the back and right, and use the moves below. If they are opposite each other, use them once from any side and look again.",
          "Yellow corners: position. Find a corner in its right place (its three colours match the three centres around it, even if it is twisted). Hold it at the front-right of the top layer and use the moves below, and repeat until all four corners are in place. If none is right, do it once from any side and look again.",
          "Yellow corners: twist. Hold the corner to fix at the front-right of the top layer. Do the moves below, two at a time, until its yellow faces up. The lower layers look scrambled while you do this, and they come back. Turn only the top layer to bring the next corner to the front-right. When all four are yellow, turn the top layer until the sides match.",
        ],
      },
      { alg: ALGS.cornerDrop, note: "Step 2: drop a white corner into its gap." },
      { alg: ALGS.edgeRight, note: "Step 3: the edge goes to the right." },
      { alg: ALGS.edgeLeft, note: "Step 3: the edge goes to the left." },
      { alg: ALGS.crossLine, note: "Step 4: with a line across the top, left to right." },
      { alg: ALGS.crossL, note: "Step 4: with an L, held at the back and left." },
      { alg: ALGS.edgesSwap, note: "Step 5: swaps the front and left top edges." },
      {
        alg: ALGS.cornersCycle,
        note: "Step 6: moves the other three corners and keeps the one at front-right.",
      },
      {
        alg: ALGS.cornerTwist,
        note: "Step 7: repeat in pairs; three pairs in a row put everything back.",
      },
    ],
  },
  {
    id: "wrong",
    title: "When it goes wrong",
    minutes: 2,
    summary: "Lost your place, or a cube that cannot be solved.",
    blocks: [
      {
        p: "Lost your place? Enter the cube you are holding in Learn and carry on from there. You never need to start again.",
      },
      {
        p: "Some cubes cannot be solved by turning. If one corner is twisted on its own, or one edge is flipped on its own, or only two pieces have swapped places, no sequence of turns can fix it: a piece was twisted, or the cube was taken apart and put back wrongly. The app tells you when the colours you entered describe a cube like that. Check your colours first, because a mistake there is much more likely.",
      },
    ],
  },
  {
    id: "remember",
    title: "From following to remembering",
    minutes: 2,
    summary: "How to stop depending on the app.",
    blocks: [
      {
        p: "Learn the last stage first. Do the earlier stages with Learn, then finish the last one from memory. Next time, take over from the last two stages, and so on, adding one earlier stage each time.",
      },
      {
        p: "Turn on Quiz me in Learn and guess each move before it is shown. Guessing, even wrongly, helps you remember more than just watching.",
      },
    ],
  },
  {
    id: "faster",
    title: "Getting faster",
    minutes: 2,
    summary: "Where the time goes, and how to save it.",
    blocks: [
      {
        p: "Most of the time in a slow solve is spent looking, not turning. Turn slowly enough that you can look for the next piece while your hands finish the current one.",
      },
      {
        p: "Plan the first cross edges before you start turning, so the cross flows without pauses. Fewer turns usually beat faster turns.",
      },
    ],
  },
  {
    id: "after",
    title: "What comes after the beginner method",
    minutes: 2,
    summary: "The usual next methods.",
    blocks: [
      {
        p: "Many fast solvers use a method called CFOP: Cross, F2L (solve the first two layers together, as pairs of a corner and an edge), OLL (make the whole top one colour) and PLL (move the top pieces to their places). The full OLL has 57 cases and the full PLL has 21, so people learn them in smaller sets first.",
      },
      {
        p: "A good first step is F2L, because it replaces steps 2 and 3 of the beginner method and cuts the number of turns a lot.",
      },
    ],
  },
];
