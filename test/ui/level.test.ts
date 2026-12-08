// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { LEVEL_KEY, loadLevel, parseLevel, saveLevel } from "../../src/ui/level.js";
import { GuidePanel, type Player } from "../../src/ui/guidepanel.js";
import { Store, exampleState, initialState } from "../../src/ui/store.js";

function memory(initial?: string): {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  data: Map<string, string>;
} {
  const data = new Map<string, string>(initial === undefined ? [] : [[LEVEL_KEY, initial]]);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}
const player: Player = { animate: () => Promise.resolve(), render: () => undefined };

describe("level storage", () => {
  it("falls back to beginner for anything unknown", () => {
    expect(parseLevel(null)).toBe("beginner");
    expect(parseLevel("expert")).toBe("beginner");
    expect(parseLevel("pro")).toBe("pro");
    expect(loadLevel(memory("<script>"))).toBe("beginner");
  });
  it("round-trips a choice and survives broken storage", () => {
    const m = memory();
    saveLevel("confident", m);
    expect(loadLevel(m)).toBe("confident");
    const broken = {
      getItem: (): string => {
        throw new Error("blocked");
      },
      setItem: (): void => {
        throw new Error("blocked");
      },
    };
    expect(loadLevel(broken)).toBe("beginner");
    expect(() => {
      saveLevel("pro", broken);
    }).not.toThrow();
    expect(loadLevel(null)).toBe("beginner");
  });
});

describe("guide wording levels", () => {
  const make = (level: "beginner" | "confident" | "pro", seen: string[] = []): GuidePanel => {
    const store = new Store({ ...initialState(3), cube: exampleState(initialState(3), 4).cube });
    const panel = new GuidePanel(
      store,
      player,
      () => undefined,
      undefined,
      level,
      (l) => {
        seen.push(l);
      },
    );
    panel.sync(store.state.cube, true);
    return panel;
  };
  const next = (p: GuidePanel): string => p.root.querySelector(".guide-next")?.textContent ?? "";

  it("beginner keeps the full plain-English line and the intro", () => {
    const p = make("beginner");
    expect(next(p)).toMatch(/^Next move: Turn /);
    expect(p.root.querySelector(".guide-intro")).not.toBeNull();
  });
  it("confident leads with the letter and names the layer by colour", () => {
    const p = make("confident");
    expect(next(p)).toMatch(/^Next move: [A-Za-z0-9']+ \(the \w+-centre layer\)$/);
  });
  it("pro shows the letters only and drops the intro", () => {
    const p = make("pro");
    expect(next(p)).toMatch(/^Next move: [A-Za-z0-9']+$/);
    expect(p.root.querySelector<HTMLElement>(".guide-intro")?.hidden).toBe(true);
  });
  it("changing the selector rewords the step, reports the choice and keeps focus", () => {
    const seen: string[] = [];
    const p = make("beginner", seen);
    document.body.append(p.root);
    const select = p.root.querySelector("select");
    if (!select) throw new Error("no selector");
    select.focus(); // a real person has focus here when they change it
    select.value = "pro";
    select.dispatchEvent(new Event("change"));
    expect(seen).toEqual(["pro"]);
    expect(next(p)).toMatch(/^Next move: [A-Za-z0-9']+$/);
    expect(p.root.querySelectorAll('select[aria-label="Wording level"]')).toHaveLength(1);
    expect(document.activeElement).toBe(select);
    expect(p.root.querySelector<HTMLElement>(".guide-intro")?.hidden).toBe(true);
    p.root.remove();
  });
});
