import { ChallengeGame, MAX_HINTS } from "../challenge/game.js";
import { format, parse, type Cube, type Move } from "../core/index.js";
import { makeScramble } from "../stats/scramble.js";
import {
  HINT_PENALTY_MS,
  bestScore,
  loadResults,
  saveResults,
  scoreOf,
  type ChallengeResult,
} from "../stats/challenge.js";
import { formatTime } from "../stats/solves.js";
import { browserBacking, type Backing } from "../stats/storage.js";
import { CubeView } from "./cubeview.js";
import { el } from "./dom.js";
import type { StepView } from "./tips.js";

export interface ChallengeOptions {
  readonly backing?: Backing | null;
  readonly now?: () => number;
  readonly wallClock?: () => number;
  readonly random?: () => number;
  /** Milliseconds per quarter turn animation (0 = instant). */
  readonly turnMs?: number;
}

const FACE_LABELS: Record<string, string> = {
  U: "top",
  R: "right",
  F: "front",
  D: "bottom",
  L: "left",
  B: "back",
};
const ROTATION_NAMES: Record<string, string> = {
  x: "tip towards you or away (like the right face)",
  y: "spin left or right (like the top face)",
  z: "roll sideways (like the front face)",
};

/** A virtual 3x3 to solve against the clock, with a few costly hints. */
export class ChallengePanel {
  readonly root = el("section", "challenge");
  private readonly now: () => number;
  private readonly wall: () => number;
  private readonly random: () => number;
  private readonly backing: Backing | null;
  private readonly turnMs: number;
  private readonly view = new CubeView();
  private game: ChallengeGame;
  private results: ChallengeResult[];
  /** Turns still to be shown on screen. The game state is already up to date; this is only the animation. */
  private queue: { m: Move; next: Cube }[] = [];
  private busy = false;
  private frame = 0;
  private generation = 0;
  private idCounter = 0;

  private readonly scrambleText = el("p", "challenge-scramble");
  private readonly clock = el("p", "challenge-clock", "0.00");
  private readonly stats = el("p", "challenge-stats");
  private readonly newBtn = el("button", "action", "New challenge");
  private readonly hintBtn = el("button", "action", "");
  private readonly hintBox = el("div", "challenge-hint");
  private readonly resultBox = el("div", "challenge-result");
  private readonly announce = el("p", "sr-only");
  private readonly notice = el("p", "challenge-notice");
  private readonly turnButtons: HTMLButtonElement[] = [];

  constructor(options: ChallengeOptions = {}) {
    this.now = options.now ?? ((): number => performance.now());
    this.wall = options.wallClock ?? ((): number => Date.now());
    this.random = options.random ?? Math.random;
    this.backing = options.backing === undefined ? browserBacking() : options.backing;
    this.turnMs =
      options.turnMs ??
      (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches
        ? 0
        : 180);
    this.results = loadResults(this.backing);
    this.game = this.newGame();

    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Challenge");
    this.announce.setAttribute("role", "status");
    this.notice.setAttribute("role", "status");
    this.view.root.classList.add("challenge-view");

    const head = el("div", "challenge-head");
    head.append(el("h2", "challenge-title", "Challenge"));
    const newBtn = this.newBtn;
    newBtn.type = "button";
    newBtn.addEventListener("click", () => {
      this.restart();
    });
    head.append(newBtn);

    this.hintBtn.type = "button";
    this.hintBtn.addEventListener("click", () => {
      this.useHint();
    });

    const layers = el("div", "challenge-keys");
    layers.setAttribute("role", "group");
    layers.setAttribute("aria-label", "Turn a layer");
    for (const f of ["U", "R", "F", "D", "L", "B"]) {
      for (const suffix of ["", "'"]) {
        const label = `${f}${suffix}`;
        const b = el("button", "key", label);
        b.type = "button";
        b.setAttribute(
          "aria-label",
          `${label}, ${FACE_LABELS[f] ?? f} layer ${suffix ? "anticlockwise" : "clockwise"}`,
        );
        b.addEventListener("click", () => {
          this.press(label);
        });
        this.turnButtons.push(b);
        layers.append(b);
      }
    }
    const rotations = el("div", "challenge-keys");
    rotations.setAttribute("role", "group");
    rotations.setAttribute("aria-label", "Turn the whole cube (free, the clock ignores these)");
    for (const r of ["x", "y", "z"]) {
      for (const suffix of ["", "'"]) {
        const label = `${r}${suffix}`;
        const b = el("button", "key alt", label);
        b.type = "button";
        b.setAttribute(
          "aria-label",
          `${label}, whole cube: ${ROTATION_NAMES[r] ?? ""}${suffix ? ", reversed" : ""}`,
        );
        b.addEventListener("click", () => {
          this.press(label);
        });
        this.turnButtons.push(b);
        rotations.append(b);
      }
    }

    const hud = el("div", "challenge-hud");
    hud.append(this.clock, this.stats, this.hintBtn);
    const play = el("div", "challenge-play");
    play.append(this.view.root, hud);

    this.root.append(
      head,
      el(
        "p",
        "hint",
        "Solve the scrambled cube as fast as you can. The clock starts on your first layer turn. Keys: u r f d l b (hold Shift for the reverse), x y z turn the whole cube. Each hint adds 10 seconds and shows the next step (a 2 means press it twice); you get three. Looking at the cube before your first turn is free.",
      ),
      el("p", "challenge-label", "Scramble"),
      this.scrambleText,
      play,
      this.hintBox,
      el("p", "challenge-label", "Turn a layer"),
      layers,
      el("p", "challenge-label", "Turn the whole cube (free)"),
      rotations,
      this.resultBox,
      this.announce,
      this.notice,
    );
    this.wireKeys();
    this.show();
  }

  /** Show or hide the panel. Hiding abandons the run in progress. */
  set visible(v: boolean) {
    this.root.hidden = !v;
    if (v) {
      // Put focus inside the panel so the letter keys work straight after choosing the tab.
      this.root.tabIndex = -1;
      this.root.focus({ preventScroll: true });
    }
    if (!v) {
      if (this.game.started && !this.game.finished) {
        this.notice.textContent = "Challenge abandoned because you left it.";
        this.restart(false);
      }
      this.stopLoop();
    }
  }

  private newGame(): ChallengeGame {
    for (;;) {
      const moves = makeScramble(3, this.random).moves;
      try {
        return new ChallengeGame(moves, this.now);
      } catch {
        /* the (very unlikely) scramble left it solved: draw another */
      }
    }
  }

  private restart(clearNotice = true): void {
    this.generation++;
    this.queue = [];
    this.busy = false;
    this.stopLoop();
    this.game = this.newGame();
    if (clearNotice) this.notice.textContent = "";
    this.hintBox.replaceChildren();
    this.resultBox.replaceChildren();
    this.show();
  }

  private show(): void {
    this.scrambleText.textContent = format(this.game.scramble, 3);
    this.view.render(this.game.cube, new Set());
    this.updateHud();
  }

  private updateHud(): void {
    const g = this.game;
    this.clock.textContent = formatTime(g.elapsed());
    const best = bestScore(this.results);
    this.stats.textContent = `Moves ${String(g.moveCount)} · Hints used ${String(g.hintsUsed)}/${String(MAX_HINTS)} · Best score ${best === null ? "—" : formatTime(best)}`;
    this.hintBtn.textContent = `Hint (${String(g.hintsLeft)} left, +${String(HINT_PENALTY_MS / 1000)}s each)`;
    this.hintBtn.disabled = g.hintsLeft <= 0 || g.finished;
    for (const b of this.turnButtons) b.disabled = g.finished;
  }

  // ---- input ----

  private wireKeys(): void {
    document.addEventListener("keydown", (e) => {
      if (this.root.hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing)
        return;
      // Plain letters are shortcuts only when nothing else is being typed into or operated.
      const t = e.target;
      if (t instanceof HTMLElement && t !== document.body && !this.root.contains(t)) return;
      if (
        t instanceof HTMLElement &&
        (["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName) || t.isContentEditable)
      )
        return;
      const lower = e.key.toLowerCase();
      if (!/^[urfdlbxyz]$/.test(lower)) return;
      e.preventDefault();
      const letter = "xyz".includes(lower) ? lower : lower.toUpperCase();
      this.press(letter + (e.shiftKey ? "'" : "")); // Shift = the reverse turn (works with Caps Lock on too)
    });
  }

  /** `label` is notation: U, R', x, ... The game moves at once (so the clock is exact); the picture catches up. */
  private press(label: string): void {
    const m = parse(label, 3)[0];
    if (!m || !this.game.turn(m)) return;
    this.queue.push({ m, next: this.game.cube });
    this.startLoop();
    this.updateHud();
    if (this.game.finished) this.finish();
    void this.drain();
  }

  /** Show the queued turns one after another; a backlog is shown instantly so the picture never lags far behind. */
  private async drain(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const mine = this.generation;
    while (this.queue.length > 0 && mine === this.generation) {
      const item = this.queue.shift();
      if (!item) break;
      try {
        await this.view.animate(item.m, this.queue.length > 0 ? 0 : this.turnMs, item.next);
      } catch {
        /* the picture failed; the game state is still right */
      }
    }
    if (mine === this.generation) this.busy = false;
  }

  private useHint(): void {
    const v = this.game.hint();
    if (!v) return;
    this.updateHud();
    this.renderHint(v);
    if (this.game.hintsLeft <= 0) {
      this.hintBox.tabIndex = -1;
      this.hintBox.focus(); // the Hint button just became disabled; keep focus somewhere useful
    }
  }

  private renderHint(v: StepView): void {
    this.hintBox.replaceChildren();
    if (v.kind === "none" || v.kind === "solved") return;
    const tip =
      v.kind === "turn"
        ? "This one is free: turn the whole cube with the x y z keys or buttons, as shown, so it is held the way the next step expects (white on the bottom, keep green facing you)."
        : v.tip;
    this.hintBox.append(
      el("strong", undefined, v.title),
      el("p", undefined, tip),
      el("p", "guide-moves", v.notation),
    );
    this.announce.textContent = `Hint: ${v.title}. ${tip} Moves: ${v.notation}`;
  }

  // ---- clock + result ----

  private startLoop(): void {
    if (this.frame !== 0) return;
    const step = (): void => {
      this.clock.textContent = formatTime(this.game.elapsed());
      this.frame = this.game.started && !this.game.finished ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    if (this.frame !== 0) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private finish(): void {
    this.stopLoop();
    const g = this.game;
    const result: ChallengeResult = {
      id: `${String(this.wall())}-${String(Math.floor(this.random() * 1e9))}-${String(++this.idCounter)}`,
      ms: Math.round(g.elapsed()),
      hints: g.hintsUsed,
      moves: g.moveCount,
      at: this.wall(),
    };
    const before = bestScore(this.results);
    this.results = [...this.results, result];
    const saved = saveResults(this.results, this.backing);
    const record = before === null || scoreOf(result) < before;
    this.updateHud();
    this.resultBox.replaceChildren(
      el(
        "p",
        "challenge-result-line",
        `Solved in ${formatTime(result.ms)}${result.hints ? ` + ${String((result.hints * HINT_PENALTY_MS) / 1000)}s for hints = ${formatTime(scoreOf(result))}` : ""}`,
      ),
      el(
        "p",
        undefined,
        `${String(result.moves)} moves${record ? " · new best score!" : ""}${result.hints === 0 ? " · no hints used" : ""}`,
      ),
    );
    if (!saved) this.notice.textContent = "Your browser isn't letting this page save results.";
    this.newBtn.focus(); // all the turn buttons just became disabled
    this.announce.textContent = `Solved! Score ${formatTime(scoreOf(result))}${record ? ", a new best" : ""}.`;
  }
}
