import type { Cube } from "../core/index.js";
import { el } from "./dom.js";
import { colourLetter } from "./palette.js";

const FACE_CLASS = ["U", "R", "F", "D", "L", "B"] as const;

/** A 3D cube made of CSS-transformed sticker divs. Drag to look around. */
export class CubeView {
  readonly root = el("div", "scene");
  private readonly cubeEl = el("div", "cube");
  private stickers: HTMLElement[] = [];
  private n = 0;
  private last: Uint8Array | null = null;
  private lastMarks: ReadonlySet<number> = new Set();
  private rx = -28;
  private ry = -38;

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
    this.cubeEl.replaceChildren();
    this.cubeEl.style.setProperty("--n", String(n));
    this.stickers = [];
    for (let face = 0; face < 6; face++) {
      const faceEl = el("div", `face face-${FACE_CLASS[face] ?? "U"}`);
      for (let k = 0; k < n * n; k++) {
        const s = el("div", "tile");
        this.stickers.push(s);
        faceEl.append(s);
      }
      this.cubeEl.append(faceEl);
    }
  }

  render(cube: Cube, highlights: ReadonlySet<number>): void {
    if (cube.n !== this.n) {
      this.build(cube.n);
      this.last = null;
    }
    const prev = this.last;
    this.stickers.forEach((s, i) => {
      const c = cube.f[i] ?? 255;
      const marked = highlights.has(i);
      if (prev && prev[i] === c && this.lastMarks.has(i) === marked) return;
      s.dataset["c"] = String(c);
      s.textContent = colourLetter(c);
      s.classList.toggle("bad", marked);
    });
    this.last = cube.f.slice();
    this.lastMarks = new Set(highlights);
  }
}
