// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { mountApp } from "../../src/ui/app.js";
import { initialState, Store } from "../../src/ui/store.js";

function mount(): { root: HTMLElement; store: Store } {
  document.body.replaceChildren();
  const root = document.createElement("div");
  document.body.append(root);
  const store = mountApp(root, new Store(initialState(3)));
  return { root, store };
}
const sticker = (root: HTMLElement, i: number): HTMLButtonElement => {
  const b = root.querySelector<HTMLButtonElement>(`button.sticker[data-i="${String(i)}"]`);
  if (!b) throw new Error("no sticker");
  return b;
};

describe("app", () => {
  let ctx: ReturnType<typeof mount>;
  beforeEach(() => {
    ctx = mount();
  });

  it("renders the net (54 stickers), the 3D cube (54 tiles), six colour buttons and a camera button", () => {
    expect(ctx.root.querySelectorAll("button.sticker")).toHaveLength(54);
    expect(ctx.root.querySelectorAll(".tile")).toHaveLength(54);
    expect(ctx.root.querySelectorAll("button.swatch")).toHaveLength(6);
    const cam = ctx.root.querySelector<HTMLButtonElement>("button.camera");
    expect(cam?.textContent).toMatch(/camera/i);
    expect(cam?.getAttribute("aria-disabled")).toBe("true"); // camera arrives in a later phase, but the button is always visible
  });
  it("tapping a sticker paints it, updates the counter and the status", () => {
    const orange = ctx.root.querySelector<HTMLButtonElement>('button.swatch[data-c="4"]');
    orange?.click();
    expect(orange?.getAttribute("aria-checked")).toBe("true");
    sticker(ctx.root, 0).click();
    expect(sticker(ctx.root, 0).dataset["c"]).toBe("4");
    expect(ctx.root.querySelectorAll(".tile")[0]?.getAttribute("data-c")).toBe("4");
    expect(orange?.textContent).toContain("2/9"); // the centre plus the tapped sticker
    expect(ctx.root.querySelector(".status-text")?.textContent).toMatch(/47 stickers/);
  });
  it("centres are locked", () => {
    const centre = sticker(ctx.root, 4);
    expect(centre.disabled).toBe(true);
    expect(centre.getAttribute("aria-label")).toMatch(/fixed/);
  });
  it("a solved cube reads as valid; an invalid one names the problem and outlines stickers", () => {
    [...ctx.root.querySelectorAll<HTMLButtonElement>("button.action")]
      .find((b) => b.textContent === "Solved cube")
      ?.click();
    expect(ctx.root.querySelector(".status")?.getAttribute("data-kind")).toBe("ok");
    ctx.root.querySelector<HTMLButtonElement>('button.swatch[data-c="1"]')?.click();
    sticker(ctx.root, 0).click(); // a red sticker among white ones
    expect(ctx.root.querySelector(".status")?.getAttribute("data-kind")).toBe("problem");
    expect(
      ctx.root.querySelectorAll(".sticker.bad").length +
        ctx.root.querySelectorAll(".status-list li").length,
    ).toBeGreaterThan(0);
  });
  it("changing the size rebuilds the net and cube", () => {
    const select = ctx.root.querySelector<HTMLSelectElement>("select");
    if (!select) throw new Error("no select");
    select.value = "5";
    select.dispatchEvent(new Event("change"));
    expect(ctx.root.querySelectorAll("button.sticker")).toHaveLength(150);
    expect(ctx.root.querySelectorAll(".tile")).toHaveLength(150);
  });
  it("never puts markup into the page from data (text only)", () => {
    expect(ctx.root.querySelector("script")).toBeNull();
    expect(ctx.root.querySelector("img, iframe, [onerror], [onclick]")).toBeNull();
  });
});
