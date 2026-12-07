// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { solved, type Cube, type Move } from "../../src/core/index.js";
import { LoopPreview, type LoopView } from "../../src/ui/looppreview.js";

function fakeView(): LoopView & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    root: document.createElement("div"),
    render: () => {
      log.push("render");
    },
    animate: (m: Move) => {
      log.push(`animate ${String(m.face)}`);
      return Promise.resolve();
    },
  };
}
const MOVE: Move = { face: 1, lo: 1, hi: 1, turns: 1 };
const a: Cube = solved(3);
const b: Cube = solved(3);
const pauseBtn = (p: LoopPreview): HTMLButtonElement => {
  const x = p.root.querySelector("button");
  if (!x) throw new Error("no button");
  return x;
};

describe("LoopPreview", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the start, turns the layer, holds, then starts over", async () => {
    const v = fakeView();
    const p = new LoopPreview(v);
    p.show(a, MOVE, b, "Move 1 of 3", 450);
    expect(v.log).toEqual(["render"]);
    expect(p.root.textContent).toContain("Move 1 of 3");
    await vi.advanceTimersByTimeAsync(900);
    expect(v.log).toEqual(["render", "animate 1"]);
    await vi.advanceTimersByTimeAsync(1400);
    expect(v.log.slice(0, 3)).toEqual(["render", "animate 1", "render"]); // back to the start
    await vi.advanceTimersByTimeAsync(900);
    expect(v.log.filter((x) => x.startsWith("animate"))).toHaveLength(2); // and again
  });

  it("Pause stops it on the starting cube; Play resumes", async () => {
    const v = fakeView();
    const p = new LoopPreview(v);
    p.show(a, MOVE, b, "x", 450);
    expect(pauseBtn(p).textContent).toBe("Pause preview");
    pauseBtn(p).click();
    expect(pauseBtn(p).textContent).toBe("Play preview");
    expect(p.running).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(v.log.some((x) => x.startsWith("animate"))).toBe(false);
    pauseBtn(p).click();
    await vi.advanceTimersByTimeAsync(900);
    expect(v.log.some((x) => x.startsWith("animate"))).toBe(true);
  });

  it("does not start by itself when the device asks for reduced motion", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const v = fakeView();
    const p = new LoopPreview(v);
    p.show(a, MOVE, b, "x", 450);
    expect(pauseBtn(p).textContent).toBe("Play preview");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(v.log).toEqual(["render"]);
  });

  it("a new move replaces the old loop (no two loops at once) and clear() ends it", async () => {
    const v = fakeView();
    const p = new LoopPreview(v);
    p.show(a, MOVE, b, "one", 450);
    p.show(a, { ...MOVE, face: 2 }, b, "two", 450);
    await vi.advanceTimersByTimeAsync(900);
    expect(v.log.filter((x) => x.startsWith("animate"))).toEqual(["animate 2"]);
    p.clear();
    expect(p.root.hidden).toBe(true);
    const n = v.log.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(v.log).toHaveLength(n);
  });

  it("stops while the tab is in the background", async () => {
    const v = fakeView();
    const p = new LoopPreview(v);
    p.show(a, MOVE, b, "x", 450);
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(p.running).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(v.log.some((x) => x.startsWith("animate"))).toBe(false);
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(900);
    expect(v.log.some((x) => x.startsWith("animate"))).toBe(true);
  });
});
