import { FACE_LETTERS, ParseError, apply, format, invert, parse, solved } from "../core/index.js";
import type { Cube, Move } from "../core/index.js";
import { CubeView } from "./cubeview.js";
import { el } from "./dom.js";
import { colourName } from "./palette.js";

export interface LettersOptions {
  /** Milliseconds per turn (0 = instant). Defaults to 450, or 0 when the device asks for less motion. */
  readonly ms?: number;
  /** Replaceable in tests. */
  readonly random?: () => number;
  /** Replaceable in tests (a view whose turns can be held back to test races). */
  readonly view?: PracticeView;
}

/** What the panel needs from its 3D view. */
export interface PracticeView {
  readonly root: HTMLElement;
  render(cube: Cube, bad: ReadonlySet<number>, focus?: ReadonlySet<number>): void;
  animate(m: Move, ms: number, next: Cube): Promise<void>;
}

const FACE_WORDS = [
  "Up (top)",
  "Right",
  "Front",
  "Down (bottom)",
  "Left",
  "Back (behind)",
] as const;
const FACE_SHORT = ["top", "right", "front", "bottom", "left", "back"] as const;
const MAX_MOVES = 200;
const EXAMPLES: readonly { label: string; text: string }[] = [
  { label: "The trigger", text: "R U R' U'" },
  { label: "A half turn", text: "F2 D2 B2" },
  { label: "A longer one", text: "F R U R' U' F'" },
];

/** A beginner-friendly reason for a move the parser could not read. */
function friendly(e: ParseError): string {
  const tok = e.token.length > 20 ? `${e.token.slice(0, 20)}…` : e.token;
  const base = `I couldn't read "${tok}"`;
  if (/^\d+$/.test(e.token) || /^[)(]/.test(e.token))
    return `${base}. Repeating a group, like (R U)2, isn't supported: write the moves out one after another.`;
  if (/^[URFDLB][URFDLB'2]{2,}$/i.test(e.token) && !/''|22/.test(e.token))
    return `${base}. Put a space between moves: R U R' U'.`;
  if (/''|[URFDLB][3-9]/.test(e.token))
    return `${base}. A move is a letter, then at most one ' (other way) or a 2 (half turn).`;
  const why = e.message.split(" at position")[0] ?? "unknown move";
  return `${base}: ${why}. Moves look like R, U', F2.`;
}

const suffix = (t: 1 | 2 | 3): string => (t === 1 ? "" : t === 2 ? "2" : "'");
const turnWords = (t: 1 | 2 | 3): string =>
  t === 2
    ? "a half turn (it makes no difference which way)"
    : t === 1
      ? "a quarter turn clockwise, as if you were looking straight at that face"
      : "a quarter turn anticlockwise, as if you were looking straight at that face";

/** One move in plain words, with the centre colour so it can be found on a real cube. */
export function moveWords(m: Move, n = 3): string {
  const code = format([m], n);
  const face = FACE_SHORT[m.face];
  if (m.lo === 1 && m.hi === n)
    return `${code}: turn the whole cube ${m.turns === 2 ? "a half turn" : m.turns === 1 ? "a quarter turn clockwise" : "a quarter turn anticlockwise"}, in the same direction as the ${face} face turns when you look straight at it.`;
  if (m.lo === 1 && m.hi === 1)
    return `${code}: turn the ${face} face (the ${colourName(m.face)}-centre face) ${turnWords(m.turns)}.`;
  if (m.lo === 1) {
    const extra = m.hi - 1;
    return `${code}: turn the ${face} face together with the ${extra === 1 ? "layer" : `${String(extra)} layers`} beneath it ${turnWords(m.turns)}.`;
  }
  const which =
    m.lo === m.hi ? `only layer ${String(m.lo)}` : `layers ${String(m.lo)} to ${String(m.hi)}`;
  return `${code}: turn ${which}, counting inwards from the ${face} face, the same way the ${face} face would turn: ${turnWords(m.turns)}.`;
}

/** A practice area for the move letters, on a solved cube, with its own 3D view. Nothing is stored. */
export class LettersPanel {
  readonly root = el("section", "letters");
  private readonly view: PracticeView;
  private readonly random: () => number;
  private readonly fixedMs: number | undefined;
  private cube: Cube = solved(3);
  private busy = false;
  private token = 0;
  private face = 1;
  private faceOutlined = true;
  /** Commits the turn that is animating right now (set only while one is). */
  private inflight: (() => void) | null = null;
  /** The loaded sequence was dropped because a single turn was practised on the shared cube. */
  private cleared = false;
  private readonly note = el("p", "letters-note");
  private readonly turnButtons: HTMLButtonElement[] = [];
  private readonly faceButtons: HTMLButtonElement[] = [];

  // quiz
  private quizMove: Move | null = null;
  private quizFace: number | null = null;
  private readonly quizText = el("p", "letters-quiz-q");
  private readonly quizFeedback = el("p", "letters-feedback");
  private readonly quizFaces = el("div", "letters-row");
  private readonly quizTurns = el("div", "letters-row");
  private readonly quizNext = el("button", "action", "Next question");

  // sequence
  private seq: Move[] = [];
  private states: Cube[] = [];
  private pos = 0;
  private readonly seqInput = el("input", "letters-input");
  private readonly seqError = el("p", "letters-error");
  private readonly seqChips = el("p", "letters-chips");
  private readonly seqWords = el("p", "letters-words");
  private readonly seqBack = el("button", "action", "Step back");
  private readonly seqFwd = el("button", "action", "Step forward");
  private readonly seqPlay = el("button", "action", "Play the sequence");

  constructor(opts: LettersOptions = {}) {
    this.view = opts.view ?? new CubeView();
    this.random = opts.random ?? Math.random;
    this.fixedMs = opts.ms;
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Learn the move letters");
    this.root.append(el("h2", "letters-title", "The letters on the cube"));
    this.root.append(
      el(
        "p",
        "hint",
        "Hold a cube with white on top and green facing you. Every letter names one face, and the letter on its own means: turn that face a quarter turn clockwise, as if you were looking straight at it. This page practises on a solved cube, not on yours.",
      ),
    );
    const stage = el("div", "letters-stage");
    stage.append(this.view.root);
    this.root.append(stage);
    this.paint(this.cube);

    this.root.append(el("h3", "letters-h", "1. The six faces"));
    const faceRow = el("div", "letters-row");
    faceRow.setAttribute("role", "group");
    faceRow.setAttribute("aria-label", "Faces");
    for (let f = 0; f < 6; f++) {
      const b = el(
        "button",
        "action letters-face",
        `${FACE_LETTERS.charAt(f)}  ${FACE_WORDS[f] ?? ""}`,
      );
      b.type = "button";
      b.addEventListener("click", () => {
        this.selectFace(f);
      });
      this.faceButtons.push(b);
      faceRow.append(b);
    }
    this.root.append(faceRow);

    this.root.append(el("h3", "letters-h", "2. How a face turns"));
    this.root.append(
      el(
        "p",
        "hint",
        "A letter alone is a quarter turn clockwise. An apostrophe (') after it, said 'prime', means the other way. A 2 means a half turn. Pick a face above, then press a turn to watch it.",
      ),
    );
    const turnRow = el("div", "letters-row");
    for (const t of [1, 3, 2] as const) {
      const b = el("button", "action letters-turn");
      b.type = "button";
      b.addEventListener("click", () => {
        void this.demo({ face: this.face as Move["face"], lo: 1, hi: 1, turns: t });
      });
      this.turnButtons.push(b);
      turnRow.append(b);
    }
    const reset = el("button", "action", "Reset the cube");
    reset.type = "button";
    reset.addEventListener("click", () => {
      this.cube = solved(3);
      this.pos = 0;
      this.cancel();
      this.note.textContent = "The cube is back to solved.";
    });
    turnRow.append(reset);
    this.root.append(turnRow, this.note);
    this.note.setAttribute("role", "status");

    this.buildQuiz();
    this.buildSequence();
    this.selectFace(1, false);
  }

  set visible(v: boolean) {
    this.root.hidden = !v;
    if (!v) this.cancel();
    else this.paint(this.cube, this.faceOutlined ? this.face : null);
  }

  /**
   * Stop whatever is animating or playing and show the committed cube again. With `finish`, a turn that was in
   * progress counts as done (so pressing a turn button quickly several times adds them up) instead of being undone.
   */
  private cancel(finish = false): void {
    if (finish) this.inflight?.();
    this.inflight = null;
    this.token++;
    this.busy = false;
    this.paint(this.cube, this.faceOutlined ? this.face : null);
    this.refreshSeq();
  }

  /** Practising a single turn on the cube replaces a loaded sequence (they share one cube). */
  private unloadSequence(): void {
    if (this.seq.length === 0) return;
    this.seq = [];
    this.states = [];
    this.pos = 0;
    this.cleared = true;
    this.refreshSeq();
  }

  private ms(): number {
    if (this.fixedMs !== undefined) return this.fixedMs;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches)
      return 0;
    return 450;
  }

  private paint(cube: Cube, focusFace: number | null = null): void {
    const focus = new Set<number>();
    if (focusFace !== null) for (let i = 0; i < 9; i++) focus.add(focusFace * 9 + i);
    this.view.render(cube, new Set(), focus);
  }

  private selectFace(f: number, say = true): void {
    if (say) this.cancel(true);
    this.face = f;
    this.faceOutlined = true;
    const letter = FACE_LETTERS.charAt(f);
    this.faceButtons.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(i === f));
    });
    this.turnButtons.forEach((b, i) => {
      const t = ([1, 3, 2] as const)[i] ?? 1;
      b.textContent = `${letter}${suffix(t)}  ${t === 1 ? "clockwise" : t === 3 ? "anticlockwise" : "half turn"}`;
    });
    this.paint(this.cube, f);
    if (say)
      this.note.textContent = `${letter} is the ${FACE_SHORT[f] ?? ""} face: the ${colourName(f)}-centre face when white is on top and green faces you. It is outlined on the cube.`;
  }

  /** Turn a face on the practice cube and say what happened. */
  private async demo(m: Move, say = true): Promise<void> {
    this.cancel(true);
    this.unloadSequence();
    const my = this.token;
    this.busy = true;
    const next = apply(this.cube, m);
    this.inflight = () => {
      this.cube = next;
    };
    if (say) this.note.textContent = moveWords(m);
    try {
      await this.view.animate(m, this.ms(), next);
    } catch {
      /* the view couldn't animate; the state below still advances */
    }
    if (my !== this.token) return;
    this.inflight = null;
    this.cube = next;
    this.busy = false;
  }

  // ---- quiz ----

  private buildQuiz(): void {
    this.root.append(el("h3", "letters-h", "3. Test yourself"));
    this.quizFaces.setAttribute("role", "group");
    this.quizFaces.setAttribute("aria-label", "Which face?");
    for (let f = 0; f < 6; f++) {
      const b = el("button", "action letters-face", FACE_WORDS[f] ?? "");
      b.type = "button";
      b.addEventListener("click", () => {
        this.quizFace = f;
        this.quizFaces.querySelectorAll("button").forEach((x, i) => {
          x.setAttribute("aria-pressed", String(i === f));
        });
        this.quizFeedback.textContent = "Now choose which way it turns.";
      });
      this.quizFaces.append(b);
    }
    this.quizTurns.setAttribute("role", "group");
    this.quizTurns.setAttribute("aria-label", "Which way?");
    for (const t of [1, 3, 2] as const) {
      const b = el(
        "button",
        "action",
        t === 1 ? "Clockwise" : t === 3 ? "Anticlockwise" : "Half turn",
      );
      b.type = "button";
      b.addEventListener("click", () => {
        this.answer(t);
      });
      this.quizTurns.append(b);
    }
    this.quizNext.type = "button";
    this.quizNext.addEventListener("click", () => {
      this.ask();
      this.quizText.focus(); // the button that had focus is hidden now
    });
    this.quizFeedback.setAttribute("role", "status");
    this.quizText.tabIndex = -1;
    this.root.append(
      this.quizText,
      this.quizFaces,
      this.quizTurns,
      this.quizFeedback,
      this.quizNext,
    );
    this.ask();
  }

  private ask(): void {
    const face = Math.floor(this.random() * 6) % 6;
    const turns = ([1, 2, 3] as const)[Math.floor(this.random() * 3) % 3] ?? 1;
    this.quizMove = { face: face as Move["face"], lo: 1, hi: 1, turns };
    this.quizFace = null;
    this.quizText.textContent = `What does ${FACE_LETTERS.charAt(face)}${suffix(turns)} mean? First choose the face, then the turn.`;
    this.quizFeedback.textContent = "";
    this.quizNext.hidden = true;
    for (const b of this.quizFaces.querySelectorAll("button"))
      b.setAttribute("aria-pressed", "false");
    this.quizFaces.hidden = false;
    this.quizTurns.hidden = false;
  }

  private answer(turns: 1 | 2 | 3): void {
    const q = this.quizMove;
    if (!q) return;
    if (this.quizFace === null) {
      this.quizFeedback.textContent = "Choose the face first.";
      return;
    }
    const right = this.quizFace === q.face && turns === q.turns;
    this.quizFeedback.textContent = right
      ? `Correct. ${moveWords(q)}`
      : `Not quite. ${moveWords(q)}`;
    this.quizFaces.hidden = true;
    this.quizTurns.hidden = true;
    this.quizNext.hidden = false;
    this.quizNext.focus();
    this.cube = solved(3);
    this.pos = 0;
    this.cancel();
    this.unloadSequence();
    void this.demo(q, false); // the feedback line already says it
  }

  // ---- reading a sequence ----

  private buildSequence(): void {
    this.root.append(el("h3", "letters-h", "4. Read a whole sequence"));
    this.root.append(
      el(
        "p",
        "hint",
        "Type or paste moves (for example a scramble you were given) and step through them one at a time on the solved cube. Go forward and back as often as you like.",
      ),
    );
    const label = el("label", "letters-label", "Moves");
    this.seqInput.type = "text";
    this.seqInput.value = EXAMPLES[0]?.text ?? "";
    this.seqInput.autocomplete = "off";
    this.seqInput.spellcheck = false;
    this.seqInput.setAttribute("autocapitalize", "off");
    label.append(this.seqInput);
    const load = el("button", "action primary", "Show me");
    load.type = "button";
    load.addEventListener("click", () => {
      this.loadSequence(this.seqInput.value);
    });
    this.seqInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.loadSequence(this.seqInput.value);
    });
    const ex = el("div", "letters-row");
    ex.setAttribute("role", "group");
    ex.setAttribute("aria-label", "Examples");
    for (const e of EXAMPLES) {
      const b = el("button", "action", e.label);
      b.type = "button";
      b.addEventListener("click", () => {
        this.seqInput.value = e.text;
        this.loadSequence(e.text);
      });
      ex.append(b);
    }
    this.seqError.setAttribute("role", "alert");
    this.seqWords.setAttribute("role", "status");
    const controls = el("div", "letters-row");
    for (const b of [this.seqBack, this.seqFwd, this.seqPlay]) b.type = "button";
    this.seqBack.addEventListener("click", () => {
      void this.step(-1);
    });
    this.seqFwd.addEventListener("click", () => {
      void this.step(1);
    });
    this.seqPlay.addEventListener("click", () => {
      void this.playAll();
    });
    controls.append(this.seqBack, this.seqFwd, this.seqPlay);
    this.root.append(label, load, ex, this.seqError, this.seqChips, this.seqWords, controls);
    this.refreshSeq();
  }

  /** Read the text; on success the practice cube goes back to solved and the sequence is ready to step through. */
  loadSequence(text: string): boolean {
    this.cancel();
    this.cleared = false;
    this.seqError.textContent = "";
    const trimmed = text.trim();
    if (trimmed === "") {
      this.seqError.textContent = "Type some moves first, for example R U R' U'.";
      return false;
    }
    let moves: Move[];
    try {
      moves = parse(trimmed, 3);
    } catch (e) {
      this.seqError.textContent =
        e instanceof ParseError ? friendly(e) : "I couldn't read those moves.";
      return false;
    }
    if (moves.length > MAX_MOVES) {
      this.seqError.textContent = `That is more than ${String(MAX_MOVES)} moves. Try a shorter piece.`;
      return false;
    }
    this.seq = moves;
    this.states = [solved(3)];
    for (const m of moves)
      this.states.push(apply(this.states[this.states.length - 1] ?? solved(3), m));
    this.pos = 0;
    this.cube = this.states[0] ?? solved(3);
    this.paint(this.cube);
    this.refreshSeq();
    return true;
  }

  private async step(dir: 1 | -1): Promise<void> {
    if (this.busy) return;
    const i = dir === 1 ? this.pos : this.pos - 1;
    const m = this.seq[i];
    if (!m) return;
    const my = this.token; // load, reset and demos bump the token; stepping must not
    this.busy = true;
    this.refreshSeq();
    const target = this.states[this.pos + dir] ?? this.cube;
    const shown: Move = dir === 1 ? m : (invert([m])[0] ?? m);
    this.inflight = () => {
      this.pos += dir;
      this.cube = target;
    };
    try {
      await this.view.animate(shown, this.ms(), target);
    } catch {
      /* state below still advances */
    }
    if (my !== this.token) return;
    this.inflight = null;
    this.pos += dir;
    this.cube = target;
    this.busy = false;
    this.refreshSeq();
  }

  private async playAll(): Promise<void> {
    if (this.busy) return;
    if (this.pos >= this.seq.length) {
      this.pos = 0;
      this.cube = this.states[0] ?? solved(3);
      this.paint(this.cube);
    }
    const my = this.token;
    while (this.pos < this.seq.length && my === this.token) {
      await this.step(1);
      if (my !== this.token) return;
    }
  }

  private refreshSeq(): void {
    const total = this.seq.length;
    this.seqChips.replaceChildren();
    this.seq.forEach((m, i) => {
      const chip = el("span", "letters-chip", format([m], 3));
      chip.dataset["state"] = i < this.pos ? "done" : i === this.pos ? "next" : "todo";
      if (i === this.pos) chip.setAttribute("aria-current", "step");
      this.seqChips.append(chip, document.createTextNode(" "));
    });
    this.seqBack.disabled = this.busy || this.pos === 0;
    this.seqFwd.disabled = this.busy || this.pos >= total;
    this.seqPlay.disabled = this.busy || total === 0;
    const m = this.seq[this.pos];
    let words: string;
    if (total === 0)
      words = this.cleared
        ? "The sequence was cleared because you practised a turn. Press Show me to load it again."
        : "";
    else if (this.pos === 0 && m) words = `Next (move 1 of ${String(total)}): ${moveWords(m)}`;
    else if (m) words = `Done ${String(this.pos)} of ${String(total)}. Next: ${moveWords(m)}`;
    else
      words = `All ${String(total)} moves done. Press Step back to go through them again, or choose another sequence.`;
    if (this.seqWords.textContent !== words) this.seqWords.textContent = words;
  }

  /** For tests. */
  get state(): { pos: number; total: number } {
    return { pos: this.pos, total: this.seq.length };
  }
  get demoCube(): Cube {
    return this.cube;
  }
}
