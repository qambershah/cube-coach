// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { apply, solved, type Move } from "../../src/core/index.js";
import { arrowFor, miniNet } from "../../src/ui/mininet.js";

const U: Move = { face: 0, lo: 1, hi: 1, turns: 1 };

describe("mini net", () => {
  it("draws one square per sticker and one outline per face, coloured from the cube", () => {
    for (const n of [2, 3, 5]) {
      const svg = miniNet(solved(n), "x", null);
      expect(svg.querySelectorAll("rect.st")).toHaveLength(6 * n * n);
      expect(svg.querySelectorAll("rect.face-edge")).toHaveLength(6);
      expect(svg.querySelector(".arrow")).toBeNull();
    }
    const c = apply(solved(3), U);
    const first = miniNet(c, "x", null).querySelector("rect.st");
    expect(first?.getAttribute("class")).toBe("st c0");
    // a clockwise U turn brings the right face's (red) top row onto the front face
    expect(miniNet(c, "x", null).querySelectorAll("rect.st")[18]?.getAttribute("class")).toBe(
      "st c1",
    );
  });
  it("is labelled for screen readers and has no inline style or script", () => {
    const svg = miniNet(solved(3), "Your cube now", { face: 1, turns: 3 });
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Your cube now");
    expect(svg.querySelectorAll("[style], script, [onclick]")).toHaveLength(0);
  });
  it("draws an arrow whose direction follows the turn, and a 2 for half turns", () => {
    const cw = miniNet(solved(3), "x", { face: 2, turns: 1 });
    const ccw = miniNet(solved(3), "x", { face: 2, turns: 3 });
    const half = miniNet(solved(3), "x", { face: 2, turns: 2 });
    const flag = (s: SVGSVGElement): string =>
      /A [\d.]+ [\d.]+ 0 1 (\d)/.exec(
        s.querySelector("path.arrow-line")?.getAttribute("d") ?? "",
      )?.[1] ?? "";
    expect(flag(cw)).toBe("1");
    expect(flag(ccw)).toBe("0");
    expect(cw.querySelector(".arrow-two")).toBeNull();
    expect(half.querySelector(".arrow-two")?.textContent).toBe("2");
    expect(flag(half)).toBe("1");
  });
  it("puts the arrow inside the face that turns, for every face", () => {
    for (let face = 0; face < 6; face++) {
      const svg = miniNet(solved(3), "x", { face, turns: 1 });
      const edge = svg.querySelectorAll("rect.face-edge")[face];
      const x = Number(edge?.getAttribute("x"));
      const y = Number(edge?.getAttribute("y"));
      const w = Number(edge?.getAttribute("width"));
      const d = svg.querySelector("path.arrow-line")?.getAttribute("d") ?? "";
      const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
      const [x0, y0] = [nums[0] ?? -1, nums[1] ?? -1];
      expect(x0).toBeGreaterThan(x);
      expect(x0).toBeLessThan(x + w);
      expect(y0).toBeGreaterThan(y);
      expect(y0).toBeLessThan(y + w);
    }
  });
  it("only draws arrows for single-face turns", () => {
    expect(arrowFor(U)).toEqual({ face: 0, turns: 1 });
    expect(arrowFor({ face: 0, lo: 1, hi: 3, turns: 1 })).toBeNull();
    expect(arrowFor({ face: 0, lo: 2, hi: 2, turns: 1 })).toBeNull();
    expect(arrowFor({ face: 0, lo: 1, hi: 2, turns: 1 })).toBeNull();
    expect(arrowFor(undefined)).toBeNull();
  });
});
