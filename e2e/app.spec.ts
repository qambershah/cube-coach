import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { movePerm } from "../src/core/geometry.js";
import { invert, parse, randomState3, seededRng } from "../src/core/index.js";
import { SCAN_STEPS } from "../src/vision/sequence.js";
import { TYPICAL_RGB } from "../src/vision/color.js";
import { FIXTURE_GRID } from "../playwright.config.js";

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
  await expect(page.locator(".stage .tile")).toHaveCount(54);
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
  await expect(page.locator(".stage .tile")).toHaveCount(294);
});

test("the 3D cube can be dragged to look around", async ({ page }) => {
  await page.goto("/");
  const before = await page
    .locator(".stage .cube")
    .evaluate((e) => (e as HTMLElement).style.transform);
  const box = await page.locator(".stage .scene").boundingBox();
  if (!box) throw new Error("no scene");
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 90, { steps: 5 });
  await page.mouse.up();
  const after = await page
    .locator(".stage .cube")
    .evaluate((e) => (e as HTMLElement).style.transform);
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

test("on a phone the camera button is on the first screen, next to the cube", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone only");
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Scan with camera/ })).toBeInViewport();
  await expect(page.locator(".stage .scene")).toBeInViewport();
});

test("stickers stay at least 24px wide at every size on a phone (face tabs for big cubes)", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone only");
  await page.goto("/");
  for (const n of [2, 3, 4, 5, 6, 7]) {
    await page.selectOption("#size", String(n));
    const w = await page
      .locator("button.sticker:visible")
      .first()
      .evaluate((e) => e.getBoundingClientRect().width);
    expect(w, `${String(n)}x${String(n)}`).toBeGreaterThanOrEqual(24);
  }
  // On a big cube the other faces are one tap away.
  await page.getByRole("button", { name: "Top" }).click();
  await expect(page.locator("button.sticker:visible")).toHaveCount(49);
  await page.locator('button.sticker:visible[data-i="0"]').click();
});

test("7x7 also shows one face at a time on a wide screen", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop only");
  await page.goto("/");
  await page.selectOption("#size", "7");
  await expect(page.locator("button.sticker:visible")).toHaveCount(49);
});

test("the palette works from the keyboard (one tab stop, arrow keys move the colour)", async ({
  page,
}) => {
  await page.goto("/");
  const selected = page.locator('button.swatch[aria-checked="true"]');
  await expect(selected).toHaveAttribute("data-c", "0");
  await selected.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator('button.swatch[aria-checked="true"]')).toHaveAttribute("data-c", "1");
  await page.keyboard.press("End");
  await expect(page.locator('button.swatch[aria-checked="true"]')).toHaveAttribute("data-c", "5");
  await expect(page.locator('button.swatch[tabindex="0"]')).toHaveCount(1);
});

test("3D faces follow the net's reading order (U back-to-front, F and R left-to-right)", async ({
  page,
}) => {
  await page.goto("/");
  const BASE: Record<string, number> = { U: 0, R: 9, F: 18 };
  const pos = async (face: string, i: number): Promise<{ x: number; y: number }> =>
    page.locator(`.stage .tile[data-i="${String((BASE[face] ?? 0) + i)}"]`).evaluate((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
  const u0 = await pos("U", 0);
  const u6 = await pos("U", 6);
  expect(u0.y).toBeLessThan(u6.y); // top face row 0 is the back row, nearer the top of the screen
  const f0 = await pos("F", 0);
  const f2 = await pos("F", 2);
  const f6 = await pos("F", 6);
  expect(f0.x).toBeLessThan(f2.x);
  expect(f0.y).toBeLessThan(f6.y);
  const r0 = await pos("R", 0);
  const r2 = await pos("R", 2);
  expect(r0.x).toBeLessThan(r2.x); // right face column 0 touches the front
});

test("no accessibility violations in dark mode or at 7x7", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.selectOption("#size", "7");
  results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("no sideways scroll on very narrow screens (320 and 360 px), at 3x3 and 7x7", async ({
  page,
}) => {
  await page.goto("/");
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 700 });
    for (const n of [3, 7]) {
      await page.selectOption("#size", String(n));
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${String(width)}px, ${String(n)}x${String(n)}`).toBeLessThanOrEqual(0);
    }
  }
});

test("guided solve: following every step from an example ends solved", async ({ page }) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // moves apply instantly, so the whole solve is quick
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".guide")).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await page.locator(".guide-title", { hasText: "Solved!" }).count()) break;
    await page.getByRole("button", { name: "Play all" }).click();
    await expect(page.getByRole("button", { name: "Next move" })).toBeDisabled({ timeout: 20_000 });
    await page.getByRole("button", { name: /next step/ }).click();
  }
  await expect(page.locator(".guide-title")).toHaveText("Solved!");
  await expect(page.locator(".status")).toHaveAttribute("data-kind", "ok");
  // The entered cube is now solved: each face of the net is a single colour.
  const faces = await page.locator("button.sticker").evaluateAll((els) => {
    const byFace = new Map<string, Set<string>>();
    for (const e of els) {
      const f = (e as HTMLElement).dataset["f"] ?? "";
      byFace.set(f, (byFace.get(f) ?? new Set()).add((e as HTMLElement).dataset["c"] ?? ""));
    }
    return [...byFace.values()].map((v) => v.size);
  });
  expect(faces).toEqual([1, 1, 1, 1, 1, 1]);
  expect(problems).toEqual([]);
});

test("the on-screen turn lands every sticker where the core says it goes (direction check)", async ({
  page,
}) => {
  await page.goto("/");
  for (let example = 1; example <= 6; example++) {
    await page.getByRole("button", { name: "Try an example" }).click();
    await expect(page.locator(".guide")).toBeVisible();
    await page.selectOption('select[aria-label="Animation speed"]', "0"); // slow, so we can freeze it
    const token =
      (await page.locator('.mv[data-state="next"] > span[aria-hidden]').first().textContent()) ??
      "";
    const move = parse(token, 3)[0];
    if (!move) throw new Error(`cannot parse ${token}`);
    // Tiles move around the DOM while a layer turns, so index them by their sticker number.
    const centres = async (): Promise<{ x: number; y: number }[]> =>
      page.locator(".stage .tile").evaluateAll((els) => {
        const out: { x: number; y: number }[] = [];
        for (const e of els) {
          const r = e.getBoundingClientRect();
          out[Number((e as HTMLElement).dataset["i"])] = {
            x: r.x + window.scrollX + r.width / 2, // page coordinates: clicking may scroll between measurements
            y: r.y + window.scrollY + r.height / 2,
          };
        }
        return out;
      });
    const before = await centres();
    await page.getByRole("button", { name: "Next move" }).click();
    await page.waitForFunction(() =>
      document.getAnimations().some((a) => a.playState === "running"),
    );
    await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        a.pause();
        const t = a.effect?.getComputedTiming().duration;
        if (typeof t === "number") a.currentTime = t;
      }
    });
    const during = await centres();
    const perm = movePerm(3, move.face, move.lo, move.hi, move.turns);
    let checked = 0;
    for (let j = 0; j < 54; j++) {
      const i = perm[j] as number;
      if (i === j) continue;
      // The sticker that was at i is now drawn where sticker j sits at rest.
      const got = during[i];
      const want = before[j];
      if (!got || !want) throw new Error("missing tile");
      expect(
        Math.hypot(got.x - want.x, got.y - want.y),
        `${token}: sticker ${String(i)} -> ${String(j)}`,
      ).toBeLessThan(4);
      checked++;
    }
    expect(checked).toBeGreaterThan(8);
    await page.evaluate(() => {
      for (const a of document.getAnimations()) a.finish();
    });
    await expect(page.locator(".layer")).toHaveCount(0);
  }
});

test("editing or resizing in the middle of a turn leaves a clean cube (no stray layers, right tile count)", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.selectOption('select[aria-label="Animation speed"]', "0"); // slow
  await page.getByRole("button", { name: "Next move" }).click();
  await page.waitForFunction(() => document.getAnimations().some((a) => a.playState === "running"));
  // Paint a front-face sticker a different colour from what it has, so the edit really changes the cube.
  const target = page.locator('button.sticker:not([disabled])[data-f="2"]').first();
  const now = Number(await target.getAttribute("data-c"));
  await page.locator(`button.swatch[data-c="${String((now + 1) % 6)}"]`).click();
  await target.click(); // edit mid-turn
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
  });
  await expect(page.locator(".layer")).toHaveCount(0);
  await expect(page.locator(".stage .tile")).toHaveCount(54);
  // the 3D cube shows exactly what the net shows
  const same = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll<HTMLElement>(".stage .tile")];
    const stickers = [...document.querySelectorAll<HTMLElement>("button.sticker")];
    return tiles.every(
      (t) =>
        stickers.find((s) => s.dataset["i"] === t.dataset["i"])?.dataset["c"] === t.dataset["c"],
    );
  });
  expect(same).toBe(true);

  // and again with a size change while a turn is running
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByRole("button", { name: "Next move" }).click();
  await page.waitForFunction(() => document.getAnimations().some((a) => a.playState === "running"));
  await page.selectOption("#size", "4");
  await page.evaluate(() => {
    for (const a of document.getAnimations()) a.finish();
  });
  await expect(page.locator(".layer")).toHaveCount(0);
  await expect(page.locator(".stage .tile")).toHaveCount(96);
  expect(problems).toEqual([]);
});

test("Play all can be paused; focus moves to the new step after 'next step'", async ({ page }) => {
  await page.goto("/");
  // find an example whose first step has at least two moves, so there is something left to pause before
  let total = 0;
  for (let i = 0; i < 80 && total < 2; i++) {
    await page.getByRole("button", { name: "Try an example" }).click();
    total = await page.locator(".mv").count();
  }
  expect(total).toBeGreaterThanOrEqual(2);
  await page.selectOption('select[aria-label="Animation speed"]', "0");
  await page.getByRole("button", { name: "Play all" }).click();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(page.getByRole("button", { name: "Play all" })).toBeEnabled({ timeout: 15_000 });
  const done = await page.locator('.mv[data-state="done"]').count();
  expect(done).toBeGreaterThanOrEqual(1);
  expect(done).toBeLessThan(total);
  await page.getByRole("button", { name: /next step/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".guide-title")).toBeFocused();
});

test("no accessibility violations with guidance showing (light and dark)", async ({ page }) => {
  // The looping preview rewrites the page while axe reads it (an axe-internal error about once in four runs), so it starts paused.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".guide")).toBeVisible();
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.emulateMedia({ colorScheme: "dark" });
  results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("every kind of turn lands stickers where the core says (many examples, all faces and turn sizes)", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "desktop covers the geometry");
  test.setTimeout(180_000);
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.selectOption('select[aria-label="Animation speed"]', "0");
  const seen = new Set<string>();
  const centres = async (): Promise<{ x: number; y: number }[]> =>
    page.locator(".stage .tile").evaluateAll((els) => {
      const out: { x: number; y: number }[] = [];
      for (const e of els) {
        const r = e.getBoundingClientRect();
        out[Number((e as HTMLElement).dataset["i"])] = {
          x: r.x + window.scrollX + r.width / 2,
          y: r.y + window.scrollY + r.height / 2,
        };
      }
      return out;
    });
  for (let example = 1; example <= 70 && seen.size < 18; example++) {
    await page.getByRole("button", { name: "Try an example" }).click();
    // walk a few moves of the step, checking each one
    const moves = await page.locator(".mv > span[aria-hidden]:first-child").allTextContents();
    for (const token of moves.slice(0, 3)) {
      const m = parse(token, 3)[0];
      if (!m) throw new Error(`cannot parse ${token}`);
      const before = await centres();
      await page.getByRole("button", { name: "Next move" }).click();
      await page.waitForFunction(() =>
        document.getAnimations().some((a) => a.playState === "running"),
      );
      await page.evaluate(() => {
        for (const a of document.getAnimations()) {
          a.pause();
          const t = a.effect?.getComputedTiming().duration;
          if (typeof t === "number") a.currentTime = t;
        }
      });
      const during = await centres();
      const perm = movePerm(3, m.face, m.lo, m.hi, m.turns);
      for (let j = 0; j < 54; j++) {
        const i = perm[j] as number;
        if (i === j) continue;
        const got = during[i];
        const want = before[j];
        if (!got || !want) throw new Error("missing tile");
        expect(
          Math.hypot(got.x - want.x, got.y - want.y),
          `${token}: ${String(i)} -> ${String(j)}`,
        ).toBeLessThan(4);
      }
      seen.add(token);
      await page.evaluate(() => {
        for (const a of document.getAnimations()) a.finish();
      });
    }
  }
  expect(seen.size).toBeGreaterThanOrEqual(14);
});

test("Clear, Solved cube and Try an example in the middle of a turn also leave the 3D cube matching the net", async ({
  page,
}) => {
  await page.goto("/");
  const matches = async (): Promise<boolean> =>
    page.evaluate(() => {
      const tiles = [...document.querySelectorAll<HTMLElement>(".stage .tile")];
      const stickers = [...document.querySelectorAll<HTMLElement>("button.sticker")];
      return (
        tiles.length === stickers.length &&
        tiles.every(
          (t) =>
            stickers.find((s) => s.dataset["i"] === t.dataset["i"])?.dataset["c"] ===
            t.dataset["c"],
        )
      );
    });
  for (const name of ["Clear", "Solved cube", "Try an example"]) {
    await page.getByRole("button", { name: "Try an example" }).click();
    await page.selectOption('select[aria-label="Animation speed"]', "0");
    await page.getByRole("button", { name: "Next move" }).click();
    await page.waitForFunction(() =>
      document.getAnimations().some((a) => a.playState === "running"),
    );
    await page.getByRole("button", { name }).click();
    await page.evaluate(() => {
      for (const a of document.getAnimations()) a.finish();
    });
    await expect(page.locator(".layer")).toHaveCount(0);
    expect(await matches(), name).toBe(true);
  }
});

test("camera scan can be cancelled and retaken", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.getByRole("button", { name: "Capture this side" })).toBeEnabled({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Retake previous" })).toBeDisabled();
  await page.getByRole("button", { name: "Capture this side" }).click();
  await expect(page.getByRole("button", { name: "Retake previous" })).toBeEnabled();
  await page.getByRole("button", { name: "Retake previous" }).click();
  await expect(page.locator(".scan-title")).toContainText("Shot 1 of 6");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".scan")).toBeHidden();
  // the camera light is off again: no live tracks
  const live = await page.evaluate(() => document.querySelector("video")?.srcObject === null);
  expect(live).toBe(true);
});

test("scanning is offered for odd sizes only", async ({ page }) => {
  await page.goto("/");
  await page.selectOption("#size", "4");
  await expect(page.getByRole("button", { name: "Scan with camera" })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.selectOption("#size", "5");
  await expect(page.getByRole("button", { name: "Scan with camera" })).toHaveAttribute(
    "aria-disabled",
    "false",
  );
});

test("a blocked camera shows a plain explanation and keeps tap entry available", async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("denied", "NotAllowedError"));
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.locator(".scan-message")).toContainText(/camera is blocked/i);
  await expect(page.locator("button.sticker").first()).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.locator(".scan")).toBeHidden();
});

test("the camera picture is sampled where the overlay says, in reading order (known 3x3 test picture)", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.getByRole("button", { name: "Capture this side" })).toBeEnabled({
    timeout: 15_000,
  });
  await page.waitForFunction(() => document.querySelector("video")?.readyState === 4);
  await page.getByRole("button", { name: "Capture this side" }).click();
  const got = await page
    .locator('.scan-preview[data-taken="true"] i')
    .evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).style.background.match(/\d+/g)?.map(Number) ?? []),
    );
  expect(got).toHaveLength(9);
  // The video codec shifts colours a little, so match each cell to its nearest test colour instead of exact values.
  const nearest = (rgb: number[]): number => {
    let best = 0;
    let bestD = Infinity;
    FIXTURE_GRID.forEach((c, k) => {
      const d = Math.hypot((rgb[0] ?? 0) - c[0], (rgb[1] ?? 0) - c[1], (rgb[2] ?? 0) - c[2]);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    });
    expect(bestD).toBeLessThan(45);
    return best;
  };
  got.forEach((rgb, i) => {
    const want = FIXTURE_GRID[i] ?? [0, 0, 0];
    const picked = FIXTURE_GRID[nearest(rgb)] ?? [0, 0, 0];
    expect(picked, `cell ${String(i)} (reading order, not mirrored or flipped)`).toEqual(want);
  });
});

/** Replace the camera by a canvas we can paint: the test shows each side of a known cube before every capture. */
async function useCanvasCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const ctx = canvas.getContext("2d");
    const paint = (cells: number[][], gain: number[]): void => {
      if (!ctx) return;
      ctx.fillStyle = "rgb(60,62,66)";
      ctx.fillRect(0, 0, 640, 480);
      const n = Math.round(Math.sqrt(cells.length));
      const size = Math.floor(0.7 * 480);
      const x0 = Math.floor((640 - size) / 2);
      const y0 = Math.floor((480 - size) / 2);
      const cell = size / n;
      cells.forEach((c, i) => {
        const [r = 0, g = 0, b = 0] = c;
        ctx.fillStyle = `rgb(${String(Math.min(255, r * (gain[0] ?? 1)))},${String(Math.min(255, g * (gain[1] ?? 1)))},${String(Math.min(255, b * (gain[2] ?? 1)))})`;
        const cx = i % n;
        const cy = Math.floor(i / n);
        ctx.fillRect(x0 + cx * cell + 4, y0 + cy * cell + 4, cell - 8, cell - 8);
      });
    };
    // Keep repainting: a canvas stream only produces frames when the canvas changes, and a new stream needs one.
    let last: [number[][], number[]] = [Array.from({ length: 9 }, () => [60, 62, 66]), [1, 1, 1]];
    (window as unknown as { __show: typeof paint }).__show = (cells, gain) => {
      last = [cells, gain];
      paint(cells, gain);
    };
    setInterval(() => {
      paint(last[0], last[1]);
    }, 50);
    // A new stream per call, like a real camera (closing the scan stops the old tracks for good).
    navigator.mediaDevices.getUserMedia = () => Promise.resolve(canvas.captureStream(30));
  });
}

async function scanKnownCube(page: Page, seed: number, gain: number[]): Promise<number[]> {
  const cube = randomState3(seededRng(seed));
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.getByRole("button", { name: "Capture this side" })).toBeEnabled({
    timeout: 15_000,
  });
  for (const step of SCAN_STEPS) {
    const cells = Array.from({ length: 9 }, (_, k) => [
      ...(TYPICAL_RGB[cube.f[step.face * 9 + k] ?? 0] ?? [0, 0, 0]),
    ]);
    await page.evaluate(
      ([c, g]) => {
        (window as unknown as { __show: (a: number[][], b: number[]) => void }).__show(c, g);
      },
      [cells, gain] as const,
    );
    await page.waitForTimeout(250); // let the video show the new picture
    await page.getByRole("button", { name: "Capture this side" }).click();
  }
  await expect(page.locator(".scan")).toBeHidden({ timeout: 15_000 });
  return Array.from(cube.f);
}

test("scanning a known cube through the real screens gives that exact cube (warm, cool and dim light)", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await useCanvasCamera(page);
  await page.goto("/");
  let seed = 100;
  for (const gain of [
    [1, 1, 1],
    [1.15, 1, 0.8],
    [0.85, 1, 1.2],
    [0.6, 0.6, 0.6],
  ]) {
    const truth = await scanKnownCube(page, seed++, gain);
    const got = await page
      .locator("button.sticker")
      .evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset["c"])));
    expect(got).toEqual(truth);
    await expect(page.locator(".status")).toHaveAttribute("data-kind", "ok");
    await page.getByRole("button", { name: "Clear" }).click();
  }
});

test("a shot of the wrong side or a blown-out picture is refused with advice", async ({ page }) => {
  await useCanvasCamera(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.getByRole("button", { name: "Capture this side" })).toBeEnabled({
    timeout: 15_000,
  });
  const show = async (cells: number[][]): Promise<void> => {
    await page.evaluate((c) => {
      (window as unknown as { __show: (a: number[][], b: number[]) => void }).__show(c, [1, 1, 1]);
    }, cells);
    await page.waitForTimeout(250);
  };
  // first shot wants a green centre; show a yellow one
  await show(Array.from({ length: 9 }, () => [...(TYPICAL_RGB[3] ?? [0, 0, 0])]));
  await page.getByRole("button", { name: "Capture this side" }).click();
  await expect(page.locator(".scan-message")).toContainText(/centre of this side/i);
  await expect(page.locator(".scan-title")).toContainText("Shot 1 of 6");
  // all white / blown out
  await show(Array.from({ length: 9 }, () => [255, 255, 255]));
  await page.getByRole("button", { name: "Capture this side" }).click();
  await expect(page.locator(".scan-message")).toContainText(/too bright/i);
  await expect(page.locator(".scan-title")).toContainText("Shot 1 of 6");
});

test("changing the cube size during a scan closes it; no stale cube is applied", async ({
  page,
}) => {
  await useCanvasCamera(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.locator(".scan")).toBeVisible();
  // The scan covers the page (and the page behind it is inert), so a person can't do this; the app must
  // still cope if the size changes some other way.
  await page.evaluate(() => {
    const size = document.querySelector<HTMLSelectElement>("#size");
    if (!size) throw new Error("no size select");
    size.value = "5";
    size.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await expect(page.locator(".scan")).toBeHidden();
  await expect(page.locator("button.sticker")).toHaveCount(150);
});

test("5x5 scan overlay and previews follow the cube size", async ({ page }) => {
  await useCanvasCamera(page);
  await page.goto("/");
  await page.selectOption("#size", "5");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.locator(".scan-cell")).toHaveCount(25);
});

async function openTimer(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await expect(page.locator(".timer")).toBeVisible();
}

test("timer: hold Space, release, run, stop; the solve is kept after a reload and earns a badge", async ({
  page,
}) => {
  const problems = await watch(page);
  await openTimer(page);
  await expect(page.locator(".timer-scramble")).not.toBeEmpty();
  await page.locator(".timer-face").focus();
  await page.keyboard.down("Space");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "ready");
  await page.keyboard.up("Space");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "running");
  await page.waitForTimeout(700);
  await page.keyboard.down("Space");
  await page.keyboard.up("Space");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "stopped");
  await expect(page.locator(".timer-result")).toContainText(/0\.[6-9]\d|1\.\d\d/);
  await expect(page.locator('.badge[data-earned="true"]')).toContainText(["First solve"]);
  await page.reload();
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await expect(page.locator(".timer-stats")).toContainText("Solves1");
  await expect(page.locator('.badge[data-earned="true"]').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test("timer: works with a finger (touch hold and tap) and the page does not scroll", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "touch only");
  await openTimer(page);
  const box = await page.locator(".timer-face").boundingBox();
  if (!box) throw new Error("no timer");
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const client = await page.context().newCDPSession(page);
  const touch = async (type: "touchStart" | "touchEnd"): Promise<void> => {
    await client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: cx, y: cy }],
    });
  };
  await touch("touchStart");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "ready");
  await touch("touchEnd");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "running");
  await page.waitForTimeout(400);
  await touch("touchStart");
  await touch("touchEnd");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "stopped");
  await expect(page.locator(".timer-stats")).toContainText("Solves1");
});

test("timer: Space does not scroll the page or leak to other controls; +2 and DNF update the result", async ({
  page,
}) => {
  await openTimer(page);
  await page.locator(".timer-face").focus();
  const before = await page.evaluate(() => window.scrollY);
  await page.keyboard.down("Space");
  await page.waitForTimeout(400);
  await page.keyboard.up("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await page.getByRole("button", { name: "+2", exact: true }).click();
  await expect(page.locator(".timer-result")).toContainText("+");
  await page.getByRole("button", { name: "DNF", exact: true }).click();
  await expect(page.locator(".timer-result")).toContainText("DNF");
});

test("timer: export gives a JSON file; importing it elsewhere adds the solves; junk is refused", async ({
  page,
}, testInfo) => {
  await openTimer(page);
  for (let i = 0; i < 2; i++) {
    await page.locator(".timer-face").focus();
    await page.keyboard.down("Space");
    await page.waitForTimeout(400);
    await page.keyboard.up("Space");
    await page.waitForTimeout(150);
    await page.keyboard.press("Space");
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export solves" }).click(),
  ]);
  const file = testInfo.outputPath("solves.json");
  await download.saveAs(file);
  const text = (await import("node:fs")).readFileSync(file, "utf8");
  expect((JSON.parse(text) as { solves: unknown[] }).solves).toHaveLength(2);
  await page.getByRole("button", { name: "Clear all solves" }).click();
  await page.getByRole("button", { name: /Really delete/ }).click();
  await expect(page.locator(".timer-stats")).toContainText("Solves0");
  await page.locator('.timer input[type="file"]').setInputFiles(file);
  await expect(page.locator(".timer-notice")).toContainText("Imported 2 new solves");
  await expect(page.locator(".timer-stats")).toContainText("Solves2");
  // junk
  const junk = testInfo.outputPath("junk.json");
  (await import("node:fs")).writeFileSync(
    junk,
    '{"solves":[{"id":"<script>alert(1)</script>","ms":"abc"}]}',
  );
  await page.locator('.timer input[type="file"]').setInputFiles(junk);
  await expect(page.locator(".timer-notice")).toContainText("No solves were found");
  await expect(page.locator(".timer-stats")).toContainText("Solves2");
});

test("timer: scramble previews the cube; each size has its own length; no accessibility violations", async ({
  page,
}) => {
  await openTimer(page);
  expect(
    ((await page.locator(".timer-scramble").textContent()) ?? "").trim().split(/\s+/),
  ).toHaveLength(25);
  await page.selectOption('select[aria-label="Puzzle size for the timer"]', "5");
  expect(
    ((await page.locator(".timer-scramble").textContent()) ?? "").trim().split(/\s+/),
  ).toHaveLength(60);
  await expect(page.locator(".timer .tile")).toHaveCount(150);
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.emulateMedia({ colorScheme: "dark" });
  results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

test("switching between Learn and Timer keeps both working and nothing sticks out at 320px", async ({
  page,
}) => {
  await page.goto("/");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  await expect(page.locator(".entry")).toBeHidden();
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await expect(page.locator(".entry")).toBeVisible();
  await expect(page.locator(".timer")).toBeHidden();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(page.locator(".guide")).toBeVisible();
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await expect(page.locator(".guide")).toBeHidden();
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await expect(page.locator(".guide")).toBeVisible();
});

test("timer: switching to Learn mid-run discards the run; Space works right after opening the Timer; the camera is off", async ({
  page,
}) => {
  await useCanvasCamera(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  await expect(page.locator(".scan")).toBeVisible();
  // The scan covers the page, so the tab is out of reach; clicking it by script still closes the camera.
  await page.getByRole("button", { name: "Timer", exact: true }).evaluate((b: HTMLElement) => {
    b.click();
  });
  await expect(page.locator(".scan")).toBeHidden(); // leaving Learn closes the camera
  // Space works straight away (focus is on the timer)
  await page.keyboard.down("Space");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "ready");
  await page.keyboard.up("Space");
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "running");
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await expect(page.locator(".timer-face")).toHaveAttribute("data-state", "idle");
  await expect(page.locator(".timer-face")).toHaveText("0.00");
  await expect(page.locator(".timer-stats")).toContainText("Solves0");
});

async function openChallenge(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Challenge", exact: true }).click();
  await expect(page.locator(".challenge")).toBeVisible();
}

test("challenge: undoing the scramble with the keyboard solves it and records the score", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" }); // turns apply instantly
  await openChallenge(page);
  const text = ((await page.locator(".challenge .challenge-scramble").textContent()) ?? "").trim();
  const undo = invert(parse(text, 3));
  for (const m of undo) {
    const letter = ["U", "R", "F", "D", "L", "B"][m.face] ?? "U";
    const times = m.turns === 2 ? 2 : 1;
    for (let i = 0; i < times; i++)
      await page.keyboard.press(
        m.turns === 3 ? `Shift+${letter.toLowerCase()}` : letter.toLowerCase(),
      );
  }
  await expect(page.locator(".challenge-result")).toContainText("Solved in", { timeout: 15_000 });
  await expect(page.locator(".challenge-result")).toContainText("no hints used");
  await expect(page.locator(".challenge-stats")).toContainText("Best score");
  expect(problems).toEqual([]);
  // the result is remembered after a reload
  await page.reload();
  await page.getByRole("button", { name: "Challenge", exact: true }).click();
  await expect(page.locator(".challenge-stats")).not.toContainText("Best score —");
});

test("challenge: hints cost three and no more; the cube turns on screen; leaving abandons the run", async ({
  page,
}) => {
  await openChallenge(page);
  const hint = page.getByRole("button", { name: /^Hint/ });
  await expect(hint).toContainText("3 left");
  await hint.click();
  await expect(page.locator(".challenge-hint")).toContainText(/Step \d of 7/);
  await hint.click();
  await hint.click();
  await expect(hint).toBeDisabled();
  await expect(page.locator(".challenge-stats")).toContainText("Hints used 3/3");
  await page.getByRole("button", { name: "New challenge" }).click();
  await expect(page.getByRole("button", { name: /^Hint/ })).toContainText("3 left");
  // press a layer button: moves count goes up and the clock starts
  await page.getByRole("button", { name: /top layer clockwise/ }).click();
  await expect(page.locator(".challenge-stats")).toContainText("Moves 1");
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await page.getByRole("button", { name: "Challenge", exact: true }).click();
  await expect(page.locator(".challenge-stats")).toContainText("Moves 0");
});

test("challenge: no accessibility violations (light and dark) and no sideways scroll at 320px", async ({
  page,
}) => {
  await openChallenge(page);
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.emulateMedia({ colorScheme: "dark" });
  results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
});

test("coach: before/after pictures with an arrow, roadmap, notes, and Previous step", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const guide = page.locator(".guide");
  // The looping 3D preview: a small cube with its own Pause/Play (reduced motion: starts paused).
  await expect(guide.locator(".loop .tile")).toHaveCount(54);
  await expect(guide.getByRole("button", { name: "Play loop" })).toBeVisible();
  await guide.getByRole("button", { name: "Play loop" }).click();
  await expect(guide.getByRole("button", { name: "Pause loop" })).toBeVisible();
  // The flat pictures are tucked away on phones; open them.
  if (!(await guide.locator(".guide-flat").evaluate((d: HTMLDetailsElement) => d.open)))
    await guide.getByText("Flat pictures: before and after").click();
  // This move, then (for steps of several moves) the cube after it, then after the whole step.
  const figCount = await guide.locator(".compare-fig").count();
  expect(figCount).toBe((await guide.locator(".mv").count()) === 1 ? 2 : 3);
  await expect(guide.locator(".roadmap li")).toHaveCount(7);
  await expect(guide.locator(".roadmap [aria-current='step']")).toHaveCount(1);
  // The arrow is drawn on the "now" picture only, and is really visible (has size on screen).
  const arrow = guide.locator(".compare-fig").first().locator(".arrow-line");
  await expect(arrow).toBeVisible();
  const box = await arrow.boundingBox();
  expect(box?.width ?? 0).toBeGreaterThan(4);
  await expect(guide.locator(".compare-fig").last().locator(".arrow")).toHaveCount(0);
  await guide.screenshot({ path: "test-results/coach-guide.png" });
  // Disabled buttons say why.
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveAttribute(
    "title",
    /Play a move first/,
  );
  await expect(page.getByRole("button", { name: "Previous step" })).toBeDisabled();
  // Notes open and close, and stay readable in both colour schemes.
  await guide.getByText("Strategy: why these moves?").click();
  await expect(guide.locator(".guide-strategy .strategy-h")).toHaveText([
    "Think first",
    "What the cube looks like at the start",
    "The plan",
    "What it disturbs",
    "The result",
  ]);
  await guide.getByText("A bit of maths").click();
  await guide.getByText("Why this works").click();
  await guide.getByText("Words instead of letters").click();
  await expect(guide.locator(".guide-note[open]:not(.guide-strategy) > p")).toHaveCount(2);
  await expect(guide.locator(".guide-hold")).toContainText("centre on top");
  await expect(guide.locator(".guide-details li").first()).toContainText("centre layer");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  }
  // Finish a step, then go back to the one before.
  const titleBefore = await page.locator(".guide-title").textContent();
  await page.getByRole("button", { name: "Play all" }).click();
  await expect(page.getByRole("button", { name: "Next move" })).toBeDisabled({ timeout: 20_000 });
  await page.getByRole("button", { name: /next step/ }).click();
  await expect(page.getByRole("button", { name: "Previous step" })).toBeEnabled();
  await page.getByRole("button", { name: "Previous step" }).click();
  await expect(page.locator(".guide-title")).toHaveText(titleBefore ?? "");
  await expect(page.getByRole("button", { name: "Previous step" })).toBeDisabled();
  expect(problems).toEqual([]);
});

test("the entered cube survives a refresh, and Clear forgets it", async ({ page }) => {
  const problems = await watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const before = await page
    .locator("button.sticker")
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["c"]).join(""));
  await page.reload();
  const after = await page
    .locator("button.sticker")
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["c"]).join(""));
  expect(after).toBe(before);
  await expect(page.locator(".guide")).toBeVisible();
  // A bigger cube keeps its size too.
  await page.getByLabel("Cube size").selectOption("4");
  await page.locator("button.sticker:not(.locked):visible").first().click();
  await page.reload();
  await expect(page.getByLabel("Cube size")).toHaveValue("4");
  // Clear removes it for good.
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.reload();
  expect(await page.evaluate(() => localStorage.getItem("cube-coach:cube:v1"))).toBeNull();
  // Garbage in storage is ignored, not crashed on.
  await page.evaluate(() => {
    localStorage.setItem("cube-coach:cube:v1", "{{{");
  });
  await page.reload();
  await expect(page.getByLabel("Cube size")).toHaveValue("3");
  expect(problems).toEqual([]);
});

test("a refresh in the middle of a guided solve keeps your cube, even after the whole-cube turn", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const stickers = (): Promise<string> =>
    page
      .locator("button.sticker")
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["c"]).join(""));
  // Go on until the white-to-bottom turn has been done (the guide is past step 1).
  for (let i = 0; i < 40; i++) {
    const title = (await page.locator(".guide-title").textContent()) ?? "";
    if (/Step [3-7]/.test(title)) break;
    await page.getByRole("button", { name: "Play all" }).click();
    await expect(page.getByRole("button", { name: "Next move" })).toBeDisabled({ timeout: 20_000 });
    await page.getByRole("button", { name: /next step/ }).click();
  }
  await expect(page.locator(".guide-title")).toContainText(/Step [3-7]/);
  const before = await stickers();
  await page.reload();
  expect(await stickers()).toBe(before);
  await expect(page.locator(".guide")).toBeVisible();
  // After Previous step the real cube is unchanged, so that is the one that is kept.
  await page.getByRole("button", { name: "Play all" }).click();
  await expect(page.getByRole("button", { name: "Next move" })).toBeDisabled({ timeout: 20_000 });
  await page.getByRole("button", { name: /next step/ }).click();
  const real = await stickers();
  await page.getByRole("button", { name: "Previous step" }).click();
  await expect(page.locator(".guide-undo")).toBeVisible();
  expect(await stickers()).not.toBe(real);
  await page.reload();
  expect(await stickers()).toBe(real);
  expect(problems).toEqual([]);
});

test("scan fills the screen: Capture is on screen without scrolling, and the page behind is unreachable", async ({
  page,
}) => {
  await useCanvasCamera(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  const capture = page.getByRole("button", { name: "Capture this side" });
  await expect(capture).toBeInViewport();
  await expect(page.getByRole("button", { name: "Cancel" })).toBeInViewport();
  expect(await page.evaluate(() => scrollY)).toBe(0);
  // Behind the scan nothing can be focused or read.
  expect(await page.locator("[inert]").count()).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".scan")).toBeHidden();
  expect(await page.locator("[inert]").count()).toBe(0);
  await expect(page.getByRole("button", { name: "Scan with camera" })).toBeFocused();
});

test("letters tutorial: faces, turns, a quiz and a pasted sequence; accessible and no sideways scroll", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await page.getByRole("button", { name: "Letters", exact: true }).click();
  const panel = page.locator(".letters");
  await expect(panel).toBeVisible();
  await expect(page.locator(".guide")).toBeHidden();
  await expect(panel.locator(".tile")).toHaveCount(54);
  // faces: picking one outlines its nine stickers
  await panel.getByRole("button", { name: /^F\s+Front/ }).click();
  await expect(panel.locator(".tile.focus")).toHaveCount(9);
  // turns: the note explains in words, and the cube really turns
  await panel.getByRole("button", { name: /^F'\s+anticlockwise/ }).click();
  await expect(panel.locator(".letters-note")).toContainText("turn the front face");
  await expect(panel.locator(".letters-note")).toContainText("anticlockwise");
  // sequence: step through the user's kind of scramble, forwards and back
  await panel.getByLabel("Moves").fill("F L' B' L D2");
  await panel.getByRole("button", { name: "Show me" }).click();
  await expect(panel.locator(".letters-chip")).toHaveCount(5);
  await panel.getByRole("button", { name: "Step forward" }).click();
  await expect(panel.locator(".letters-words")).toContainText("Done 1 of 5");
  await panel.getByRole("button", { name: "Step back" }).click();
  await expect(panel.locator(".letters-words")).toContainText("Next (move 1 of 5)");
  // bad input is explained, not swallowed
  await panel.getByLabel("Moves").fill("F Q");
  await panel.getByRole("button", { name: "Show me" }).click();
  await expect(panel.locator(".letters-error")).toContainText('couldn\'t read "Q"');
  // a very long word with no spaces must not push the page sideways, and long pastes are not cut short
  await panel.getByLabel("Moves").fill("R".repeat(600));
  await panel.getByRole("button", { name: "Show me" }).click();
  await expect(panel.locator(".letters-error")).toContainText("Put a space between moves");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  // quiz: answer something and get feedback
  await panel.getByRole("group", { name: "Which face?" }).getByRole("button").first().click();
  await panel.getByRole("group", { name: "Which way?" }).getByRole("button").first().click();
  await expect(panel.locator(".letters-feedback")).toContainText(/Correct|Not quite/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  }
  await page.screenshot({ path: "test-results/letters.png", fullPage: true });
  expect(problems).toEqual([]);
});

test("wording level: pro shows letters only, is remembered after a reload, and stays accessible", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const guide = page.locator(".guide");
  await expect(guide.locator(".guide-next")).toContainText("Next move: Turn");
  await guide.getByLabel("Wording level").focus();
  await guide.getByLabel("Wording level").selectOption("pro");
  await expect(guide.locator(".guide-next")).toHaveText(/^Next move: [A-Za-z0-9']+$/);
  await expect(guide.getByLabel("Wording level")).toBeFocused();
  await page.reload();
  await page.getByRole("button", { name: "Try an example" }).click();
  await expect(guide.getByLabel("Wording level")).toHaveValue("pro");
  await expect(guide.locator(".guide-next")).toHaveText(/^Next move: [A-Za-z0-9']+$/);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  expect(problems).toEqual([]);
});

test("quiz me: guess each move, wrong guesses lock, the sequence stays hidden, accessible on a phone", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const guide = page.locator(".guide");
  await guide.getByLabel("Quiz me: guess each move first").check();
  await expect(guide.locator(".guide-next")).toBeHidden();
  await expect(guide.getByRole("button", { name: "Next move" })).toBeDisabled();
  await expect(guide.getByRole("button", { name: "Play all" })).toBeDisabled();
  await expect(guide.locator(".loop")).toBeHidden();
  const hidden = await guide.locator(".mv > span[aria-hidden]").allTextContents();
  expect(hidden.every((t) => t === "?")).toBe(true);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // Try each answer in turn: wrong ones disable themselves, the right one unlocks Next move.
  for (let i = 0; i < 4; i++) {
    const next = guide.getByRole("button", { name: "Next move" });
    if (await next.isEnabled()) break;
    await guide.locator(".quiz-opt:enabled").first().click();
  }
  await expect(guide.getByRole("button", { name: "Next move" })).toBeEnabled();
  await expect(guide.locator(".quiz-feedback")).toContainText("Correct.");
  await expect(guide.locator(".guide-next")).toContainText("Next move:");
  await guide.getByRole("button", { name: "Next move" }).click();
  expect(problems).toEqual([]);
});

test("solve map: separate from the guide, stepping and milestones work, quiz hides it, accessible on a phone", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  const guide = page.locator(".guide");
  const map = page.locator(".solvemap");
  await expect(map).toBeVisible();
  await map.getByText("Solve map").click();
  await expect(map.locator(".sm-mile")).toHaveCount(7);
  const guideTitle = await guide.locator(".guide-title").textContent();
  await map.getByRole("button", { name: "Forward one move" }).click();
  await map.getByRole("button", { name: "Next milestone" }).click();
  await expect(map.locator(".sm-banner")).toContainText("Milestone:");
  // The guide is untouched by anything done in the map.
  expect(await guide.locator(".guide-title").textContent()).toBe(guideTitle);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  // It is the last thing on the Learn page.
  const lastIsMap = await page.evaluate(() => {
    const parts = [...document.querySelectorAll("main > *")].filter(
      (e) => !(e as HTMLElement).hidden && (e as HTMLElement).offsetParent !== null,
    );
    return parts[parts.length - 1]?.classList.contains("solvemap") ?? false;
  });
  expect(lastIsMap).toBe(true);
  await page.setViewportSize({ width: 320, height: 640 });
  const narrow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(narrow).toBeLessThanOrEqual(0);
  const inside = await page.evaluate(() => {
    const strip = document.querySelector(".sm-strip")?.getBoundingClientRect();
    const cur = document.querySelector('.sm-mile[aria-current="step"]')?.getBoundingClientRect();
    return !!strip && !!cur && cur.left >= strip.left - 1 && cur.right <= strip.right + 1;
  });
  expect(inside).toBe(true);
  await guide.getByLabel("Quiz me: guess each move first").check();
  await expect(map.getByRole("button", { name: "Show the solve anyway" })).toBeVisible();
  await map.getByRole("button", { name: "Show the solve anyway" }).click();
  await expect(map.locator(".sm-mile")).toHaveCount(7);
  expect(problems).toEqual([]);
});

test("patterns: pick one, step to the end, nothing sticks out at 320px, accessible", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Patterns", exact: true }).click();
  const panel = page.locator(".patterns");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".pat-pick")).toHaveCount(8);
  await panel.getByRole("button", { name: /^Checkerboard/ }).click();
  await expect(panel.locator(".pat-moves .mv")).toHaveCount(6);
  for (let i = 0; i < 6; i++) await panel.getByRole("button", { name: "Forward one move" }).click();
  await expect(panel.locator(".pat-status")).toContainText("Done: this is the Checkerboard");
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  // The Learn page and its cube are untouched by anything done here.
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await expect(page.locator(".patterns")).toBeHidden();
  expect(problems).toEqual([]);
});

test("patterns: try to solve one, with a confirm, then put my cube back", async ({ page }) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try an example" }).click();
  await page.getByRole("button", { name: "Patterns", exact: true }).click();
  const panel = page.locator(".patterns");
  await panel.getByRole("button", { name: /^Checkerboard/ }).click();
  await expect(panel.locator(".pat-look")).toContainText("half turn");
  await expect(panel.getByRole("button", { name: "Yes, replace my cube" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Try to solve this pattern" }).click();
  await expect(panel.getByRole("button", { name: "Keep my cube" })).toBeFocused();
  await panel.getByRole("button", { name: "Yes, replace my cube" }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator(".status-text")).not.toBeEmpty();
  await expect(page.getByRole("button", { name: "Put my earlier cube back" })).toBeVisible();
  await page.getByRole("button", { name: "Put my earlier cube back" }).click();
  await expect(page.getByRole("button", { name: "Put my earlier cube back" })).toBeHidden();
  expect(problems).toEqual([]);
});

test("patterns: blank cube needs no confirm; a second try keeps my first cube", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const tabs = page.getByRole("button", { name: "Patterns", exact: true });
  const panel = page.locator(".patterns");
  // A fresh, blank cube: nothing to lose, so no question is asked.
  await tabs.click();
  await panel.getByRole("button", { name: /^Checkerboard/ }).click();
  await panel.getByRole("button", { name: "Try to solve this pattern" }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole("button", { name: "Put my earlier cube back" })).toBeHidden();
  // Now my own cube, then two patterns in a row: the first cube must survive.
  await page.getByRole("button", { name: "Try an example" }).click();
  const saved = (): Promise<string | null> =>
    page.evaluate(() => localStorage.getItem("cube-coach:cube:v1"));
  const mine = await saved();
  expect(mine).not.toBeNull();
  await tabs.click();
  await panel.getByRole("button", { name: /^Checkerboard/ }).click();
  await panel.getByRole("button", { name: "Try to solve this pattern" }).click();
  await panel.getByRole("button", { name: "Yes, replace my cube" }).click();
  await expect(page.getByRole("button", { name: "Put my earlier cube back" })).toBeFocused();
  await tabs.click();
  await panel.getByRole("button", { name: /^Superflip/ }).click();
  await panel.getByRole("button", { name: "Try to solve this pattern" }).click();
  await expect(panel.getByRole("button", { name: "Yes, replace my cube" })).toBeHidden();
  await page.getByRole("button", { name: "Put my earlier cube back" }).click();
  await expect.poll(saved).toBe(mine);
  expect(problems).toEqual([]);
});

test("patterns: after playing on a pattern, trying another keeps every earlier cube, newest first", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const saved = (): Promise<string | null> =>
    page.evaluate(() => localStorage.getItem("cube-coach:cube:v1"));
  await page.getByRole("button", { name: "Try an example" }).click();
  const mine = await saved();
  const back = page.getByRole("button", { name: /^Put my earlier cube back/ });
  const panel = page.locator(".patterns");
  const tryPattern = async (name: RegExp): Promise<void> => {
    await page.getByRole("button", { name: "Patterns", exact: true }).click();
    await panel.getByRole("button", { name }).click();
    await panel.getByRole("button", { name: "Try to solve this pattern" }).click();
    await panel.getByRole("button", { name: "Yes, replace my cube" }).click();
  };
  await tryPattern(/^Checkerboard/);
  await page.getByRole("button", { name: "Try an example" }).click(); // my own change on screen
  const second = await saved();
  expect(second).not.toBe(mine);
  await tryPattern(/^Six spots/);
  await back.click(); // the second example comes back first
  await expect.poll(saved).toBe(second);
  await back.click(); // armed: the screen holds a different cube, so it asks first
  await expect.poll(saved).toBe(second);
  await back.click();
  await expect(back).toBeHidden();
  await expect.poll(saved).toBe(mine);
  expect(problems).toEqual([]);
});

test("sandbox: turn, share a link, open it in a fresh page, solve it back; 320px and axe", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Patterns", exact: true }).click();
  const box = page.locator(".sandbox");
  await box.getByRole("button", { name: "R: right face, clockwise" }).click();
  await box.getByRole("button", { name: "U': top face, anticlockwise" }).click();
  await box.getByRole("button", { name: "Copy link" }).click();
  await expect(box.locator(".sb-link")).toHaveValue(/#m=R\.Ui$/);
  const link = await box.locator(".sb-link").inputValue();
  await page.goto("about:blank");
  await page.goto(link);
  await expect(box.locator(".sb-moves")).toHaveText("Your moves: R U'");
  await expect(box.locator(".sb-status")).toHaveText("Opened a shared pattern.");
  expect(page.url()).not.toContain("#m=");
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await box.getByRole("button", { name: "Solve this back" }).click();
  await expect(page.locator(".patterns")).toBeHidden();
  await expect(page.locator(".status-text")).not.toBeEmpty();
  expect(problems).toEqual([]);
});

test("timer: a suggestion for what to do next, with a button that works", async ({ page }) => {
  const problems = await watch(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  const next = page.locator(".timer-next");
  await expect(next).toContainText("Solve once with Learn");
  await next.getByRole("button", { name: "Go to Learn" }).click();
  await expect(page.locator(".timer-next")).toBeHidden();
  await expect(page.getByRole("button", { name: "Learn", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(problems).toEqual([]);
});

test("read: readings open, the timer links to one, nothing sticks out at 320px, accessible", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  const panel = page.locator(".read");
  await expect(panel.locator("details")).toHaveCount(6);
  for (const d of await panel.locator("details > summary").all()) await d.click(); // open them all
  await expect(panel.locator("code").first()).toBeVisible();
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 390, height: 844 });
  // The timer's suggestion can take you to a reading: five slow solves send you to the method reading.
  await page.evaluate(() => {
    const now = Date.now();
    const solves = Array.from({ length: 5 }, (_, i) => ({
      id: `s${String(i)}`,
      ms: 150_000,
      n: 3,
      at: now - i * 1000,
      scramble: "R U",
      penalty: "none",
    }));
    localStorage.setItem("cube-coach:v1", JSON.stringify({ version: 1, solves }));
  });
  await page.reload();
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await page.locator(".timer-next").getByRole("button", { name: "Read: the method" }).click();
  await expect(page.locator("#read-method")).toHaveJSProperty("open", true);
  expect(problems).toEqual([]);
});

test("first visit: a way into the readings, a note on big cubes, a hold line on the scramble", async ({
  page,
}) => {
  const problems = await watch(page);
  await page.goto("/");
  await expect(page.getByText("Step-by-step coaching works for the 3x3 only")).toBeHidden();
  await page.getByLabel("Cube size").selectOption("4");
  await expect(page.getByText("Step-by-step coaching works for the 3x3 only")).toBeVisible();
  await page.getByLabel("Cube size").selectOption("3");
  await page.getByRole("button", { name: "New to cubes? Read how it works" }).click();
  await expect(page.locator("#read-how")).toHaveJSProperty("open", true);
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await expect(page.locator(".timer")).toContainText("Start from a solved cube, white on top");
  expect(problems).toEqual([]);
});

test("read: uses the full width on a desktop screen", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  const read = await page.locator(".read").boundingBox();
  await page.getByRole("button", { name: "Letters", exact: true }).click();
  const letters = await page.locator(".letters").boundingBox();
  expect(Math.abs((read?.width ?? 0) - (letters?.width ?? 1))).toBeLessThan(2);
});
