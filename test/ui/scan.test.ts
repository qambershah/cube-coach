// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { randomState3, seededRng, solved } from "../../src/core/index.js";
import { defaultRegion, sampleFace } from "../../src/vision/sample.js";
import { SCAN_STEPS } from "../../src/vision/sequence.js";
import { ScanPanel, type MediaSource } from "../../src/ui/scanpanel.js";
import { ScanSession } from "../../src/ui/scan.js";
import { facesOf, randomBrand, randomLighting, renderFace } from "../vision/synth.js";

function samplesFor(
  cube: ReturnType<typeof solved>,
  seed: number,
): ReturnType<typeof sampleFace>[] {
  const rng = seededRng(seed);
  const brand = randomBrand(rng, 12);
  return facesOf(cube).map((face) => {
    const img = renderFace(3, face, randomLighting(rng), rng, { jitter: brand, shift: 0.05 });
    return sampleFace(img, defaultRegion(img.width, img.height), 3);
  });
}

describe("scan session", () => {
  it("takes the six shots in the guided order and rebuilds the cube", () => {
    expect(SCAN_STEPS.map((s) => s.face)).toEqual([2, 1, 5, 4, 0, 3]); // F R B L U D
    const cube = randomState3(seededRng(8));
    const byFace = samplesFor(cube, 4);
    const session = new ScanSession(3);
    expect(session.done).toBe(false);
    for (const step of SCAN_STEPS) session.capture(byFace[step.face] ?? []);
    expect(session.done).toBe(true);
    const res = session.result();
    expect([...res.cube.f]).toEqual([...cube.f]);
    expect(res.doubtful).toEqual([]); // a possible cube needs no double-checking
  });
  it("can retake the previous shot and refuses bad input", () => {
    const session = new ScanSession(3);
    const byFace = samplesFor(solved(3), 1);
    session.capture(byFace[2] ?? []);
    expect(session.index).toBe(1);
    session.retake();
    expect(session.index).toBe(0);
    expect(session.shot(0)).toBeNull();
    expect(() => {
      session.capture([]);
    }).toThrow(RangeError);
    expect(() => session.result()).toThrow();
    expect(() => new ScanSession(4)).toThrow(RangeError);
  });
});

describe("scan panel", () => {
  const denied: MediaSource = {
    open: () => Promise.reject(new DOMException("denied", "NotAllowedError")),
  };
  it("explains a blocked camera in plain English and offers tapping instead", async () => {
    const panel = new ScanPanel(denied, () => undefined);
    await panel.open(3);
    expect(panel.root.textContent).toMatch(/camera is blocked/i);
    expect(panel.root.textContent).toMatch(/tapping colours/);
    panel.close();
    expect(panel.isOpen).toBe(false);
  });
  it("explains a missing camera and an unsupported page", async () => {
    const none = new ScanPanel(
      { open: () => Promise.reject(new DOMException("x", "NotFoundError")) },
      () => undefined,
    );
    await none.open(3);
    expect(none.root.textContent).toMatch(/No camera/);
    const insecure = new ScanPanel(
      { open: () => Promise.reject(new Error("unsupported")) },
      () => undefined,
    );
    await insecure.open(3);
    expect(insecure.root.textContent).toMatch(/secure https/);
  });
  it("stops the camera if the user cancels while the permission prompt is open", async () => {
    let stopped = 0;
    const fakeStream = {
      getTracks: () => [{ stop: () => stopped++ }],
      getVideoTracks: () => [],
    } as unknown as MediaStream;
    let release: (s: MediaStream) => void = () => undefined;
    const slow: MediaSource = { open: () => new Promise((r) => (release = r)) };
    const panel = new ScanPanel(slow, () => undefined);
    const opening = panel.open(3);
    panel.close();
    release(fakeStream);
    await opening;
    expect(stopped).toBe(1);
    expect(panel.isOpen).toBe(false);
  });
});
