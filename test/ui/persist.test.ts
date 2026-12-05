// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  applyAll,
  equals,
  nextStep,
  parse,
  randomState3,
  seededRng,
  solved,
} from "../../src/core/index.js";
import {
  CUBE_KEY,
  parseCube,
  persistCube,
  restoreState,
  serialiseCube,
  type CubeBacking,
} from "../../src/ui/persist.js";
import { emptyCube, exampleState, initialState, paint } from "../../src/ui/store.js";

function memory(): CubeBacking & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("saved cube", () => {
  it("round-trips every size, including empty stickers", () => {
    for (const n of [2, 3, 4, 5, 6, 7]) {
      for (const cube of [solved(n), emptyCube(n), exampleState(initialState(n), 3).cube]) {
        const back = parseCube(serialiseCube(cube));
        expect(back && equals(back, cube)).toBe(true);
      }
    }
  });
  it("restores a saved cube (and its size) on load, and starts empty when there is none", () => {
    const b = memory();
    expect(restoreState(b).cube.n).toBe(3);
    const cube = exampleState(initialState(5), 9).cube;
    expect(persistCube(cube, b)).toBe(true);
    const s = restoreState(b);
    expect(equals(s.cube, cube)).toBe(true);
    expect(s.doubt.size).toBe(0);
  });
  it("forgets the cube when it is blank again", () => {
    const b = memory();
    persistCube(solved(3), b);
    expect(b.data.has(CUBE_KEY)).toBe(true);
    persistCube(emptyCube(3), b);
    expect(b.data.has(CUBE_KEY)).toBe(false);
    const painted = paint({ ...initialState(3), selected: 1 }, 0).cube;
    persistCube(painted, b);
    expect(b.data.has(CUBE_KEY)).toBe(true);
  });
  it("rejects anything that is not exactly what we wrote", () => {
    const good = JSON.parse(serialiseCube(solved(3))) as { v: number; n: number; f: string };
    const bad: unknown[] = [
      "",
      "not json",
      "[]",
      "null",
      "5",
      { ...good, v: 2 },
      { ...good, n: 1 },
      { ...good, n: 8, f: "0".repeat(6 * 64) },
      { ...good, n: 3.5 },
      { ...good, n: "3" },
      { ...good, f: good.f.slice(1) },
      { ...good, f: good.f + "0" },
      { ...good, f: good.f.replace("0", "6") },
      { ...good, f: good.f.replace("0", "x") },
      { ...good, f: 123 },
      { ...good, f: good.f.slice(0, 4) + "5" + good.f.slice(5) }, // a moved centre
      { v: 1, n: 3 },
      { ...good, f: "0".repeat(100_000) },
    ];
    for (const x of bad) {
      expect(parseCube(typeof x === "string" ? x : JSON.stringify(x))).toBeNull();
    }
    expect(parseCube(JSON.stringify({ __proto__: { n: 3 }, v: 1 }))).toBeNull();
  });
  it("never throws: blocked, full or broken storage just means nothing is saved", () => {
    const boom: CubeBacking = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(restoreState(boom).cube.n).toBe(3);
    expect(persistCube(solved(3), boom)).toBe(false);
    expect(persistCube(solved(3), null)).toBe(false);
    expect(restoreState(null).cube.n).toBe(3);
    const junk = memory();
    junk.data.set(CUBE_KEY, "{{{");
    expect(restoreState(junk).cube.n).toBe(3);
  });
  it("keeps a cube that the guide has turned over (centres no longer in their starting places)", () => {
    for (const t of ["z2", "x", "y'", "x y", "z' x2"]) {
      const c = applyAll(solved(3), parse(t, 3));
      const back = parseCube(serialiseCube(c));
      expect(back && equals(back, c)).toBe(true);
    }
    // every cube reached while following the solver, including after the whole-cube turns
    let steps = 0;
    for (let seed = 0; seed < 25; seed++) {
      let c = randomState3(seededRng(seed));
      for (let i = 0; i < 40; i++) {
        const s = nextStep(c, 0);
        if (s.kind === "solved" || s.kind === "invalid") break;
        c = applyAll(c, s.moves);
        const back = parseCube(serialiseCube(c));
        expect(back && equals(back, c)).toBe(true);
        steps++;
      }
    }
    expect(steps).toBeGreaterThan(200);
  });
  it("still rejects centres that no whole-cube turn can produce", () => {
    const good = JSON.parse(serialiseCube(solved(3))) as { v: number; n: number; f: string };
    const swap = (f: string, a: number, b: number): string => {
      const arr = f.split("");
      [arr[a], arr[b]] = [arr[b] ?? "", arr[a] ?? ""];
      return arr.join("");
    };
    // swapping two centres is a mirror image of a cube, not a rotation
    const mirrored = swap(good.f, 4, 13);
    expect(parseCube(JSON.stringify({ ...good, f: mirrored }))).toBeNull();
    // two faces with the same centre colour
    const dup = `${good.f.slice(0, 13)}${good.f.charAt(4)}${good.f.slice(14)}`;
    expect(parseCube(JSON.stringify({ ...good, f: dup }))).toBeNull();
  });
});
