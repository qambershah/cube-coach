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
    palette.append(b);
    return { b, count, id: c.id };
  });

  const net = new NetView((i) => {
    store.update((s) => paint(s, i));
  });

  const actions = el("div", "actions");
  const camera = el("button", "action camera", "Scan with camera");
  camera.type = "button";
  camera.disabled = true;
  camera.title = "Camera scanning is coming in the next update";
  const cameraNote = el("span", "note", "(coming soon)");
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
  status.setAttribute("aria-live", "polite");
  const statusText = el("p", "status-text");
  const statusList = el("ul", "status-list");
  status.append(statusText, statusList);

  entry.append(hint, palette, net.root, actions);
  const main = el("main", "layout");
  main.append(stage, entry, status);
  root.replaceChildren(header, main);

  sizeSelect.addEventListener("change", () => {
    store.update((s) => resize(s, Number(sizeSelect.value)));
  });

  const render = (): void => {
    const { cube, selected } = store.state;
    const st = analyse(cube);
    const marks = new Set(st.highlights);
    cubeView.render(cube, marks);
    net.render(cube, marks);
    const counts = colourCounts(cube);
    for (const s of swatches) {
      s.b.setAttribute("aria-checked", String(s.id === selected));
      s.b.classList.toggle("selected", s.id === selected);
      s.count.textContent = `${String(counts[s.id] ?? 0)}/${String(cube.n * cube.n)}`;
    }
    status.dataset["kind"] = st.kind;
    statusText.textContent = st.text;
    statusList.replaceChildren(...st.details.map((d) => el("li", undefined, d)));
  };
  store.subscribe(render);
  render();
  return store;
}
