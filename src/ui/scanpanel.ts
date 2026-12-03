import type { Cube } from "../core/index.js";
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

/** Reads state through a function so TypeScript re-checks it after an `await`/mutation. */
function finished(s: ScanSession): boolean {
  return s.done;
}

function explain(err: unknown): string {
  const name = err instanceof DOMException ? err.name : err instanceof Error ? err.message : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "The camera is blocked. Allow camera access for this page in your browser settings, or enter your cube by tapping colours instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "No camera was found on this device. You can enter your cube by tapping colours instead.";
  if (name === "unsupported")
    return "This browser can't use the camera here (it needs a secure https page). You can enter your cube by tapping colours instead.";
  return "The camera couldn't start. You can enter your cube by tapping colours instead.";
}

/**
 * Guided camera scan: six shots (front, right, back, left, top, bottom), each sampled on the device
 * (nothing is uploaded), then turned into a cube with the sure/unsure stickers marked.
 */
export class ScanPanel {
  readonly root = el("section", "scan");
  private session: ScanSession | null = null;
  private stream: MediaStream | null = null;
  private mirror = false;
  private readonly video = el("video", "scan-video");
  private readonly frame = el("div", "scan-frame");
  private readonly overlay = el("div", "scan-overlay");
  private readonly title = el("h2", "scan-title");
  private readonly hold = el("p", "scan-hold");
  private readonly message = el("p", "scan-message");
  private readonly previews = el("div", "scan-previews");
  private readonly capture = el("button", "action primary", "Capture this side");
  private readonly retake = el("button", "action", "Retake previous");
  private readonly cancel = el("button", "action", "Cancel");

  constructor(
    private readonly camera: MediaSource,
    private readonly onResult: (cube: Cube, doubtful: readonly number[]) => void,
  ) {
    this.root.hidden = true;
    this.root.setAttribute("aria-label", "Camera scan");
    this.video.setAttribute("playsinline", "");
    this.video.muted = true;
    this.video.autoplay = true;
    this.video.setAttribute("aria-label", "Camera preview");
    this.frame.append(this.video, this.overlay);
    for (let i = 0; i < 9; i++) this.overlay.append(el("span", "scan-cell"));
    this.message.setAttribute("role", "status");
    for (const b of [this.capture, this.retake, this.cancel]) b.type = "button";
    const row = el("div", "guide-controls");
    row.append(this.capture, this.retake, this.cancel);
    this.root.append(this.title, this.hold, this.frame, this.message, this.previews, row);
    this.capture.addEventListener("click", () => {
      this.take();
    });
    this.retake.addEventListener("click", () => {
      this.session?.retake();
      this.refresh();
    });
    this.cancel.addEventListener("click", () => {
      this.close();
    });
    this.video.addEventListener("loadedmetadata", () => {
      this.layoutOverlay();
    });
  }

  private isClosed(): boolean {
    return Boolean(this.root.hidden);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  async open(n: number): Promise<void> {
    this.close();
    this.session = new ScanSession(n);
    this.root.hidden = false;
    this.message.textContent = "Starting the camera…";
    this.capture.disabled = true;
    try {
      const stream = await this.camera.open();
      if (this.isClosed()) {
        // cancelled while the permission prompt was open
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.stream = stream;
      this.mirror = stream.getVideoTracks()[0]?.getSettings().facingMode === "user";
      this.video.classList.toggle("mirrored", this.mirror);
      this.video.srcObject = stream;
      await this.video.play().catch(() => undefined);
      this.message.textContent = "";
      this.capture.disabled = false;
      this.refresh();
    } catch (err) {
      this.stopStream();
      this.message.textContent = explain(err);
      this.title.textContent = "Camera not available";
      this.hold.textContent = "";
      this.capture.disabled = true;
    }
  }

  close(): void {
    this.stopStream();
    this.session = null;
    this.root.hidden = true;
  }

  private stopStream(): void {
    if (this.stream) for (const t of this.stream.getTracks()) t.stop();
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Show the overlay square exactly where the app samples (70% of the shorter side, centred). */
  private layoutOverlay(): void {
    const w = this.video.videoWidth;
    const h = this.video.videoHeight;
    if (!w || !h) return;
    const r = defaultRegion(w, h);
    this.frame.style.setProperty("--ratio", `${String(w)} / ${String(h)}`);
    this.overlay.style.left = `${String((r.x / w) * 100)}%`;
    this.overlay.style.top = `${String((r.y / h) * 100)}%`;
    this.overlay.style.width = `${String((r.size / w) * 100)}%`;
    this.overlay.style.height = `${String((r.size / h) * 100)}%`;
  }

  private take(): void {
    const session = this.session;
    if (!session || session.done) return;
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
    session.capture(sampleFace(img, defaultRegion(w, h), session.n, this.mirror));
    if (finished(session)) {
      const res = session.result();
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
