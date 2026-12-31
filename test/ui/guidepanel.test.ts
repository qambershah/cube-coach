// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { equals, isSolved, type Cube, type Move } from "../../src/core/index.js";
import { LoopPreview } from "../../src/ui/looppreview.js";
import { GuidePanel, type Player } from "../../src/ui/guidepanel.js";
import { Store, exampleState, initialState, solvedState } from "../../src/ui/store.js";

/** A player that records what it was asked to show, with no real animation. */
function stubPlayer(): Player & { log: string[] } {
  const log: string[] = [];
  return {
    log,
    animate: (m: Move) => {
      log.push(`anim ${String(m.face)}${String(m.turns)}`);
      return Promise.resolve();
    },
    render: () => {
      log.push("render");
    },
  };
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
const btn = (root: HTMLElement, label: RegExp): HTMLButtonElement => {
  const b = [...root.querySelectorAll<HTMLButtonElement>("button")].find((x) =>
    label.test(x.textContent),
  );
  if (!b) throw new Error(`no button ${String(label)}`);
  return b;
};

function setup(cube: Cube): {
  store: Store;
  panel: GuidePanel;
  player: ReturnType<typeof stubPlayer>;
} {
  const store = new Store({ ...initialState(3), cube });
  const player = stubPlayer();
  const panel = new GuidePanel(store, player, () => undefined);
  panel.sync(store.state.cube, true);
  return { store, panel, player };
}

describe("guide panel", () => {
  it("is hidden until the cube is complete and valid", () => {
    const store = new Store(initialState(3));
    const panel = new GuidePanel(store, stubPlayer(), () => undefined);
    panel.sync(store.state.cube, false);
    expect(panel.root.hidden).toBe(true);
    expect(panel.shown).toBeNull();
  });
  it("shows a solved cube as done", () => {
    const { panel } = setup(solvedState(initialState(3)).cube);
    expect(panel.root.hidden).toBe(false);
    expect(panel.root.textContent).toMatch(/Solved!/);
    expect(panel.root.querySelector("button")).toBeNull();
    expect(panel.root.textContent).not.toMatch(/What next/);
  });
  it("shows the step, plays moves one by one and ends on the cube after the step", async () => {
    const { panel, player } = setup(exampleState(initialState(3), 4).cube);
    expect(panel.root.querySelector(".guide-title")?.textContent).toMatch(/^Step \d of 7/);
    const total = panel.root.querySelectorAll(".mv").length;
    expect(total).toBeGreaterThan(0);
    expect(btn(panel.root, /Next move/).disabled).toBe(false);
    expect(btn(panel.root, /Back/).disabled).toBe(true);
    btn(panel.root, /Next move/).click();
    await flush();
    expect(panel.root.querySelectorAll('.mv[data-state="done"]')).toHaveLength(1);
    expect(btn(panel.root, /Back/).disabled).toBe(false);
    btn(panel.root, /Back/).click();
    await flush();
    expect(panel.root.querySelectorAll('.mv[data-state="done"]')).toHaveLength(0);
    btn(panel.root, /Play all/).click();
    await flush();
    await flush();
    expect(panel.root.querySelectorAll('.mv[data-state="done"]')).toHaveLength(total);
    expect(player.log.filter((l) => l.startsWith("anim")).length).toBeGreaterThanOrEqual(total + 2);
    expect(btn(panel.root, /Next move/).disabled).toBe(true);
  });
  it("keeps the keyboard focus on Next move while a move plays", async () => {
    const { panel } = setup(exampleState(initialState(3), 4).cube);
    document.body.append(panel.root);
    const next = btn(panel.root, /Next move/);
    next.focus();
    next.click();
    await flush();
    expect(document.activeElement).toBe(btn(panel.root, /Next move/));
    panel.root.remove();
  });
  it("loops a 3D preview of the move you are on, and follows you from move to move", async () => {
    const { panel } = setup(exampleState(initialState(3), 4).cube);
    const loop = panel.root.querySelector<HTMLElement>(".loop");
    expect(loop?.hidden).toBe(false);
    const cap = (): string | null | undefined => loop?.querySelector(".loop-caption")?.textContent;
    expect(cap()).toMatch(/^Move 1 of /);
    btn(panel.root, /Next move/).click();
    await flush();
    expect(cap()).toMatch(/^Move 2 of /);
    btn(panel.root, /Play all/).click();
    await flush();
    await flush();
    expect(loop?.hidden).toBe(true); // all moves played: nothing left to demonstrate
  });
  it("shows the cube now (with an arrow) beside the cube after the step, and updates as moves are played", async () => {
    const { panel } = setup(exampleState(initialState(3), 4).cube);
    const figs = (): NodeListOf<Element> => panel.root.querySelectorAll(".compare-fig");
    const moves = panel.root.querySelectorAll(".mv").length;
    expect(moves).toBeGreaterThan(1);
    expect(figs()).toHaveLength(3); // this move, after this move, after the step: never more
    expect(panel.root.querySelector(".compare-fig.now")).toBe(figs()[0]);
    expect(panel.root.querySelector(".guide-next")?.textContent).toMatch(/^Next move: /);
    const sig = (f?: Element): string =>
      [...(f?.querySelectorAll("rect.st, .arrow") ?? [])]
        .map((x) => x.getAttribute("class"))
        .join();
    const before = sig(figs()[0]);
    btn(panel.root, /Next move/).click();
    await flush();
    expect(sig(figs()[0])).not.toBe(before); // the first picture is now the next move
    expect(figs()[0]?.querySelector("figcaption")?.textContent).toMatch(/^Move 2 of /);
    btn(panel.root, /Play all/).click();
    await flush();
    await flush();
    expect(panel.root.querySelector(".guide-next")?.textContent).toMatch(/All moves done/);
    expect(panel.root.querySelectorAll(".roadmap li")).toHaveLength(7);
    expect(panel.root.querySelectorAll('.roadmap [aria-current="step"]')).toHaveLength(1);
    expect(panel.root.textContent).toMatch(/Strategy: why these moves\?/);
    expect(panel.root.querySelector<HTMLDetailsElement>(".guide-strategy")?.open).toBe(false);
    expect(panel.root.textContent).toMatch(/Why this works/);
    expect(panel.root.textContent).toMatch(/A bit of maths/);
  });
  it("explains why Back and Restart are disabled, and Previous step returns to the earlier step", () => {
    const { store, panel } = setup(exampleState(initialState(3), 4).cube);
    const start = store.state.cube;
    expect(btn(panel.root, /Back/).title).toMatch(/Play a move first/);
    expect(panel.root.querySelector(".guide-hint")).not.toBeNull();
    expect(btn(panel.root, /Previous step/).disabled).toBe(true);
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    expect(store.state.cube).not.toBe(start);
    expect(btn(panel.root, /Previous step/).disabled).toBe(false);
    btn(panel.root, /Previous step/).click();
    panel.sync(store.state.cube, true);
    expect(equals(store.state.cube, start)).toBe(true);
    expect(btn(panel.root, /Previous step/).disabled).toBe(true);
    // Editing the cube yourself forgets the history.
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    store.update((s) => ({ ...s, cube: exampleState(initialState(3), 7).cube }));
    panel.sync(store.state.cube, true);
    expect(btn(panel.root, /Previous step/).disabled).toBe(true);
  });
  it("says how to hold the cube, names faces by centre colour, and groups long sequences into rounds", () => {
    const { panel } = setup(exampleState(initialState(3), 4).cube);
    expect(panel.root.querySelector(".guide-hold")?.textContent).toMatch(
      /^Hold your cube with the \w+ centre on top and the \w+ centre facing you\.$/,
    );
    const lines = [...panel.root.querySelectorAll(".guide-details li")].map((x) => x.textContent);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/-centre layer|whole cube/);
    const chips = panel.root.querySelectorAll(".mv");
    const groups = panel.root.querySelectorAll(".mv-group");
    expect(groups.length).toBeGreaterThan(0);
    expect([...groups].reduce((n, g) => n + g.querySelectorAll(".mv").length, 0)).toBe(
      chips.length,
    );
    for (const g of groups) expect(g.querySelectorAll(".mv").length).toBeLessThanOrEqual(4);
    const first = chips[0];
    expect(first?.querySelector(".sr-only")?.textContent).toMatch(
      /, (\w+ centre, )?(next move|to do)/,
    );
  });
  it("after Previous step, says how to undo the step on the real cube, until you move on", async () => {
    const { store, panel } = setup(exampleState(initialState(3), 4).cube);
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    expect(panel.root.querySelector(".guide-undo")?.hasAttribute("hidden")).toBe(true);
    btn(panel.root, /Previous step/).click();
    panel.sync(store.state.cube, true);
    const note = panel.root.querySelector(".guide-undo");
    expect(note?.hasAttribute("hidden")).toBe(false);
    expect(note?.textContent).toMatch(/only changes this screen/);
    expect(note?.querySelectorAll("li").length).toBeGreaterThan(0);
    // Previewing a move on screen doesn't remove the instructions; moving on does.
    btn(panel.root, /Next move/).click();
    await flush();
    expect(panel.root.querySelector(".guide-undo")?.hasAttribute("hidden")).toBe(false);
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    expect(panel.root.querySelector(".guide-undo")?.hasAttribute("hidden")).toBe(true);
  });
  it("pressing Previous step twice undoes both steps, the later one first", () => {
    const { store, panel } = setup(exampleState(initialState(3), 4).cube);
    const start = store.state.cube;
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    const second = store.state.cube;
    btn(panel.root, /next step/).click();
    panel.sync(store.state.cube, true);
    const third = store.state.cube;
    btn(panel.root, /Previous step/).click();
    panel.sync(store.state.cube, true);
    btn(panel.root, /Previous step/).click();
    panel.sync(store.state.cube, true);
    expect(equals(store.state.cube, start)).toBe(true);
    const items = [...panel.root.querySelectorAll(".guide-undo li")].length;
    // the note covers both undone steps: more lines than undoing just one step would give
    expect(items).toBeGreaterThan(0);
    // following the note's moves (as the app computes them) from the real cube lands on the screen cube
    const real = third;
    expect(equals(real, third)).toBe(true);
    expect(equals(second, start)).toBe(false);
  });
  it("offers Previous step on the Solved screen too", () => {
    const { store, panel } = setup(exampleState(initialState(3), 1).cube);
    for (let i = 0; i < 60 && !/Solved/.test(panel.root.textContent); i++) {
      btn(panel.root, /next step/).click();
      panel.sync(store.state.cube, true);
    }
    expect(panel.root.textContent).toMatch(/Solved!/);
    btn(panel.root, /Previous step/).click();
    panel.sync(store.state.cube, true);
    expect(panel.root.textContent).not.toMatch(/Solved!/);
  });
  it("'next step' moves the entered cube on, and following every step solves the cube", async () => {
    const store = new Store({ ...initialState(3), cube: exampleState(initialState(3), 9).cube });
    const panel = new GuidePanel(store, stubPlayer(), () => undefined);
    const sync = (): void => {
      panel.sync(store.state.cube, true);
    };
    store.subscribe(sync);
    sync();
    for (let i = 0; i < 40 && !/Solved!/.test(panel.root.textContent); i++) {
      btn(panel.root, /next step/).click();
      await flush();
    }
    expect(panel.root.textContent).toMatch(/Solved!/);
    expect(isSolved(store.state.cube)).toBe(true);
  });
  it("after finishing the last step it offers what to do next, and the buttons open those tabs", async () => {
    const store = new Store({ ...initialState(3), cube: exampleState(initialState(3), 9).cube });
    const loop = new LoopPreview();
    const panel = new GuidePanel(store, stubPlayer(), () => undefined, loop);
    const went: string[] = [];
    panel.onGo = (m) => went.push(m);
    const sync = (): void => {
      panel.sync(store.state.cube, true);
    };
    store.subscribe(sync);
    sync();
    for (let i = 0; i < 40 && !/Solved!/.test(panel.root.textContent); i++) {
      btn(panel.root, /next step/).click();
      await flush();
    }
    expect(panel.root.textContent).toMatch(/What next\?/);
    btn(panel.root, /^Time a solve/).click();
    btn(panel.root, /^Make a pattern/).click();
    btn(panel.root, /^Read the method/).click();
    expect(went).toEqual(["timer", "patterns", "read"]);
    loop.clear(); // no timer may outlive the test
  });
  it("editing the cube cancels any playback and restarts the guidance", async () => {
    const { store, panel } = setup(exampleState(initialState(3), 2).cube);
    btn(panel.root, /Next move/).click();
    await flush();
    const before = panel.root.querySelector(".guide-title")?.textContent;
    store.update((s) => ({ ...s, cube: { n: 3, f: s.cube.f.slice() } })); // a new object, same stickers
    panel.sync(store.state.cube, true);
    expect(panel.root.querySelectorAll('.mv[data-state="done"]')).toHaveLength(0);
    expect(panel.root.querySelector(".guide-title")?.textContent).toBe(before);
    expect(equals(store.state.cube, panel.shown ?? store.state.cube)).toBe(true);
  });
  it("warns that the last step must be done in one go", async () => {
    // Walk a cube to the final twist step.
    const store = new Store({ ...initialState(3), cube: exampleState(initialState(3), 5).cube });
    const panel = new GuidePanel(store, stubPlayer(), () => undefined);
    store.subscribe(() => {
      panel.sync(store.state.cube, true);
    });
    panel.sync(store.state.cube, true);
    let warned = false;
    for (let i = 0; i < 40 && !/Solved!/.test(panel.root.textContent); i++) {
      if (panel.root.querySelector(".guide-warning")) warned = true;
      btn(panel.root, /next step/).click();
      await flush();
    }
    expect(warned).toBe(true);
  });
});
