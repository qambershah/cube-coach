import type { Cube } from "../core/index.js";
import { checkShot } from "../vision/check.js";
import { defaultRegion, sampleFace } from "../vision/sample.js";
import { SCAN_STEPS } from "../vision/sequence.js";
import { el } from "./dom.js";
import { ScanSession } from "./scan.js";

/** Where the camera comes from; replaceable in tests. */
export interface MediaSource {
  open(): Promise<MediaStream>;
}

export const browserCamera: MediaSource = {
  open: () => {
    if (typeof navigator === "undefined" || !("mediaDevices" in navigator)) {
      return Promise.reject(new Error("unsupported"));
    }
    return navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  },
};

function explain(err: unknown): string {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.message : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "The camera is blocked. Allow camera access for this page in your browser settings, or enter your cube by tapping colours instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No camera was found on this device. You can enter your cube by tapping colours instead.";
  if (name === "NotReadableError" || name === "AbortError")
    return "The camera is busy (another app may be using it). Close that app and try again, or enter your cube by tapping colours instead.";
  if (name === "unsupported")
    return "This browser can't use the camera here (it needs a secure https page). You can enter your cube by tapping colours instead.";
  return "The camera couldn't start. You can enter your cube by tapping colours instead.";
}

/** Reads state through a function so TypeScript re-checks it after an `await`/mutation. */
function finished(s: ScanSession): boolean {
  return s.done;
}

/**
 * Guided camera scan: six shots (front, right, back, left, top, bottom), each sampled on the device
 * (nothing is uploaded), then turned into a cube with the sure/unsure stickers marked.
 */
export class ScanPanel {
  readonly root = el("section", "scan");
  private session: ScanSession | null = null;
  private stream: MediaStream | null = null;
  /** Bumped by every open() and close(), so a slow permission prompt can tell it has been superseded. */
  private generation = 0;
  private readonly video = el("video", "scan-video");
  private readonly frame = el("div", "scan-frame");
  private readonly overlay = el("div", "scan-overlay");
  private readonly title = el("h2", "scan-title");
  private readonly hold = el("p", "scan-hold");
  private readonly message = el("p", "scan-message");
  private readonly announcer = el("p", "sr-only");
  private readonly previews = el("div", "scan-previews");
  private readonly capture = el("button", "action primary", "Capture this side");
  private readonly retake = el("button", "action", "Retake previous");
  private readonly cancel = el("button", "action", "Cancel");

  constructor(
    private readonly camera: MediaSource,
    private readonly onResult: (cube: Cube, doubtful: readonly number[]) => void,
    /** Called whenever the panel closes (so the page can put focus back on the camera button). */
    private readonly onClose: () => void = () => undefined,
  ) {
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Camera scan");
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") this.close();
    };
    this.video.setAttribute("playsinline", "");
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute("aria-label", "Camera preview");
    this.title.tabIndex = -1;
    this.frame.append(this.video, this.overlay);
    this.message.setAttribute("role", "alert");
    this.announcer.setAttribute("role", "status");
    for (const b of [this.capture, this.retake, this.cancel]) b.type = "button";
    const row = el("div", "guide-controls");
    row.append(this.capture, this.retake, this.cancel);
    this.root.append(
      this.title,
      this.hold,
      this.frame,
      this.message,
      this.announcer,
      this.previews,
      row,
    );
    this.capture.addEventListener("click", () => {
      void this.take();
    });
    this.retake.addEventListener("click", () => {
      this.session?.retake();
      this.message.textContent = "";
      this.refresh();
    });
    this.cancel.addEventListener("click", () => {
      this.close();
    });
    this.video.addEventListener("loadedmetadata", () => {
      this.layoutOverlay();
    });
    this.video.addEventListener("resize", () => {
      this.layoutOverlay(); // e.g. the phone was rotated
    });
    // Never leave the camera running while the page is in the background.
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", () => {
        if (document.hidden && this.isOpen) this.close();
      });
      window.addEventListener("pagehide", () => {
        this.close();
      });
    }
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Cube size being scanned, or 0 when closed. */
  get n(): number {
    return this.session?.n ?? 0;
  }

  async open(n: number): Promise<void> {
    this.close(false);
    const mine = ++this.generation;
    this.session = new ScanSession(n);
    this.buildOverlay(n);
    this.root.hidden = false;
    this.lockPage();
    document.addEventListener("keydown", this.onKey);
    this.message.textContent = "Starting the camera…";
    this.capture.disabled = true;
    this.refresh();
    this.title.focus();
    try {
      const stream = await this.camera.open();
      if (mine !== this.generation) {
        // closed or reopened while the permission prompt was open: don't keep this camera
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.stream = stream;
      this.video.classList.toggle(
        "mirrored",
        stream.getVideoTracks()[0]?.getSettings().facingMode === "user",
      );
      this.video.srcObject = stream;
      try {
        await this.video.play();
        this.message.textContent = "";
      } catch {
        this.message.textContent =
          "The camera preview didn't start. Tap the picture, then try capturing again.";
      }
      if (mine !== this.generation) return;
      this.capture.disabled = false;
    } catch (err) {
      if (mine !== this.generation) return;
      this.stopStream();
      this.message.textContent = explain(err);
      this.title.textContent = "Camera not available";
      this.hold.textContent = "";
      this.capture.disabled = true;
    }
  }

  close(notify = true): void {
    this.generation++;
    const wasOpen = this.isOpen;
    this.stopStream();
    this.session = null;
    this.root.hidden = true;
    this.unlockPage();
    document.removeEventListener("keydown", this.onKey);
    if (notify && wasOpen) this.onClose();
  }

  /** The scan fills the screen, so the page behind it must not be reachable by keyboard or screen reader. */
  private locked: Element[] = [];
  /** On the document, so Escape works wherever focus is while the scan is open. */
  private readonly onKey: (e: KeyboardEvent) => void;
  private lockPage(): void {
    this.unlockPage();
    let node: Element | null = this.root;
    while (node.parentElement) {
      for (const sib of node.parentElement.children) {
        if (sib !== node && !sib.hasAttribute("inert") && sib.tagName !== "SCRIPT") {
          sib.setAttribute("inert", "");
          this.locked.push(sib);
        }
      }
      node = node.parentElement;
    }
  }
  private unlockPage(): void {
    for (const e of this.locked) e.removeAttribute("inert");
    this.locked = [];
  }

  private stopStream(): void {
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.video.srcObject = null;
  }

  private buildOverlay(n: number): void {
    this.overlay.replaceChildren();
    this.overlay.style.setProperty("--n", String(n));
    this.previews.style.setProperty("--n", String(n));
    for (let i = 0; i < n * n; i++) this.overlay.append(el("span", "scan-cell"));
  }

  /** Show the overlay square exactly where the app samples (70% of the shorter side, centred). */
  private layoutOverlay(): void {
    const w = this.video.videoWidth;
    const h = this.video.videoHeight;
    if (!w || !h) return;
    const r = defaultRegion(w, h);
    this.frame.style.setProperty("--ratio", `${String(w)} / ${String(h)}`);
    this.frame.style.setProperty("--rn", (w / h).toFixed(4));
    this.overlay.style.left = `${String((r.x / w) * 100)}%`;
    this.overlay.style.top = `${String((r.y / h) * 100)}%`;
    this.overlay.style.width = `${String((r.size / w) * 100)}%`;
    this.overlay.style.height = `${String((r.size / h) * 100)}%`;
  }

  private async take(): Promise<void> {
    const session = this.session;
    const step = session?.step;
    if (!session || !step) return;
    const w = this.video.videoWidth;
    const h = this.video.videoHeight;
    if (!w || !h) {
      this.message.textContent = "The camera picture isn't ready yet. Try again in a moment.";
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      this.message.textContent = "This browser can't read the camera picture.";
      return;
    }
    ctx.drawImage(this.video, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const samples = sampleFace(img, defaultRegion(w, h), session.n);
    const problem = checkShot(samples, (session.n >> 1) * session.n + (session.n >> 1), step.face);
    if (problem) {
      this.message.textContent = problem;
      return;
    }
    this.message.textContent = "";
    session.capture(samples);
    if (finished(session)) {
      this.message.textContent = "Working out your cube…";
      this.capture.disabled = true;
      await new Promise((resolve) => setTimeout(resolve, 0)); // let the browser paint the message first
      const mine = this.generation;
      const res = session.result();
      if (mine !== this.generation) return;
      this.close();
      this.onResult(res.cube, res.doubtful);
      return;
    }
    this.refresh();
  }

  private refresh(): void {
    const s = this.session;
    if (!s) return;
    const step = s.step;
    this.title.textContent = step ? `Shot ${String(s.index + 1)} of 6: ${step.title}` : "Done";
    this.hold.textContent = step?.hold ?? "";
    this.announcer.textContent = step
      ? `Shot ${String(s.index + 1)} of 6, ${step.title}. ${step.hold}`
      : "";
    this.retake.disabled = s.index === 0;
    this.previews.replaceChildren(
      ...SCAN_STEPS.map((st, i) => {
        const box = el("span", "scan-preview");
        box.setAttribute("aria-label", `${st.title}: ${s.shot(i) ? "taken" : "not taken yet"}`);
        box.dataset["taken"] = String(s.shot(i) !== null);
        const samples = s.shot(i);
        if (samples) {
          samples.forEach((c) => {
            const cell = el("i");
            cell.style.background = `rgb(${String(Math.round(c[0]))}, ${String(Math.round(c[1]))}, ${String(Math.round(c[2]))})`;
            box.append(cell);
          });
        }
        return box;
      }),
    );
  }
}
