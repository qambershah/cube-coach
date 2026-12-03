import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** Collects console errors and CSP violations so any of them fails the test. */
async function watch(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return problems;
}

const sticker = (page: Page, i: number): ReturnType<Page["locator"]> =>
  page.locator(`button.sticker[data-i="${String(i)}"]`);

test("loads under the production CSP without errors", async ({ page }) => {
  const problems = await watch(page);
  const res = await page.goto("/");
  expect(res?.headers()["content-security-policy"]).toContain("default-src 'self'");
  await expect(page.locator("button.sticker")).toHaveCount(54);
  await expect(page.locator(".tile")).toHaveCount(54);
  expect(problems).toEqual([]);
});

test("tap colours: counters and status update; centres are locked", async ({ page }) => {
  const problems = await watch(page);
  await page.goto("/");
  await expect(sticker(page, 4)).toBeDisabled();
  await page.locator('button.swatch[data-c="4"]').click();
  await sticker(page, 0).click();
  await expect(sticker(page, 0)).toHaveAttribute("data-c", "4");
  await expect(page.locator('button.swatch[data-c="4"]')).toContainText("2/9");
  await expect(page.locator(".status-text")).toContainText("47 stickers");
  expect(problems).toEqual([]);
});

test("example and solved cubes validate; a wrong sticker is outlined with a plain-English reason", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".status")).toHaveAttribute("data-kind", "ok");
  await page.getByRole("button", { name: "Solved cube" }).click();
  await page.locator('button.swatch[data-c="1"]').click();
  await sticker(page, 0).click();
  await expect(page.locator(".status")).toHaveAttribute("data-kind", "problem");
  await expect(page.locator(".sticker.bad").first()).toBeVisible();
  await expect(page.locator(".status-list li").first()).toBeVisible();
});

test("any size works: 5x5 and 7x7 build the net and cube", async ({ page }) => {
  await page.goto("/");
  await page.selectOption("#size", "5");
  await expect(page.locator("button.sticker")).toHaveCount(150);
  await page.selectOption("#size", "7");
  await expect(page.locator("button.sticker")).toHaveCount(294);
  await expect(page.locator(".tile")).toHaveCount(294);
});

test("the 3D cube can be dragged to look around", async ({ page }) => {
  await page.goto("/");
  const before = await page.locator(".cube").evaluate((e) => (e as HTMLElement).style.transform);
  const box = await page.locator(".scene").boundingBox();
  if (!box) throw new Error("no scene");
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 90, { steps: 5 });
  await page.mouse.up();
  const after = await page.locator(".cube").evaluate((e) => (e as HTMLElement).style.transform);
  expect(after).not.toBe(before);
});

test("camera and tap entry are both on screen; page has no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Scan with camera/ })).toBeVisible();
  await expect(page.locator(".net")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("no accessibility violations (axe)", async ({ page }) => {
  await page.goto("/");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
