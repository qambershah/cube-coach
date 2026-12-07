// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  apply,
  applyAll,
  equals,
  parse,
  solved,
  type Cube,
  type Move,
} from "../../src/core/index.js";
import { LettersPanel, moveWords } from "../../src/ui/letterspanel.js";

const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const btn = (root: HTMLElement, label: RegExp): HTMLButtonElement => {
  const b = [...root.querySelectorAll<HTMLButtonElement>("button")].find((x) =>
    label.test(x.textContent),
  );
  if (!b) throw new Error(`no button ${String(label)}`);
  return b;
};
const make = (random: () => number = () => 0): LettersPanel => new LettersPanel({ ms: 0, random });

describe("moveWords", () => {
  const w = (t: string): string => {
    const mv = parse(t, 3)[0];
    if (!mv) throw new Error("bad");
    return moveWords(mv);
  };
  it("names the face, its centre colour and the direction, in words", () => {
    expect(w("R")).toMatch(
      /^R: turn the right face \(the red-centre face\) a quarter turn clockwise/,
    );
    expect(w("U'")).toMatch(
      /^U': turn the top face \(the white-centre face\) a quarter turn anticlockwise/,
    );
    expect(w("F2")).toMatch(/^F2: .*front face \(the green-centre face\) a half turn/);
  });
  it("whole-cube, wide and inner-layer moves are described accurately", () => {
    expect(w("x")).toMatch(
      /^x: turn the whole cube a quarter turn clockwise, in the same direction as the right face turns/,
    );
    expect(w("Rw")).toMatch(/^Rw: turn the right face together with the layer beneath it /);
    expect(w("3Rw")).toMatch(/^x: turn the whole cube/); // all three layers is the whole cube
    expect(w("2R")).toMatch(/^2R: turn only layer 2, counting inwards from the right face/);
    expect(w("3R")).toMatch(/^3R: turn only layer 3/);
    expect(w("2-3Rw")).toMatch(/^2-3Rw: turn layers 2 to 3, counting inwards/);
    expect(w("2R")).not.toMatch(/together with/);
  });
});

/** A view whose turns wait until the test lets them finish, to test what happens when something interrupts. */
function heldView(): {
  view: {
    root: HTMLElement;
    render: (c: Cube) => void;
    animate: (m: Move, ms: number, next: Cube) => Promise<void>;
  };
  finish: () => void;
  shown: () => Cube | null;
} {
  let release: (() => void) | null = null;
  let shown: Cube | null = null;
  return {
    view: {
      root: document.createElement("div"),
      render: (c) => {
        shown = c;
        release?.(); // a repaint cancels a turn in progress, as the real 3D view does
      },
      animate: () =>
        new Promise<void>((resolve) => {
          release = () => {
            release = null;
            resolve();
          };
        }).then(() => undefined),
    },
    finish: () => {
      release?.();
    },
    shown: () => shown,
  };
}

describe("LettersPanel: interruptions leave screen, cube and chips in step", () => {
  const rig = (): { p: LettersPanel; h: ReturnType<typeof heldView> } => {
    const h = heldView();
    const p = new LettersPanel({ ms: 450, random: () => 0, view: h.view });
    return { p, h };
  };

  it("picking a face mid-step finishes that step (it is not undone) and the buttons come back", async () => {
    const { p, h } = rig();
    p.loadSequence("R U R' U'");
    btn(p.root, /^Step forward/).click();
    await flush();
    btn(p.root, /^F\s+Front/).click(); // repaints, which ends the held turn
    await flush();
    expect(p.state.pos).toBe(1);
    expect(
      equals(p.demoCube, apply(solved(3), parse("R", 3)[0] ?? { face: 1, lo: 1, hi: 1, turns: 1 })),
    ).toBe(true);
    expect(btn(p.root, /^Step forward/).disabled).toBe(false);
    expect(h.shown()).not.toBeNull();
  });

  it("a bad sequence typed mid-step leaves nothing stuck: buttons enabled, chips and cube agree", async () => {
    const { p } = rig();
    p.loadSequence("R U R' U'");
    btn(p.root, /^Step forward/).click();
    await flush();
    expect(p.loadSequence("R Q")).toBe(false);
    await flush();
    expect(btn(p.root, /^Step forward/).disabled).toBe(false);
    expect(btn(p.root, /^Step back/).disabled).toBe(p.state.pos === 0);
    expect(p.state.total).toBe(4);
  });

  it("pressing a turn button quickly several times adds the turns up (R three times is R')", async () => {
    const { p, h } = rig();
    for (let i = 0; i < 3; i++) {
      btn(p.root, /^R\s+clockwise/).click();
      await flush();
    }
    h.finish();
    await flush();
    const r = parse("R R R", 3);
    expect(equals(p.demoCube, applyAll(solved(3), r))).toBe(true);
  });

  it("Reset mid-step brings every button back and returns to move 0", async () => {
    const { p } = rig();
    p.loadSequence("R U R' U'");
    btn(p.root, /^Step forward/).click();
    await flush();
    btn(p.root, /Reset the cube/).click();
    await flush();
    expect(p.state.pos).toBe(0);
    expect(btn(p.root, /^Step forward/).disabled).toBe(false);
    expect(btn(p.root, /Play the sequence/).disabled).toBe(false);
  });

  it("answering the quiz clears a loaded sequence, so chips never disagree with the cube", async () => {
    const { p, h } = rig();
    p.loadSequence("R U R' U'");
    btn(p.root, /^Step forward/).click();
    h.finish();
    await flush();
    const rows = [...p.root.querySelectorAll<HTMLElement>(".letters-row")].filter((r) =>
      /Which/.test(r.getAttribute("aria-label") ?? ""),
    );
    const [faces, turns] = rows;
    if (!faces || !turns) throw new Error("rows");
    btn(faces, /Up/).click();
    btn(turns, /^Clockwise/).click();
    await flush();
    expect(p.root.querySelectorAll(".letters-chip")).toHaveLength(0);
    expect(p.state.total).toBe(0);
    expect(p.root.querySelector(".letters-words")?.textContent).toMatch(/cleared/);
  });

  it("leaving the tab mid-play stops the playback", async () => {
    const { p, h } = rig();
    p.loadSequence("R U R' U'");
    btn(p.root, /Play the sequence/).click();
    await flush();
    p.visible = false;
    for (let i = 0; i < 12; i++) {
      h.finish();
      await flush();
    }
    expect(p.state.pos).toBeLessThan(4);
  });
});

describe("LettersPanel", () => {
  it("outlines the face you pick", () => {
    const p = make();
    btn(p.root, /^F\s+Front/).click();
    const outlined = [...p.root.querySelectorAll<HTMLElement>(".tile.focus")].map((t) =>
      Number(t.dataset["i"]),
    );
    expect(outlined.sort((a, b) => a - b)).toEqual([18, 19, 20, 21, 22, 23, 24, 25, 26]);
    expect(p.root.querySelector(".letters-note")?.textContent).toMatch(/F is the front face/);
  });

  it("turns the practice cube exactly as the letter says (R, R', R2), and Reset undoes it", async () => {
    const p = make();
    btn(p.root, /^R\s+Up|^R\s+Right/).click(); // face R is the default selection too
    for (const [label, mv] of [
      [/^R\s+clockwise/, "R"],
      [/^R'\s+anticlockwise/, "R'"],
      [/^R2\s+half turn/, "R2"],
    ] as const) {
      const before = p.demoCube;
      btn(p.root, label).click();
      await flush();
      const m = parse(mv, 3)[0];
      expect(equals(p.demoCube, apply(before, m ?? { face: 1, lo: 1, hi: 1, turns: 1 }))).toBe(
        true,
      );
    }
    btn(p.root, /Reset the cube/).click();
    expect(equals(p.demoCube, solved(3))).toBe(true);
  });

  it("quiz: right and wrong answers both explain the answer; Next asks another", async () => {
    // random()=0 -> face 0 (U), quarter turn clockwise
    const p = make(() => 0);
    const q = (): string | null | undefined => p.root.querySelector(".letters-quiz-q")?.textContent;
    expect(q()).toMatch(/What does U mean\?/);
    const quiz = [...p.root.querySelectorAll<HTMLElement>(".letters-row")].filter((r) =>
      /Which/.test(r.getAttribute("aria-label") ?? ""),
    );
    const facesRow = quiz[0];
    const turnsRow = quiz[1];
    if (!facesRow || !turnsRow) throw new Error("quiz rows missing");
    btn(facesRow, /Up/).click();
    btn(turnsRow, /^Clockwise/).click();
    await flush();
    expect(p.root.querySelector(".letters-feedback")?.textContent).toMatch(
      /^Correct\. U: turn the top face/,
    );
    btn(p.root, /Next question/).click();
    btn(facesRow, /Right/).click();
    btn(turnsRow, /^Anticlockwise/).click();
    await flush();
    expect(p.root.querySelector(".letters-feedback")?.textContent).toMatch(
      /^Not quite\. U: turn the top face/,
    );
  });

  it("quiz: choosing the turn before the face asks for the face first", () => {
    const p = make();
    const turns = [...p.root.querySelectorAll<HTMLElement>(".letters-row")].find(
      (r) => r.getAttribute("aria-label") === "Which way?",
    );
    if (!turns) throw new Error("no turns row");
    btn(turns, /Half turn/).click();
    expect(p.root.querySelector(".letters-feedback")?.textContent).toMatch(/Choose the face first/);
  });

  describe("reading a sequence", () => {
    it("steps forward and back through the moves; each state is the real cube after k moves", async () => {
      const p = make();
      expect(p.loadSequence("R U R' U'")).toBe(true);
      const moves = parse("R U R' U'", 3);
      expect(p.root.querySelectorAll(".letters-chip")).toHaveLength(4);
      for (let k = 1; k <= 4; k++) {
        btn(p.root, /^Step forward/).click();
        await flush();
        expect(p.state.pos).toBe(k);
        expect(equals(p.demoCube, applyAll(solved(3), moves.slice(0, k)))).toBe(true);
      }
      expect(btn(p.root, /^Step forward/).disabled).toBe(true);
      expect(p.root.querySelector(".letters-words")?.textContent).toMatch(/All 4 moves done/);
      for (let k = 3; k >= 0; k--) {
        btn(p.root, /^Step back/).click();
        await flush();
        expect(equals(p.demoCube, applyAll(solved(3), moves.slice(0, k)))).toBe(true);
      }
      expect(btn(p.root, /^Step back/).disabled).toBe(true);
    });

    it("Play all runs to the end", async () => {
      const p = make();
      p.loadSequence("F R U R' U' F'");
      btn(p.root, /Play the sequence/).click();
      for (let i = 0; i < 30; i++) await flush();
      expect(p.state).toEqual({ pos: 6, total: 6 });
    });

    it("reads the long scramble a beginner was given, including half turns", () => {
      const p = make();
      const ok = p.loadSequence(
        "F L' B' L D2 R U2 B2 R2 U2 L D' F D L' F2 L2 F R2 D' R' D B' R2 U",
      );
      expect(ok).toBe(true);
      expect(p.state.total).toBe(25);
    });

    it("explains bad input in plain words and keeps the old sequence", () => {
      const p = make();
      p.loadSequence("R U");
      expect(p.loadSequence("R Q U")).toBe(false);
      expect(p.root.querySelector(".letters-error")?.textContent).toMatch(/couldn't read "Q"/);
      expect(p.state.total).toBe(2);
      expect(p.loadSequence("")).toBe(false);
      expect(p.root.querySelector(".letters-error")?.textContent).toMatch(/Type some moves/);
      expect(p.loadSequence("M R")).toBe(false);
      expect(p.root.querySelector(".letters-error")?.textContent).toMatch(
        /slice moves are not supported/,
      );
      expect(p.loadSequence(Array.from({ length: 201 }, () => "R").join(" "))).toBe(false);
      expect(p.root.querySelector(".letters-error")?.textContent).toMatch(/more than 200/);
    });

    it("never turns input into markup", () => {
      const p = make();
      p.loadSequence("R <img src=x onerror=alert(1)> U");
      expect(p.root.querySelector("img")).toBeNull();
      expect(p.root.querySelector(".letters-error")?.textContent).toMatch(/couldn't read/);
    });
  });
});
