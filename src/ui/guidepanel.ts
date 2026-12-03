import { apply, applyAll, nextStep, type Cube, type Move, type Step } from "../core/index.js";
import { el } from "./dom.js";
import type { Store } from "./store.js";
import { STAGE_TITLES, viewOf, type StepView } from "./tips.js";

/** What the panel needs from the 3D view. */
export interface Player {
  animate(m: Move, ms: number, next: Cube): Promise<void>;
  render(cube: Cube, bad: ReadonlySet<number>, focus?: ReadonlySet<number>): void;
}

const SPEEDS = [
  { label: "Slow", ms: 900 },
  { label: "Normal", ms: 450 },
  { label: "Fast", ms: 150 },
] as const;

/** Colour of the first layer the guidance builds (white in the standard scheme our entry screen uses). */
const FIRST_COLOUR = 0;

/** Step-by-step guidance for a valid 3x3: shows the next step, plays its moves on the 3D cube. */
export class GuidePanel {
  readonly root = el("section", "guide");
  private cube: Cube | null = null;
  private step: Step | null = null;
  private view: StepView = viewOf(null);
  private display: Cube | null = null;
  private idx = 0;
  private busy = false;
  private token = 0;
  private speed = 1;
  private playing = false;

  constructor(
    private readonly store: Store,
    private readonly player: Player,
    private readonly onVisual: () => void,
  ) {
    this.root.setAttribute("aria-label", "Step-by-step guidance");
    this.root.hidden = true;
  }

  /** Re-apply visibility after the page switched modes (hidden only when there is nothing to show). */
  refreshVisibility(): void {
    this.root.hidden = this.view.kind === "none";
  }

  /** The cube the 3D view should show (the demonstration), or null to show the entered cube. */
  get shown(): Cube | null {
    return this.display;
  }

  /** Stickers to outline for the piece the step is about, until the first move is played. */
  get focus(): ReadonlySet<number> {
    return this.idx === 0 && this.view.kind === "solve" ? new Set(this.view.highlights) : new Set();
  }

  /** Call whenever the entered cube may have changed. `usable` = a complete, valid 3x3. */
  sync(cube: Cube, usable: boolean): void {
    if (cube === this.cube) return;
    this.cube = cube;
    this.token++; // stop any playback that belonged to the previous cube
    this.busy = false;
    this.playing = false;
    this.idx = 0;
    if (!usable) {
      this.step = null;
      this.display = null;
    } else {
      this.step = nextStep(cube, FIRST_COLOUR);
      this.display = cube;
    }
    this.view = viewOf(this.step);
    this.build();
  }

  private ms(): number {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
      return 0;
    return SPEEDS[this.speed]?.ms ?? 450;
  }

  private async forward(): Promise<boolean> {
    const { cube, display } = this;
    if (this.busy || !cube || !display || this.idx >= this.view.moves.length) return false;
    const m = this.view.moves[this.idx];
    if (!m) return false;
    const my = this.token;
    this.busy = true;
    this.refreshButtons();
    const next = apply(display, m);
    try {
      await this.player.animate(m, this.ms(), next);
    } catch {
      /* the view couldn't animate; the state below still advances */
    }
    if (my !== this.token) return false;
    this.display = next;
    this.idx++;
    this.busy = false;
    const hadFocus = this.buttons["next"] === document.activeElement;
    this.refresh();
    this.onVisual();
    const total = this.view.moves.length;
    const last = this.view.notation.split(" ")[this.idx - 1] ?? "";
    this.announce(
      `Move ${String(this.idx)} of ${String(total)} done: ${last}.${this.idx >= total ? " All moves done. Press the next step button when your cube matches." : ""}`,
    );
    if (hadFocus && this.idx >= total) this.buttons["done"]?.focus();
    return true;
  }

  private async back(): Promise<void> {
    const { display } = this;
    if (this.busy || !display || this.idx === 0) return;
    const m = this.view.moves[this.idx - 1];
    if (!m) return;
    const my = this.token;
    const undo: Move = { ...m, turns: (4 - m.turns) as 1 | 2 | 3 };
    this.busy = true;
    this.refreshButtons();
    const prev = apply(display, undo);
    try {
      await this.player.animate(undo, this.ms(), prev);
    } catch {
      /* see forward() */
    }
    if (my !== this.token) return;
    this.display = prev;
    this.idx--;
    this.busy = false;
    this.refresh();
    this.onVisual();
  }

  /** Read through a method: Pause changes the flag while forward() is awaited. */
  private isPlaying(): boolean {
    return this.playing;
  }

  private async playAll(): Promise<void> {
    if (this.playing) {
      this.playing = false; // Pause: let the current move finish, then stop
      this.refreshButtons();
      return;
    }
    const my = this.token;
    this.playing = true;
    this.refreshButtons();
    while (my === this.token && this.isPlaying() && this.idx < this.view.moves.length) {
      if (!(await this.forward())) break;
    }
    if (my === this.token) {
      this.playing = false;
      this.refreshButtons();
    }
  }

  private restart(): void {
    if (this.busy || !this.cube) return;
    this.display = this.cube;
    this.idx = 0;
    this.player.render(this.cube, new Set(), this.focus);
    this.refresh();
    this.onVisual();
  }

  private done(): void {
    const { cube } = this;
    if (!cube || this.busy || this.view.moves.length === 0) return;
    this.store.update((s) => ({ ...s, cube: applyAll(cube, this.view.moves) }));
  }

  // ---- DOM ----

  private buttons: Record<string, HTMLButtonElement> = {};
  private movesEl = el("p", "guide-moves");

  private live = el("p", "sr-only");

  private announce(text: string): void {
    this.live.textContent = text;
  }

  private build(): void {
    const v = this.view;
    const hadFocus = this.root.contains(document.activeElement);
    this.root.hidden = v.kind === "none";
    this.root.replaceChildren();
    this.buttons = {};
    if (v.kind === "none") return;

    this.live = el("p", "sr-only");
    this.live.setAttribute("role", "status");
    const heading = el("h2", "guide-title", v.title);
    heading.tabIndex = -1; // so focus can land here after the panel is rebuilt for a new step
    this.root.append(heading, this.live);
    if (hadFocus) heading.focus();
    if (v.kind !== "solved") {
      const bar = el("div", "guide-progress");
      bar.setAttribute("aria-hidden", "true");
      STAGE_TITLES.forEach((_, i) => {
        const seg = el("span", "seg");
        seg.dataset["state"] = i + 1 < v.stage ? "done" : i + 1 === v.stage ? "now" : "todo";
        bar.append(seg);
      });
      this.root.append(bar, el("p", "guide-intro", v.intro));
    }
    this.root.append(el("p", "guide-tip", v.tip));
    if (v.kind === "solved") return;

    if (v.atomic)
      this.root.append(
        el(
          "p",
          "guide-warning",
          "Do all of these moves in one go. Don't re-check the cube partway.",
        ),
      );
    this.movesEl = el("p", "guide-moves");
    this.root.append(this.movesEl);

    const details = el("details", "guide-details");
    details.append(el("summary", undefined, "Words instead of letters"));
    const list = el("ol");
    for (const line of v.lines) list.append(el("li", undefined, line));
    details.append(list);
    this.root.append(details);

    const row = el("div", "guide-controls");
    const mk = (key: string, label: string, onClick: () => void): HTMLButtonElement => {
      const b = el("button", "action", label);
      b.type = "button";
      b.addEventListener("click", onClick);
      this.buttons[key] = b;
      row.append(b);
      return b;
    };
    mk("restart", "Restart", () => {
      this.restart();
    });
    mk("back", "Back", () => {
      void this.back();
    });
    mk("next", "Next move", () => {
      void this.forward();
    });
    mk("play", "Play all", () => {
      void this.playAll();
    });
    const speed = el("select");
    speed.setAttribute("aria-label", "Animation speed");
    SPEEDS.forEach((s, i) => {
      const o = el("option", undefined, s.label);
      o.value = String(i);
      o.selected = i === this.speed;
      speed.append(o);
    });
    speed.addEventListener("change", () => {
      this.speed = Number(speed.value);
    });
    row.append(speed);
    this.root.append(row);

    const done = el("button", "action primary", "I've done these moves: next step");
    done.type = "button";
    done.addEventListener("click", () => {
      this.done();
    });
    this.buttons["done"] = done;
    this.root.append(done);
    this.refresh();
  }

  private refresh(): void {
    const v = this.view;
    this.movesEl.replaceChildren(
      ...v.notation.split(" ").map((tok, i) => {
        const s = el("span", "mv", tok);
        const state = i < this.idx ? "done" : i === this.idx ? "next" : "todo";
        s.dataset["state"] = state;
        s.setAttribute(
          "aria-label",
          `${tok}, ${state === "next" ? "next move" : state === "done" ? "done" : "to do"}`,
        );
        if (state === "next") s.setAttribute("aria-current", "step");
        return s;
      }),
    );
    this.refreshButtons();
  }

  private refreshButtons(): void {
    const total = this.view.moves.length;
    const set = (k: string, disabled: boolean): void => {
      const b = this.buttons[k];
      if (b) b.disabled = disabled;
    };
    set("restart", this.busy || this.idx === 0);
    set("back", this.busy || this.idx === 0);
    set("next", this.busy || this.idx >= total);
    set("play", !this.playing && (this.busy || this.idx >= total));
    const play = this.buttons["play"];
    if (play) play.textContent = this.playing ? "Pause" : "Play all";
    set("done", this.busy);
  }
}
