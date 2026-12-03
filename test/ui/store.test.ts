import { describe, expect, it } from "vitest";
import { EMPTY, validate3 } from "../../src/core/index.js";
import {
  Store,
  centreIndex,
  clearAll,
  emptyCube,
  exampleState,
  initialState,
  isCentre,
  paint,
  resize,
  select,
  solvedState,
} from "../../src/ui/store.js";

describe("store", () => {
  it("starts empty with fixed centres on odd sizes only", () => {
    const s = initialState(3);
    expect(s.cube.f.filter((v) => v === EMPTY)).toHaveLength(48);
    for (let face = 0; face < 6; face++) expect(s.cube.f[centreIndex(3, face)]).toBe(face);
    expect(emptyCube(4).f.every((v) => v === EMPTY)).toBe(true);
    expect(isCentre(4, 21)).toBe(false);
  });
  it("paints with the selected colour but never changes a centre", () => {
    let s = select(initialState(3), 4);
    s = paint(s, 0);
    expect(s.cube.f[0]).toBe(4);
    const before = s;
    expect(paint(s, centreIndex(3, 2))).toBe(before); // unchanged object: nothing happened
    expect(paint(s, -1)).toBe(before);
    expect(paint(s, 9999)).toBe(before);
    expect(paint(s, 1.5)).toBe(before);
  });
  it("ignores unknown colours; resize and clear reset the cube", () => {
    const s = initialState(3);
    expect(select(s, 9)).toBe(s);
    expect(select(s, -1)).toBe(s);
    expect(resize(paint(s, 0), 5).cube.n).toBe(5);
    expect(resize(s, 3)).toBe(s);
    expect(clearAll(paint(s, 0)).cube.f[0]).toBe(EMPTY);
  });
  it("example states are valid cubes", () => {
    for (let seed = 1; seed < 20; seed++)
      expect(validate3(exampleState(initialState(3), seed).cube).ok).toBe(true);
    expect(validate3(solvedState(initialState(3)).cube).ok).toBe(true);
  });
  it("notifies subscribers only on real changes", () => {
    const store = new Store(initialState(3));
    let calls = 0;
    const off = store.subscribe(() => calls++);
    store.update((s) => paint(s, 0));
    store.update((s) => paint(s, 0)); // same colour, no change
    expect(calls).toBe(1);
    off();
    store.update((s) => select(s, 2));
    expect(calls).toBe(1);
  });
});
