// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { randomState3, seededRng, solved, type Cube } from "../../src/core/index.js";
import { SolveMap } from "../../src/ui/solvemap.js";
import { buildTimeline } from "../../src/ui/timeline.js";

const scramble = (seed = 5): Cube => randomState3(seededRng(seed));

function open(map: SolveMap): void {
  document.body.append(map.root);
  map.root.open = true;
  map.root.dispatchEvent(new Event("toggle"));
}
const btn = (map: SolveMap, label: RegExp): HTMLButtonElement => {
  const b = [...map.root.querySelectorAll<HTMLButtonElement>("button")].find((x) =>
    label.test(x.textContent),
  );
  if (!b) throw new Error(`no button ${String(label)}`);
  return b;
};
const scrub = (map: SolveMap): HTMLInputElement => {
  const s = map.root.querySelector<HTMLInputElement>(".sm-scrub");
  if (!s) throw new Error("no scrubber");
  return s;
};
function make(cube = scramble()): SolveMap {
  const map = new SolveMap({ ms: () => 0 });
  map.visible = true;
  map.sync(cube, true);
  open(map);
  return map;
}

describe("solve map", () => {
  it("is hidden until there is a cube to solve, and in other modes", () => {
    const map = new SolveMap();
    expect(map.root.hidden).toBe(true);
    map.visible = true;
    map.sync(solved(3), true);
    expect(map.root.hidden).toBe(true); // already solved
    map.sync(scramble(), false);
    expect(map.root.hidden).toBe(true); // not a usable cube
    map.sync(scramble(), true);
    expect(map.root.hidden).toBe(false);
    map.visible = false;
    expect(map.root.hidden).toBe(true);
  });

  it("shows seven milestones, starts at move 0 and steps one move at a time", () => {
    const map = make();
    expect(map.root.querySelectorAll(".sm-mile")).toHaveLength(7);
    expect(btn(map, /^Back one move/).disabled).toBe(true);
    expect(scrub(map).value).toBe("0");
    btn(map, /^Forward one move/).click();
    expect(scrub(map).value).toBe("1");
    expect(btn(map, /^Back one move/).disabled).toBe(false);
    btn(map, /^Back one move/).click();
    expect(scrub(map).value).toBe("0");
    expect(scrub(map).getAttribute("aria-valuetext")).toMatch(
      /^0 of \d+ moves done, stage \d, \d of 7/,
    );
    map.root.remove();
  });

  it("lists every move of the current stage, with the next one marked", () => {
    const cube = scramble();
    const map = make(cube);
    const t = buildTimeline(cube);
    if (!t) throw new Error("expected a timeline");
    const first = t.stages.find((s) => s.end > s.start);
    if (!first) throw new Error("no stage");
    const chips = map.root.querySelectorAll(".sm-moves .mv");
    expect(chips).toHaveLength(first.end - first.start);
    expect(chips[0]?.getAttribute("data-state")).toBe("next");
    map.root.remove();
  });

  it("jumps to the end of a stage and announces the milestone", () => {
    const cube = scramble();
    const t = buildTimeline(cube);
    if (!t) throw new Error("expected a timeline");
    const map = make(cube);
    btn(map, /^Next milestone/).click();
    const firstEnd = t.stages.find((s) => s.end > s.start)?.end ?? -1;
    // a milestone mark is the start of the first stage (0) then its end
    expect(Number(scrub(map).value)).toBe(firstEnd);
    expect(map.root.querySelector(".sm-banner")?.textContent).toMatch(
      /^Milestone: .* is done\. 4 of 4/,
    );
    btn(map, /^Previous milestone/).click();
    expect(scrub(map).value).toBe("0");
    map.root.remove();
  });

  it("plays on its own, stops at the first milestone, and can be paused", async () => {
    const cube = scramble();
    const t = buildTimeline(cube);
    if (!t) throw new Error("expected a timeline");
    const firstEnd = t.stages.find((s) => s.end > s.start)?.end ?? -1;
    const map = make(cube);
    btn(map, /^Play$/).click();
    expect(btn(map, /^Pause$/)).toBeTruthy();
    await vi.waitFor(() => {
      expect(Number(scrub(map).value)).toBe(firstEnd);
    });
    await vi.waitFor(() => {
      expect(btn(map, /^Play$/)).toBeTruthy(); // paused itself at the milestone
    });
    btn(map, /^Play$/).click();
    btn(map, /^Pause$/).click();
    const stopped = scrub(map).value;
    await new Promise((r) => setTimeout(r, 30));
    expect(scrub(map).value).toBe(stopped);
    map.root.remove();
  });

  it("scrubbing works and the reading says where you are", () => {
    const map = make();
    const s = scrub(map);
    s.value = "12";
    s.dispatchEvent(new Event("input"));
    expect(s.getAttribute("aria-valuetext")).toMatch(/^12 of \d+ moves done/);
    map.root.remove();
  });

  it("keeps its place when the entered cube moves along the solve, and offers a way back to it", () => {
    const cube = scramble();
    const t = buildTimeline(cube);
    const later = t?.states[6];
    if (!later) throw new Error("no state");
    const map = make(cube);
    map.sync(later, true);
    expect(btn(map, /^Go to my cube/).textContent).toMatch(/move 6\)/);
    expect(scrub(map).value).toBe("0"); // its own place is unchanged
    btn(map, /^Go to my cube/).click();
    expect(scrub(map).value).toBe("6");
    map.root.remove();
  });

  it("builds a new solve when the cube is changed to something off the path", () => {
    const map = make(scramble(5));
    map.sync(scramble(9), true);
    expect(scrub(map).value).toBe("0");
    map.root.remove();
  });

  it("hides the solve behind a button while the quiz is on", () => {
    const map = make();
    map.setQuiz(true);
    expect(map.root.querySelector<HTMLElement>(".sm-content")?.hidden).toBe(true);
    expect(map.root.querySelector(".sm-gate")?.textContent).toMatch(/quiz is on/);
    btn(map, /^Show the solve anyway/).click();
    expect(map.root.querySelector<HTMLElement>(".sm-content")?.hidden).toBe(false);
    map.setQuiz(false);
    map.setQuiz(true); // switching the quiz on again hides it again
    expect(map.root.querySelector<HTMLElement>(".sm-content")?.hidden).toBe(true);
    map.root.remove();
  });

  it("is not empty when the quiz is switched on while it is built and then off again", () => {
    const map = make();
    map.setQuiz(true);
    map.sync(scramble(9), true); // rebuilt while hidden
    map.setQuiz(false);
    expect(map.root.querySelector(".sm-card")?.textContent).toMatch(/Stage \d/);
    expect(map.root.querySelector(".sm-figure")?.children.length).toBe(1);
    expect(btn(map, /^Back one move/).disabled).toBe(true);
    map.root.remove();
  });

  it("counts all seven milestones at the end, even stages that needed no moves", () => {
    const cube = scramble();
    const t = buildTimeline(cube);
    if (!t) throw new Error("expected a timeline");
    const map = make(cube);
    btn(map, /^Next milestone/).click();
    for (let i = 0; i < 8; i++) btn(map, /^Next milestone/).click();
    expect(scrub(map).value).toBe(String(t.moves.length));
    expect(scrub(map).getAttribute("aria-valuetext")).toMatch(/7 of 7 milestones done/);
    expect(map.root.querySelector(".sm-title")?.textContent).toBe("Solved");
    expect(map.root.querySelector("figcaption")?.textContent).toBe("Solved");
    expect(
      document.activeElement === document.body || map.root.contains(document.activeElement),
    ).toBe(true);
    map.root.remove();
  });

  it("reads out only milestones while playing, and moves for single presses", () => {
    const map = make();
    const live = map.root.querySelector(".sr-only");
    btn(map, /^Forward one move/).click();
    expect(live?.textContent).toMatch(/^Move 2 of /);
    map.root.remove();
  });

  it("a manual move pauses playback", async () => {
    const map = make();
    btn(map, /^Play$/).click();
    btn(map, /^Forward one move/).click();
    expect(btn(map, /^Play$/)).toBeTruthy();
    const at = scrub(map).value;
    await new Promise((r) => setTimeout(r, 30));
    expect(scrub(map).value).toBe(at);
    map.root.remove();
  });

  it("keeps keyboard focus inside when a button switches itself off at the end", () => {
    const map = make();
    const fwd = btn(map, /^Forward one move/);
    scrub(map).value = String(Number(scrub(map).max) - 1);
    scrub(map).dispatchEvent(new Event("input"));
    fwd.focus();
    fwd.click();
    expect(fwd.disabled).toBe(true);
    expect(document.activeElement).toBe(scrub(map));
    map.root.remove();
  });

  it("explains a stage that needs no moves when its milestone is tapped", () => {
    let found = false;
    for (let seed = 1; seed < 40 && !found; seed++) {
      const cube = scramble(seed);
      const t = buildTimeline(cube);
      const empty = t?.stages.find((s) => s.end === s.start);
      if (!t || !empty) continue;
      found = true;
      const map = make(cube);
      map.root.querySelectorAll<HTMLButtonElement>(".sm-mile")[empty.stage - 1]?.click();
      expect(map.root.querySelector(".sm-card")?.textContent).toMatch(
        /needs no moves on your cube/,
      );
      map.root.remove();
    }
    expect(found).toBe(true);
  });

  it("a tapped skipped stage is the current milestone, and is forgotten when the solve is rebuilt", () => {
    for (let seed = 1; seed < 40; seed++) {
      const cube = scramble(seed);
      const t = buildTimeline(cube);
      const empty = t?.stages.find((s) => s.end === s.start);
      if (!t || !empty) continue;
      const map = make(cube);
      const button = map.root.querySelectorAll<HTMLButtonElement>(".sm-mile")[empty.stage - 1];
      button?.click();
      expect(button?.getAttribute("aria-current")).toBe("step");
      expect(map.root.querySelector(".sr-only")?.textContent).toMatch(/needs no moves/);
      map.sync(scramble(seed + 100), true); // off the path: a new solve
      expect(map.root.querySelector(".sm-card")?.textContent).not.toMatch(/needs no moves/);
      expect(scrub(map).value).toBe("0");
      map.root.remove();
      return;
    }
    throw new Error("no cube with a skipped stage found");
  });

  it("never changes the cube it was given", () => {
    const cube = scramble();
    const before = [...cube.f];
    const map = make(cube);
    btn(map, /^Next milestone/).click();
    btn(map, /^Forward one move/).click();
    expect([...cube.f]).toEqual(before);
    map.root.remove();
  });
});
