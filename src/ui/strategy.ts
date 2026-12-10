import { applyAll, type Cube, type Face, type Step } from "../core/index.js";
import { CORNER_STICKERS, EDGE_STICKERS } from "../core/cubie3.js";
import { colourName } from "./palette.js";

/** The reasoning behind one step, worked out from the cube itself (no AI, no stored scripts per cube). */
export interface Strategy {
  /** A question to think about before pressing anything. */
  readonly question: string;
  /** What the cube looks like right now (where the pieces are). */
  readonly situation: readonly string[];
  /** Why these moves, in plain words. */
  readonly plan: readonly string[];
  /** What the moves temporarily disturb, and what they fix. */
  readonly cost: readonly string[];
  /** What you will have afterwards, counted from the real result. */
  readonly result: readonly string[];
}

const W = 0;
const R = 1;
const G = 2;
const Y = 3;
const O = 4;
const B = 5;
/** Side colours in order around the cube: neighbours are the pairs that share an edge. */
const SIDE_PAIRS: readonly (readonly [number, number])[] = [
  [R, G],
  [G, O],
  [O, B],
  [B, R],
];
const OPPOSITE = [3, 4, 5, 0, 1, 2] as const;

/** Order used when listing centres: white, yellow, red, green, orange, blue. */
const ORDER = [0, 3, 1, 2, 4, 5];
const byOrder = (a: number, b: number): number => ORDER.indexOf(a) - ORDER.indexOf(b);
const faceOf = (i: number): number => Math.floor(i / 9);
const centre = (c: Cube, face: number): number => c.f[face * 9 + 4] ?? 255;
const same = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** A cubie slot holding exactly these colours, as the sticker indices of that slot. */
function find(
  c: Cube,
  kind: "edge" | "corner",
  colours: readonly number[],
): readonly number[] | null {
  for (const st of kind === "edge" ? EDGE_STICKERS : CORNER_STICKERS)
    if (
      same(
        st.map((i) => c.f[i] ?? 255),
        colours,
      )
    )
      return st;
  return null;
}

/** Every sticker sits on the face whose centre has its colour. */
function home(c: Cube, st: readonly number[] | null): boolean {
  return !!st && st.every((i) => c.f[i] === centre(c, faceOf(i)));
}

/** Right place, any twist: the slot's face centres are exactly the piece's colours. */
function inPlace(c: Cube, st: readonly number[] | null): boolean {
  return (
    !!st &&
    same(
      st.map((i) => centre(c, faceOf(i))),
      st.map((i) => c.f[i] ?? 255),
    )
  );
}

interface Item {
  readonly name: string;
  readonly ok: (c: Cube) => boolean;
  readonly cols: readonly number[];
  readonly kind: "edge" | "corner";
}

const nm = (cols: readonly number[]): string => cols.map(colourName).join("–");

function items(stage: number): Item[] {
  const edge = (cols: number[], ok: (c: Cube, st: readonly number[] | null) => boolean): Item => ({
    name: `${nm(cols)} edge`,
    cols,
    kind: "edge",
    ok: (c) => ok(c, find(c, "edge", cols)),
  });
  const corner = (
    cols: number[],
    ok: (c: Cube, st: readonly number[] | null) => boolean,
  ): Item => ({
    name: `${nm(cols)} corner`,
    cols,
    kind: "corner",
    ok: (c) => ok(c, find(c, "corner", cols)),
  });
  switch (stage) {
    case 1:
      return [R, G, O, B].map((s) => edge([W, s], home));
    case 2:
      return SIDE_PAIRS.map(([a, b]) => corner([W, a, b], home));
    case 3:
      return SIDE_PAIRS.map(([a, b]) => edge([a, b], home));
    case 4:
      return [R, G, O, B].map((s) =>
        edge([Y, s], (c, st) => !!st && st.some((i) => c.f[i] === Y && centre(c, faceOf(i)) === Y)),
      );
    case 5:
      return [R, G, O, B].map((s) => edge([Y, s], home));
    case 6:
      return SIDE_PAIRS.map(([a, b]) => corner([Y, a, b], inPlace));
    default:
      return SIDE_PAIRS.map(([a, b]) => corner([Y, a, b], home));
  }
}

function layerWord(c: Cube, st: readonly number[]): string {
  const faces = st.map(faceOf);
  const white = [0, 1, 2, 3, 4, 5].find((f) => centre(c, f) === W) ?? 0;
  const yellow = OPPOSITE[white] ?? 3;
  if (faces.includes(white)) return "white layer";
  if (faces.includes(yellow)) return "yellow layer";
  return "middle layer";
}

function slotWords(c: Cube, st: readonly number[]): string {
  const names = st
    .map((i) => centre(c, faceOf(i)))
    .sort(byOrder)
    .map(colourName);
  return st.length === 2
    ? `between the ${names.join(" and ")} centres`
    : `at the corner where the ${join(names)} centres meet`;
}

const join = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1] ?? ""}`;

const PLANS: Record<string, readonly string[]> = {
  "edge-in-cross-layer": [
    "This edge is already on the white face but in the wrong spot, or flipped over. The moves bring it round to its own spot between the two matching centres.",
  ],
  "edge-in-middle-layer": [
    "This edge is in the middle layer, between two side centres. The moves bring it up to the white face and into its own spot, where its two colours line up with the two centres.",
  ],
  "edge-in-far-layer": [
    "This edge is on the yellow face, the far side from the white face. The moves bring it round to the side where it belongs and up onto the white face into its own spot.",
  ],
  "corner-in-top-layer": [
    "The corner is in the yellow layer. First turn the yellow layer to bring it right above its home, then repeat the short four-move trigger. Each trigger lifts the corner and brings it back, and repeating it turns the corner through its possible positions until all three colours match.",
  ],
  "corner-in-wrong-slot": [
    "The corner is in the white layer but in the wrong place. One trigger pops it up into the yellow layer without losing the other white pieces; after that it is the easy case above.",
  ],
  "corner-twisted-in-slot": [
    "The corner is in the right place but twisted the wrong way. Repeating the four-move trigger turns it on the spot, one third of a turn at a time, until the white sticker faces the white centre.",
  ],
  "edge-in-top-layer": [
    "This edge has no yellow, so it belongs in the middle layer. Turn the yellow layer until its front colour matches a centre, then use the two-part sequence: the first half makes room in the middle layer, the second half slides the edge in.",
  ],
  "edge-in-wrong-slot": [
    "This edge is in the middle layer but in the wrong slot. We run the sequence once to pop it out into the yellow layer, and then it is the same as the case above.",
  ],
  "edge-flipped-in-slot": [
    "This edge is in the right slot but flipped. We pop it out and put it back the other way round.",
  ],
  dot: [
    "Only the yellow centre is showing, which is the hardest shape. Running the sequence once turns the dot into an L; running it again turns the L into the full cross.",
  ],
  "l-shape": [
    "Two yellow edges form an L. The sequence flips the other edges up, giving a line or the full cross. (The moves shown already take account of how your cube is held.)",
  ],
  line: [
    "Two yellow edges form a line. The sequence flips the other two edges up to finish the cross.",
  ],
  "two-edges-adjacent": [
    "Two of the yellow edges already match their sides and they are next to each other. We swap the other two with a sequence. The lower layers are knocked about while it runs, and are back as they were when it ends.",
  ],
  "two-edges-opposite": [
    "Two yellow edges match but they sit opposite each other, so one run of the sequence turns this into the adjacent case and a second run finishes it.",
  ],
  "one-corner-correct": [
    "With the yellow edges lined up with their sides, one yellow corner is in the right place. The sequence cycles the other three corners round it. That corner is moved out part-way and comes back to the same place, and this can take the sequence once or twice.",
  ],
  "no-corner-correct": [
    "With the yellow edges lined up with their sides, no yellow corner is in the right place. One cycle first puts exactly one corner right; the next cycle then leaves that corner in the same place and moves the other three.",
  ],
  "corner-twist": [
    "A yellow corner needs twisting in place. The double trigger turns one corner a third of a turn. The lower layers look scrambled in between, and they come back when the last corner is done.",
  ],
  "final-auf": [
    "Everything is in place; only the top layer needs a last turn to line up with the sides.",
  ],
};

/** The rule-of-thumb the stage is built on. */
function question(stage: number, first: Item | undefined): string {
  const f = first;
  if (f && stage <= 3)
    return `Look for the ${f.name} (${join(f.cols.map(colourName))} stickers). Where do you think it belongs, and which move would get it closer?`;
  if (stage === 4)
    return "Count the yellow stickers on the top face. What shape do they make: a dot, an L, a line or a cross?";
  if (stage === 5)
    return "Turn the top layer in your mind: which yellow edges would match their side centres, and which would not?";
  if (stage === 6)
    return "Which yellow corners are already between the right three centres, even if they are twisted?";
  return "How many yellow corners are twisted the wrong way, and which way do they need to turn?";
}

/** Work out what the step is for, from the cube and the step itself. */
export function strategyFor(cube: Cube, step: Step | null): Strategy | null {
  if (!step || step.kind === "invalid" || step.kind === "solved") return null;
  if (cube.n !== 3) return null;
  if (step.kind === "turn") {
    return {
      question: "Which centre do you want facing up, and which facing you?",
      situation: ["The cube is not held the way the next steps assume."],
      plan: [
        "A whole-cube turn changes how you hold the cube, not the cube itself: nothing gets scrambled or fixed. We do this so every later step reads the same way on screen as in your hands.",
      ],
      cost: ["Nothing moves relative to anything else."],
      result: ["Same cube, held a different way."],
    };
  }
  const list = items(step.stage);
  const before = list.filter((it) => it.ok(cube));
  const end = applyAll(cube, step.moves);
  const after = list.filter((it) => it.ok(end));
  const total = list.length;
  const names = (xs: readonly Item[]): string[] => xs.map((x) => x.name);

  // The piece the step is about: the one the solver itself is working on (its highlighted stickers).
  const hl = step.highlights.map((i) => cube.f[i] ?? 255);
  const target =
    list.find((it) => hl.length > 0 && same(it.cols, hl)) ??
    list.find((it) => !it.ok(cube) && it.ok(end)) ??
    list.find((it) => !it.ok(cube));
  const situation: string[] = [];
  if (step.stage === 4) {
    const up = before.length;
    situation.push(
      `${String(up)} of the 4 yellow edges show yellow on the yellow face (${up === 0 ? "a dot" : up === 2 ? "an L or a line" : "a cross"}).`,
    );
  } else if (step.stage === 5) {
    // the yellow layer can be turned freely, so say how many would match at its best position
    const best = bestTurned(cube, list, list);
    situation.push(
      `Right now ${String(before.length)} of ${String(total)} ${stageNoun(step.stage)}. Turning the yellow layer to its best position gives ${String(best.length)}${best.length ? ` (${join(names(best))})` : ""}.`,
    );
  } else if (step.stage === 6) {
    // the solver lines the yellow edges up with their sides first, then looks at the corners
    const aligned = alignedByEdges(cube);
    const there = list.filter((it) => it.ok(aligned));
    situation.push(
      `Right now ${String(before.length)} of ${String(total)} ${stageNoun(step.stage)}. With the yellow layer turned so the yellow edges line up with their sides, ${String(there.length)} ${there.length === 1 ? "is" : "are"} in the right place${there.length ? ` (${join(names(there))})` : ""}.`,
    );
  } else {
    situation.push(
      `At the start of this step: ${String(before.length)} of ${String(total)} ${stageNoun(step.stage)}${before.length ? ` (${join(names(before))})` : ""}.`,
    );
  }
  if (target) {
    const st = find(cube, target.kind, target.cols);
    if (st)
      situation.push(
        `The ${target.name} is in the ${layerWord(cube, st)}, ${slotWords(cube, st)}.${
          step.stage <= 3 || step.stage === 5 || step.stage === 7
            ? ` It belongs ${homeWords(cube, target)}.`
            : ""
        }`,
      );
  }

  const plan = [
    ...(PLANS[step.case] ?? [
      "Follow the moves shown; they are the shortest way to the next goal.",
    ]),
  ];
  plan.push(`This takes ${String(step.moves.length)} move${step.moves.length === 1 ? "" : "s"}.`);

  // What steps out of the way and comes back, counting every piece placed in earlier stages as well.
  const cost: string[] = [];
  const midStates: Cube[] = [];
  {
    let c = cube;
    for (const m of step.moves) {
      c = applyAll(c, [m]);
      midStates.push(c);
    }
  }
  // Each physical piece once: stages 4 and 5 are the same yellow edges, 6 and 7 the same corners.
  const family = [1, 2, 3, 4, 4, 5, 5];
  const wobbly = new Map<number, Map<string, Item>>();
  let keptCount = 0;
  const lostNow: Item[] = [];
  for (let sg = 1; sg <= step.stage; sg++) {
    const its = items(sg).filter((it) => it.ok(cube));
    const stays = its.filter((it) => it.ok(end));
    keptCount += stays.length;
    for (const it of stays.filter((x) => midStates.some((c) => !x.ok(c)))) {
      const fam = family[sg - 1] ?? sg;
      const group = wobbly.get(fam) ?? new Map<string, Item>();
      group.set(it.name, it);
      wobbly.set(fam, group);
    }
    if (sg === step.stage) lostNow.push(...its.filter((it) => !it.ok(end)));
  }
  if (wobbly.size > 0) {
    const count = [...wobbly.values()].reduce((n, g) => n + g.size, 0);
    const famNoun = [
      "",
      "white cross edges",
      "white corners",
      "middle-layer edges",
      "yellow edges",
      "yellow corners",
    ];
    const parts = [...wobbly.entries()].map(([fam, g]) =>
      g.size <= 2
        ? `the ${join([...g.keys()])}`
        : g.size === 4
          ? `all 4 ${famNoun[fam] ?? "pieces"}`
          : `${String(g.size)} of the ${famNoun[fam] ?? "pieces"}`,
    );
    cost.push(
      count === 1
        ? `Part-way through this step ${parts.join("")} leaves its place, which can look like undoing your work. It comes back by the end of the step, so do not stop in the middle.`
        : `Part-way through this step some of your pieces leave their places (${parts.join("; ")}), which can look like undoing your work. They come back by the end of the step, so do not stop in the middle.`,
    );
  } else if (keptCount > 0) {
    cost.push("Everything you have already placed stays in place the whole time.");
  }
  if (lostNow.length > 0)
    cost.push(
      `The ${join(names(lostNow))} will be out of place afterwards. That is expected in this step.`,
    );
  if (cost.length === 0) cost.push("Nothing is in place yet, so there is nothing to disturb.");

  const gained = after.filter((it) => !before.includes(it));
  const result: string[] = [
    `Afterwards: ${String(after.length)} of ${String(total)} ${stageNoun(step.stage)} (before: ${String(before.length)}).`,
  ];
  if (gained.length > 0) result.push(`Newly in place: ${join(names(gained))}.`);
  if (after.length === total && total > 0) result.push("That completes this stage.");

  return { question: question(step.stage, target), situation, plan, cost, result };
}

/** How many of the stage's pieces are right once the yellow layer is turned to the best position. */
function bestTurned(cube: Cube, score: readonly Item[], list: readonly Item[]): Item[] {
  const yellow = [0, 1, 2, 3, 4, 5].find((f) => centre(cube, f) === Y) ?? 3;
  let best: Item[] = [];
  let bestScore = -1;
  let c = cube;
  for (let t = 0; t < 4; t++) {
    const now = list.filter((it) => it.ok(c));
    if (score.filter((it) => it.ok(c)).length > bestScore) {
      bestScore = score.filter((it) => it.ok(c)).length;
      best = now;
    }
    c = applyAll(c, [{ face: yellow as Face, lo: 1, hi: 1, turns: 1 }]);
  }
  return best;
}

/** The cube with the yellow layer turned so the most yellow edges match their sides (what the solver does before it looks at corners). */
function alignedByEdges(cube: Cube): Cube {
  const yellow = [0, 1, 2, 3, 4, 5].find((f) => centre(cube, f) === Y) ?? 3;
  const edges = items(5);
  let bestCube = cube;
  let bestN = -1;
  let c = cube;
  for (let t = 0; t < 4; t++) {
    const n = edges.filter((it) => it.ok(c)).length;
    if (n > bestN) {
      bestN = n;
      bestCube = c;
    }
    c = applyAll(c, [{ face: yellow as Face, lo: 1, hi: 1, turns: 1 }]);
  }
  return bestCube;
}

function stageNoun(stage: number): string {
  return (
    [
      "white cross edges",
      "white corners",
      "middle-layer edges",
      "yellow edges showing yellow on top",
      "yellow edges matching their sides",
      "yellow corners in the right place",
      "yellow corners fully correct",
    ][stage - 1] ?? "pieces"
  );
}

function homeWords(c: Cube, it: Item): string {
  const faces = [...it.cols]
    .sort(byOrder)
    .map((col) => [0, 1, 2, 3, 4, 5].find((f) => centre(c, f) === col))
    .filter((f): f is number => f !== undefined);
  const names = faces.map((f) => colourName(centre(c, f)));
  return it.kind === "edge"
    ? `between the ${names.join(" and ")} centres`
    : `at the corner where the ${join(names)} centres meet`;
}

/** How much of a stage's job is done on this cube, e.g. 3 of 4 "white edges in place". */
export function stageProgress(
  cube: Cube,
  stage: number,
): { done: number; total: number; noun: string } {
  // The solver turns the yellow layer to its best position before it works on stages 5 and 6, so those are
  // judged the same way (the turn itself is the first move of the next step, not a stage of its own).
  const c = stage === 5 || stage === 6 ? alignedByEdges(cube) : cube;
  const list = items(stage);
  return { done: list.filter((it) => it.ok(c)).length, total: list.length, noun: stageNoun(stage) };
}
