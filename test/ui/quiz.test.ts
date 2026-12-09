// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { apply, format, solved, type Move } from "../../src/core/index.js";
import { choices, optionLabel } from "../../src/ui/quiz.js";
import { GuidePanel, type Player } from "../../src/ui/guidepanel.js";
import { Store, exampleState, initialState } from "../../src/ui/store.js";

const player: Player = { animate: () => Promise.resolve(), render: () => undefined };
const flush = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

describe("choices", () => {
  it("always gives four different moves with the right one inside, in a fixed order", () => {
    for (const face of [0, 1, 2, 3, 4, 5] as const)
      for (const turns of [1, 2, 3] as const) {
        const m: Move = { face, lo: 1, hi: 1, turns };
        const c = choices(m, 3, 3);
        expect(c.moves).toHaveLength(4);
        expect(new Set(c.moves.map((x) => format([x], 3))).size).toBe(4);
        expect(c.moves[c.correct]).toEqual(m);
        expect(choices(m, 3, 3)).toEqual(c);
      }
  });
  it("copes with whole-cube and inner-layer moves", () => {
    for (const m of [
      { face: 0, lo: 1, hi: 3, turns: 2 },
      { face: 1, lo: 2, hi: 2, turns: 1 },
    ] as Move[]) {
      const c = choices(m, 0, 3);
      expect(new Set(c.moves.map((x) => format([x], 3))).size).toBe(4);
    }
  });
});

describe("the options give nothing away", () => {
  it("every option shares one thing with the right one: two faces by two directions", () => {
    for (const face of [0, 1, 2, 3, 4, 5] as const)
      for (const turns of [1, 2, 3] as const)
        for (let idx = 0; idx < 8; idx++) {
          const m: Move = { face, lo: 1, hi: 1, turns };
          const c = choices(m, idx, 3);
          const faces = new Map<number, number>();
          const turnsSeen = new Map<number, number>();
          for (const x of c.moves) {
            faces.set(x.face, (faces.get(x.face) ?? 0) + 1);
            turnsSeen.set(x.turns, (turnsSeen.get(x.turns) ?? 0) + 1);
          }
          expect([...faces.values()]).toEqual([2, 2]);
          expect([...turnsSeen.values()]).toEqual([2, 2]);
        }
  });
  it("a half turn shows up as a wrong option too, and every direction pair can hold either answer", () => {
    const rightGiven = new Map<string, Set<number>>();
    for (const turns of [1, 2, 3] as const)
      for (let idx = 0; idx < 12; idx++) {
        const m: Move = { face: 2, lo: 1, hi: 1, turns };
        const c = choices(m, idx, 3);
        const dirs = [...new Set(c.moves.map((x) => x.turns))].sort().join("");
        const set = rightGiven.get(dirs) ?? new Set<number>();
        set.add(turns);
        rightGiven.set(dirs, set);
      }
    for (const [dirs, rights] of rightGiven) expect(rights.size, dirs).toBe(2);
  });
  it("never offers two options that do the same thing to the cube", () => {
    for (const m of [
      { face: 0, lo: 2, hi: 2, turns: 1 },
      { face: 3, lo: 2, hi: 2, turns: 3 },
      { face: 1, lo: 1, hi: 3, turns: 2 },
    ] as Move[])
      for (let idx = 0; idx < 6; idx++) {
        const states = choices(m, idx, 3).moves.map((x) => apply(solved(3), x).f.join(""));
        expect(new Set(states).size).toBe(4);
      }
  });
  it("the right answer is not always in the same place", () => {
    const m: Move = { face: 1, lo: 1, hi: 1, turns: 1 };
    const places = new Set<number>();
    for (let idx = 0; idx < 12; idx++) places.add(choices(m, idx, 3).correct);
    expect(places.size).toBeGreaterThanOrEqual(3);
  });
});

describe("option labels", () => {
  const cube = exampleState(initialState(3), 4).cube;
  const m: Move = { face: 1, lo: 1, hi: 1, turns: 3 };
  it("use words, letters with a hint, or letters only", () => {
    expect(optionLabel(m, cube, "beginner")).toMatch(/^\w+-centre layer, anticlockwise$/);
    expect(optionLabel(m, cube, "confident")).toMatch(/^R' \(\w+-centre\)$/);
    expect(optionLabel(m, cube, "pro")).toBe("R'");
    expect(optionLabel({ face: 0, lo: 1, hi: 3, turns: 1 }, cube, "beginner")).toMatch(
      /^Whole cube, as if turning the top face, clockwise$/,
    );
    expect(optionLabel({ face: 0, lo: 1, hi: 3, turns: 1 }, cube, "pro")).toMatch(/^y$|^[xyz]/);
  });
});

describe("quiz mode in the guide", () => {
  function make(): { panel: GuidePanel; store: Store } {
    const store = new Store({ ...initialState(3), cube: exampleState(initialState(3), 4).cube });
    const panel = new GuidePanel(store, player, () => undefined);
    panel.sync(store.state.cube, true);
    document.body.append(panel.root);
    return { panel, store };
  }
  const q = (p: GuidePanel): HTMLInputElement => {
    const box = p.root.querySelector<HTMLInputElement>(".guide-quizrow input");
    if (!box) throw new Error("no quiz switch");
    return box;
  };
  const turnOn = (p: GuidePanel): void => {
    q(p).checked = true;
    q(p).dispatchEvent(new Event("change"));
  };
  const opts = (p: GuidePanel): HTMLButtonElement[] => [
    ...p.root.querySelectorAll<HTMLButtonElement>(".quiz-opt"),
  ];
  const btn = (p: GuidePanel, label: RegExp): HTMLButtonElement => {
    const b = [...p.root.querySelectorAll<HTMLButtonElement>("button")].find((x) =>
      label.test(x.textContent),
    );
    if (!b) throw new Error(`no button ${String(label)}`);
    return b;
  };

  it("is off by default and shows the move as before", () => {
    const { panel } = make();
    expect(q(panel).checked).toBe(false);
    expect(panel.root.querySelector<HTMLElement>(".guide-quiz")?.hidden).toBe(true);
    expect(panel.root.querySelector(".guide-next")?.textContent).toMatch(/^Next move: /);
    panel.root.remove();
  });

  it("hides the move, the picture of what follows and every letter until it is guessed", () => {
    const { panel } = make();
    turnOn(panel);
    expect(opts(panel)).toHaveLength(4);
    expect(panel.root.querySelector<HTMLElement>(".guide-next")?.hidden).toBe(true);
    expect(btn(panel, /Next move/).disabled).toBe(true);
    expect(btn(panel, /Play all/).disabled).toBe(true);
    expect(panel.root.querySelector<HTMLElement>(".loop")?.hidden).toBe(true);
    expect(panel.root.querySelectorAll(".compare-fig")).toHaveLength(1);
    const chips = [...panel.root.querySelectorAll(".mv > span[aria-hidden]")].map(
      (x) => x.textContent,
    );
    expect(chips.every((c) => c === "?")).toBe(true);
    expect(panel.root.querySelector<HTMLElement>(".guide-details")?.hidden).toBe(true);
    panel.root.remove();
  });

  it("a wrong guess is disabled and keeps asking; the right one reveals and unlocks Next move", async () => {
    const { panel } = make();
    turnOn(panel);
    const first = opts(panel);
    // find the right one by trying: wrong ones disable themselves, the right one removes the question
    let guesses = 0;
    for (let i = 0; i < 4; i++) {
      const b = opts(panel)[i];
      if (!b || b.disabled) continue;
      b.click();
      guesses++;
      if (opts(panel).length === 0) break;
    }
    expect(first).toHaveLength(4);
    expect(opts(panel)).toHaveLength(0);
    expect(guesses).toBeGreaterThanOrEqual(1);
    expect(panel.root.querySelector(".quiz-feedback")?.textContent).toMatch(/^Correct\./);
    expect(panel.root.querySelector(".quiz-score")?.textContent).toMatch(/of 1\.$/);
    expect(btn(panel, /Next move/).disabled).toBe(false);
    expect(panel.root.querySelector(".guide-next")?.textContent).toMatch(/^Next move: /);
    btn(panel, /Next move/).click();
    await flush();
    expect(opts(panel).length === 0 || opts(panel).length === 4).toBe(true);
    panel.root.remove();
  });

  it("a wrong guess says how many choices are left, counting the right one", () => {
    const { panel } = make();
    turnOn(panel);
    const wrongAt = (i: number): boolean => {
      const b = opts(panel)[i];
      if (!b) throw new Error("no option");
      b.click();
      return opts(panel).length > 0;
    };
    let guessed = 0;
    for (let i = 0; i < 4 && guessed < 1; i++) if (wrongAt(i)) guessed++;
    expect(guessed).toBe(1);
    expect(panel.root.querySelector(".quiz-feedback")?.textContent).toBe(
      "Not that one. 3 choices left.",
    );
    expect(opts(panel).filter((b) => !b.disabled)).toHaveLength(3);
    panel.root.remove();
  });

  it("turning the quiz off shows everything again", () => {
    const { panel } = make();
    turnOn(panel);
    q(panel).checked = false;
    q(panel).dispatchEvent(new Event("change"));
    expect(opts(panel)).toHaveLength(0);
    expect(btn(panel, /Next move/).disabled).toBe(false);
    expect(btn(panel, /Play all/).disabled).toBe(false);
    expect(panel.root.querySelector<HTMLElement>(".guide-details")?.hidden).toBe(false);
    panel.root.remove();
  });
});
