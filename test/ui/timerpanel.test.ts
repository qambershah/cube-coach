// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parse, seededRng } from "../../src/core/index.js";
import { STORAGE_KEY, type Backing } from "../../src/stats/storage.js";
import { TimerPanel } from "../../src/ui/timerpanel.js";

function memory(initial?: string): Backing & { map: Map<string, string> } {
  const map = new Map<string, string>();
  if (initial) map.set(STORAGE_KEY, initial);
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

function make(backing: Backing | null = memory()): {
  panel: TimerPanel;
  clock: { t: number };
  backing: Backing | null;
} {
  const clock = { t: 0 };
  const rng = seededRng(4);
  const panel = new TimerPanel({
    backing,
    now: () => clock.t,
    wallClock: () => 1_700_000_000_000 + clock.t,
    random: rng,
  });
  panel.visible = true;
  document.body.replaceChildren(panel.root);
  return { panel, clock, backing };
}
const face = (p: TimerPanel): HTMLButtonElement => {
  const b = p.root.querySelector<HTMLButtonElement>("button.timer-face");
  if (!b) throw new Error("no face");
  return b;
};
const space = (type: "keydown" | "keyup"): void => {
  document.dispatchEvent(
    new KeyboardEvent(type, { code: "Space", key: " ", bubbles: true, cancelable: true }),
  );
};

/** Hold Space for `hold` ms, run for `run` ms, then stop. */
function solve(ctx: ReturnType<typeof make>, run: number, hold = 400): void {
  space("keydown");
  ctx.clock.t += hold;
  space("keyup");
  ctx.clock.t += run;
  space("keydown");
  space("keyup");
}

describe("timer panel", () => {
  it("shows a scramble that parses, and a preview cube", () => {
    const ctx = make();
    const text = ctx.panel.root.querySelector(".timer-scramble")?.textContent ?? "";
    expect(parse(text, 3).length).toBe(25);
    expect(ctx.panel.root.querySelectorAll(".tile")).toHaveLength(54);
  });
  it("Space: hold, release, run, press to stop records the solve", () => {
    const ctx = make();
    solve(ctx, 12_340);
    expect(face(ctx.panel).textContent).toBe("12.34");
    expect(ctx.panel.count).toBe(1);
    expect(ctx.panel.root.querySelector(".timer-result")?.textContent).toMatch(/12\.34/);
    expect(ctx.panel.root.querySelector(".timer-stats")?.textContent).toMatch(/Solves1/);
    const earned = [
      ...ctx.panel.root.querySelectorAll<HTMLElement>('.badge[data-earned="true"]'),
    ].map((b) => b.textContent);
    expect(earned.join(" ")).toMatch(/First solve/);
  });
  it("a short press does not start it", () => {
    const ctx = make();
    space("keydown");
    ctx.clock.t += 100;
    space("keyup");
    ctx.clock.t += 2000;
    expect(ctx.panel.count).toBe(0);
    expect(face(ctx.panel).textContent).toBe("0.00");
  });
  it("persists across a reload and ignores Space while another control has focus", () => {
    const backing = memory();
    const a = make(backing);
    solve(a, 9_000);
    const b = make(backing);
    expect(b.panel.count).toBe(1);
    const select = document.createElement("select");
    document.body.append(select);
    select.dispatchEvent(
      new KeyboardEvent("keydown", { code: "Space", bubbles: true, cancelable: true }),
    );
    expect(b.panel.count).toBe(1);
  });
  it("+2, DNF and delete change the last solve and the statistics", () => {
    const ctx = make();
    solve(ctx, 10_000);
    const click = (label: string): void => {
      [...ctx.panel.root.querySelectorAll<HTMLButtonElement>(".timer-after button")]
        .find((b) => b.textContent === label)
        ?.click();
    };
    click("+2");
    expect(ctx.panel.root.querySelector(".timer-result")?.textContent).toMatch(/12\.00\+/);
    click("Remove +2");
    expect(ctx.panel.root.querySelector(".timer-result")?.textContent).toMatch(/10\.00/);
    click("DNF");
    expect(ctx.panel.root.querySelector(".timer-result")?.textContent).toMatch(/DNF/);
    click("Delete");
    expect(ctx.panel.count).toBe(0);
  });
  it("works (without saving) when browser storage is blocked, and says so", () => {
    const full: Backing = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    };
    const ctx = make(full);
    solve(ctx, 5000);
    expect(ctx.panel.count).toBe(1);
    expect(ctx.panel.root.querySelector(".timer-notice")?.textContent).toMatch(
      /isn't letting this page save/,
    );
    const none = make(null);
    solve(none, 5000);
    expect(none.panel.count).toBe(1);
  });
  it("Enter on the big button works like Space, and another tab's solves are merged, not overwritten", () => {
    const ctx = make();
    const key = (type: "keydown" | "keyup"): void => {
      face(ctx.panel).dispatchEvent(
        new KeyboardEvent(type, { code: "Enter", key: "Enter", bubbles: true, cancelable: true }),
      );
    };
    key("keydown");
    ctx.clock.t += 400;
    key("keyup");
    ctx.clock.t += 3000;
    key("keydown");
    key("keyup");
    expect(ctx.panel.count).toBe(1);
    const theirs = JSON.stringify({
      version: 1,
      solves: [{ id: "other-tab", ms: 7000, n: 3, at: 5, scramble: "R", penalty: "none" }],
    });
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY, newValue: theirs }));
    expect(ctx.panel.count).toBe(2);
  });
  it("clearing needs a second press", () => {
    const ctx = make();
    solve(ctx, 5000);
    const clear = [
      ...ctx.panel.root.querySelectorAll<HTMLButtonElement>(".timer-tools button"),
    ].find((b) => /Clear/.test(b.textContent));
    clear?.click();
    expect(ctx.panel.count).toBe(1);
    clear?.click();
    expect(ctx.panel.count).toBe(0);
  });
  it("shows dashes until there are enough solves for an average", () => {
    const ctx = make();
    solve(ctx, 5000);
    expect(ctx.panel.root.querySelector(".timer-stats")?.textContent).toMatch(/Average of 5—/);
    for (let i = 0; i < 5; i++) solve(ctx, 5000 + i * 100);
    expect(ctx.panel.root.querySelector(".timer-stats")?.textContent).not.toMatch(/Average of 5—/);
  });
  it("leaving the timer in the middle of a run discards it, and the run cannot be finished unseen", () => {
    const ctx = make();
    space("keydown");
    ctx.clock.t += 400;
    space("keyup"); // running
    ctx.clock.t += 5000;
    ctx.panel.visible = false;
    expect(ctx.panel.root.querySelector(".timer-notice")?.textContent).toMatch(/discarded/);
    ctx.clock.t += 60_000;
    ctx.panel.visible = true;
    expect(face(ctx.panel).textContent).toBe("0.00");
    space("keydown");
    ctx.clock.t += 400;
    space("keyup");
    ctx.clock.t += 2000;
    space("keydown");
    space("keyup");
    expect(ctx.panel.count).toBe(1);
    expect(face(ctx.panel).textContent).toBe("2.00"); // only the time since the new start
  });
  it("losing focus while holding does not arm or start the timer", () => {
    const ctx = make();
    space("keydown");
    ctx.clock.t += 400;
    window.dispatchEvent(new Event("blur"));
    space("keyup");
    ctx.clock.t += 3000;
    expect(face(ctx.panel).dataset["state"]).toBe("idle");
    expect(ctx.panel.count).toBe(0);
  });
  it("the big button tells screen readers its state in words", () => {
    const ctx = make();
    expect(face(ctx.panel).getAttribute("aria-label")).toMatch(/Hold to get ready/);
    space("keydown");
    ctx.clock.t += 400;
    face(ctx.panel).dispatchEvent(new Event("blur"));
    ctx.panel.visible = true;
    space("keyup");
    expect(face(ctx.panel).getAttribute("aria-label")).toMatch(/Running|Hold/);
  });
  it("+2 targets the solve it was shown for, and clearing removes the result line", () => {
    const ctx = make();
    solve(ctx, 10_000);
    const penalty = [
      ...ctx.panel.root.querySelectorAll<HTMLButtonElement>(".timer-after button"),
    ].find((b) => b.textContent === "+2");
    penalty?.click();
    expect(ctx.panel.root.querySelector(".timer-result")?.textContent).toMatch(/12\.00\+/);
    const clear = [
      ...ctx.panel.root.querySelectorAll<HTMLButtonElement>(".timer-tools button"),
    ].find((b) => /Clear/.test(b.textContent));
    clear?.click();
    clear?.click();
    expect(ctx.panel.root.querySelector(".timer-result")).toBeNull();
  });
  it("hostile saved data is ignored", () => {
    const ctx = make(memory('{"solves":[{"id":"<img onerror=alert(1)>","ms":"x"}]}'));
    expect(ctx.panel.count).toBe(0);
    expect(ctx.panel.root.querySelector("img")).toBeNull();
  });
});
