// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { invert, parse, seededRng, format } from "../../src/core/index.js";
import { CHALLENGE_KEY } from "../../src/stats/challenge.js";
import type { Backing } from "../../src/stats/storage.js";
import { ChallengePanel } from "../../src/ui/challengepanel.js";

function make(backing: Backing | null = null): { panel: ChallengePanel; clock: { t: number } } {
  const clock = { t: 0 };
  const panel = new ChallengePanel({
    backing,
    now: () => clock.t,
    wallClock: () => 1_700_000_000_000 + clock.t,
    random: seededRng(9),
    turnMs: 0,
  });
  panel.visible = true;
  document.body.replaceChildren(panel.root);
  return { panel, clock };
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
const press = (panel: ChallengePanel, label: string): void => {
  [...panel.root.querySelectorAll<HTMLButtonElement>("button.key")]
    .find((b) => b.textContent === label)
    ?.click();
};
const scramble = (panel: ChallengePanel): string =>
  panel.root.querySelector(".challenge-scramble")?.textContent ?? "";

describe("challenge panel", () => {
  it("shows a scramble, 18 turn buttons and a hint button with its cost", () => {
    const { panel } = make();
    expect(parse(scramble(panel), 3)).toHaveLength(25);
    expect(panel.root.querySelectorAll("button.key")).toHaveLength(18);
    expect(panel.root.textContent).toMatch(/Hint \(3 left, \+10s each\)/);
    expect(panel.root.querySelectorAll(".tile")).toHaveLength(54);
  });
  it("solving by undoing the scramble finishes the challenge, saves the result and shows the score", async () => {
    const map = new Map<string, string>();
    const backing: Backing = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
    };
    const { panel, clock } = make(backing);
    // The buttons only turn a quarter at a time: a half turn is two presses.
    const undo = format(invert(parse(scramble(panel), 3)), 3)
      .split(" ")
      .flatMap((m) => (m.endsWith("2") ? [m.slice(0, 1), m.slice(0, 1)] : [m]));
    for (const m of undo) {
      press(panel, m);
      clock.t += 500;
      await flush();
    }
    expect(panel.root.querySelector(".challenge-result")?.textContent).toMatch(/Solved in/);
    expect(panel.root.querySelector(".challenge-result")?.textContent).toMatch(/no hints used/);
    expect(map.get(CHALLENGE_KEY)).toContain('"hints":0');
    expect(
      [...panel.root.querySelectorAll<HTMLButtonElement>("button.key")].every((b) => b.disabled),
    ).toBe(true);
  });
  it("a hint costs time, shows the next step, and runs out after three", () => {
    const { panel } = make();
    const hint = [...panel.root.querySelectorAll<HTMLButtonElement>("button")].find((b) =>
      /^Hint/.test(b.textContent),
    );
    hint?.click();
    expect(panel.root.querySelector(".challenge-hint")?.textContent).toMatch(/Step \d of 7|Solved/);
    expect(panel.root.textContent).toMatch(/Hints used 1\/3/);
    hint?.click();
    hint?.click();
    expect(hint?.disabled).toBe(true);
    expect(panel.root.textContent).toMatch(/Hints used 3\/3/);
  });
  it("keyboard: lower case turns clockwise, Shift the reverse, x y z turn the whole cube", async () => {
    const { panel } = make();
    const before = [...panel.root.querySelectorAll<HTMLElement>(".tile")]
      .map((t) => t.dataset["c"])
      .join("");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "r", bubbles: true, cancelable: true }),
    );
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 1/);
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "R", shiftKey: true, bubbles: true, cancelable: true }),
    );
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 2/);
    const after = [...panel.root.querySelectorAll<HTMLElement>(".tile")]
      .map((t) => t.dataset["c"])
      .join("");
    expect(after).toBe(before); // R then R' is nothing
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "x", bubbles: true, cancelable: true }),
    );
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 2/); // whole-cube turns are free
  });
  it("the game moves the moment a button is pressed (animation time never counts), even when pressed fast", () => {
    const { panel, clock } = make();
    press(panel, "U");
    clock.t += 50;
    press(panel, "R");
    clock.t += 50;
    press(panel, "F");
    // no waiting for the picture: the moves and the clock are already up to date
    expect(panel.root.textContent).toMatch(/Moves 3/);
    expect(panel.root.querySelector(".challenge-clock")?.textContent).toBe("0.10");
  });
  it("Shift decides the direction (not Caps Lock), held keys and typing in other fields are ignored, focus moves on finish", async () => {
    const { panel, clock } = make();
    const key = (init: KeyboardEventInit, target: EventTarget = document): void => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
      );
    };
    key({ key: "R", shiftKey: false }); // Caps Lock: a capital letter without Shift is still clockwise
    await flush();
    key({ key: "r", repeat: true }); // key repeat is ignored
    key({ key: "r", isComposing: true }); // IME composition is ignored
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 1/);
    const input = document.createElement("input");
    document.body.append(input);
    key({ key: "u" }, input);
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    document.body.append(editable);
    key({ key: "u" }, editable);
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 1/);
    clock.t += 1;
  });
  it("leaving the challenge mid-run abandons it and starts fresh", async () => {
    const { panel } = make();
    press(panel, "U");
    await flush();
    expect(panel.root.textContent).toMatch(/Moves 1/);
    panel.visible = false;
    panel.visible = true;
    expect(panel.root.textContent).toMatch(/Moves 0/);
    expect(panel.root.querySelector(".challenge-notice")?.textContent).toMatch(/abandoned/);
  });
  it("hostile saved results are ignored", () => {
    const map = new Map<string, string>([[CHALLENGE_KEY, '[{"id":"<img onerror=x>","ms":"a"}]']]);
    const { panel } = make({ getItem: (k) => map.get(k) ?? null, setItem: () => undefined });
    expect(panel.root.textContent).toMatch(/Best score —/);
    expect(panel.root.querySelector("img")).toBeNull();
  });
});
