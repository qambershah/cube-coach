import { nextSuggestion } from "../stats/coach.js";
import { applyAll, solved } from "../core/index.js";
import { BADGES, earnedIds, newlyEarned } from "../stats/badges.js";
import { makeScramble, type Scramble } from "../stats/scramble.js";
import {
  averageOfLast,
  best,
  bestAverage,
  effective,
  forSize,
  formatSolve,
  formatTime,
  mean,
  type Penalty,
  type Solve,
} from "../stats/solves.js";
import {
  MAX_SOLVES,
  STORAGE_KEY,
  browserBacking,
  load,
  merge,
  parseSolves,
  save,
  serialise,
  type Backing,
} from "../stats/storage.js";
import { TimerMachine } from "../stats/timer.js";
import { CubeView } from "./cubeview.js";
import { el } from "./dom.js";

export interface TimerOptions {
  readonly backing?: Backing | null;
  readonly now?: () => number;
  readonly wallClock?: () => number;
  readonly random?: () => number;
}

const SIZES = [2, 3, 4, 5, 6, 7] as const;

/** Stopwatch with scrambles, statistics and badges. Everything is kept in this browser only. */
export class TimerPanel {
  readonly root = el("section", "timer");
  private readonly now: () => number;
  private readonly wall: () => number;
  private readonly random: () => number;
  private readonly backing: Backing | null;
  private readonly machine = new TimerMachine();
  private solves: Solve[];
  private n = 3;
  private scramble: Scramble;
  private frame = 0;
  private saveFailed = false;
  private idCounter = 0;

  private readonly face = el("button", "timer-face", "0.00");
  private readonly hint = el("p", "timer-hint");
  private readonly scrambleText = el("p", "timer-scramble");
  private readonly preview = new CubeView();
  private readonly after = el("div", "timer-after");
  private readonly stats = el("dl", "timer-stats");
  private readonly next = el("div", "timer-next");
  /** Opens another tab (set by the app). The suggestion only offers a button for tabs listed in `reachable`. */
  private goTo: ((mode: string, reading?: string) => void) | null = null;
  set onGo(fn: ((mode: string, reading?: string) => void) | null) {
    this.goTo = fn;
    this.renderNext(); // the suggestion was drawn before there was anywhere to go
  }
  reachable: ReadonlySet<string> = new Set(["learn", "timer", "read"]);
  private readonly history = el("ol", "timer-history");
  private readonly badges = el("ul", "timer-badges");
  private readonly announce = el("p", "sr-only");
  private readonly notice = el("p", "timer-notice");
  private readonly clearBtn = el("button", "action", "Clear all solves");
  private clearArmed = false;

  constructor(options: TimerOptions = {}) {
    this.now = options.now ?? ((): number => performance.now());
    this.wall = options.wallClock ?? ((): number => Date.now());
    this.random = options.random ?? Math.random;
    this.backing = options.backing === undefined ? browserBacking() : options.backing;
    this.solves = load(this.backing);
    this.scramble = makeScramble(this.n, this.random);

    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Timer");
    this.announce.setAttribute("role", "status");
    this.notice.setAttribute("role", "status");

    const sizeLabel = el("label", "timer-size", "Puzzle ");
    const size = el("select");
    size.setAttribute("aria-label", "Puzzle size for the timer");
    for (const n of SIZES) {
      const o = el("option", undefined, `${String(n)}x${String(n)}`);
      o.value = String(n);
      o.selected = n === this.n;
      size.append(o);
    }
    size.addEventListener("change", () => {
      this.n = Number(size.value);
      this.newScramble();
      this.renderStats();
    });
    sizeLabel.append(size);

    const newBtn = el("button", "action", "New scramble");
    newBtn.type = "button";
    newBtn.addEventListener("click", () => {
      this.newScramble();
      this.face.focus({ preventScroll: true });
    });
    const head = el("div", "timer-head");
    head.append(el("h2", "timer-title", "Timer"), sizeLabel);

    const scrambleBox = el("div", "timer-scramble-box");
    this.preview.root.classList.add("small");
    const left = el("div");
    left.append(
      el("p", "timer-label", "Scramble"),
      el(
        "p",
        "hint",
        "Start from a solved cube, white on top and green facing you, then do these moves.",
      ),
      this.scrambleText,
      newBtn,
    );
    scrambleBox.append(left, this.preview.root);

    this.face.type = "button";
    this.face.setAttribute("aria-describedby", "timer-hint");
    this.hint.id = "timer-hint";
    this.hint.textContent =
      "Hold the big button (or Space) until it turns green, then let go to start. Press it again to stop.";
    this.wireInput();
    this.wireInterruptions();
    // Another tab saved solves: merge them in instead of overwriting them on our next save.
    window.addEventListener("storage", (e) => {
      if (e.key !== STORAGE_KEY || e.newValue === null) return;
      const merged = merge(this.solves, parseSolves(e.newValue));
      if (merged.length === this.solves.length) return;
      this.solves = merged;
      this.renderStats();
    });

    this.clearBtn.type = "button";
    this.clearBtn.addEventListener("click", () => {
      if (!this.clearArmed) {
        this.clearArmed = true;
        this.clearBtn.textContent = "Really delete every solve? Press again";
        return;
      }
      this.clearArmed = false;
      this.clearBtn.textContent = "Clear all solves";
      this.solves = [];
      this.after.replaceChildren();
      this.persist();
      this.machine.reset();
      this.showTime();
      this.renderStats();
    });
    const exportBtn = el("button", "action", "Export solves");
    exportBtn.type = "button";
    exportBtn.addEventListener("click", () => {
      this.exportSolves();
    });
    const importLabel = el("label", "action file-action", "Import solves");
    const importInput = el("input");
    importInput.type = "file";
    importInput.accept = "application/json,.json";
    importInput.className = "sr-only";
    importInput.addEventListener("change", () => {
      void this.importFrom(importInput);
    });
    importLabel.append(importInput);
    const tools = el("div", "timer-tools");
    tools.append(exportBtn, importLabel, this.clearBtn);

    this.root.append(
      head,
      scrambleBox,
      this.face,
      this.hint,
      this.after,
      this.announce,
      this.notice,
      el("h3", "timer-sub", "Your times"),
      this.stats,
      this.next,
      this.history,
      el("h3", "timer-sub", "Badges"),
      this.badges,
      tools,
      el(
        "p",
        "hint",
        "Solves and badges are saved only in this browser. Export them to keep a copy.",
      ),
    );
    this.newScramble();
    this.renderStats();
    this.paint();
  }

  /** Show or hide the panel. */
  set visible(v: boolean) {
    this.root.hidden = !v;
    if (!v) {
      this.stopLoop();
      // Leaving the timer abandons any run in progress: it must not keep counting unseen.
      const s = this.machine.state;
      if (s === "running" || s === "holding" || s === "ready") {
        this.machine.reset();
        this.notice.textContent =
          "Timer stopped: the run was discarded because you left the timer.";
      }
      this.paint();
    } else {
      this.paint();
      this.face.focus({ preventScroll: true }); // so Space works straight away
    }
  }

  get count(): number {
    return this.solves.length;
  }

  // ---- input ----

  private wireInput(): void {
    this.face.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      this.face.setPointerCapture(e.pointerId);
      this.down();
    });
    const up = (e: PointerEvent): void => {
      if (!e.isPrimary) return;
      this.up();
    };
    this.face.addEventListener("contextmenu", (e) => {
      e.preventDefault(); // a long press must not open a menu over the timer
    });
    this.face.addEventListener("pointerup", up);
    this.face.addEventListener("pointercancel", (e) => {
      if (e.isPrimary) this.cancelHold();
    });
    document.addEventListener("keydown", (e) => {
      if (!this.isTimerKey(e) || this.root.hidden || !this.spaceApplies(e)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.down();
    });
    document.addEventListener("keyup", (e) => {
      if (!this.isTimerKey(e) || this.root.hidden || !this.spaceApplies(e)) return;
      e.preventDefault();
      this.up();
    });
  }

  /** Losing the page (focus lost, tab hidden) while holding must not arm or start anything. */
  private wireInterruptions(): void {
    const interrupt = (): void => {
      this.machine.cancel();
      if (this.machine.state !== "running") this.stopLoop();
      this.paint();
    };
    window.addEventListener("blur", interrupt);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) interrupt();
    });
  }

  /** Space, or Enter while the big button itself has focus (keyboard users expect both on a button). */
  private isTimerKey(e: KeyboardEvent): boolean {
    return e.code === "Space" || (e.code === "Enter" && e.target === this.face);
  }

  /** Space belongs to the timer unless the user is typing or on another control. */
  private spaceApplies(e: KeyboardEvent): boolean {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return true;
    if (t === this.face || t === document.body) return true;
    return !(
      t.isContentEditable ||
      ["INPUT", "SELECT", "TEXTAREA", "BUTTON", "SUMMARY", "A"].includes(t.tagName)
    );
  }

  private down(): void {
    const finished = this.machine.press(this.now());
    if (finished !== null) this.finish(finished);
    else this.startLoop();
    this.paint();
  }

  private up(): void {
    this.machine.release(this.now());
    this.paint();
    if (this.machine.state === "running") this.startLoop();
    else this.stopLoop();
  }

  private cancelHold(): void {
    this.machine.cancel();
    this.stopLoop();
    this.paint();
  }

  // ---- display ----

  private startLoop(): void {
    if (this.frame !== 0) return;
    const step = (): void => {
      this.machine.tick(this.now());
      this.paint();
      const s = this.machine.state;
      this.frame =
        s === "running" || s === "holding" || s === "ready" ? requestAnimationFrame(step) : 0;
    };
    this.frame = requestAnimationFrame(step);
  }

  private stopLoop(): void {
    if (this.frame !== 0) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private paint(): void {
    this.showTime();
    const state = this.machine.state;
    this.face.dataset["state"] = state;
    const label: Record<string, string> = {
      idle: "Timer. Hold to get ready.",
      holding: "Keep holding until it is ready.",
      ready: "Ready. Let go to start.",
      running: "Running. Press to stop.",
      stopped: "Stopped. Hold to get ready for the next solve.",
    };
    this.face.setAttribute("aria-label", `${label[state] ?? "Timer"} ${this.face.textContent}`);
  }

  private showTime(): void {
    const s = this.machine.state;
    const text =
      s === "idle" && this.machine.elapsed(this.now()) === 0
        ? "0.00"
        : formatTime(this.machine.elapsed(this.now()));
    if (this.face.textContent !== text) this.face.textContent = text;
  }

  // ---- solves ----

  private newScramble(): void {
    this.scramble = makeScramble(this.n, this.random);
    this.scrambleText.textContent = this.scramble.text;
    this.preview.render(applyAll(solved(this.n), this.scramble.moves), new Set());
  }

  private nextId(): string {
    this.idCounter++;
    return `${String(this.wall())}-${String(Math.floor(this.random() * 1e9))}-${String(this.idCounter)}`;
  }

  private finish(ms: number): void {
    this.stopLoop();
    const before = this.solves;
    const solve: Solve = {
      id: this.nextId(),
      ms: Math.round(ms),
      n: this.n,
      at: this.wall(),
      scramble: this.scramble.text,
      penalty: "none",
    };
    this.solves = [...before, solve].slice(-MAX_SOLVES);
    this.persist();
    const prevBest = best(forSize(before, this.n));
    const pb = prevBest === null || effective(solve) < prevBest;
    const earned = newlyEarned(before, this.solves);
    this.announce.textContent = `Solve ${String(this.solves.length)}: ${formatSolve(solve)}.${pb ? " New personal best!" : ""}${earned.length ? ` Badge earned: ${earned.map((b) => b.title).join(", ")}.` : ""}`;
    this.newScramble();
    this.renderStats();
    this.renderAfter(
      solve,
      pb,
      earned.map((b) => b.title),
    );
  }

  private last(): Solve | undefined {
    return this.solves[this.solves.length - 1];
  }

  private setPenalty(id: string, p: Penalty): void {
    const i = this.solves.findIndex((s) => s.id === id);
    const target = this.solves[i];
    if (!target) return;
    const updated: Solve = { ...target, penalty: target.penalty === p ? "none" : p };
    this.solves = [...this.solves.slice(0, i), updated, ...this.solves.slice(i + 1)];
    this.persist();
    this.renderStats();
    this.renderAfter(updated, false, []);
    this.face.focus({ preventScroll: true });
  }

  private deleteSolve(id: string): void {
    if (!this.solves.some((s) => s.id === id)) return;
    this.solves = this.solves.filter((s) => s.id !== id);
    this.persist();
    this.machine.reset();
    this.paint();
    this.renderStats();
    this.after.replaceChildren();
  }

  private persist(): void {
    this.saveFailed = !save(this.solves, this.backing);
    this.notice.textContent = this.saveFailed
      ? "Your browser isn't letting this page save, so your solves will be lost when you close it. Use Export to keep a copy."
      : "";
  }

  private renderAfter(last: Solve, pb: boolean, badges: readonly string[]): void {
    this.after.replaceChildren();
    const line = el("p", "timer-result", `${formatSolve(last)}${pb ? " · personal best!" : ""}`);
    this.after.append(line);
    if (badges.length)
      this.after.append(el("p", "timer-badge-new", `Badge earned: ${badges.join(", ")}`));
    const row = el("div", "guide-controls");
    const mk = (label: string, fn: () => void): void => {
      const b = el("button", "action", label);
      b.type = "button";
      b.addEventListener("click", fn);
      row.append(b);
    };
    mk(last.penalty === "+2" ? "Remove +2" : "+2", () => {
      this.setPenalty(last.id, "+2");
    });
    mk(last.penalty === "dnf" ? "Remove DNF" : "DNF", () => {
      this.setPenalty(last.id, "dnf");
    });
    mk("Delete", () => {
      this.deleteSolve(last.id);
    });
    this.after.append(row);
  }

  /** "What next?" from the saved 3x3 times: shown only for 3x3, where the app can teach. */
  private renderNext(): void {
    if (this.n !== 3) {
      this.next.replaceChildren();
      return;
    }
    const s = nextSuggestion(this.solves);
    const box = el("p", "timer-next-text", s.text);
    this.next.replaceChildren(el("h3", "timer-sub", "What next?"), box);
    const target = s.target;
    if (target !== null && this.reachable.has(target) && this.goTo) {
      const go = this.goTo;
      const b = el("button", "action", s.label);
      b.type = "button";
      b.addEventListener("click", () => {
        go(target, s.reading);
      });
      this.next.append(b);
    }
  }

  private renderStats(): void {
    const mine = forSize(this.solves, this.n);
    const row = (label: string, value: string): HTMLElement[] => [
      el("dt", undefined, label),
      el("dd", undefined, value),
    ];
    // "—" when there simply isn't enough data yet; "DNF" when there is but there's no valid time.
    const show = (value: number | null, enough: boolean): string =>
      enough ? formatTime(value) : "—";
    this.stats.replaceChildren(
      ...row("Solves", String(mine.length)),
      ...row("Best", show(best(mine), mine.length > 0)),
      ...row("Mean", show(mean(mine), mine.length > 0)),
      ...row("Average of 5", show(averageOfLast(mine, 5), mine.length >= 5)),
      ...row("Average of 12", show(averageOfLast(mine, 12), mine.length >= 12)),
      ...row("Best average of 5", show(bestAverage(mine, 5), mine.length >= 5)),
    );
    this.renderNext();
    const recent = mine.slice(-15).reverse();
    this.history.replaceChildren(
      ...recent.map((s) => {
        const li = el("li", undefined, formatSolve(s));
        li.title = s.scramble;
        return li;
      }),
    );
    const got = earnedIds(this.solves);
    this.badges.replaceChildren(
      ...BADGES.map((b) => {
        const li = el("li", "badge");
        li.dataset["earned"] = String(got.has(b.id));
        li.append(el("strong", undefined, b.title), el("span", undefined, b.how));
        li.setAttribute(
          "aria-label",
          `${b.title}: ${got.has(b.id) ? "earned" : "not yet"}. ${b.how}`,
        );
        return li;
      }),
    );
  }

  // ---- export / import ----

  private exportSolves(): void {
    const blob = new Blob([serialise(this.solves)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = el("a");
    a.href = url;
    a.download = "cube-coach-solves.json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 10_000);
  }

  private async importFrom(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 5_000_000) {
      this.notice.textContent = "That file is too big to be a solves export.";
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      this.notice.textContent = "That file couldn't be read.";
      return;
    }
    const incoming = parseSolves(text);
    if (incoming.length === 0) {
      this.notice.textContent = "No solves were found in that file.";
      return;
    }
    const before = this.solves.length;
    this.solves = merge(this.solves, incoming);
    this.after.replaceChildren();
    this.persist();
    this.renderStats();
    if (!this.saveFailed)
      this.notice.textContent = `Imported ${String(this.solves.length - before)} new solve${this.solves.length - before === 1 ? "" : "s"}.`;
  }
}
