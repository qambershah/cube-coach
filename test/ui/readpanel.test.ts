// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { READINGS } from "../../src/ui/readings.js";
import { ReadPanel } from "../../src/ui/readpanel.js";

describe("read panel", () => {
  it("lists every reading collapsed and is hidden until its tab opens", () => {
    const p = new ReadPanel();
    expect(p.root.hidden).toBe(true);
    p.visible = true;
    const items = p.root.querySelectorAll<HTMLDetailsElement>("details");
    expect(items).toHaveLength(READINGS.length);
    expect([...items].every((d) => !d.open)).toBe(true);
  });

  it("open() shows one reading and closes the rest", () => {
    const p = new ReadPanel();
    document.body.append(p.root);
    p.open("wrong");
    p.open("method");
    const open = [...p.root.querySelectorAll<HTMLDetailsElement>("details")].filter((d) => d.open);
    expect(open.map((d) => d.id)).toEqual(["read-method"]);
    p.open("nope");
    expect(p.root.querySelectorAll("details[open]")).toHaveLength(1);
    p.root.remove();
  });
});
