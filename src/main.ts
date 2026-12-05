import "./ui/style.css";
import { mountApp } from "./ui/app.js";
import { persistCube, restoreState } from "./ui/persist.js";
import { Store } from "./ui/store.js";

const root = document.getElementById("app");
if (root) {
  const store = new Store(restoreState());
  mountApp(root, store);
  let saved = store.state.cube;
  store.subscribe((s) => {
    if (s.cube === saved) return; // only the cube is saved (not the paint colour or scan doubts)
    saved = s.cube;
    persistCube(s.cube);
  });
}
