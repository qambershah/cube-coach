// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { PATTERNS } from "../../src/ui/patterns.js";
import { isSolved, type Cube } from "../../src/core/index.js";
import { PatternsPanel, type PatternsOptions } from "../../src/ui/patternspanel.js";

function make(extra: PatternsOptions = {}): PatternsPanel {
  const p = new PatternsPanel({ ms: () => 0, ...extra });
  p.visible = true;
  document.body.append(p.root);
  return p;
}
const btn = (p: PatternsPanel, label: RegExp): HTMLButtonElement => {
  const b = [...p.root.querySelectorAll<HTMLButtonElement>("button")].find((x) =>
    label.test(x.textContent),
  );
  if (!b) throw new Error(`no button ${String(label)}`);
  return b;
};
const scrub = (p: PatternsPanel): HTMLInputElement => {
  const s = p.root.querySelector<HTMLInputElement>(".pat-scrub");
  if (!s) throw new Error("no scrubber");
  return s;
};

describe("patterns panel", () => {
  it("lists every pattern and shows no player until one is chosen", () => {
    const p = make();
    expect(p.root.querySelectorAll(".pat-pick")).toHaveLength(PATTERNS.length);
    expect(p.root.querySelector(".pat-controls")).toBeNull();
    p.root.remove();
  });

  it("is hidden outside its tab", () => {
    const p = new PatternsPanel();
    expect(p.root.hidden).toBe(true);
    p.visible = true;
    expect(p.root.hidden).toBe(false);
    p.visible = false;
    expect(p.root.hidden).toBe(true);
  });

  it("choosing a pattern shows its moves, steps through them and announces the end", () => {
    const p = make();
    btn(p, /^Checkerboard/).click();
    expect(btn(p, /^Checkerboard/).getAttribute("aria-pressed")).toBe("true");
    expect(p.root.querySelectorAll(".pat-moves .mv")).toHaveLength(6);
    expect(btn(p, /^Back one move/).disabled).toBe(true);
    btn(p, /^Forward one move/).click();
    expect(scrub(p).value).toBe("1");
    for (let i = 0; i < 5; i++) btn(p, /^Forward one move/).click();
    expect(p.root.querySelector(".pat-status")?.textContent).toMatch(
      /^Done: this is the Checkerboard/,
    );
    expect(btn(p, /^Forward one move/).disabled).toBe(true);
    expect(
      document.activeElement === document.body || p.root.contains(document.activeElement),
    ).toBe(true);
    p.root.remove();
  });

  it("plays to the end by itself and a manual move pauses it", async () => {
    const p = make();
    btn(p, /^Six spots/).click();
    btn(p, /^Play$/).click();
    await vi.waitFor(() => {
      expect(scrub(p).value).toBe(scrub(p).max);
    });
    btn(p, /^Start again/).click();
    btn(p, /^Play$/).click();
    btn(p, /^Forward one move/).click();
    expect(btn(p, /^Play$/)).toBeTruthy();
    const at = scrub(p).value;
    await new Promise((r) => setTimeout(r, 40));
    expect(scrub(p).value).toBe(at);
    p.root.remove();
  });

  it("keeps the loop of the current move after Pause and after leaving and returning to the tab", () => {
    const p = make();
    btn(p, /^Checkerboard/).click();
    const loop = p.root.querySelector<HTMLElement>(".loop");
    expect(loop?.hidden).toBe(false);
    btn(p, /^Play$/).click();
    expect(loop?.hidden).toBe(true); // hidden while playing
    btn(p, /^Pause$/).click();
    expect(loop?.hidden).toBe(false);
    p.visible = false;
    expect(loop?.hidden).toBe(true);
    p.visible = true;
    expect(loop?.hidden).toBe(false);
    p.root.remove();
  });

  it("every pattern button is a toggle from the start", () => {
    const p = make();
    for (const b of p.root.querySelectorAll(".pat-pick"))
      expect(b.getAttribute("aria-pressed")).toBe("false");
    p.root.remove();
  });

  it("switching to another pattern or tab stops playing", async () => {
    const p = make();
    btn(p, /^Stripes/).click();
    btn(p, /^Play$/).click();
    btn(p, /^Superflip/).click();
    expect(scrub(p).value).toBe("0");
    await new Promise((r) => setTimeout(r, 30));
    expect(scrub(p).value).toBe("0");
    p.visible = false;
    p.root.remove();
  });

  it("shows what to look for, open by default", () => {
    const p = make();
    btn(p, /^Cube in a cube/).click();
    const look = p.root.querySelector<HTMLDetailsElement>(".pat-look");
    expect(look?.open).toBe(true);
    expect(look?.textContent).toMatch(/2 by 2 block/);
    p.root.remove();
  });

  it("hands over the finished pattern cube straight away when nothing would be lost", () => {
    const got: { cube: Cube; name: string }[] = [];
    const p = make({
      needsConfirm: () => false,
      onTry: (cube, name) => got.push({ cube, name }),
    });
    btn(p, /^Checkerboard/).click();
    btn(p, /^Try to solve this pattern/).click();
    expect(got).toHaveLength(1);
    expect(got[0]?.name).toBe("Checkerboard");
    expect(isSolved(got[0]?.cube ?? { n: 3, f: new Uint8Array(54) })).toBe(false);
    p.root.remove();
  });

  it("asks first when the entered cube would be replaced, and Keep does nothing", () => {
    let handed = 0;
    const p = make({ needsConfirm: () => true, onTry: () => handed++ });
    btn(p, /^Superflip/).click();
    btn(p, /^Try to solve this pattern/).click();
    expect(handed).toBe(0);
    const box = p.root.querySelector<HTMLElement>(".pat-confirm");
    expect(box?.hidden).toBe(false);
    btn(p, /^Keep my cube/).click();
    expect(box?.hidden).toBe(true);
    expect(handed).toBe(0);
    btn(p, /^Try to solve this pattern/).click();
    btn(p, /^Yes, replace my cube/).click();
    expect(handed).toBe(1);
    p.root.remove();
  });
});
