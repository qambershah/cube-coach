// Pure helpers shared by the build script and the service worker. No DOM, no imports: Node can run this file directly.

export interface PrecacheEntry {
  /** URL path as served, e.g. "/assets/index-ab12.js". */
  readonly url: string;
  /** Hash of the file content (any stable string). */
  readonly hash: string;
}

export interface Precache {
  /** Changes whenever any precached file's name or content changes. Names the cache. */
  readonly version: string;
  /** Every URL to store at install time (sorted, no duplicates). */
  readonly urls: readonly string[];
}

/** Files in dist that must never be precached: the worker itself (it has to stay revalidated), maps, host config. */
export function isPrecachable(url: string): boolean {
  if (url === "/sw.js" || url === "/precache-manifest.json" || url === "/_headers") return false;
  if (url.split("/").some((part) => part.startsWith("."))) return false; // dotfiles such as .assetsignore
  return !url.endsWith(".map");
}

/** Small non-cryptographic 53-bit string hash (cyrb53). Enough to tell two builds apart; not for security. */
export function hashString(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

/** Turns the built files into the precache list and a version that changes with any file change. */
export function buildPrecache(entries: readonly PrecacheEntry[]): Precache {
  const kept = entries
    .filter((e) => isPrecachable(e.url))
    .sort((a, b) => a.url.localeCompare(b.url));
  const urls = new Set(kept.map((e) => e.url));
  // The start URL serves index.html, so cache it under "/" too (the offline navigation fallback).
  if (urls.has("/index.html")) urls.add("/");
  const version = hashString(kept.map((e) => `${e.url}\0${e.hash}`).join("\n"));
  return { version, urls: [...urls].sort() };
}
