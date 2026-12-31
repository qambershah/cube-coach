import { el } from "./dom.js";
import { READINGS, type Block } from "./readings.js";

function render(b: Block): HTMLElement {
  if ("p" in b) return el("p", undefined, b.p);
  if ("steps" in b) {
    const ol = el("ol", "read-steps");
    for (const s of b.steps) ol.append(el("li", undefined, s));
    return ol;
  }
  const row = el("p", "read-alg");
  row.append(el("code", undefined, b.alg), el("span", undefined, ` ${b.note}`));
  return row;
}

/** Short readings kept inside the app, so they work with no network. */
export class ReadPanel {
  readonly root = el("section", "read");
  private readonly items = new Map<string, HTMLDetailsElement>();

  constructor() {
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Read");
    this.root.append(
      el("h2", "read-title", "Read"),
      el(
        "p",
        undefined,
        "Short readings that work offline, with nothing to download. Open one at a time, or read them in order.",
      ),
    );
    for (const r of READINGS) {
      const d = el("details", "read-item");
      d.id = `read-${r.id}`;
      const sum = el("summary");
      sum.append(
        el("span", "read-name", r.title),
        " ",
        el("span", "read-meta", `${String(r.minutes)} min`),
      );
      d.append(sum, el("p", "read-sum", r.summary), ...r.blocks.map(render));
      this.items.set(r.id, d);
      this.root.append(d);
    }
  }

  set visible(on: boolean) {
    this.root.hidden = !on;
  }

  /** Opens one reading (and closes the others so the page stays short) and brings it into view. */
  open(id: string): void {
    const d = this.items.get(id);
    if (!d) return;
    for (const other of this.items.values()) other.open = other === d;
    d.querySelector("summary")?.focus();
    d.scrollIntoView({ block: "start" });
  }
}
