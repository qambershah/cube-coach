import { el } from "./dom.js";
import { CubeView } from "./cubeview.js";
import { analyse } from "./messages.js";
import { NetView } from "./net.js";
import { COLOURS } from "./palette.js";
import {
  Store,
  clearAll,
  exampleState,
  initialState,
  paint,
  resize,
  select,
  solvedState,
} from "./store.js";
import { colourCounts } from "../core/index.js";
import { GuidePanel } from "./guidepanel.js";

const SIZES = [2, 3, 4, 5, 6, 7] as const;

/** Builds the whole page into `root` and keeps it in sync with the store. */
export function mountApp(root: HTMLElement, store = new Store(initialState())): Store {
  const header = el("header", "top");
  header.append(el("h1", "title", "Cube Coach"));
  const sizeLabel = el("label", "size", "Cube size ");
  const sizeSelect = el("select");
  sizeSelect.id = "size";
  sizeSelect.setAttribute("aria-label", "Cube size");
  for (const n of SIZES) {
    const o = el("option", undefined, `${String(n)}x${String(n)}`);
    o.value = String(n);
    if (n === 3) o.selected = true;
    sizeSelect.append(o);
  }
  sizeLabel.append(sizeSelect);
  header.append(sizeLabel);

  const cubeView = new CubeView();
  const stage = el("section", "stage");
  stage.setAttribute("aria-label", "3D view of your cube");
  stage.append(cubeView.root);

  const entry = el("section", "entry");
  entry.setAttribute("aria-label", "Enter your cube");
  const hint = el(
    "p",
    "hint",
    "Hold your cube with white in the middle of the top and green facing you, then copy what you see.",
  );
  const palette = el("div", "palette");
  palette.setAttribute("role", "radiogroup");
  palette.setAttribute("aria-label", "Colour to paint with");
  const swatches = COLOURS.map((c) => {
    const b = el("button", "swatch");
    b.type = "button";
    b.dataset["c"] = String(c.id);
    b.setAttribute("role", "radio");
    const label = el("span", "swatch-name", `${c.letter} ${c.name}`);
    const count = el("span", "swatch-count");
    b.append(label, count);
    b.addEventListener("click", () => {
      store.update((s) => select(s, c.id));
    });
    b.addEventListener("keydown", (e) => {
      const step =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? 1
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? -1
            : 0;
      let to = -1;
      if (e.key === "Home") to = 0;
      else if (e.key === "End") to = COLOURS.length - 1;
      else if (step !== 0) to = (c.id + step + COLOURS.length) % COLOURS.length;
      if (to < 0) return;
      e.preventDefault();
      store.update((st) => select(st, to));
      swatches[to]?.b.focus();
    });
    palette.append(b);
    return { b, count, id: c.id };
  });

  const net = new NetView((i) => {
    store.update((s) => paint(s, i));
  });

  const actions = el("div", "actions");
  const camera = el("button", "action camera", "Scan with camera");
  camera.type = "button";
  camera.setAttribute("aria-disabled", "true");
  camera.setAttribute("aria-describedby", "camera-note");
  const cameraNote = el("span", "note", "(coming soon)");
  cameraNote.id = "camera-note";
  const example = el("button", "action", "Try an example");
  example.type = "button";
  let seed = 1;
  example.addEventListener("click", () => {
    store.update((s) => exampleState(s, seed++));
  });
  const solvedBtn = el("button", "action", "Solved cube");
  solvedBtn.type = "button";
  solvedBtn.addEventListener("click", () => {
    store.update(solvedState);
  });
  const clear = el("button", "action", "Clear");
  clear.type = "button";
  clear.addEventListener("click", () => {
    store.update(clearAll);
  });
  actions.append(camera, cameraNote, example, solvedBtn, clear);

  const status = el("section", "status");
  status.setAttribute("aria-label", "Cube status");
  // Screen readers hear a short announcement only when the overall state changes, not on every tap.
  const announce = el("p", "sr-only");
  announce.setAttribute("role", "status");
  const statusText = el("p", "status-text");
  const statusList = el("ul", "status-list");
  status.append(statusText, statusList, announce);

  entry.append(hint, actions, palette, net.root);
  const guide = new GuidePanel(store, cubeView, () => {
    cubeView.render(guide.shown ?? store.state.cube, new Set(), guide.focus);
  });
  const main = el("main", "layout");
  main.append(stage, guide.root, entry, status);
  root.replaceChildren(header, main);

  sizeSelect.addEventListener("change", () => {
    store.update((s) => resize(s, Number(sizeSelect.value)));
  });

  let lastKind = "";
  const render = (): void => {
    const { cube, selected } = store.state;
    const st = analyse(cube);
    const marks = new Set(st.highlights);
    guide.sync(cube, st.kind === "ok" && cube.n === 3);
    cubeView.render(guide.shown ?? cube, marks, guide.focus);
    net.render(cube, marks, guide.focus);
    const counts = colourCounts(cube);
    for (const s of swatches) {
      s.b.setAttribute("aria-checked", String(s.id === selected));
      s.b.classList.toggle("selected", s.id === selected);
      s.b.tabIndex = s.id === selected ? 0 : -1; // one Tab stop; arrow keys move within the group
      s.count.textContent = `${String(counts[s.id] ?? 0)}/${String(cube.n * cube.n)}`;
    }
    status.dataset["kind"] = st.kind;
    if (statusText.textContent !== st.text) statusText.textContent = st.text;
    const detailKey = st.details.join("\n");
    if (statusList.dataset["key"] !== detailKey) {
      statusList.dataset["key"] = detailKey;
      statusList.replaceChildren(...st.details.map((d) => el("li", undefined, d)));
    }
    if (lastKind !== st.kind) {
      lastKind = st.kind;
      announce.textContent = st.kind === "incomplete" ? "" : st.text;
    }
  };
  store.subscribe(render);
  render();
  return store;
}
