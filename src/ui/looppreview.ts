import type { Cube, Move } from "../core/index.js";
import { CubeView } from "./cubeview.js";
import { el } from "./dom.js";

/** Pauses between the turn and the reset, so the "before" and "after" can be seen. */
const HOLD_BEFORE_MS = 800;
const HOLD_AFTER_MS = 1300;

/** What the loop needs from a 3D view (replaceable in tests). */
export interface LoopView {
  readonly root: HTMLElement;
  render(cube: Cube, bad: ReadonlySet<number>, focus?: ReadonlySet<number>): void;
  animate(m: Move, ms: number, next: Cube): Promise<void>;
}

/**
 * A small 3D cube that repeats one move for ever: the cube as it is, the layer turns, the result is held,
 * then it starts again. It is only a demonstration (nothing is read from it), so it has a Pause button,
 * does not start by itself when the device asks for reduced motion, and stops while it can't be seen.
 */
export class LoopPreview {
  readonly root = el("div", "loop");
  private readonly caption = el("p", "loop-caption");
  private readonly toggle = el("button", "action loop-toggle");
  private start: Cube | null = null;
  private move: Move | null = null;
  private next: Cube | null = null;
  private ms = 450;
  private playing: boolean;
  private visible = true;
  /** Bumped by every change, so an older loop notices it has been replaced and ends. */
  private gen = 0;

  constructor(private readonly view: LoopView = new CubeView()) {
    this.playing = !(
      typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    this.view.root.classList.add("small");
    this.toggle.type = "button";
    this.toggle.addEventListener("click", () => {
      this.playing = !this.playing;
      this.refresh();
    });
    const row = el("div", "loop-row");
    row.append(this.caption, this.toggle);
    this.root.append(this.view.root, row);
    if (typeof IntersectionObserver === "function") {
      new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        if (last) {
          this.visible = last.isIntersecting;
          this.refresh();
        }
      }).observe(this.root);
    }
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        this.refresh();
      });
    this.refreshButton();
  }

  /** Whether the loop is currently turning (not paused, on screen, tab in front). */
  get running(): boolean {
    return this.playing && this.visible && !(typeof document !== "undefined" && document.hidden);
  }

  /** Show this move: the cube before it, and the cube after it. `ms` is how long the turn takes. */
  show(start: Cube, move: Move, next: Cube, caption: string, ms: number): void {
    this.start = start;
    this.move = move;
    this.next = next;
    this.ms = ms;
    this.caption.textContent = caption;
    this.root.hidden = false;
    this.refresh();
  }

  /** Nothing to demonstrate (no step, or no moves left). */
  clear(): void {
    this.start = this.move = this.next = null;
    this.root.hidden = true;
    this.gen++;
  }

  private refreshButton(): void {
    this.toggle.textContent = this.playing ? "Pause preview" : "Play preview";
  }

  private refresh(): void {
    this.refreshButton();
    const gen = ++this.gen;
    const { start, move, next } = this;
    if (!start || !move || !next) return;
    this.view.render(start, new Set());
    if (this.running) void this.loop(gen, start, move, next);
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  private async loop(gen: number, start: Cube, move: Move, next: Cube): Promise<void> {
    while (gen === this.gen) {
      await this.wait(HOLD_BEFORE_MS);
      if (gen !== this.gen) return;
      await this.view.animate(move, this.ms, next);
      if (gen !== this.gen) return;
      await this.wait(HOLD_AFTER_MS);
      if (gen !== this.gen) return;
      this.view.render(start, new Set());
    }
  }
}
