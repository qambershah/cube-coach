import type { Cube, Move } from "../core/index.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CELL = 8;
/** Where each face sits in the unfolded net (face order U R F D L B), as [row, column] in faces. */
const FACE_CELL: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [1, 1],
  [2, 1],
  [1, 0],
  [1, 3],
];

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** The one face a move turns (layers are numbered from 1 at the outside), or null for whole-cube turns and slices (no arrow is drawn for those). */
export function arrowFor(
  cube: Cube,
  m: Move | undefined,
): { face: number; turns: 1 | 2 | 3 } | null {
  if (!m || m.lo !== 1 || m.hi !== 1) return null;
  return cube.n >= 1 ? { face: m.face, turns: m.turns } : null;
}

/** A curved arrow around a face's centre: clockwise for a quarter turn, anticlockwise for the reverse. */
function arrowPaths(face: number, n: number, turns: 1 | 2 | 3): SVGGElement {
  const [fr, fc] = FACE_CELL[face] ?? [0, 0];
  const size = n * CELL;
  const cx = fc * size + size / 2;
  const cy = fr * size + size / 2;
  const r = size * 0.32;
  const d = turns === 3 ? -1 : 1;
  const start = (-200 * Math.PI) / 180;
  const sweep = (250 * Math.PI) / 180;
  const pt = (t: number): [number, number] => [
    cx + r * Math.cos(start + d * t),
    cy + r * Math.sin(start + d * t),
  ];
  const [x0, y0] = pt(0);
  const [x1, y1] = pt(sweep);
  const arcFlag = "1";
  const sweepFlag = d === 1 ? "1" : "0";
  const path = `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${arcFlag} ${sweepFlag} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  const theta = start + d * sweep;
  const tx = d * -Math.sin(theta);
  const ty = d * Math.cos(theta);
  const head = [
    [x1 + tx * 4.5, y1 + ty * 4.5],
    [x1 - ty * 3.2, y1 + tx * 3.2],
    [x1 + ty * 3.2, y1 - tx * 3.2],
  ]
    .map(([x, y]) => `${(x ?? 0).toFixed(2)},${(y ?? 0).toFixed(2)}`)
    .join(" ");
  const g = svg("g", { class: "arrow" });
  g.append(
    svg("path", { class: "arrow-halo", d: path }),
    svg("polygon", { class: "arrow-halo", points: head }),
    svg("path", { class: "arrow-line", d: path }),
    svg("polygon", { class: "arrow-head", points: head }),
  );
  if (turns === 2) {
    const t = svg("text", {
      class: "arrow-two",
      x: String(cx),
      y: String(cy + 2.5),
      "text-anchor": "middle",
    });
    t.textContent = "2";
    g.append(t);
  }
  return g;
}

/** A small, read-only picture of the cube's net, with an optional arrow on the face about to turn. */
export function miniNet(
  cube: Cube,
  label: string,
  arrow: { face: number; turns: 1 | 2 | 3 } | null,
): SVGSVGElement {
  const n = cube.n;
  const size = n * CELL;
  const root = svg("svg", {
    class: "mini",
    viewBox: `-1 -1 ${String(4 * size + 2)} ${String(3 * size + 2)}`,
    role: "img",
    "aria-label": label,
    focusable: "false",
  });
  for (let face = 0; face < 6; face++) {
    const [fr, fc] = FACE_CELL[face] ?? [0, 0];
    for (let row = 0; row < n; row++)
      for (let col = 0; col < n; col++) {
        const c = cube.f[face * n * n + row * n + col] ?? 255;
        root.append(
          svg("rect", {
            class: `st c${String(c)}`,
            x: String(fc * size + col * CELL),
            y: String(fr * size + row * CELL),
            width: String(CELL),
            height: String(CELL),
          }),
        );
      }
    root.append(
      svg("rect", {
        class: "face-edge",
        x: String(fc * size),
        y: String(fr * size),
        width: String(size),
        height: String(size),
      }),
    );
  }
  if (arrow) root.append(arrowPaths(arrow.face, n, arrow.turns));
  return root;
}
