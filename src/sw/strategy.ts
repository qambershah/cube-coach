// Pure decisions for the service worker, so they can be unit-tested without a browser.

export const CACHE_PREFIX = "cube-coach-";

export const cacheName = (version: string): string => `${CACHE_PREFIX}${version}`;

/** Caches that belong to this app but not to the current version: delete them on activate. Other apps' caches are left alone. */
export function staleCaches(keys: readonly string[], version: string): string[] {
  const current = cacheName(version);
  return keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== current);
}

export type Route = "ignore" | "navigate" | "static";

export interface RequestInfo {
  readonly method: string;
  readonly mode: string;
  readonly url: string;
}

/**
 * How the worker handles a request.
 * - navigate: network first, offline fallback to the cached app shell
 * - static: cache first (precached files and hashed /assets/*)
 * - ignore: not ours, leave it to the browser (non-GET, other origins, the worker script itself, anything unknown)
 */
export function route(req: RequestInfo, origin: string, precached: ReadonlySet<string>): Route {
  if (req.method !== "GET") return "ignore";
  let url: URL;
  try {
    url = new URL(req.url);
  } catch {
    return "ignore";
  }
  if (url.origin !== origin) return "ignore";
  if (url.pathname === "/sw.js" || url.pathname === "/precache-manifest.json") return "ignore";
  if (req.mode === "navigate") return "navigate";
  if (precached.has(url.pathname) || url.pathname.startsWith("/assets/")) return "static";
  return "ignore";
}

/**
 * The cache key to serve a navigation from when offline: always the app shell (it is a single-page app).
 * "/" rather than "/index.html": Cloudflare static assets redirect /index.html to /, so the copy cached under
 * /index.html is a redirected response, which the browser refuses as the answer to a navigation.
 */
export const OFFLINE_SHELL = "/";

/** True for a message that asks a waiting worker to take over. Only the update banner sends it. */
export function isSkipWaiting(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    (data as { type?: unknown }).type === "SKIP_WAITING"
  );
}
