import type { Cube, Move } from "../core/index.js";
import { movePerm, normalOf, stickerPos } from "../core/geometry.js";
import { el } from "./dom.js";
import { colourLetter } from "./palette.js";
import type { Face } from "../core/index.js";

/** How each face's tiles are turned to face outwards (faces in core order U R F D L B). */
const FACE_ROT = [
  "rotateX(90deg)",
  "rotateY(90deg)",
  "",
  "rotateX(-90deg)",
  "rotateY(-90deg)",
  "rotateY(180deg)",
] as const;

/**
 * A 3D cube made of CSS-transformed sticker tiles, each placed from the core's own sticker
 * coordinates. Drag to look around; `animate` turns a layer smoothly.
 */
export class CubeView {
  readonly root = el("div", "scene");
  private readonly cubeEl = el("div", "cube");
  private tiles: HTMLElement[] = [];
  private n = 0;
  private rx = -28;
  private ry = -38;
  private last: Uint8Array | null = null;
  private lastBad: ReadonlySet<number> = new Set();
  private lastFocus: ReadonlySet<number> = new Set();
  /** The turn in progress, if any, so it can be cleaned up whatever happens (edit, resize, next turn). */
  private cur: { anim: Animation; layer: HTMLElement; moving: HTMLElement[] } | null = null;

  constructor() {
    this.root.append(this.cubeEl);
    this.applyRotation();
    this.root.setAttribute("aria-hidden", "true"); // the net describes every sticker for screen readers
    let last: { x: number; y: number } | null = null;
    let pointer = -1;
    this.root.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      pointer = e.pointerId;
      last = { x: e.clientX, y: e.clientY };
      this.root.setPointerCapture(e.pointerId);
    });
    this.root.addEventListener("pointermove", (e) => {
      if (!last || e.pointerId !== pointer) return;
      this.ry += (e.clientX - last.x) * 0.6;
      this.rx = Math.max(-90, Math.min(90, this.rx - (e.clientY - last.y) * 0.6));
      last = { x: e.clientX, y: e.clientY };
      this.applyRotation();
    });
    const end = (e: PointerEvent): void => {
      if (e.pointerId === pointer) last = null;
    };
    this.root.addEventListener("pointerup", end);
    this.root.addEventListener("pointercancel", end);
  }

  private applyRotation(): void {
    this.cubeEl.style.transform = `rotateX(${String(this.rx)}deg) rotateY(${String(this.ry)}deg)`;
  }

  private build(n: number): void {
    this.n = n;
    this.last = null;
    this.cubeEl.replaceChildren();
    this.cubeEl.style.setProperty("--n", String(n));
    // Dark backing so the gaps between tiles look like the cube's plastic.
    for (let f = 0; f < 6; f++) {
      const back = el("div", "backing");
      back.style.transform = `${FACE_ROT[f] ?? ""} translateZ(calc(var(--size) / 2 - 2px))`;
      this.cubeEl.append(back);
    }
    this.tiles = [];
    for (let face = 0; face < 6; face++)
      for (let row = 0; row < n; row++)
        for (let col = 0; col < n; col++) {
          const t = el("div", "tile");
          t.dataset["i"] = String(face * n * n + row * n + col);
          const p = stickerPos(n, face as Face, row, col);
          // Core y points up, CSS y points down. Positions are in half-pitch units.
          t.style.transform = `translate3d(calc(var(--s) * ${String(p[0] / 2)}), calc(var(--s) * ${String(-p[1] / 2)}), calc(var(--s) * ${String(p[2] / 2)})) ${FACE_ROT[face] ?? ""}`;
          this.tiles.push(t);
          this.cubeEl.append(t);
        }
  }

  private isCurrent(anim: Animation): boolean {
    return this.cur !== null && this.cur.anim === anim;
  }

  /** Cancel a turn in progress and put its tiles back where they belong. */
  private stop(): void {
    const c = this.cur;
    if (!c) return;
    this.cur = null;
    c.anim.cancel();
    this.cubeEl.append(...c.moving);
    c.layer.remove();
  }

  render(cube: Cube, bad: ReadonlySet<number>, focus: ReadonlySet<number> = new Set()): void {
    this.stop();
    this.paint(cube, bad, focus);
  }

  private paint(cube: Cube, bad: ReadonlySet<number>, focus: ReadonlySet<number>): void {
    if (cube.n !== this.n) this.build(cube.n);
    const prev = this.last;
    this.tiles.forEach((t, i) => {
      const c = cube.f[i] ?? 255;
      const b = bad.has(i);
      const f = focus.has(i);
      if (prev && prev[i] === c && this.lastBad.has(i) === b && this.lastFocus.has(i) === f) return;
      t.dataset["c"] = String(c);
      t.textContent = colourLetter(c);
      t.classList.toggle("bad", b);
      t.classList.toggle("focus", f);
    });
    this.last = cube.f.slice();
    this.lastBad = new Set(bad);
    this.lastFocus = new Set(focus);
  }

  /**
   * Turn the layers of `m` on screen, then show `next` (the cube after the move). Resolves when done.
   * The tiles of the turning layers ride inside a group that is rotated about the cube's centre.
   */
  async animate(m: Move, ms: number, next: Cube): Promise<void> {
    this.stop();
    if (next.n !== this.n || typeof this.cubeEl.animate !== "function" || ms <= 0) {
      this.paint(next, this.lastBad, this.lastFocus);
      return;
    }
    const perm = movePerm(this.n, m.face, m.lo, m.hi, 1);
    // Centre stickers of the turning face stay put (perm[i] === i), which looks right.
    const whole = m.lo === 1 && m.hi === this.n;
    const moving = this.tiles.filter((_, i) => whole || perm[i] !== i);
    const layer = el("div", "layer");
    this.cubeEl.append(layer);
    layer.append(...moving);
    const nv = normalOf(m.face);
    const axis = `${String(nv[0])}, ${String(-nv[1])}, ${String(nv[2])}`;
    const deg = m.turns === 3 ? -90 : m.turns * 90;
    const anim = layer.animate(
      [
        { transform: `rotate3d(${axis}, 0deg)` },
        { transform: `rotate3d(${axis}, ${String(deg)}deg)` },
      ],
      { duration: ms * (m.turns === 2 ? 1.6 : 1), easing: "ease-in-out", fill: "forwards" },
    );
    this.cur = { anim, layer, moving };
    try {
      await anim.finished;
    } catch {
      /* cancelled by stop(): someone else already cleaned up */
    }
    if (!this.isCurrent(anim)) return; // cancelled or replaced: the newer render/animation owns the view
    this.cur = null;
    this.cubeEl.append(...moving);
    layer.remove();
    this.paint(next, this.lastBad, this.lastFocus);
  }
}
