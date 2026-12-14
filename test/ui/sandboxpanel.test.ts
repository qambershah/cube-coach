// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { type Cube } from "../../src/core/index.js";
import { cubeAfter } from "../../src/ui/sandbox.js";
import { SandboxPanel, type SandboxOptions } from "../../src/ui/sandboxpanel.js";

function make(options: SandboxOptions = {}): SandboxPanel {
  const p = new SandboxPanel({ address: () => "https://example.test/", ...options });
  document.body.replaceChildren(p.root);
  return p;
}
const btn = (p: SandboxPanel, label: string): HTMLButtonElement => {
  const b = [...p.root.querySelectorAll<HTMLButtonElement>("button")].find(
    (x) => x.textContent === label,
  );
  if (!b) throw new Error(`no button ${label}`);
  return b;
};
const moves = (p: SandboxPanel): string => p.root.querySelector(".sb-moves")?.textContent ?? "";

describe("sandbox", () => {
  it("turns, undoes, redoes and resets; a new turn drops the redo history", () => {
    const p = make();
    expect(btn(p, "Undo").disabled).toBe(true);
    expect(btn(p, "Solve this back").disabled).toBe(true);
    btn(p, "R").click();
    btn(p, "U'").click();
    expect(moves(p)).toBe("Your moves: R U'");
    btn(p, "Undo").click();
    expect(moves(p)).toBe("Your moves: R");
    btn(p, "Redo").click();
    expect(moves(p)).toBe("Your moves: R U'");
    btn(p, "Undo").click();
    btn(p, "F2").click();
    expect(btn(p, "Redo").disabled).toBe(true);
    btn(p, "Reset cube").click();
    expect(moves(p)).toBe("No moves yet.");
    expect(document.activeElement?.className).toBe("sb-turn");
  });

  it("copies a link holding only the moves, and still shows it if the clipboard is blocked", async () => {
    const copy = vi.fn(() => Promise.reject(new Error("blocked")));
    const p = make({ copy });
    btn(p, "R").click();
    btn(p, "U'").click();
    btn(p, "Copy link").click();
    await vi.waitFor(() => {
      expect(p.root.querySelector(".sb-status")?.textContent).toMatch(/^Copy the link/);
    });
    expect(p.root.querySelector<HTMLInputElement>(".sb-link")?.value).toBe(
      "https://example.test/#m=R.Ui",
    );
    expect(copy).toHaveBeenCalledWith("https://example.test/#m=R.Ui");
  });

  it("hands its cube over to be solved", () => {
    let got: Cube | null = null;
    const p = make({ onTry: (c) => (got = c) });
    btn(p, "R").click();
    btn(p, "Solve this back").click();
    expect(got).toEqual(cubeAfter(["R"]));
  });

  it("an experiment loads its moves and says what to notice", () => {
    const p = make();
    btn(p, "Try: Two opposite half turns").click();
    expect(moves(p)).toBe("Your moves: R2 L2");
    expect(p.root.querySelector(".sb-notice")?.textContent).toMatch(/left and right/);
    btn(p, "U").click();
    expect(p.root.querySelector(".sb-notice")?.textContent).toBe("");
  });
});
