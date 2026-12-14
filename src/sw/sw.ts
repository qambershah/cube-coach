/// <reference lib="webworker" />
// Cube Coach service worker: versioned precache, cache-first static files, network-first navigation.
// Built by scripts/build-sw.mjs, which injects __PRECACHE__ (the file list and a version hash).
import type { Precache } from "./precache.js";
import { OFFLINE_SHELL, cacheName, isSkipWaiting, route, staleCaches } from "./strategy.js";

declare const __PRECACHE__: Precache;
declare const self: ServiceWorkerGlobalScope;

const NAME = cacheName(__PRECACHE__.version);
const PRECACHED: ReadonlySet<string> = new Set(__PRECACHE__.urls);

// No skipWaiting() here: a new worker waits until the page asks (the "Update available" banner).
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(NAME);
      // cache: "reload" skips the HTTP cache, so a new version never stores stale copies of unhashed files.
      await cache.addAll(__PRECACHE__.urls.map((u) => new Request(u, { cache: "reload" })));
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of staleCaches(await caches.keys(), __PRECACHE__.version))
        await caches.delete(key);
      await self.clients.claim(); // first visit: start controlling the open page so it works offline right away
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (isSkipWaiting(event.data)) void self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const kind = route(req, self.location.origin, PRECACHED);
  if (kind === "navigate") event.respondWith(navigation(req));
  else if (kind === "static") event.respondWith(staticFile(req));
});

async function navigation(req: Request): Promise<Response> {
  try {
    return await fetch(req);
  } catch (err) {
    const shell = await (await caches.open(NAME)).match(OFFLINE_SHELL, { ignoreVary: true });
    // A redirected response cannot answer a navigation; rebuild it as a plain one just in case.
    if (shell) return shell.redirected ? new Response(shell.body, shell) : shell;
    throw err;
  }
}

async function staticFile(req: Request): Promise<Response> {
  const cache = await caches.open(NAME);
  // ignoreVary: servers may send "Vary: Origin" and module scripts carry an Origin header, which would make every lookup miss.
  const hit = await cache.match(req, { ignoreVary: true });
  if (hit) return hit;
  return fetch(req); // not stored: everything the app needs is precached
}
