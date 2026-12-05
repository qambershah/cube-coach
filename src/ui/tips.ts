import { STEP_CASES, describeMoves, format, type Move, type Step } from "../core/index.js";

export const STAGE_TITLES = [
  "White cross",
  "White corners",
  "Middle layer",
  "Yellow cross",
  "Yellow edges",
  "Yellow corners: position",
  "Yellow corners: twist",
] as const;

const INTRO: readonly string[] = [
  "Make a plus sign on the white face. Each edge's other colour must match the centre of the side it touches.",
  "Finish the white layer by putting the white corners in their places, one at a time.",
  "Fill in the middle layer: edges that have no yellow go between the centres they match.",
  "Make a yellow cross on the yellow face (don't worry about the sides yet).",
  "Turn the top and swap edges until every yellow-cross edge matches its side centre.",
  "Move the yellow corners to the right spots (their colours can still be twisted).",
  "Twist each yellow corner in place. The lower layers will look wrong until the very last corner, so keep going.",
];

/** One-line goal per stage, for the roadmap. */
export const STAGE_GOALS: readonly string[] = [
  "Four white edges, each matching its side centre.",
  "The white layer complete.",
  "Edges with no yellow tucked into the middle layer.",
  "A yellow plus sign on top.",
  "Yellow-cross edges matching their sides.",
  "Yellow corners in the right places.",
  "Yellow corners twisted the right way.",
];

/** Plain-English reason each stage works the way it does. */
export const WHY: readonly string[] = [
  "The six centres never move relative to each other, so they are your map. Each edge has two colours, and together they tell you exactly which side it belongs on. Building the cross first fixes the frame everything else hangs off.",
  "A corner has three colours, so it has exactly one correct place. The short four-move trigger lifts a corner out and brings it back in, and repeating it cycles that corner through its possible positions and twists until it fits. Whatever you built is put back each time the trigger completes a full cycle.",
  "The edges that have no yellow belong in the middle layer. Each move sequence pops an edge up out of its slot, lines it up with a centre, and tucks it in. The first half moves it out of the way, the second half inserts it, and the white layer ends up where it started.",
  "Now the last layer. Yellow edges can only be a dot, an L, a line or a full cross, and the same short sequence takes you from each of those to the next, so you repeat it until the cross appears.",
  "With the yellow cross made, each edge also has to match its side colour. Turning the top layer shows which ones already do, and one sequence swaps the others around without disturbing the rest.",
  "Corners are placed before they are twisted: first get each one into the right spot (even if it is turned the wrong way), then fix the twist. The sequence cycles three corners and puts everything else back.",
  "Last, twist the corners in place. Each pair of moves turns one corner a third of a turn. The lower layers look scrambled in between, but they come back as the last corner is finished, so keep going and don't stop part-way.",
];

/** A little of the mathematics behind each stage (optional reading). */
export const MATHS: readonly string[] = [
  "A cube has 12 edges, and each can sit in 12 places and be flipped 2 ways. The cross fixes 4 of them in both position and flip. The whole cube has 43,252,003,274,489,856,000 reachable positions, a number that comes from counting how pieces can be arranged and then removing arrangements the moves can never reach.",
  "Moves are permutations of the stickers, and a face turn has order 4: do it four times and nothing has changed. The four-move trigger has order 6, so repeating it six times in a row returns every piece to where it started. A corner has 3 possible twists, which is why you see it need up to a few repeats.",
  "The pattern 'move out, insert, move back' is called a conjugate: X then Y then X-inverse. It has the same effect on the pieces as Y alone, but in a place where Y was not possible directly. Most of cubing is applying this trick.",
  "Edge flips always add up to an even number. That is why the last layer only ever shows 0, 2 or 4 yellow edges (dot, L or line, cross) and never exactly 1 or 3.",
  "Swapping two edges is an odd permutation and cycling three is an even one. Corner and edge permutations must have the same parity, which is why a legal cube can never have just a single edge out of place.",
  "A three-corner cycle is an even permutation, so it can always be done without disturbing the parity of the edges. The positions of the 8 corners can be arranged in 8! = 40,320 ways, but only half of the combined corner and edge arrangements are reachable, because of that parity link.",
  "Corner twists always add up to a multiple of 3. Twist three corners and the fourth is forced to untwist by itself, so after the last-but-one corner the final one is already correct. This is also why a single twisted corner on a cube means it was taken apart and rebuilt wrongly.",
];

/** One short tip for every situation the solver can report. */
export const CASE_TIPS: Record<(typeof STEP_CASES)[number], string> = {
  "edge-in-cross-layer":
    "This white edge is on the white face but in the wrong place or flipped. Move it to its own spot.",
  "edge-in-middle-layer":
    "This white edge is in the middle layer. Bring it up to the white face so its colours line up.",
  "edge-in-far-layer":
    "This white edge is on the far side. Bring it round to the white face so its colours line up.",
  "corner-in-top-layer":
    "This white corner is on the top layer. Turn the top to put it above its spot, then repeat the little move until it drops in.",
  "corner-in-wrong-slot":
    "This white corner is in the wrong spot on the bottom layer. The first part lifts it out, then it goes in the right way.",
  "corner-twisted-in-slot":
    "This white corner is in the right spot but twisted. The first part lifts it out, then it goes back in correctly.",
  "edge-in-top-layer":
    "This middle-layer edge is on the top layer. Turn the top until its front colour matches a centre, then tuck it left or right into its place.",
  "edge-in-wrong-slot":
    "This edge is stuck in the wrong middle slot. The first part pops it out, then it goes in the right place.",
  "edge-flipped-in-slot":
    "This edge is in the right place but flipped. The first part pops it out, then it goes in the right way.",
  dot: "Only the yellow centre shows on top (a dot). This takes more than one go; the moves below include all of them.",
  "l-shape":
    "Two yellow edges form an L. The moves below already include the turn that lines it up, so keep holding the cube as it is: white at the bottom, green facing you.",
  line: "Two yellow edges form a line. The moves below already include any turn needed, so keep holding the cube as it is: white at the bottom, green facing you.",
  "two-edges-adjacent":
    "Two neighbouring edges already match their centres. The moves below include the turns that line things up, so keep your grip and just follow them.",
  "two-edges-opposite":
    "Two opposite edges already match their centres. The moves below include every turn needed, so keep your grip and follow them.",
  "one-corner-correct":
    "One yellow corner is already in its place. The moves below cycle the other three; keep holding the cube as it is and follow them.",
  "no-corner-correct":
    "No yellow corner is in its place. The moves below cycle corners until they fit; keep holding the cube as it is and follow them.",
  "corner-twist":
    "Do this block without stopping. It twists each yellow corner in turn, so the lower layers will look wrong until the end.",
  "final-auf": "Almost there: just turn the top layer until everything lines up.",
};

export interface StepView {
  readonly kind: "solved" | "turn" | "solve" | "none";
  readonly stage: number;
  readonly title: string;
  readonly intro: string;
  readonly tip: string;
  readonly notation: string;
  readonly lines: readonly string[];
  readonly atomic: boolean;
  readonly moves: readonly Move[];
  readonly highlights: readonly number[];
  readonly why: string;
  readonly maths: string;
}

const NONE: StepView = {
  kind: "none",
  stage: 0,
  title: "",
  intro: "",
  tip: "",
  notation: "",
  lines: [],
  atomic: false,
  moves: [],
  highlights: [],
  why: "",
  maths: "",
};

/** Everything the panel needs to show a step, generated from the core's Step. */
export function viewOf(step: Step | null): StepView {
  if (!step || step.kind === "invalid") return NONE;
  if (step.kind === "solved") {
    return {
      ...NONE,
      kind: "solved",
      title: "Solved!",
      tip: "Every face is one colour. Nice work.",
    };
  }
  const stage = step.stage;
  const title = `Step ${String(stage)} of 7: ${STAGE_TITLES[stage - 1] ?? ""}`;
  const intro = INTRO[stage - 1] ?? "";
  if (step.kind === "turn") {
    return {
      kind: "turn",
      stage,
      title,
      intro,
      tip:
        stage === 1
          ? "First, hold the cube with the white centre on top and green facing you."
          : "Roll the cube sideways twice (as the 3D view shows) so the white centre ends at the bottom, and keep green facing you. After this, the diagram shows your cube as you now hold it.",
      notation: format(step.moves, 3),
      lines: describeMoves(step.moves),
      atomic: false,
      moves: step.moves,
      highlights: [],
      why: WHY[stage - 1] ?? "",
      maths: MATHS[stage - 1] ?? "",
    };
  }
  return {
    kind: "solve",
    stage,
    title,
    intro,
    tip: CASE_TIPS[step.case as (typeof STEP_CASES)[number]],
    notation: format(step.moves, 3),
    lines: describeMoves(step.moves),
    atomic: step.atomic,
    moves: step.moves,
    highlights: step.highlights,
    why: WHY[stage - 1] ?? "",
    maths: MATHS[stage - 1] ?? "",
  };
}
