import { format, solved, type Cube } from "../core/index.js";
import { el } from "./dom.js";
import { LoopPreview } from "./looppreview.js";
import { arrowFor, miniNet } from "./mininet.js";
import { PATTERNS, playthrough, type Pattern } from "./patterns.js";
import { wordsFor } from "./words.js";

const SPEEDS = [
  { label: "Slow", ms: 1800 },
  { label: "Normal", ms: 1100 },
  { label: "Fast", ms: 550 },
] as const;

export interface PatternsOptions {
  /** Pause between moves while playing (tests pass 0). */
  readonly ms?: (speed: number) => number;
  readonly loop?: LoopPreview;
  /** Hands the pattern's cube over to be solved on the Learn page (the app decides how). */
  readonly onTry?: (cube: Cube, name: string) => void;
  /** True when the cube already entered would be lost, so we ask first. */
  readonly needsConfirm?: () => boolean;
}

/**
 * A gallery of classic patterns and a player for each: every move, in order, with play and pause, back and
 * forward, a scrubber and a loop of the move you are on. It has a cube of its own (it starts from solved),
 * so it never touches the cube entered on the Learn page.
 */
export class PatternsPanel {
  readonly root = el("section", "patterns");
  private readonly list = el("ul", "pat-list");
  private readonly view = el("div", "pat-view");
  private readonly live = el("p", "sr-only");
  private readonly loop: LoopPreview;
  private current: Pattern | null = null;
  private data: ReturnType<typeof playthrough> | null = null;
  private pos = 0;
  private playing = false;
  private token = 0;
  private speed = 1;
  private picks: HTMLButtonElement[] = [];
  private buttons: Record<string, HTMLButtonElement> = {};
  private scrub = el("input");
  private figure = el("div", "pat-figure");
  private movesEl = el("p", "pat-moves");
  private status = el("p", "pat-status");
  private confirmEl: HTMLElement | null = null;

  constructor(private readonly options: PatternsOptions = {}) {
    this.loop = options.loop ?? new LoopPreview();
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Patterns");
    this.live.setAttribute("role", "status");
    this.root.append(
      el("h2", "pat-title", "Patterns"),
      el(
        "p",
        undefined,
        "Make these looks on a real cube by turning it. Start from a solved cube with white on top and green facing you, then follow the moves.",
      ),
      this.list,
      this.view,
      this.live,
    );
    PATTERNS.forEach((p) => {
      const li = el("li");
      const b = el("button", "pat-pick");
      b.type = "button";
      b.setAttribute("aria-pressed", "false");
      b.append(el("span", "pat-name", p.name), " ", el("span", "pat-blurb", p.blurb));
      b.addEventListener("click", () => {
        this.select(p);
      });
      this.picks.push(b);
      li.append(b);
      this.list.append(li);
    });
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
    if (!on) {
      this.stop();
      if (this.confirmEl) this.confirmEl.hidden = true;
      this.loop.clear();
    } else this.update(); // the loop was cleared when the tab was left
  }

  /** Stops playback; the picture stays as it is (a pause must not make the loop vanish). */
  private stop(): void {
    this.token++;
    this.playing = false;
    this.refreshButtons();
    if (this.data) this.update();
  }

  private select(p: Pattern): void {
    this.stop();
    this.current = p;
    this.data = playthrough(p);
    this.pos = 0;
    this.picks.forEach((b, i) => {
      b.setAttribute("aria-pressed", String(PATTERNS[i]?.id === p.id));
    });
    this.buildView(p);
    this.update();
    this.live.textContent = `${p.name} chosen. ${String(this.data.moves.length)} moves.`;
  }

  private buildView(p: Pattern): void {
    if (!this.data) return;
    this.buttons = {};
    this.figure = el("div", "pat-figure");
    this.movesEl = el("p", "pat-moves");
    this.status = el("p", "pat-status");
    const words = el("details", "pat-words");
    words.append(el("summary", undefined, "Words instead of letters"));
    const ol = el("ol");
    for (const line of wordsFor(solved(3), this.data.moves).lines)
      ol.append(el("li", undefined, line));
    words.append(ol);

    const tryRow = el("div", "pat-try");
    const tryBtn = el("button", "action", "Try to solve this pattern");
    tryBtn.type = "button";
    const confirm = el("div", "pat-confirm");
    confirm.hidden = true;
    this.confirmEl = confirm;
    confirm.setAttribute("role", "group");
    confirm.setAttribute("aria-label", "Replace your cube?");
    const hand = (): void => {
      const end = this.data?.states[this.data.states.length - 1];
      if (end) this.options.onTry?.(end, p.name);
    };
    const yes = el("button", "action", "Yes, replace my cube");
    yes.type = "button";
    const no = el("button", "action", "Keep my cube");
    no.type = "button";
    yes.addEventListener("click", () => {
      confirm.hidden = true;
      hand();
    });
    no.addEventListener("click", () => {
      confirm.hidden = true;
      tryBtn.focus();
    });
    confirm.append(
      el(
        "p",
        undefined,
        "This puts the pattern on the Learn page, in place of the cube you entered there. You can put your cube back from the Learn page, but only until you reload the page.",
      ),
      yes,
      no,
    );
    tryBtn.addEventListener("click", () => {
      this.stop();
      if (this.options.needsConfirm?.() ?? false) {
        confirm.hidden = false;
        no.focus();
      } else hand();
    });
    tryRow.append(
      tryBtn,
      el(
        "p",
        "hint",
        "Solve it with the same coaching as on the Learn page: the steps, hints, Quiz me and the Solve map.",
      ),
      confirm,
    );

    const look = el("details", "pat-look");
    look.open = true;
    look.append(el("summary", undefined, "What to look for"), el("p", undefined, p.look));

    const controls = el("div", "pat-controls");
    const mk = (key: string, label: string, onClick: () => void): void => {
      const b = el("button", "action", label);
      b.type = "button";
      b.addEventListener("click", onClick);
      this.buttons[key] = b;
      controls.append(b);
    };
    mk("restart", "Start again", () => {
      this.manual(0);
    });
    mk("back", "Back one move", () => {
      this.manual(this.pos - 1);
    });
    mk("play", "Play", () => {
      this.togglePlay();
    });
    mk("fwd", "Forward one move", () => {
      this.manual(this.pos + 1);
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

    this.scrub = el("input", "pat-scrub");
    this.scrub.type = "range";
    this.scrub.min = "0";
    this.scrub.max = String(this.data.moves.length);
    this.scrub.setAttribute("aria-label", "Position in the pattern");
    this.scrub.addEventListener("input", () => {
      this.manual(Number(this.scrub.value));
    });

    this.view.replaceChildren(
      el("h3", "pat-h", p.name),
      el("p", undefined, p.blurb),
      look,
      this.status,
      this.figure,
      this.loop.root,
      this.movesEl,
      controls,
      this.scrub,
      words,
      tryRow,
    );
  }

  private update(): void {
    const d = this.data;
    const p = this.current;
    if (!d || !p) return;
    const total = d.moves.length;
    const at = d.states[this.pos];
    this.status.textContent =
      this.pos >= total
        ? `Done: this is the ${p.name} pattern.`
        : `Move ${String(this.pos + 1)} of ${String(total)}.`;
    this.figure.replaceChildren();
    if (at) {
      const m = d.moves[this.pos];
      const fig = el("figure", "compare-fig now");
      fig.append(
        miniNet(
          at,
          this.pos >= total
            ? `The ${p.name} pattern`
            : `Your cube before move ${String(this.pos + 1)} of ${String(total)}`,
          arrowFor(m),
        ),
        el("figcaption", undefined, this.pos >= total ? "Finished" : "Now"),
      );
      this.figure.append(fig);
      const next = d.states[this.pos + 1];
      // While playing, the next move starts before a loop turn could finish, so the loop waits for a pause.
      if (m && next && !this.playing) {
        this.loop.show(
          at,
          m,
          next,
          `Move ${String(this.pos + 1)} of ${String(total)}`,
          this.loopMs(),
        );
      } else this.loop.clear();
    }
    this.movesEl.replaceChildren(
      ...d.moves.map((m, i) => {
        const chip = el("span", "mv", format([m], 3));
        chip.dataset["state"] = i < this.pos ? "done" : i === this.pos ? "next" : "todo";
        return chip;
      }),
    );
    this.scrub.value = String(this.pos);
    this.scrub.setAttribute("aria-valuetext", `${String(this.pos)} of ${String(total)} moves done`);
    this.refreshButtons();
  }

  private loopMs(): number {
    return Math.max(this.options.ms?.(this.speed) ?? SPEEDS[this.speed]?.ms ?? 1100, 450);
  }

  private refreshButtons(): void {
    const total = this.data?.moves.length ?? 0;
    const set = (k: string, disabled: boolean): void => {
      const b = this.buttons[k];
      if (b) b.disabled = disabled;
    };
    set("restart", this.pos <= 0);
    set("back", this.pos <= 0);
    set("fwd", this.pos >= total);
    set("play", this.pos >= total && !this.playing);
    const play = this.buttons["play"];
    if (play) play.textContent = this.playing ? "Pause" : "Play";
    const active = document.activeElement;
    if (active instanceof HTMLButtonElement && active.disabled && this.root.contains(active))
      this.scrub.focus(); // a button that just switched itself off must not strand the keyboard
  }

  /** A move made by the person also stops playback, which would otherwise carry on from the new place. */
  private manual(to: number): void {
    if (this.playing) this.stop();
    this.goTo(to);
  }

  private goTo(to: number): void {
    const d = this.data;
    if (!d) return;
    this.pos = Math.max(0, Math.min(d.moves.length, to));
    this.update();
    if (this.pos >= d.moves.length && this.current)
      this.live.textContent = `Done: this is the ${this.current.name} pattern.`;
  }

  private togglePlay(): void {
    if (this.playing) {
      this.stop();
      return;
    }
    const d = this.data;
    if (!d || this.pos >= d.moves.length) return;
    this.playing = true;
    const my = ++this.token;
    this.loop.clear();
    this.refreshButtons();
    void this.run(my, d.moves.length);
  }

  private async run(my: number, total: number): Promise<void> {
    while (my === this.token && this.playing && this.pos < total) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, this.options.ms?.(this.speed) ?? SPEEDS[this.speed]?.ms ?? 1100);
      });
      if (my !== this.token) return;
      this.goTo(this.pos + 1);
    }
    if (my === this.token) {
      this.playing = false;
      this.refreshButtons();
    }
  }
}
