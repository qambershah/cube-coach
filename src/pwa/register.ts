// Registers the service worker and reports when an updated version is waiting. DOM-free types so it can be tested with fakes.

/** A plain string, or a TrustedScriptURL (the production CSP requires Trusted Types for script URLs). */
export type ScriptUrl = string | object;

export interface WaitingWorker {
  postMessage(message: unknown): void;
}

export interface InstallingWorker extends EventTarget {
  readonly state: string;
}

export interface Registration extends EventTarget {
  readonly waiting: WaitingWorker | null;
  readonly installing: InstallingWorker | null;
  update(): Promise<unknown>;
}

export interface Container extends EventTarget {
  readonly controller: unknown;
  register(
    url: ScriptUrl,
    options?: { scope?: string; updateViaCache?: "none" | "imports" | "all" },
  ): Promise<Registration>;
}

/**
 * Registers the worker. When a new version has installed and is waiting, calls `onUpdate(apply)`.
 * `apply` asks the waiting worker to take over and reloads once the new worker controls the page.
 * A first install (no controller yet) is not an update, so it never prompts.
 */
export async function registerWorker(
  container: Container,
  onUpdate: (apply: () => void) => void,
  reload: () => void,
  url: ScriptUrl = "/sw.js",
): Promise<Registration> {
  const reg = await container.register(url, { scope: "/", updateViaCache: "none" });
  let announced = false;
  const announce = (): void => {
    if (announced || !reg.waiting || !container.controller) return;
    announced = true;
    onUpdate(() => {
      let reloaded = false;
      container.addEventListener("controllerchange", () => {
        if (reloaded) return; // controllerchange can fire more than once
        reloaded = true;
        reload();
      });
      reg.waiting?.postMessage({ type: "SKIP_WAITING" });
    });
  };
  announce(); // a worker may already be waiting from an earlier visit
  reg.addEventListener("updatefound", () => {
    const worker = reg.installing;
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed") announce();
    });
  });
  return reg;
}
