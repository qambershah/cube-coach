import { colourCounts, validate3, type Cube, type Issue } from "../core/index.js";
import { COLOURS, FACE_NAMES, colourName } from "./palette.js";

export interface Status {
  readonly kind: "empty" | "incomplete" | "problem" | "ok";
  readonly text: string;
  readonly details: readonly string[];
  /** Sticker indices to outline in the net and the 3D view. */
  readonly highlights: readonly number[];
}

const faceOf = (n: number, index: number): string => FACE_NAMES[Math.floor(index / (n * n))] ?? "?";

function describeIssue(issue: Issue, cube: Cube): string {
  const n = cube.n;
  const colours = [...new Set(issue.stickers.map((s) => colourName(cube.f[s] ?? 255)))].join(", ");
  const where = [...new Set(issue.stickers.map((s) => faceOf(n, s)))].join(" / ");
  switch (issue.code) {
    case "duplicate-centre":
      return "Two centre stickers have the same colour. Each face has its own centre colour.";
    case "bad-edge":
      return `The edge showing ${colours} (${where}) can't exist on a real cube. One of its two stickers is probably wrong.`;
    case "bad-corner":
      return `The corner showing ${colours} (${where}) can't exist on a real cube. One of its three stickers is probably wrong.`;
    case "mirror-corner":
      return `The corner showing ${colours} (${where}) is a mirror image of a real one: two of its stickers are probably swapped.`;
    case "duplicate-edge":
      return `The same edge piece (${colours}) appears twice. Check these edge stickers.`;
    case "duplicate-corner":
      return `The same corner piece (${colours}) appears twice. Check these corner stickers.`;
    case "edge-flip":
      return "One edge is flipped: its two stickers are swapped somewhere. Check every edge, or whether a whole face was entered turned round.";
    case "corner-twist":
      return "One corner is twisted. Check every corner, or whether a whole face was entered turned round.";
    case "parity":
      return "Two pieces look swapped. Check the edges and corners, or whether a whole face was entered turned round.";
    default:
      return "Something about this cube doesn't look right.";
  }
}

/** Plain-English status of the cube being entered. Full validation exists for 3x3 only so far. */
export function analyse(cube: Cube): Status {
  const counts = colourCounts(cube);
  const empty = counts[6] ?? 0;
  const total = cube.f.length;
  const centres = cube.n % 2 === 1 ? 6 : 0;
  if (empty === total - centres) {
    return {
      kind: "empty",
      text: "Pick a colour, then tap the stickers to match your cube.",
      details: [],
      highlights: [],
    };
  }
  if (empty > 0) {
    return {
      kind: "incomplete",
      text: `${String(empty)} sticker${empty === 1 ? "" : "s"} still to enter.`,
      details: [],
      highlights: [],
    };
  }
  const per = cube.n * cube.n;
  const off = COLOURS.filter((c) => counts[c.id] !== per);
  const countDetails = off.map(
    (c) => `${c.name}: ${String(counts[c.id])} stickers (a cube has ${String(per)} of each colour)`,
  );
  if (cube.n === 3) {
    // Piece checks come first: they can point at the exact stickers, which a colour count can't.
    const v = validate3(cube);
    const highlights = v.ok ? [] : [...new Set(v.issues.flatMap((i) => [...i.stickers]))];
    if (v.ok)
      return {
        kind: "ok",
        text: "This cube looks valid. Ready for guidance.",
        details: [],
        highlights: [],
      };
    return {
      kind: "problem",
      text:
        highlights.length > 0
          ? "This cube can't be right yet. Highlighted stickers are the ones to check."
          : "This cube can't be right yet. Check the points below against your cube.",
      details: [...v.issues.map((i) => describeIssue(i, cube)), ...countDetails],
      highlights,
    };
  }
  if (off.length > 0) {
    return {
      kind: "problem",
      text: "Some colours don't appear the right number of times.",
      details: countDetails,
      highlights: [],
    };
  }
  return {
    kind: "ok",
    text: `All stickers entered; colour counts look right. Step-by-step help for ${String(cube.n)}x${String(cube.n)} cubes is coming later.`,
    details: [],
    highlights: [],
  };
}
