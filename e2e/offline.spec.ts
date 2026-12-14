import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Waits until the page is controlled by the worker (it claims the first page after installing). */
async function controlled(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test("installs, then loads and works offline after a reload", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(m.text());
  });
  await page.goto("/");
  await controlled(page);
  const names = await page.evaluate(() => caches.keys());
  expect(names.filter((n) => n.startsWith("cube-coach-"))).toHaveLength(1);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("button.sticker")).toHaveCount(54);
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".status")).toHaveAttribute("data-kind", "ok");
  expect(problems).toEqual([]);
});

test("works offline when the host redirects /index.html to / (Cloudflare static assets)", async ({
  page,
  context,
  baseURL,
}) => {
  const site = await deployWithChangedWorker(baseURL ?? "", { redirectIndex: true });
  try {
    await page.goto(site.origin + "/");
    await controlled(page);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator("button.sticker")).toHaveCount(54);
  } finally {
    await site.close();
  }
});

test("ships sw.js and a precache manifest that excludes the worker itself", async ({ request }) => {
  const res = await request.get("/sw.js");
  expect(res.status()).toBe(200);
  const manifest = (await (await request.get("/precache-manifest.json")).json()) as {
    urls: string[];
  };
  expect(manifest.urls).not.toContain("/sw.js");
  expect(manifest.urls).toContain("/index.html");
});

/**
 * A tiny proxy in front of the preview server that serves sw.js with one extra comment line, like a new deploy.
 * (context.route() cannot intercept service worker script fetches, so the test needs a real second origin.)
 * With `redirectIndex` it also answers /index.html with a 307 to "/", as Cloudflare static assets do.
 */
async function deployWithChangedWorker(
  upstream: string,
  { redirectIndex = false } = {},
): Promise<{ origin: string; deploy: () => void; close: () => Promise<void> }> {
  let deployed = false;
  const server = createServer((req, res) => {
    void (async () => {
      if (redirectIndex && req.url === "/index.html") {
        res.writeHead(307, { Location: "/" }).end();
        return;
      }
      // Only the path and query come from the request; the host is always the preview server.
      const { pathname, search } = new URL(req.url ?? "/", "http://localhost");
      const up = await fetch(new URL(upstream).origin + pathname + search);
      const headers = Object.fromEntries(
        [...up.headers].filter(
          ([k]) => !["content-encoding", "content-length", "transfer-encoding"].includes(k),
        ),
      );
      // Over plain-http localhost, upgrade-insecure-requests would turn the redirect into https://localhost and
      // fail; in production (https) it changes nothing, so drop it for the redirect test only.
      const csp = headers["content-security-policy"];
      if (redirectIndex && csp)
        headers["content-security-policy"] = csp.replace(/;\s*upgrade-insecure-requests/, "");
      const body = Buffer.from(await up.arrayBuffer());
      const changed =
        deployed && req.url === "/sw.js" ? Buffer.concat([body, Buffer.from("\n//v2")]) : body;
      res.writeHead(up.status, headers).end(changed);
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://localhost:${String(port)}`,
    deploy: () => {
      deployed = true;
    },
    close: () =>
      new Promise((r) =>
        server.close(() => {
          r();
        }),
      ),
  };
}

test("a changed worker shows the update banner; it is accessible and Reload swaps in the new version", async ({
  page,
  baseURL,
}) => {
  const site = await deployWithChangedWorker(baseURL ?? "");
  try {
    await page.goto(site.origin + "/");
    await controlled(page);
    // The first worker is not an "update": no banner.
    await expect(page.locator(".update-banner")).toHaveCount(0);

    site.deploy();
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.getRegistration())?.update();
    });
    const banner = page.locator(".update-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Update available");
    expect((await new AxeBuilder({ page }).include(".update-banner").analyze()).violations).toEqual(
      [],
    );
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

    // The old worker keeps running until the user agrees (no silent skipWaiting).
    const waiting = await page.evaluate(
      async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state,
    );
    expect(waiting).toBe("installed");

    // Reload: the new worker takes over and the page reloads under it, with no banner.
    await Promise.all([
      page.waitForEvent("load"),
      banner.getByRole("button", { name: "Reload" }).click(),
    ]);
    await expect(page.locator("button.sticker")).toHaveCount(54);
    await expect(page.locator(".update-banner")).toHaveCount(0);
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistration())?.waiting ?? null,
      ),
    ).toBeNull();
  } finally {
    await site.close();
  }
});
