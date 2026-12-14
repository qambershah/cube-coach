import { isSolved } from "../core/index.js";
import { el } from "./dom.js";
import { miniNet } from "./mininet.js";
import { EXPERIMENTS, MAX_MOVES, TURNS, cubeAfter, toHash } from "./sandbox.js";
import { tryControl, type TryOptions } from "./trycube.js";

const FACE_NAMES: Record<string, string> = {
  U: "top",
  R: "right",
  F: "front",
  D: "bottom",
  L: "left",
  B: "back",
};

function spoken(token: string): string {
  const way = token.endsWith("'")
    ? "anticlockwise"
    : token.endsWith("2")
      ? "half turn"
      : "clockwise";
  return `${token}: ${FACE_NAMES[token.charAt(0)] ?? ""} face, ${way}`;
}

export interface SandboxOptions extends TryOptions {
  /** The page address without any "#…" part, for share links. */
  readonly address?: () => string;
  readonly copy?: (text: string) => Promise<void>;
}

/** A cube of your own to turn freely: undo, redo, share the moves, or solve it back with the coach. */
export class SandboxPanel {
  readonly root = el("section", "sandbox");
  private done: string[] = [];
  private undone: string[] = [];
  private readonly figure = el("div", "sb-figure");
  private readonly movesEl = el("p", "sb-moves");
  private readonly status = el("p", "sb-status");
  private readonly notice = el("p", "sb-notice");
  private readonly linkBox = el("input", "sb-link");
  private readonly undo = el("button", "action", "Undo");
  private readonly redo = el("button", "action", "Redo");
  private readonly clear = el("button", "action", "Reset cube");
  private readonly share = el("button", "action", "Copy link");
  private readonly solve: ReturnType<typeof tryControl>;

  constructor(private readonly options: SandboxOptions = {}) {
    this.root.setAttribute("aria-label", "Make your own");
    this.status.setAttribute("role", "status");
    this.notice.setAttribute("role", "status");
    this.linkBox.readOnly = true;
    this.linkBox.hidden = true;
    this.linkBox.setAttribute("aria-label", "Link to your pattern");
    this.linkBox.addEventListener("focus", () => {
      this.linkBox.select();
    });

    const turns = el("div", "sb-turns");
    for (const t of TURNS) {
      const b = el("button", "sb-turn", t);
      b.type = "button";
      b.setAttribute("aria-label", spoken(t));
      b.addEventListener("click", () => {
        this.turn(t);
      });
      turns.append(b);
    }

    for (const b of [this.undo, this.redo, this.clear, this.share]) b.type = "button";
    this.undo.addEventListener("click", () => {
      const t = this.done.pop();
      if (t === undefined) return;
      this.undone.push(t);
      this.changed(this.undo);
    });
    this.redo.addEventListener("click", () => {
      const t = this.undone.pop();
      if (t === undefined) return;
      this.done.push(t);
      this.changed(this.redo);
    });
    this.clear.addEventListener("click", () => {
      this.done = [];
      this.undone = [];
      this.changed(this.clear);
    });
    this.share.addEventListener("click", () => {
      void this.copyLink();
    });
    this.solve = tryControl(
      "Solve this back",
      () => ({ cube: cubeAfter(this.done), name: "your pattern" }),
      options,
    );

    const tools = el("div", "sb-tools");
    tools.append(this.undo, this.redo, this.clear, this.share);

    const ideas = el("details", "sb-ideas");
    ideas.append(el("summary", undefined, "Experiments to try"));
    const list = el("ul");
    for (const x of EXPERIMENTS) {
      const li = el("li");
      const b = el("button", "action", `Try: ${x.title}`);
      b.type = "button";
      b.addEventListener("click", () => {
        this.load(x.moves.split(" "));
        this.notice.textContent = x.notice;
      });
      li.append(b, el("span", "sb-idea-moves", x.moves));
      list.append(li);
    }
    ideas.append(list);

    this.root.append(
      el("h3", "sb-title", "Make your own"),
      el(
        "p",
        undefined,
        "Turn a solved cube any way you like and see what appears. White starts on top, green faces you.",
      ),
      this.figure,
      turns,
      tools,
      this.linkBox,
      this.status,
      this.movesEl,
      ideas,
      this.notice,
      this.solve.root,
    );
    this.update();
  }

  /** Replaces the sandbox cube with these moves (already validated), e.g. from a link. */
  load(tokens: readonly string[]): void {
    this.done = tokens.slice(0, MAX_MOVES);
    this.undone = [];
    this.changed(null);
  }

  say(text: string): void {
    this.status.textContent = text;
  }

  /** Called when the tab is left. */
  leave(): void {
    this.solve.reset();
  }

  private turn(token: string): void {
    if (this.done.length >= MAX_MOVES) {
      this.say(`That is the most moves a pattern can hold (${String(MAX_MOVES)}).`);
      return;
    }
    this.done.push(token);
    this.undone = [];
    this.changed(null);
    this.say(`Turned ${spoken(token)}.`);
  }

  private changed(from: HTMLButtonElement | null): void {
    this.solve.reset();
    this.linkBox.hidden = true;
    this.status.textContent = "";
    this.notice.textContent = "";
    this.update();
    // A button that just switched itself off must not strand the keyboard.
    if (from?.disabled) this.root.querySelector<HTMLButtonElement>(".sb-turn")?.focus();
  }

  private update(): void {
    const cube = cubeAfter(this.done);
    const solvedNow = isSolved(cube);
    const n = this.done.length;
    this.figure.replaceChildren(
      miniNet(cube, solvedNow ? "Your cube: solved" : `Your cube after ${String(n)} moves`, null),
    );
    this.movesEl.textContent = n === 0 ? "No moves yet." : `Your moves: ${this.done.join(" ")}`;
    this.undo.disabled = n === 0;
    this.redo.disabled = this.undone.length === 0;
    this.clear.disabled = n === 0 && this.undone.length === 0;
    this.share.disabled = n === 0;
    this.solve.button.disabled = solvedNow;
  }

  private async copyLink(): Promise<void> {
    const address = this.options.address?.() ?? `${location.origin}${location.pathname}`;
    const link = `${address}${toHash(this.done)}`;
    this.linkBox.value = link;
    this.linkBox.hidden = false;
    try {
      const copy = this.options.copy ?? ((t: string) => navigator.clipboard.writeText(t));
      await copy(link);
      this.say("Link copied. It holds only the moves.");
    } catch {
      this.say("Copy the link from the box above. It holds only the moves.");
    }
  }
}
