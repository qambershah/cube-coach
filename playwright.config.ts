import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

/** Colours of the 3x3 test picture the fake camera shows (reading order), sRGB. */
export const FIXTURE_GRID: readonly (readonly [number, number, number])[] = [
  [232, 232, 226], // white
  [186, 26, 36], // red
  [236, 108, 26], // orange
  [236, 206, 32], // yellow
  [22, 138, 72], // green: the centre, as the first shot (front, green) expects
  [26, 72, 188], // blue
  [186, 26, 36], // red
  [236, 108, 26], // orange
  [232, 232, 226], // white
];

/** A short YUV video of one 3x3 face inside the overlay square, for Chrome's fake camera to loop. */
function writeFixture(): string {
  const dir = fileURLToPath(new URL("./e2e/.generated/", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const file = `${dir}grid.y4m`;
  const w = 640;
  const h = 480;
  const size = Math.floor(0.7 * Math.min(w, h));
  const x0 = Math.floor((w - size) / 2);
  const y0 = Math.floor((h - size) / 2);
  const y = new Uint8Array(w * h);
  const u = new Uint8Array((w / 2) * (h / 2));
  const v = new Uint8Array((w / 2) * (h / 2));
  const pixel = (px: number, py: number): readonly [number, number, number] => {
    const cx = Math.floor(((px - x0) / size) * 3);
    const cy = Math.floor(((py - y0) / size) * 3);
    if (cx >= 0 && cx < 3 && cy >= 0 && cy < 3) return FIXTURE_GRID[cy * 3 + cx] ?? [0, 0, 0];
    return [60, 62, 66];
  };
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const [r, g, b] = pixel(px, py);
      y[py * w + px] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      if (px % 2 === 0 && py % 2 === 0) {
        const i = (py / 2) * (w / 2) + px / 2;
        u[i] = Math.round(128 - 0.168736 * r - 0.331264 * g + 0.5 * b);
        v[i] = Math.round(128 + 0.5 * r - 0.418688 * g - 0.081312 * b);
      }
    }
  const header = Buffer.from(`YUV4MPEG2 W${String(w)} H${String(h)} F30:1 Ip A1:1 C420jpeg\n`);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, u, v]);
  writeFileSync(file, Buffer.concat([header, frame, frame, frame]));
  return file;
}

const fixture = writeFixture();

// Uses the Google Chrome already installed on the machine/CI runner (no browser download).
/** Overridable so two checkouts (or a person and an agent) can run the end-to-end tests at the same time. */
const PORT = process.env["E2E_PORT"] ?? "4273";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Chrome's built-in fake camera, with the permission prompt answered automatically.
    permissions: ["camera"],
    launchOptions: {
      args: [
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        `--use-file-for-fake-video-capture=${fixture}`,
      ],
    },
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false, // never test a stale server left on the port by something else
    timeout: 120_000,
  },
});
