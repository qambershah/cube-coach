import { el } from "./dom.js";

/** A small non-blocking banner: "Update available, reload". Returns a function that removes it. */
export function showUpdateBanner(parent: HTMLElement, apply: () => void): () => void {
  const banner = el("div", "update-banner");
  banner.setAttribute("role", "status");
  const text = el("span", "update-text", "Update available.");
  const reload = el("button", "update-reload", "Reload");
  reload.type = "button";
  const later = el("button", "update-later", "Later");
  later.type = "button";
  const remove = (): void => {
    banner.remove();
  };
  reload.addEventListener("click", () => {
    reload.disabled = true;
    text.textContent = "Updating...";
    apply();
  });
  later.addEventListener("click", remove);
  banner.append(text, reload, later);
  parent.append(banner);
  return remove;
}
