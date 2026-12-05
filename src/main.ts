import "./ui/style.css";
import { mountApp } from "./ui/app.js";
import { persistCube, restoreState } from "./ui/persist.js";
import { Store } from "./ui/store.js";
import { browserCamera } from "./ui/scanpanel.js";

const root = document.getElementById("app");
if (root) {
  const store = new Store(restoreState());
  // Only the cube is saved (not the paint colour or scan doubts), on this device only.
  mountApp(root, store, browserCamera, {}, {}, (cube) => {
    persistCube(cube);
  });
}
