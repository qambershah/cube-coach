import type { Cube } from "../core/index.js";
import { el } from "./dom.js";
import { NET_COLUMNS, NET_ROWS, netCell } from "./layout.js";
import { FACE_NAMES, colourLetter, colourName } from "./palette.js";
import { isCentre } from "./store.js";

const TAB_LABELS = ["Top", "Right", "Front", "Bottom", "Left", "Back"] as const;

/**
 * The unfolded cube: one button per sticker. Tap to paint with the selected colour.
 * On narrow screens, bigger cubes show one face at a time (face tabs) so stickers stay easy to tap.
 */
export class NetView {
  readonly root = el("div", "net-wrap");
  private readonly grid = el("div", "net");
  private readonly tabs = el("div", "net-tabs");
  private readonly tabButtons: HTMLButtonElement[] = [];
  private n = 0;
  private active = 2;
  private buttons: HTMLButtonElement[] = [];
  private last: Uint8Array | null = null;
  private lastMarks: ReadonlySet<number> = new Set();
  private lastFocus: ReadonlySet<number> = new Set();

  constructor(private readonly onTap: (index: number) => void) {
    this.tabs.setAttribute("role", "group");
    this.tabs.setAttribute("aria-label", "Face to show");
    TAB_LABELS.forEach((label, face) => {
      const b = el("button", "tab", label);
      b.type = "button";
      b.addEventListener("click", () => {
        this.active = face;
        this.syncTabs();
      });
      this.tabButtons.push(b);
      this.tabs.append(b);
    });
    this.root.append(this.tabs, this.grid);
    this.grid.addEventListener("click", (e) => {
      const target = e.target;
      if (target instanceof HTMLElement) {
        const b = target.closest<HTMLButtonElement>("button.sticker");
        if (b?.dataset["i"] !== undefined) this.onTap(Number(b.dataset["i"]));
      }
    });
  }

  private syncTabs(): void {
    this.grid.dataset["active"] = String(this.active);
    this.tabButtons.forEach((b, face) => {
      b.setAttribute("aria-pressed", String(face === this.active));
    });
  }

  private build(n: number): void {
    this.n = n;
    this.last = null;
    this.active = 2;
    this.grid.replaceChildren();
    this.grid.style.setProperty("--cols", String(NET_COLUMNS(n)));
    this.grid.style.setProperty("--rows", String(NET_ROWS(n)));
    this.grid.style.setProperty("--n", String(n));
    this.grid.classList.toggle("big", n >= 4);
    this.grid.classList.toggle("huge", n >= 7);
    this.root.classList.toggle("big", n >= 4);
    this.root.classList.toggle("huge", n >= 7);
    this.buttons = [];
    for (let face = 0; face < 6; face++)
      for (let row = 0; row < n; row++)
        for (let col = 0; col < n; col++) {
          const b = el("button", "sticker");
          b.type = "button";
          b.dataset["i"] = String(face * n * n + row * n + col);
          b.dataset["f"] = String(face);
          const cell = netCell(n, face, row, col);
          b.style.setProperty("--r", String(cell.row));
          b.style.setProperty("--c", String(cell.col));
          b.style.setProperty("--fr", String(row + 1));
          b.style.setProperty("--fc", String(col + 1));
          this.buttons.push(b);
          this.grid.append(b);
        }
    this.syncTabs();
  }

  render(
    cube: Cube,
    highlights: ReadonlySet<number>,
    focus: ReadonlySet<number> = new Set(),
  ): void {
    if (cube.n !== this.n) this.build(cube.n);
    const n = cube.n;
    const prev = this.last;
    this.buttons.forEach((b, i) => {
      const c = cube.f[i] ?? 255;
      const marked = highlights.has(i);
      const focused = focus.has(i);
      if (
        prev &&
        prev[i] === c &&
        this.lastMarks.has(i) === marked &&
        this.lastFocus.has(i) === focused
      )
        return;
      b.dataset["c"] = String(c);
      b.textContent = colourLetter(c);
      b.classList.toggle("bad", marked);
      b.classList.toggle("focus", focused);
      const locked = isCentre(n, i);
      b.classList.toggle("locked", locked);
      b.disabled = locked;
      const face = FACE_NAMES[Math.floor(i / (n * n))] ?? "?";
      const within = i % (n * n);
      b.setAttribute(
        "aria-label",
        `${face} face, row ${String(Math.floor(within / n) + 1)}, column ${String((within % n) + 1)}: ${colourName(c)}${locked ? " (centre, fixed)" : ""}`,
      );
    });
    this.last = cube.f.slice();
    this.lastMarks = new Set(highlights);
    this.lastFocus = new Set(focus);
  }
}
