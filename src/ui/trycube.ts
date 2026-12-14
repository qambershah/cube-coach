import { type Cube } from "../core/index.js";
import { el } from "./dom.js";

export interface TryOptions {
  /** Hands a cube over to be solved on the Learn page (the app decides how). */
  readonly onTry?: (cube: Cube, name: string) => void;
  /** True when the cube already entered would be lost, so we ask first. */
  readonly needsConfirm?: () => boolean;
}

/** A button that hands a cube to the Learn page, asking first if that would replace the person's own cube. */
export function tryControl(
  label: string,
  target: () => { cube: Cube; name: string } | null,
  options: TryOptions,
  before: () => void = () => undefined,
): { root: HTMLElement; button: HTMLButtonElement; reset: () => void } {
  const root = el("div", "pat-try");
  const button = el("button", "action", label);
  button.type = "button";
  const confirm = el("div", "pat-confirm");
  confirm.hidden = true;
  confirm.setAttribute("role", "group");
  confirm.setAttribute("aria-label", "Replace your cube?");
  const hand = (): void => {
    const t = target();
    if (t) options.onTry?.(t.cube, t.name);
  };
  const yes = el("button", "action", "Yes, replace my cube");
  yes.type = "button";
  const no = el("button", "action", "Keep my cube");
  no.type = "button";
  const reset = (): void => {
    confirm.hidden = true;
  };
  yes.addEventListener("click", () => {
    reset();
    hand();
  });
  no.addEventListener("click", () => {
    reset();
    button.focus();
  });
  confirm.append(
    el(
      "p",
      undefined,
      "This puts it on the Learn page, in place of the cube you entered there. You can put your cube back from the Learn page, but only until you reload the page.",
    ),
    yes,
    no,
  );
  button.addEventListener("click", () => {
    before();
    if (options.needsConfirm?.() ?? false) {
      confirm.hidden = false;
      no.focus();
    } else hand();
  });
  root.append(button, confirm);
  return { root, button, reset };
}
