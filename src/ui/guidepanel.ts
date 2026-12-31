import {
  apply,
  applyAll,
  format,
  nextStep,
  type Cube,
  type Move,
  type Step,
} from "../core/index.js";
import { el } from "./dom.js";
import type { Store } from "./store.js";
import { LEVELS, LEVEL_LABELS, parseLevel, type Level } from "./level.js";
import { OPTION_COUNT, choices, optionLabel } from "./quiz.js";
import { LoopPreview } from "./looppreview.js";
import { strategyFor } from "./strategy.js";
import { arrowFor, miniNet } from "./mininet.js";
import { colourName } from "./palette.js";
import { groupSizes, holdLine, inverseMoves, wordsFor } from "./words.js";
import { STAGE_GOALS, STAGE_TITLES, viewOf, type StepView } from "./tips.js";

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
  /** Cubes at the start of earlier steps, so "Previous step" can return to them. */
  private past: { cube: Cube; moves: readonly Move[] }[] = [];
  /** The cube we set ourselves (after a step or a return), so sync() keeps the history for it. */
  private expect: Cube | null = null;
  /** Plain-English lines for each move of this step (faces named by centre colour), and the colour dots. */
  private words: { lines: string[]; faceColours: (number | null)[] } = {
    lines: [],
    faceColours: [],
  };
  /** The cube after the whole step (never changes while the step is shown). */
  private after: Cube | null = null;
  /** The cube before each move of the step (states[i] is what you should see just before move i+1). */
  private states: Cube[] = [];
  /** Which move the looping preview is showing, so it isn't restarted for no reason. */
  private loopKey = "";
  /** After "Previous step": how to undo the step on the real cube. */
  private undoEl: HTMLElement | null = null;

  /** True while "Previous step" instructions are showing: the screen no longer matches the real cube. */
  get undoPending(): boolean {
    return this.undo !== null;
  }
  private undo: { real: Cube; moves: Move[] } | null = null;

  constructor(
    private readonly store: Store,
    private readonly player: Player,
    private readonly onVisual: () => void,
    private readonly loop: LoopPreview = new LoopPreview(),
    private level: Level = "beginner",
    private readonly onLevel: (level: Level) => void = () => undefined,
  ) {
    this.root.setAttribute("aria-label", "Step-by-step guidance");
    this.levelRow = this.makeLevelRow();
    this.quizRow = this.makeQuizRow();
    this.root.hidden = true;
    this.live.setAttribute("role", "status");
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
    // `expect` is the very object we handed to the store; the store keeps it as is, so identity means "our own change".
    if (cube !== this.expect) {
      this.past = []; // the user changed the cube themselves: the history no longer applies
      this.undo = null;
    }
    this.expect = null;
    this.cube = cube;
    this.token++; // stop any playback that belonged to the previous cube
    this.busy = false;
    this.playing = false;
    this.idx = 0;
    this.answered.clear();
    this.missed.clear();
    this.feedback = "";
    this.tally = { asked: 0, firstTry: 0 };
    if (!usable) {
      this.step = null;
      this.display = null;
    } else {
      this.step = nextStep(cube, FIRST_COLOUR);
      this.display = cube;
    }
    this.view = viewOf(this.step);
    this.words = usable ? wordsFor(cube, this.view.moves) : { lines: [], faceColours: [] };
    this.after = usable && this.view.moves.length > 0 ? applyAll(cube, this.view.moves) : null;
    this.states = [];
    this.loopKey = "";
    if (usable) {
      let c = cube;
      for (const m of this.view.moves) {
        this.states.push(c);
        c = apply(c, m);
      }
    }
    this.build();
  }

  /** The preview is something the person chose to play, so it still turns (gently) under reduced motion. */
  private loopMs(): number {
    return Math.max(this.ms(), 450);
  }

  private ms(): number {
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
      return 0;
    return SPEEDS[this.speed]?.ms ?? 450;
  }

  private async forward(): Promise<boolean> {
    const { cube, display } = this;
    if (this.busy || !cube || !display || this.idx >= this.view.moves.length) return false;
    if (this.pending()) return false; // quizzing: guess first
    const m = this.view.moves[this.idx];
    if (!m) return false;
    const my = this.token;
    // Remember before the button is disabled for the turn (a disabled button loses the keyboard focus).
    const hadFocus = this.buttons["next"] === document.activeElement;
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
    this.refresh();
    this.onVisual();
    const total = this.view.moves.length;
    const last = this.view.notation.split(" ")[this.idx - 1] ?? "";
    this.announce(
      `Move ${String(this.idx)} of ${String(total)} done: ${last}.${this.idx >= total ? " All moves done. Press the next step button when your cube matches." : ""}`,
    );
    if (hadFocus) (this.idx >= total ? this.buttons["done"] : this.buttons["next"])?.focus();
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
    this.answered.clear();
    this.missed.clear();
    this.feedback = "";
    this.tally = { asked: 0, firstTry: 0 };
    this.player.render(this.cube, new Set(), this.focus);
    this.refresh();
    this.onVisual();
  }

  private done(): void {
    const { cube } = this;
    if (!cube || this.busy || this.view.moves.length === 0) return;
    const next = this.after ?? applyAll(cube, this.view.moves);
    this.undo = null; // moving on: the undo instructions are no longer needed
    this.past.push({ cube, moves: this.view.moves });
    this.expect = next;
    this.store.update((s) => ({ ...s, cube: next }));
  }

  private previousStep(): void {
    if (this.busy) return;
    const prev = this.past.pop();
    if (!prev) return;
    // Only this screen goes back; the real cube is still where it was, so keep adding to how to undo that
    // (pressing Previous step twice means undoing both steps, the later one first). If some moves of the
    // current step were already played, those come first.
    const first = !this.undo;
    const real = this.undo?.real ?? this.display ?? this.cube;
    if (real) {
      const played = first ? inverseMoves(this.view.moves.slice(0, this.idx)) : [];
      this.undo = {
        real,
        moves: [...(this.undo?.moves ?? []), ...played, ...inverseMoves(prev.moves)],
      };
    }
    this.expect = prev.cube;
    this.store.update((s) => ({ ...s, cube: prev.cube }));
    if (this.undo)
      this.announce(
        "Previous step. Your real cube is unchanged: the undo instructions are shown below.",
      );
  }

  // ---- DOM ----

  private buttons: Record<string, HTMLButtonElement> = {};
  private movesEl = el("p", "guide-moves");
  private hintEl: HTMLElement | null = null;
  private compareEl = el("div", "guide-compare");
  private nextEl = el("p", "guide-next");
  /** Kept across rebuilds so keyboard focus on the selector survives a change. */
  private readonly levelRow: HTMLElement;
  private introEl: HTMLElement | null = null;
  /** "Quiz me": guess each move before it is shown. Lasts for this visit only. */
  private quizOn = false;
  /** Told when the quiz is switched on or off, so other panels (the solve map) can hide what would spoil it. */
  onQuizChange: (() => void) | null = null;
  /** Opens another tab (set by the app), for the "what next?" buttons on the solved screen. */
  onGo: ((mode: string, reading?: string) => void) | null = null;

  get quizActive(): boolean {
    return this.quizOn;
  }
  /** Moves of this step already guessed right, and the wrong guesses for the move being asked about. */
  private answered = new Set<number>();
  private missed = new Set<number>();
  private tally = { asked: 0, firstTry: 0 };
  private feedback = "";
  private readonly quizRow: HTMLElement;
  private quizBox = el("div", "guide-quiz");
  private wordsBox: HTMLElement | null = null;

  private makeLevelRow(): HTMLElement {
    const row = el("label", "guide-level", "Wording ");
    const select = el("select");
    select.setAttribute("aria-label", "Wording level");
    for (const l of LEVELS) {
      const o = el("option", undefined, LEVEL_LABELS[l]);
      o.value = l;
      select.append(o);
    }
    select.value = this.level;
    select.addEventListener("change", () => {
      this.level = parseLevel(select.value);
      this.onLevel(this.level);
      if (this.introEl) this.introEl.hidden = this.level === "pro";
      this.drawCompare(); // rewords the next-move line only; open notes and the loop are left alone
      this.announce(`Wording set to ${LEVEL_LABELS[this.level]}.`);
    });
    row.append(select);
    return row;
  }

  private makeQuizRow(): HTMLElement {
    const row = el("label", "guide-level guide-quizrow");
    const box = el("input");
    box.type = "checkbox";
    box.addEventListener("change", () => {
      // Switching off while a question waits shows that move, so it can't later count as a first-time guess.
      if (!box.checked && this.pending()) this.answered.add(this.idx);
      this.quizOn = box.checked;
      this.missed.clear();
      this.feedback = "";
      this.announce(
        this.quizOn
          ? "Quiz on. Guess each move before it is shown. Play all is off."
          : "Quiz off. Every move is shown.",
      );
      this.refresh();
      this.onQuizChange?.();
    });
    row.append(box, " Quiz me: guess each move first");
    return row;
  }

  /** True while a question is waiting for an answer, so the move must stay hidden. */
  private pending(): boolean {
    return this.quizOn && this.idx < this.view.moves.length && !this.answered.has(this.idx);
  }

  /** Is the move at position i allowed to be shown? (Always, unless quizzing and not yet guessed.) */
  private known(i: number): boolean {
    return !this.quizOn || i < this.idx || this.answered.has(i);
  }

  private drawQuiz(): void {
    this.quizBox.hidden = !this.quizOn;
    this.quizBox.replaceChildren();
    const { display } = this;
    const move = this.view.moves[this.idx];
    if (!this.quizOn || !display) return;
    this.quizBox.setAttribute("role", "group");
    this.quizBox.setAttribute("aria-label", "Predict the next move");
    if (this.pending() && move && !this.busy) {
      const c = choices(move, this.idx, display.n);
      this.quizBox.append(
        this.questionEl("Look at your cube. Which move comes next?"),
        el("p", "quiz-hint", "Stuck? The Strategy note below explains the plan."),
      );
      const list = el("div", "quiz-options");
      c.moves.forEach((m, i) => {
        const b = el("button", "action quiz-opt", optionLabel(m, display, this.level));
        b.type = "button";
        b.disabled = this.missed.has(i);
        b.addEventListener("click", () => {
          this.answer(i, c.correct);
        });
        list.append(b);
      });
      this.quizBox.append(list);
    }
    if (this.feedback) this.quizBox.append(el("p", "quiz-feedback", this.feedback));
    if (this.tally.asked > 0)
      this.quizBox.append(
        el(
          "p",
          "quiz-score",
          `Guessed first time: ${String(this.tally.firstTry)} of ${String(this.tally.asked)}.`,
        ),
      );
  }

  private questionEl(text: string): HTMLElement {
    const p = el("p", "quiz-q", text);
    p.tabIndex = -1; // focus lands here after a wrong guess, not on an answer
    return p;
  }

  private answer(pick: number, correct: number): void {
    if (this.busy || !this.pending()) return;
    if (pick !== correct) {
      this.missed.add(pick);
      const left = OPTION_COUNT - this.missed.size;
      this.feedback = `Not that one. ${String(left)} ${left === 1 ? "choice" : "choices"} left.`;
      this.announce(this.feedback);
      this.drawQuiz();
      this.quizBox.querySelector<HTMLElement>(".quiz-q")?.focus();
      return;
    }
    this.tally.asked++;
    if (this.missed.size === 0) this.tally.firstTry++;
    this.answered.add(this.idx);
    this.missed.clear();
    this.feedback = `Correct. ${this.nextLine(this.idx) ?? ""}`;
    this.announce(this.feedback);
    this.refresh();
    this.buttons["next"]?.focus();
  }

  /** The "next move" sentence at the chosen level (beginner is the full plain-English line). */
  private nextLine(i: number): string | undefined {
    const full = this.words.lines[i];
    const m = this.view.moves[i];
    if (!full || !m || this.level === "beginner") return full;
    const letters = format([m], this.cube?.n ?? 3);
    if (this.level === "pro") return letters;
    const colour = this.words.faceColours[i];
    return colour === null || colour === undefined
      ? `${letters}. ${full}`
      : `${letters} (the ${colourName(colour)}-centre layer)`;
  }

  /** One live region for the life of the panel, so announcements made right after a rebuild are heard. */
  private readonly live = el("p", "sr-only");

  private announce(text: string): void {
    this.live.textContent = text;
  }

  private build(): void {
    const v = this.view;
    const hadFocus = this.root.contains(document.activeElement);
    this.root.hidden = v.kind === "none";
    for (const child of [...this.root.children])
      if (child !== this.live && child !== this.levelRow && child !== this.quizRow) child.remove();
    this.buttons = {};
    this.loop.clear();
    if (v.kind === "none") return;

    const heading = el("h2", "guide-title", v.title);
    heading.tabIndex = -1; // so focus can land here after the panel is rebuilt for a new step
    if (!this.live.parentElement) this.root.append(this.live);
    if (this.levelRow.parentElement) this.root.insertBefore(heading, this.levelRow);
    else this.root.append(heading, this.levelRow, this.quizRow);
    if (hadFocus) heading.focus();
    if (v.kind !== "solved") {
      this.root.append(this.roadmap(v.stage));
    }
    this.root.append(el("p", "guide-tip", v.tip));
    this.root.append(this.undoNote());
    if (v.kind === "solved") {
      if (this.past.length > 0) this.root.append(this.whatNext());
      if (this.past.length > 0) {
        const prev = el("button", "action", "Previous step");
        prev.type = "button";
        prev.addEventListener("click", () => {
          this.previousStep();
        });
        this.root.append(prev);
      }
      return;
    }
    if (this.cube) this.root.append(el("p", "guide-hold", holdLine(this.cube)));

    if (v.atomic)
      this.root.append(
        el(
          "p",
          "guide-warning",
          "Do all of these moves in one go. Don't re-check the cube partway.",
        ),
      );
    this.compareEl = el("div", "guide-compare");
    this.loopKey = "";
    this.root.append(this.loop.root);
    // The flat pictures stay as a plain alternative (open on wide screens, tucked away on phones).
    const flat = el("details", "guide-flat");
    flat.open = !(typeof matchMedia === "function" && matchMedia("(max-width: 599px)").matches);
    flat.append(el("summary", undefined, "Flat pictures: before and after"), this.compareEl);
    this.root.append(flat);
    this.nextEl = el("p", "guide-next");
    this.movesEl = el("p", "guide-moves");
    this.quizBox = el("div", "guide-quiz");
    this.root.append(this.quizBox, this.nextEl, this.movesEl);

    const row = el("div", "guide-controls");
    const mk = (key: string, label: string, onClick: () => void): HTMLButtonElement => {
      const b = el("button", "action", label);
      b.type = "button";
      b.addEventListener("click", onClick);
      this.buttons[key] = b;
      row.append(b);
      return b;
    };
    mk("prev", "Previous step", () => {
      this.previousStep();
    });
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
      this.drawCompare(); // the preview turns at the new speed
    });
    row.append(speed);
    this.root.append(row);
    this.hintEl = el(
      "p",
      "guide-hint",
      "Back and Restart undo the moves you've played in this step, so they unlock after the first move. Previous step returns to the step before.",
    );
    this.root.append(this.hintEl);

    const done = el("button", "action primary", "I've done these moves: next step");
    done.type = "button";
    done.addEventListener("click", () => {
      this.done();
    });
    this.buttons["done"] = done;
    this.root.append(done);
    // Explanations come after the action, in the same order on screen and for the keyboard.
    this.root.append(el("p", "guide-goal", `Goal: ${STAGE_GOALS[v.stage - 1] ?? ""}`));
    this.introEl = el("p", "guide-intro", v.intro);
    this.introEl.hidden = this.level === "pro";
    this.root.append(this.introEl);
    const details = el("details", "guide-details");
    details.append(el("summary", undefined, "Words instead of letters"));
    const list = el("ol");
    for (const line of this.words.lines) list.append(el("li", undefined, line));
    details.append(list);
    this.wordsBox = details;
    this.root.append(details);
    this.strategyNote();
    if (v.why) this.root.append(this.note("Why this works", v.why));
    if (v.maths) this.root.append(this.note("A bit of maths", v.maths));
    this.refresh();
  }

  /** The move you are on (arrow on the face to turn), the cube after it, and after the whole step. */
  private drawCompare(): void {
    const { cube, display, view, after } = this;
    if (!cube || !display || !after || view.moves.length === 0) {
      this.loop.clear();
      this.compareEl.replaceChildren();
      this.nextEl.textContent = "";
      return;
    }
    const total = view.moves.length;
    const many = total > 1;
    const move = view.moves[this.idx];
    const hidden = this.pending();
    if (move && !hidden) {
      const key = `${String(this.idx)}:${String(this.loopMs())}`;
      if (key !== this.loopKey) {
        this.loopKey = key;
        const cap = many ? `Move ${String(this.idx + 1)} of ${String(total)}` : "This move";
        this.loop.show(display, move, this.states[this.idx + 1] ?? after, cap, this.loopMs());
      }
    } else {
      this.loopKey = "";
      this.loop.clear();
    }
    this.drawQuiz();
    if (this.wordsBox) this.wordsBox.hidden = this.quizOn;
    const fig = (cap: string, pic: SVGSVGElement, now: boolean): HTMLElement => {
      const f = el("figure", now ? "compare-fig now" : "compare-fig");
      if (now) f.setAttribute("aria-current", "step");
      f.append(pic, el("figcaption", undefined, cap));
      return f;
    };
    // A small fixed window, however long the step is: the move you are on (with its arrow), what the
    // cube looks like right after it, and where the whole step ends up.
    const parts: HTMLElement[] = [];
    const at = this.idx;
    if (hidden) {
      parts.push(
        fig(
          many ? `Move ${String(at + 1)} of ${String(total)}` : "Now",
          miniNet(display, "Your cube now", null),
          true,
        ),
      );
    } else if (at < total) {
      const arrow = arrowFor(view.moves[at]);
      const cap = many ? `Move ${String(at + 1)} of ${String(total)}` : "Now";
      const label = `${many ? `Before move ${String(at + 1)}` : "Your cube now"}${arrow ? ", with an arrow on the face to turn" : ""}`;
      parts.push(fig(cap, miniNet(display, label, arrow), true));
      if (at + 1 < total) {
        const mid = this.states[at + 1] ?? after;
        parts.push(
          this.arrowSpan(),
          fig(
            `After move ${String(at + 1)}`,
            miniNet(mid, `Your cube after move ${String(at + 1)}`, null),
            false,
          ),
        );
      }
      parts.push(
        this.arrowSpan(),
        fig("After this step", miniNet(after, "Your cube after finishing this step", null), false),
      );
    } else {
      parts.push(
        fig("After this step", miniNet(after, "Your cube after finishing this step", null), true),
      );
    }
    this.compareEl.replaceChildren(...parts);
    const line = this.nextLine(this.idx);
    this.nextEl.hidden = hidden;
    this.nextEl.textContent = hidden
      ? ""
      : line
        ? `Next move: ${line}`
        : "All moves done. Press the next step button when your cube matches.";
  }

  /** A drop-down walk-through of the reasoning for this step, worked out from the cube (closed until asked for). */
  private strategyNote(): void {
    const { cube, step } = this;
    const s = cube ? strategyFor(cube, step) : null;
    if (!s) return;
    const box = el("details", "guide-note guide-strategy");
    box.append(el("summary", undefined, "Strategy: why these moves?"));
    const section = (title: string, lines: readonly string[]): void => {
      const h = el("h3", "strategy-h", title);
      box.append(h);
      for (const line of lines) box.append(el("p", undefined, line));
    };
    section("Think first", [s.question]);
    section("What the cube looks like at the start", s.situation);
    section("The plan", s.plan);
    section("What it disturbs", s.cost);
    section("The result", s.result);
    this.root.append(box);
  }

  /** After finishing a solve with the coach: how to make it stick. Not shown for a cube that was entered solved. */
  private whatNext(): HTMLElement {
    const box = el("div", "guide-whatnext");
    box.append(
      el("h3", "guide-whatnext-title", "What next?"),
      el(
        "p",
        undefined,
        "To make it stick, scramble your cube and go again, this time with Quiz me on. Then try to remember the last stage without looking.",
      ),
    );
    const go = this.onGo;
    if (go) {
      for (const [mode, label] of [
        ["timer", "Time a solve"],
        ["patterns", "Make a pattern"],
        ["read", "Read the method"],
      ] as const) {
        const b = el("button", "action", label);
        b.type = "button";
        b.addEventListener("click", () => {
          go(mode, mode === "read" ? "method" : undefined);
        });
        box.append(b);
      }
    }
    return box;
  }

  private undoNote(): HTMLElement {
    const box = el("div", "guide-undo");
    this.undoEl = box;
    const u = this.undo;
    box.hidden = !u;
    if (!u) return box;
    const lines = wordsFor(u.real, u.moves).lines;
    box.append(
      el(
        "p",
        undefined,
        "Previous step only changes this screen. Your real cube is still where it was. To get your cube back to what you see now, do these moves in order, then carry on.",
      ),
      el("p", undefined, `${holdLine(u.real)} (as your cube is now)`),
      el("p", "guide-moves", format(u.moves, 3)),
    );
    const list = el("ol");
    for (const line of lines) list.append(el("li", undefined, line));
    box.append(list);
    return box;
  }

  private arrowSpan(): HTMLElement {
    const a = el("span", "compare-arrow", "→");
    a.setAttribute("aria-hidden", "true");
    return a;
  }

  private roadmap(stage: number): HTMLElement {
    const list = el("ol", "roadmap");
    list.setAttribute("aria-label", "Roadmap: the seven steps");
    list.tabIndex = 0; // scrolls sideways on a phone, so the keyboard needs to reach it
    STAGE_TITLES.forEach((title, i) => {
      const li = el("li");
      const state = i + 1 < stage ? "done" : i + 1 === stage ? "now" : "todo";
      li.dataset["state"] = state;
      if (state === "now") li.setAttribute("aria-current", "step");
      if (state === "done") {
        const tick = el("span", undefined, "✓ ");
        tick.setAttribute("aria-hidden", "true");
        li.append(tick, el("span", "sr-only", "Done: "));
      }
      li.append(el("span", "road-title", title));
      list.append(li);
    });
    return list;
  }

  private note(summary: string, text: string): HTMLElement {
    const d = el("details", "guide-note");
    d.append(el("summary", undefined, summary), el("p", undefined, text));
    return d;
  }

  private refresh(): void {
    const v = this.view;
    this.drawCompare();
    const toks = v.notation.split(" ");
    const sizes = groupSizes(v.moves);
    const groups: HTMLElement[] = [];
    let g = 0;
    let used = 0;
    toks.forEach((tok, i) => {
      if (i - used >= (sizes[g] ?? 4)) {
        used += sizes[g] ?? 4;
        g++;
      }
      const state = i < this.idx ? "done" : i === this.idx ? "next" : "todo";
      const chip = el("span", "mv");
      chip.dataset["state"] = state;
      const shown = this.known(i);
      const visible = el("span", undefined, shown ? tok : "?");
      visible.setAttribute("aria-hidden", "true");
      chip.append(visible);
      const colour = this.words.faceColours[i];
      let label = shown ? tok : `Move ${String(i + 1)}`;
      if (shown && colour !== null && colour !== undefined) {
        const dot = el("span", "mv-dot");
        dot.dataset["c"] = String(colour);
        dot.setAttribute("aria-hidden", "true");
        chip.append(dot);
        label = `${tok}, ${colourName(colour)} centre`;
      }
      chip.append(
        el(
          "span",
          "sr-only",
          `${label}, ${state === "next" ? "next move" : state === "done" ? "done" : "to do"}`,
        ),
      );
      if (state === "next") chip.setAttribute("aria-current", "step");
      let group = groups[g];
      if (!group) {
        group = el("span", "mv-group");
        if (sizes.length > 1) {
          group.setAttribute("role", "group");
          group.setAttribute("aria-label", `Part ${String(g + 1)} of ${String(sizes.length)}`);
        }
        groups[g] = group;
      }
      group.append(chip);
    });
    this.movesEl.replaceChildren(...groups);
    this.refreshButtons();
  }

  private refreshButtons(): void {
    const total = this.view.moves.length;
    const set = (k: string, disabled: boolean): void => {
      const b = this.buttons[k];
      if (b) b.disabled = disabled;
    };
    set("prev", this.busy || this.past.length === 0);
    set("restart", this.busy || this.idx === 0);
    set("back", this.busy || this.idx === 0);
    const hint = this.idx === 0 ? "Play a move first: this undoes moves in this step." : "";
    for (const k of ["restart", "back"]) {
      const b = this.buttons[k];
      if (!b) continue;
      if (hint) b.title = hint;
      else b.removeAttribute("title");
    }
    if (this.hintEl) this.hintEl.hidden = this.idx > 0 || this.busy;
    set("next", this.busy || this.idx >= total || this.pending());
    set("play", !this.playing && (this.busy || this.idx >= total || this.quizOn));
    const play = this.buttons["play"];
    if (play) play.textContent = this.playing ? "Pause" : "Play all";
    set("done", this.busy);
  }
}
