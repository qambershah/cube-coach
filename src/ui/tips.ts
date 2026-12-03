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
  };
}
