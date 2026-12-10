import { format, isSolved, type Cube } from "../core/index.js";
import { el } from "./dom.js";
import { LoopPreview } from "./looppreview.js";
import { arrowFor, miniNet } from "./mininet.js";
import {
  buildTimeline,
  positionOf,
  stageAt,
  type Timeline,
  type TimelineStage,
} from "./timeline.js";

const SPEEDS = [
  { label: "Slow", ms: 1800 },
  { label: "Normal", ms: 1100 },
  { label: "Fast", ms: 550 },
] as const;

/** Short names for the situations the solver can meet, for the stage card. */
const CASE_LABELS: Readonly<Record<string, string>> = {
  "edge-in-cross-layer": "edge already in the white layer",
  "edge-in-middle-layer": "edge in the middle layer",
  "edge-in-far-layer": "edge in the yellow layer",
  "corner-in-top-layer": "corner in the yellow layer",
  "corner-in-wrong-slot": "corner in the wrong slot",
  "corner-twisted-in-slot": "corner twisted in its slot",
  "edge-in-top-layer": "edge in the yellow layer",
  "edge-in-wrong-slot": "edge in the wrong slot",
  "edge-flipped-in-slot": "edge flipped in its slot",
  dot: "dot",
  "l-shape": "L shape",
  line: "line",
  "two-edges-adjacent": "two edges next to each other",
  "two-edges-opposite": "two edges opposite each other",
  "one-corner-correct": "one corner already right",
  "no-corner-correct": "no corner right",
  "corner-twist": "corners to twist",
  "final-auf": "final turn of the top layer",
};

export interface SolveMapOptions {
  /** Pause between moves while playing, per speed setting (tests pass 0). */
  readonly ms?: (speed: number) => number;
  readonly loop?: LoopPreview;
}

/**
 * The whole solve from the entered cube to solved, kept apart from the step-by-step guide: a strip of the
 * seven milestones, a player (play and pause, back and forward one move, jump to a milestone, a scrubber)
 * and a card that says what the stage is for, what the cube looks like and when it is done. It never
 * changes the entered cube. While the quiz is on, it is hidden behind a button so it can't spoil it.
 */
export class SolveMap {
  readonly root = el("details", "solvemap");
  private readonly body = el("div", "solvemap-body");
  private readonly live = el("p", "sr-only");
  private readonly loop: LoopPreview;
  private cube: Cube | null = null;
  private tl: Timeline | null = null;
  private pos = 0;
  private here = 0;
  private dirty = true;
  private playing = false;
  private token = 0;
  private speed = 1;
  private quiz = false;
  private revealed = false;
  /** A skipped stage the person tapped: shown instead of the stage at the current move. */
  private viewing: number | null = null;
  private stripEl = el("ol", "sm-strip");
  private shown = false;
  // built once per timeline
  private gate = el("div", "sm-gate");
  private content = el("div", "sm-content");
  private strip: HTMLButtonElement[] = [];
  private card = el("div", "sm-card");
  private figure = el("div", "sm-figure");
  private movesEl = el("p", "sm-moves");
  private scrub = el("input");
  private hereRow = el("p", "sm-here");
  private buttons: Record<string, HTMLButtonElement> = {};

  constructor(private readonly options: SolveMapOptions = {}) {
    this.loop = options.loop ?? new LoopPreview();
    this.root.hidden = true;
    this.live.setAttribute("role", "status");
    const summary = el("summary", undefined, "Solve map: the whole solve, move by move");
    this.root.append(summary, this.body, this.live);
    this.root.addEventListener("toggle", () => {
      if (this.root.open) this.refresh();
      else this.stop();
    });
  }

  /** Learn mode is showing (the page hides this panel in the other modes). */
  set visible(on: boolean) {
    this.shown = on;
    this.updateHidden();
    if (!on) this.stop();
  }

  /** The quiz is on: hide the solve behind a button until the person asks to see it. */
  setQuiz(active: boolean): void {
    if (active === this.quiz) return;
    this.quiz = active;
    this.revealed = false;
    if (active) this.stop();
    this.updateGate();
    if (!active) this.update(); // the page may have been rebuilt while hidden
  }

  /** Call whenever the entered cube may have changed. `usable` = a complete, valid 3x3. */
  sync(cube: Cube, usable: boolean): void {
    if (cube === this.cube) return;
    this.cube = usable ? cube : null;
    this.dirty = true;
    this.stop();
    this.updateHidden();
    if (this.root.open) this.refresh();
  }

  private updateHidden(): void {
    this.root.hidden = !this.shown || !this.cube || isSolved(this.cube);
  }

  private stop(): void {
    this.token++;
    this.playing = false;
    this.loop.clear();
    this.refreshButtons();
  }

  /** Make the timeline match the entered cube: keep it when the cube is somewhere on its path. */
  private refresh(): void {
    if (!this.cube || isSolved(this.cube)) {
      this.tl = null;
      this.body.replaceChildren();
      return;
    }
    if (this.tl && !this.dirty) return;
    this.dirty = false;
    const where = this.tl ? positionOf(this.tl, this.cube, this.here) : -1;
    if (this.tl && where >= 0) {
      this.here = where;
      this.update();
      return;
    }
    this.tl = buildTimeline(this.cube);
    this.viewing = null;
    this.pos = 0;
    this.here = 0;
    if (!this.tl) {
      this.body.replaceChildren(el("p", undefined, "There is no solve to show for this cube."));
      return;
    }
    this.build(this.tl);
    this.update();
  }

  // ---- DOM ----

  private build(tl: Timeline): void {
    this.buttons = {};
    this.strip = [];
    this.gate = el("div", "sm-gate");
    this.content = el("div", "sm-content");
    this.card = el("div", "sm-card");
    this.figure = el("div", "sm-figure");
    this.movesEl = el("p", "sm-moves");
    this.hereRow = el("p", "sm-here");

    const strip = el("ol", "sm-strip");
    this.stripEl = strip;
    strip.setAttribute("aria-label", "Milestones");
    tl.stages.forEach((s) => {
      const li = el("li");
      const b = el("button", "sm-mile");
      b.type = "button";
      b.append(el("span", "sm-num", String(s.stage)), " ", el("span", "sm-name", s.title));
      b.addEventListener("click", () => {
        this.manual(s.start, false);
        if (s.end === s.start) {
          this.viewing = s.stage;
          this.update();
          this.live.textContent = `Stage ${String(s.stage)}, ${s.title}, needs no moves on your cube.`;
        }
      });
      this.strip.push(b);
      li.append(b);
      strip.append(li);
    });

    const controls = el("div", "sm-controls");
    const mk = (key: string, label: string, onClick: () => void): void => {
      const b = el("button", "action", label);
      b.type = "button";
      b.addEventListener("click", onClick);
      this.buttons[key] = b;
      controls.append(b);
    };
    mk("prevMile", "Previous milestone", () => {
      this.jumpMilestone(-1);
    });
    mk("back", "Back one move", () => {
      this.manual(this.pos - 1, true);
    });
    mk("play", "Play", () => {
      this.togglePlay();
    });
    mk("fwd", "Forward one move", () => {
      this.manual(this.pos + 1, true);
    });
    mk("nextMile", "Next milestone", () => {
      this.jumpMilestone(1);
    });
    const speed = el("select");
    speed.setAttribute("aria-label", "Playback speed");
    SPEEDS.forEach((s, i) => {
      const o = el("option", undefined, s.label);
      o.value = String(i);
      o.selected = i === this.speed;
      speed.append(o);
    });
    speed.addEventListener("change", () => {
      this.speed = Number(speed.value);
    });
    controls.append(speed);

    this.scrub = el("input", "sm-scrub");
    this.scrub.type = "range";
    this.scrub.min = "0";
    this.scrub.setAttribute("aria-orientation", "horizontal");
    this.scrub.max = String(tl.moves.length);
    this.scrub.setAttribute("aria-label", "Position in the solve");
    this.scrub.addEventListener("input", () => {
      this.manual(Number(this.scrub.value), false);
    });

    const go = el("button", "action", "Go to my cube");
    go.type = "button";
    go.addEventListener("click", () => {
      this.manual(this.here, true);
      this.scrub.focus(); // this button hides itself once you are there
    });
    this.buttons["here"] = go;
    this.hereRow.append(go);

    this.content.append(
      this.hereRow,
      strip,
      this.card,
      this.figure,
      this.loop.root,
      this.movesEl,
      controls,
      this.scrub,
    );
    this.body.replaceChildren(this.gate, this.content);
    this.updateGate();
  }

  private updateGate(): void {
    const gated = this.quiz && !this.revealed;
    this.content.hidden = gated;
    this.gate.hidden = !gated;
    this.gate.replaceChildren();
    if (!gated) return;
    const b = el("button", "action", "Show the solve anyway");
    b.type = "button";
    b.addEventListener("click", () => {
      this.revealed = true;
      this.updateGate();
      this.update();
      this.strip[0]?.focus(); // the button that was pressed is gone
    });
    this.gate.append(
      el(
        "p",
        undefined,
        "The quiz is on, and this map shows every move of the solve, so it is hidden. Turn the quiz off, or show it anyway.",
      ),
      b,
    );
  }

  private stageNow(tl: Timeline): TimelineStage {
    const n = this.viewing ?? stageAt(tl, this.pos);
    const stage = tl.stages[n - 1];
    if (!stage) throw new Error("timeline has no such stage");
    return stage;
  }

  private update(): void {
    const tl = this.tl;
    if (!tl || (this.quiz && !this.revealed)) return;
    const pos = this.pos;
    const total = tl.moves.length;
    const cur = this.stageNow(tl);
    const doneStages = tl.stages.filter((s) => s.end <= pos).length;

    this.strip.forEach((b, i) => {
      const s = tl.stages[i];
      if (!s) return;
      const state =
        this.viewing === s.stage || (this.viewing === null && s.stage === cur.stage && s.end > pos)
          ? "current"
          : s.end <= pos
            ? "done"
            : "todo";
      b.dataset["state"] = state;
      if (state === "current") {
        b.setAttribute("aria-current", "step");
        this.stripEl.scrollLeft = Math.max(0, b.offsetLeft - this.stripEl.offsetLeft - 8); // keep it in view on a narrow screen
      } else b.removeAttribute("aria-current");
      const empty = s.end === s.start;
      b.setAttribute(
        "aria-label",
        `${String(s.stage)} ${s.title}: ${empty ? "no moves needed" : state === "done" ? "done" : state === "current" ? "you are here" : "coming up"}`,
      );
    });

    const next = tl.stages[cur.stage];
    const justFinished = tl.stages.find((s) => s.end === pos && s.end > s.start);
    const at = tl.states[pos];
    const card: HTMLElement[] = [];
    if (this.viewing !== null && cur.end === cur.start) {
      card.push(
        el("h3", "sm-title", `Stage ${String(cur.stage)}: ${cur.title}`),
        el(
          "p",
          undefined,
          `This stage needs no moves on your cube. ${cur.goal}${cur.stage === 5 ? " If the top layer needs a turn to line them up, that is the first move of the next stage." : ""}`,
        ),
      );
    } else if (pos >= total) {
      card.push(
        el("h3", "sm-title", "Solved"),
        el("p", "sm-banner", "Milestone: the cube is solved. Every stage is done."),
      );
    } else {
      if (justFinished)
        card.push(
          el(
            "p",
            "sm-banner",
            `Milestone: ${justFinished.title} is done. ${String(justFinished.after.done)} of ${String(justFinished.after.total)} ${justFinished.after.noun}.`,
          ),
        );
      card.push(el("h3", "sm-title", `Stage ${String(cur.stage)}: ${cur.title}`));
      card.push(
        el(
          "p",
          undefined,
          `${pos === cur.start ? "Coming up" : "Goal"}: ${cur.goal}${next ? ` Then: ${next.goal}` : ""}`,
        ),
      );
      card.push(el("p", undefined, stageProgressText(cur, pos)));
      if (cur.cases.length > 0)
        card.push(
          el(
            "p",
            undefined,
            `Situations on your cube: ${cur.cases.map((c) => CASE_LABELS[c] ?? c).join(", ")}.`,
          ),
        );
    }
    this.card.replaceChildren(...card);

    this.figure.replaceChildren();
    if (at) {
      const m = tl.moves[pos];
      const fig = el("figure", "compare-fig now");
      fig.append(
        miniNet(
          at,
          pos >= total
            ? "The solved cube"
            : `Your cube before move ${String(pos + 1)} of ${String(total)}`,
          arrowFor(m),
        ),
        el(
          "figcaption",
          undefined,
          pos >= total ? "Solved" : `Next: move ${String(pos + 1)} of ${String(total)}`,
        ),
      );
      this.figure.append(fig);
      const nextState = tl.states[pos + 1];
      if (m && nextState) {
        this.loop.show(
          at,
          m,
          nextState,
          `Move ${String(pos + 1)} of ${String(total)}`,
          this.loopMs(),
        );
      } else this.loop.clear();
    }

    const chips = tl.moves.slice(cur.start, cur.end).map((m, i) => {
      const idx = cur.start + i;
      const chip = el("span", "mv", format([m], 3));
      chip.dataset["state"] = idx < pos ? "done" : idx === pos ? "next" : "todo";
      return chip;
    });
    this.movesEl.replaceChildren(
      ...(chips.length > 0 ? chips : [el("span", undefined, "No moves needed")]),
    );

    this.scrub.value = String(pos);
    this.scrub.setAttribute(
      "aria-valuetext",
      `${String(pos)} of ${String(total)} moves done, stage ${String(cur.stage)}, ${String(doneStages)} of 7 milestones done`,
    );
    const hereStage = stageAt(tl, this.here);
    this.hereRow.hidden = this.here === pos;
    const goBtn = this.buttons["here"];
    if (goBtn)
      goBtn.textContent = `Go to my cube (stage ${String(hereStage)}, move ${String(this.here)})`;
    this.refreshButtons();
  }

  private loopMs(): number {
    return Math.max(this.options.ms?.(this.speed) ?? SPEEDS[this.speed]?.ms ?? 1100, 450);
  }

  private refreshButtons(): void {
    const tl = this.tl;
    const total = tl?.moves.length ?? 0;
    const set = (k: string, disabled: boolean): void => {
      const b = this.buttons[k];
      if (b) b.disabled = disabled;
    };
    set("back", this.pos <= 0);
    set("fwd", this.pos >= total);
    set("prevMile", this.pos <= 0);
    set("nextMile", this.pos >= total);
    set("play", this.pos >= total && !this.playing);
    const play = this.buttons["play"];
    if (play) play.textContent = this.playing ? "Pause" : "Play";
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && active.disabled && this.root.contains(active))
      this.scrub.focus(); // a button that just switched itself off must not strand the keyboard
  }

  // ---- moving around ----

  /** A move made by the person: it also stops playback, which would otherwise carry on from the new place. */
  private manual(to: number, say: boolean): void {
    if (this.playing) this.stop();
    this.goTo(to, say);
  }

  /** `say`: also read out the move (milestones and the end are always read out). */
  private goTo(to: number, say = true): void {
    const tl = this.tl;
    if (!tl) return;
    this.viewing = null;
    this.pos = Math.max(0, Math.min(tl.moves.length, to));
    this.update();
    const done = tl.stages.find((s) => s.end === this.pos && s.end > s.start);
    const s = this.stageNow(tl);
    if (done)
      this.live.textContent = `Milestone: ${done.title} is done. ${String(done.after.done)} of ${String(done.after.total)} ${done.after.noun}.`;
    else if (this.pos >= tl.moves.length) this.live.textContent = "The cube is solved.";
    else if (say)
      this.live.textContent = `Move ${String(this.pos + 1)} of ${String(tl.moves.length)}, stage ${String(s.stage)}: ${s.title}.`;
  }

  private jumpMilestone(dir: 1 | -1): void {
    const tl = this.tl;
    if (!tl) return;
    const marks = [
      ...new Set(tl.stages.flatMap((s) => (s.end > s.start ? [s.start, s.end] : []))),
    ].sort((a, b) => a - b);
    const to =
      dir > 0 ? marks.find((m) => m > this.pos) : [...marks].reverse().find((m) => m < this.pos);
    this.manual(to ?? (dir > 0 ? tl.moves.length : 0), false);
  }

  private togglePlay(): void {
    if (this.playing) {
      this.stop();
      return;
    }
    const tl = this.tl;
    if (!tl || this.pos >= tl.moves.length) return;
    this.playing = true;
    const my = ++this.token;
    this.refreshButtons();
    void this.run(my, tl);
  }

  /** Steps one move at a time and pauses at each milestone, so it can be seen and read. */
  private async run(my: number, tl: Timeline): Promise<void> {
    while (my === this.token && this.playing && this.pos < tl.moves.length) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, this.options.ms?.(this.speed) ?? SPEEDS[this.speed]?.ms ?? 1100);
      });
      if (my !== this.token) return;
      this.goTo(this.pos + 1, false); // only milestones are read out while playing
      if (tl.stages.some((s) => s.end === this.pos && s.end > s.start)) break;
    }
    if (my === this.token) {
      this.playing = false;
      this.refreshButtons();
    }
  }
}

function stageProgressText(s: TimelineStage, pos: number): string {
  const frac = s.end > s.start ? (pos - s.start) / (s.end - s.start) : 1;
  return `At the start of this stage: ${String(s.before.done)} of ${String(s.before.total)} ${s.before.noun}. When it is done: ${String(s.after.done)} of ${String(s.after.total)}.${frac > 0 && pos < s.end ? ` You are ${String(Math.round(frac * 100))}% through its moves.` : ""}`;
}
