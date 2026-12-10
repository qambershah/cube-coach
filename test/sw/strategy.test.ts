import { describe, expect, it } from "vitest";
import { buildPrecache, hashString, isPrecachable } from "../../src/sw/precache.js";
import {
  OFFLINE_SHELL,
  cacheName,
  isSkipWaiting,
  route,
  staleCaches,
} from "../../src/sw/strategy.js";

const ORIGIN = "https://cube.example";
const PRE = new Set(["/", "/index.html", "/manifest.webmanifest", "/assets/app-1.js"]);
const get = (path: string, mode = "no-cors") => ({ method: "GET", mode, url: ORIGIN + path });

describe("route", () => {
  it("navigations go network-first", () => {
    expect(route(get("/", "navigate"), ORIGIN, PRE)).toBe("navigate");
    expect(route(get("/anything?x=1", "navigate"), ORIGIN, PRE)).toBe("navigate");
  });
  it("precached and hashed assets are cache-first", () => {
    expect(route(get("/assets/app-1.js"), ORIGIN, PRE)).toBe("static");
    expect(route(get("/assets/new-2.css"), ORIGIN, PRE)).toBe("static");
    expect(route(get("/manifest.webmanifest"), ORIGIN, PRE)).toBe("static");
  });
  it("leaves everything else to the browser", () => {
    expect(
      route({ method: "POST", mode: "cors", url: ORIGIN + "/assets/app-1.js" }, ORIGIN, PRE),
    ).toBe("ignore");
    expect(
      route({ method: "GET", mode: "cors", url: "https://other.example/assets/x.js" }, ORIGIN, PRE),
    ).toBe("ignore");
    expect(route(get("/unknown.json"), ORIGIN, PRE)).toBe("ignore");
    expect(route({ method: "GET", mode: "cors", url: "not a url" }, ORIGIN, PRE)).toBe("ignore");
  });
  it("never intercepts the worker script, even as a navigation", () => {
    expect(route(get("/sw.js"), ORIGIN, PRE)).toBe("ignore");
    expect(route(get("/sw.js", "navigate"), ORIGIN, PRE)).toBe("ignore");
  });
});

describe("cache versions", () => {
  it("names caches with the app prefix and the version", () => {
    expect(cacheName("abc")).toBe("cube-coach-abc");
  });
  it("deletes only older caches of this app", () => {
    const keys = [
      "cube-coach-old",
      "cube-coach-new",
      "cube-coach-older",
      "someone-else",
      "workbox-x",
    ];
    expect(staleCaches(keys, "new")).toEqual(["cube-coach-old", "cube-coach-older"]);
    expect(staleCaches(["cube-coach-new"], "new")).toEqual([]);
  });
});

describe("skip waiting message", () => {
  it("accepts only the explicit message", () => {
    expect(isSkipWaiting({ type: "SKIP_WAITING" })).toBe(true);
    for (const bad of [null, undefined, "SKIP_WAITING", {}, { type: "OTHER" }, 5])
      expect(isSkipWaiting(bad)).toBe(false);
  });
});

describe("buildPrecache", () => {
  const files = [
    { url: "/index.html", hash: "h1" },
    { url: "/assets/app-1.js", hash: "h2" },
    { url: "/assets/app-1.js.map", hash: "h3" },
    { url: "/sw.js", hash: "h4" },
    { url: "/_headers", hash: "h5" },
    { url: "/.assetsignore", hash: "h6" },
    { url: "/precache-manifest.json", hash: "h7" },
  ];
  it("keeps app files, adds '/', drops the worker, maps and host config", () => {
    expect(buildPrecache(files).urls).toEqual(["/", "/assets/app-1.js", "/index.html"]);
    expect(isPrecachable("/icon-192.png")).toBe(true);
    expect(isPrecachable("/sw.js")).toBe(false);
  });
  it("precaches the offline shell under '/', not only '/index.html' (Cloudflare redirects that one)", () => {
    expect(OFFLINE_SHELL).toBe("/");
    expect(buildPrecache(files).urls).toContain(OFFLINE_SHELL);
  });
  it("version is stable regardless of order and ignores excluded files", () => {
    const a = buildPrecache(files).version;
    expect(buildPrecache([...files].reverse()).version).toBe(a);
    expect(buildPrecache([...files, { url: "/other.map", hash: "x" }]).version).toBe(a);
    expect(
      buildPrecache(files.map((f) => (f.url === "/sw.js" ? { ...f, hash: "changed" } : f))).version,
    ).toBe(a);
  });
  it("version changes when any precached file changes or is added", () => {
    const a = buildPrecache(files).version;
    expect(
      buildPrecache(files.map((f) => (f.url === "/index.html" ? { ...f, hash: "h1b" } : f)))
        .version,
    ).not.toBe(a);
    expect(buildPrecache([...files, { url: "/icon.png", hash: "z" }]).version).not.toBe(a);
  });
  it("hashString is deterministic and spreads", () => {
    expect(hashString("a")).toBe(hashString("a"));
    expect(hashString("a")).not.toBe(hashString("b"));
    expect(hashString("")).toHaveLength(14);
  });
});
