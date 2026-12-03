import { describe, expect, it } from "vitest";
import { applyAll, clone, parse, solved } from "../../src/core/index.js";
import { EDGE_STICKERS, CORNER_STICKERS } from "../../src/core/cubie3.js";
import { analyse } from "../../src/ui/messages.js";
import { emptyCube } from "../../src/ui/store.js";

describe("status messages", () => {
  it("empty, incomplete, ok", () => {
    expect(analyse(emptyCube(3)).kind).toBe("empty");
    const partial = emptyCube(3);
    partial.f[0] = 0;
    const st = analyse(partial);
    expect(st.kind).toBe("incomplete");
    expect(st.text).toMatch(/47 stickers/);
    expect(analyse(solved(3)).kind).toBe("ok");
    expect(analyse(applyAll(solved(3), parse("R U R' U'", 3))).kind).toBe("ok");
  });
  it("wrong colour counts name the colours", () => {
    const c = clone(solved(3));
    c.f[0] = 1; // a red sticker where white was
    const st = analyse(c);
    expect(st.kind).toBe("problem");
    expect(st.details.join(" ")).toMatch(/white: 8/);
    expect(st.details.join(" ")).toMatch(/red: 10/);
    expect(st.highlights).toContain(0); // and the piece check points at the sticker itself
    const big = clone(solved(4));
    big.f[0] = 1;
    expect(analyse(big).details.join(" ")).toMatch(/white: 15/);
  });
  it("impossible pieces highlight the stickers to check", () => {
    const c = clone(solved(3));
    const e = EDGE_STICKERS[3] as number[];
    c.f[e[0] as number] = 3; // U-B edge now yellow/blue: not a real edge pair next to white... check highlights
    const st = analyse(c);
    expect(st.kind).toBe("problem");
    expect(st.highlights.length).toBeGreaterThan(0);
    expect(st.details[0]).toMatch(/can't exist|appears twice|switched|swapped/);
  });
  it("a mirrored corner is explained as two swapped stickers", () => {
    const c = clone(solved(3));
    const k = CORNER_STICKERS[5] as number[];
    const a = c.f[k[0] as number] as number;
    c.f[k[0] as number] = c.f[k[1] as number] as number;
    c.f[k[1] as number] = a;
    const st = analyse(c);
    expect(st.details.join(" ")).toMatch(/mirror image/);
    expect(st.highlights).toEqual(k);
  });
  it("flip / twist / parity give advice without sticker highlights", () => {
    const c = clone(solved(3));
    const e = EDGE_STICKERS[3] as number[];
    const a = c.f[e[0] as number] as number;
    c.f[e[0] as number] = c.f[e[1] as number] as number;
    c.f[e[1] as number] = a;
    const st = analyse(c);
    expect(st.details.join(" ")).toMatch(/flipped/);
    expect(st.highlights).toEqual([]);
    expect(st.text).not.toMatch(/Highlighted/); // nothing is outlined, so don't promise it
  });
  it("other sizes check colour counts and say guidance is coming", () => {
    expect(analyse(solved(4)).kind).toBe("ok");
    expect(analyse(solved(4)).text).toMatch(/coming later/);
  });
});
