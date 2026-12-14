// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { registerWorker, type Registration } from "../../src/pwa/register.js";
import { showUpdateBanner } from "../../src/ui/updatebanner.js";

class FakeReg extends EventTarget {
  waiting: { postMessage: (m: unknown) => void } | null = null;
  installing: (EventTarget & { state: string }) | null = null;
  update = () => Promise.resolve();
}
class FakeContainer extends EventTarget {
  controller: unknown = {};
  reg = new FakeReg();
  register = vi.fn(() => Promise.resolve(this.reg as unknown as Registration));
}

describe("registerWorker", () => {
  it("registers with no HTTP caching of the script", async () => {
    const c = new FakeContainer();
    await registerWorker(c, vi.fn(), vi.fn());
    expect(c.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
  });

  it("does not prompt on the first install (no controller yet)", async () => {
    const c = new FakeContainer();
    c.controller = null;
    const onUpdate = vi.fn();
    await registerWorker(c, onUpdate, vi.fn());
    const worker = Object.assign(new EventTarget(), { state: "installed" });
    c.reg.installing = worker;
    c.reg.waiting = { postMessage: vi.fn() };
    c.reg.dispatchEvent(new Event("updatefound"));
    worker.dispatchEvent(new Event("statechange"));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("prompts once when a new worker finishes installing; apply asks it to skip waiting, then reloads once", async () => {
    const c = new FakeContainer();
    const onUpdate = vi.fn();
    const reload = vi.fn();
    await registerWorker(c, onUpdate, reload);
    const postMessage = vi.fn();
    const worker = Object.assign(new EventTarget(), { state: "installing" });
    c.reg.installing = worker;
    c.reg.dispatchEvent(new Event("updatefound"));
    worker.dispatchEvent(new Event("statechange")); // still installing: nothing yet
    expect(onUpdate).not.toHaveBeenCalled();
    worker.state = "installed";
    c.reg.waiting = { postMessage };
    worker.dispatchEvent(new Event("statechange"));
    worker.dispatchEvent(new Event("statechange"));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled(); // nothing happens without the user's click
    (onUpdate.mock.calls[0] as [() => void])[0]();
    expect(postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();
    c.dispatchEvent(new Event("controllerchange"));
    c.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("prompts for a worker already waiting from an earlier visit", async () => {
    const c = new FakeContainer();
    c.reg.waiting = { postMessage: vi.fn() };
    const onUpdate = vi.fn();
    await registerWorker(c, onUpdate, vi.fn());
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("after Later, a newer waiting worker prompts again; a controller change alone never reloads", async () => {
    const c = new FakeContainer();
    c.reg.waiting = { postMessage: vi.fn() };
    const onUpdate = vi.fn();
    const reload = vi.fn();
    await registerWorker(c, onUpdate, reload);
    c.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
    const worker = Object.assign(new EventTarget(), { state: "installed" });
    c.reg.installing = worker;
    c.reg.dispatchEvent(new Event("updatefound"));
    worker.dispatchEvent(new Event("statechange")); // same waiting worker: no second prompt
    expect(onUpdate).toHaveBeenCalledTimes(1);
    c.reg.waiting = { postMessage: vi.fn() };
    worker.dispatchEvent(new Event("statechange"));
    expect(onUpdate).toHaveBeenCalledTimes(2);
  });

  it("Reload with nothing left waiting (another tab applied it) just reloads", async () => {
    const c = new FakeContainer();
    c.reg.waiting = { postMessage: vi.fn() };
    const onUpdate = vi.fn();
    const reload = vi.fn();
    await registerWorker(c, onUpdate, reload);
    c.reg.waiting = null;
    (onUpdate.mock.calls[0] as [() => void])[0]();
    c.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("showUpdateBanner", () => {
  it("shows a status banner; Reload applies, Later dismisses", () => {
    const apply = vi.fn();
    showUpdateBanner(document.body, apply);
    const banner = document.querySelector(".update-banner");
    expect(banner?.getAttribute("role")).toBe("status");
    expect(banner?.textContent).toContain("Update available");
    (banner?.querySelector(".update-reload") as HTMLButtonElement).click();
    expect(apply).toHaveBeenCalledTimes(1);
    (banner?.querySelector(".update-later") as HTMLButtonElement).click();
    expect(document.querySelector(".update-banner")).toBeNull();
  });
});
