import type { Cube } from "../core/index.js";
import { el } from "./dom.js";
import { NET_COLUMNS, NET_ROWS, netCell } from "./layout.js";
import { FACE_NAMES, colourLetter, colourName } from "./palette.js";
import { isCentre } from "./store.js";

/** The unfolded cube: one button per sticker. Tap to paint with the selected colour. */
export class NetView {
  readonly root = el("div", "net");
  private n = 0;
  private buttons: HTMLButtonElement[] = [];

  constructor(private readonly onTap: (index: number) => void) {
    this.root.addEventListener("click", (e) => {
      const target = e.target;
      if (target instanceof HTMLElement) {
        const b = target.closest<HTMLButtonElement>("button.sticker");
        if (b?.dataset["i"] !== undefined) this.onTap(Number(b.dataset["i"]));
      }
    });
  }

  private build(n: number): void {
    this.n = n;
    this.root.replaceChildren();
    this.root.style.setProperty("--cols", String(NET_COLUMNS(n)));
    this.root.style.setProperty("--rows", String(NET_ROWS(n)));
    this.buttons = [];
    for (let face = 0; face < 6; face++)
      for (let row = 0; row < n; row++)
        for (let col = 0; col < n; col++) {
          const b = el("button", "sticker");
          b.type = "button";
          b.dataset["i"] = String(face * n * n + row * n + col);
          const cell = netCell(n, face, row, col);
          b.style.gridRow = String(cell.row);
          b.style.gridColumn = String(cell.col);
          this.buttons.push(b);
          this.root.append(b);
        }
  }

  render(cube: Cube, highlights: ReadonlySet<number>): void {
    if (cube.n !== this.n) this.build(cube.n);
    const n = cube.n;
    this.buttons.forEach((b, i) => {
      const c = cube.f[i] ?? 255;
      b.dataset["c"] = String(c);
      b.textContent = colourLetter(c);
      b.classList.toggle("bad", highlights.has(i));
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
  }
}
