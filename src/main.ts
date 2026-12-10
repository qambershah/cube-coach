import "./ui/style.css";
import { mountApp } from "./ui/app.js";
import { persistCube, restoreState } from "./ui/persist.js";
import { Store } from "./ui/store.js";
import { browserCamera } from "./ui/scanpanel.js";
import { registerWorker, type Container } from "./pwa/register.js";
import { showUpdateBanner } from "./ui/updatebanner.js";

/** The little of the Trusted Types API we use (TypeScript's DOM lib does not declare it). */
interface TrustedTypesLike {
  createPolicy(
    name: string,
    rules: { createScriptURL: (input: string) => string },
  ): { createScriptURL(input: string): object };
}

const root = document.getElementById("app");
if (root) {
  const store = new Store(restoreState());
  // Only the cube is saved (not the paint colour or scan doubts), on this device only.
  mountApp(root, store, browserCamera, {}, {}, (cube) => {
    persistCube(cube);
  });
}

// Offline support: production builds only (the dev server serves unbundled modules the worker must not cache).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const container = navigator.serviceWorker as unknown as Container;
  // The CSP says require-trusted-types-for 'script', so the worker URL must come from a named policy that
  // only ever hands out our own worker script. (No `trusted-types` allow-list is set, so creating it is permitted.)
  const tt = (window as unknown as { trustedTypes?: TrustedTypesLike }).trustedTypes;
  const swUrl: string | object = tt
    ? tt
        .createPolicy("cube-coach-sw", {
          createScriptURL: (u) => {
            if (u !== "/sw.js") throw new TypeError("unexpected worker URL");
            return u;
          },
        })
        .createScriptURL("/sw.js")
    : "/sw.js";
  let hideBanner: (() => void) | undefined;
  registerWorker(
    container,
    (apply) => {
      hideBanner?.(); // a newer version replaces an earlier, unanswered prompt
      hideBanner = showUpdateBanner(document.body, apply);
    },
    () => {
      location.reload();
    },
    swUrl,
  ).then(
    (reg) => {
      // Look for a new version when the app comes back to the foreground.
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") void reg.update().catch(() => undefined);
      });
    },
    () => undefined, // no worker (private mode, blocked): the app simply works online as before
  );
}
