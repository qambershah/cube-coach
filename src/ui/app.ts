import { el } from "./dom.js";
import { CubeView } from "./cubeview.js";
import { PatternsPanel } from "./patternspanel.js";
import { ReadPanel } from "./readpanel.js";
import { fromHash } from "./sandbox.js";
import { SolveMap } from "./solvemap.js";
import { LettersPanel } from "./letterspanel.js";
import { loadLevel, saveLevel } from "./level.js";
import { LoopPreview } from "./looppreview.js";
import { analyse } from "./messages.js";
import { NetView } from "./net.js";
import { COLOURS } from "./palette.js";
import {
  Store,
  clearAll,
  exampleState,
  initialState,
  isCentre,
  paint,
  resize,
  scanned,
  select,
  solvedState,
} from "./store.js";
import { EMPTY, colourCounts, isSolved, type Cube } from "../core/index.js";
import { GuidePanel } from "./guidepanel.js";
import { ChallengePanel, type ChallengeOptions } from "./challengepanel.js";
import { TimerPanel, type TimerOptions } from "./timerpanel.js";
import { ScanPanel, browserCamera, type MediaSource } from "./scanpanel.js";

const SIZES = [2, 3, 4, 5, 6, 7] as const;

/** Builds the whole page into `root` and keeps it in sync with the store. */
export function mountApp(
  root: HTMLElement,
  store = new Store(initialState()),
  cameraSource: MediaSource = browserCamera,
  timerOptions: TimerOptions = {},
  challengeOptions: ChallengeOptions = {},
  persist: ((cube: Cube) => void) | null = null,
): Store {
  const header = el("header", "top");
  header.append(el("h1", "title", "Cube Coach"));
  const sizeLabel = el("label", "size", "Cube size ");
  const sizeSelect = el("select");
  sizeSelect.id = "size";
  sizeSelect.setAttribute("aria-label", "Cube size");
  for (const n of SIZES) {
    const o = el("option", undefined, `${String(n)}x${String(n)}`);
    o.value = String(n);
    if (n === 3) o.selected = true;
    sizeSelect.append(o);
  }
  sizeSelect.value = String(store.state.cube.n); // a restored cube may not be 3x3
  sizeLabel.append(sizeSelect);
  header.append(sizeLabel);
  const tabs = el("nav", "modes");
  tabs.setAttribute("aria-label", "Mode");
  const modeButtons = [
    { id: "learn", label: "Learn" },
    { id: "timer", label: "Timer" },
    { id: "challenge", label: "Challenge" },
    { id: "letters", label: "Letters" },
    { id: "patterns", label: "Patterns" },
    { id: "read", label: "Read" },
  ].map((m) => {
    const b = el("button", "tab", m.label);
    b.type = "button";
    b.dataset["mode"] = m.id;
    tabs.append(b);
    return b;
  });

  const cubeView = new CubeView();
  const stage = el("section", "stage");
  stage.setAttribute("aria-label", "3D view of your cube");
  stage.append(cubeView.root);

  const entry = el("section", "entry");
  entry.setAttribute("aria-label", "Enter your cube");
  const hint = el(
    "p",
    "hint",
    "Hold your cube with white in the middle of the top and green facing you, then copy what you see.",
  );
  const sizeNote = el(
    "p",
    "hint",
    "Step-by-step coaching works for the 3x3 only for now. You can still enter and look at this cube.",
  );
  const newHere = el("button", "action", "New to cubes? Read how it works");
  newHere.type = "button";
  const palette = el("div", "palette");
  palette.setAttribute("role", "radiogroup");
  palette.setAttribute("aria-label", "Colour to paint with");
  const swatches = COLOURS.map((c) => {
    const b = el("button", "swatch");
    b.type = "button";
    b.dataset["c"] = String(c.id);
    b.setAttribute("role", "radio");
    const label = el("span", "swatch-name", `${c.letter} ${c.name}`);
    const count = el("span", "swatch-count");
    b.append(label, count);
    b.addEventListener("click", () => {
      store.update((s) => select(s, c.id));
    });
    b.addEventListener("keydown", (e) => {
      const step =
        e.key === "ArrowRight" || e.key === "ArrowDown"
          ? 1
          : e.key === "ArrowLeft" || e.key === "ArrowUp"
            ? -1
            : 0;
      let to = -1;
      if (e.key === "Home") to = 0;
      else if (e.key === "End") to = COLOURS.length - 1;
      else if (step !== 0) to = (c.id + step + COLOURS.length) % COLOURS.length;
      if (to < 0) return;
      e.preventDefault();
      store.update((st) => select(st, to));
      swatches[to]?.b.focus();
    });
    palette.append(b);
    return { b, count, id: c.id };
  });

  const net = new NetView((i) => {
    store.update((s) => paint(s, i));
  });

  const actions = el("div", "actions");
  const camera = el("button", "action camera", "Scan with camera");
  camera.type = "button";
  const cameraNote = el("span", "note", "");
  cameraNote.id = "camera-note";
  camera.setAttribute("aria-describedby", "camera-note");
  const scan = new ScanPanel(
    cameraSource,
    (cube, doubtful) => {
      store.update((s) => scanned(s, cube, doubtful));
    },
    () => {
      camera.focus();
    },
  );
  camera.addEventListener("click", () => {
    if (camera.getAttribute("aria-disabled") === "true") return;
    void scan.open(store.state.cube.n);
  });
  const example = el("button", "action", "Try an example");
  example.type = "button";
  let seed = 1;
  example.addEventListener("click", () => {
    store.update((s) => exampleState(s, seed++));
  });
  const solvedBtn = el("button", "action", "Solved cube");
  solvedBtn.type = "button";
  solvedBtn.addEventListener("click", () => {
    store.update(solvedState);
  });
  const clear = el("button", "action", "Clear");
  clear.type = "button";
  clear.addEventListener("click", () => {
    store.update(clearAll);
  });
  actions.append(camera, cameraNote, example, solvedBtn, clear);
  const saveNote = el(
    "p",
    "hint",
    "Your cube is kept on this device only, so a refresh won't lose it. Clear removes it.",
  );

  const status = el("section", "status");
  status.setAttribute("aria-label", "Cube status");
  // Screen readers hear a short announcement only when the overall state changes, not on every tap.
  const announce = el("p", "sr-only");
  announce.setAttribute("role", "status");
  const statusText = el("p", "status-text");
  const statusList = el("ul", "status-list");
  status.append(statusText, statusList, announce);

  entry.append(hint, sizeNote, actions, saveNote, scan.root, palette, net.root, newHere);
  const guide = new GuidePanel(
    store,
    cubeView,
    () => {
      cubeView.render(guide.shown ?? store.state.cube, new Set(), guide.focus);
    },
    new LoopPreview(),
    loadLevel(),
    saveLevel,
  );
  const timer = new TimerPanel(timerOptions);
  const read = new ReadPanel();
  const go = (mode: string, reading?: string): void => {
    setMode(mode);
    if (mode === "read" && reading) read.open(reading);
    else window.scrollTo({ top: 0 });
  };
  timer.onGo = go;
  newHere.addEventListener("click", () => {
    go("read", "how");
  });
  guide.onGo = go;
  const challenge = new ChallengePanel(challengeOptions);
  const letters = new LettersPanel();
  const solveMap = new SolveMap();
  /** The cube that was on the Learn page before a pattern replaced it, so it can be put back. */
  const stash: Cube[] = [];
  /** The pattern cube we last handed over: while it is still the cube on screen, nothing of the user's is at risk. */
  let handed: Cube | null = null;
  /** The user's real cube: while "Previous step" is showing an earlier state, the store holds that state instead. */
  let real = store.state.cube;
  const hasWork = (c: Cube): boolean =>
    c !== handed && !isSolved(c) && c.f.some((v, i) => v !== EMPTY && !isCentre(c.n, i));
  const restore = el("button", "action", "Put my earlier cube back");
  restore.type = "button";
  restore.hidden = true;
  const showCube = (cube: Cube): void => {
    sizeSelect.value = String(cube.n);
    store.update((s) => ({ ...s, cube, doubt: new Set() }));
  };
  const RESTORE = "Put my earlier cube back";
  let armed: ReturnType<typeof setTimeout> | undefined;
  function disarm(): void {
    clearTimeout(armed);
    restore.textContent = RESTORE;
  }
  restore.addEventListener("blur", disarm);
  restore.addEventListener("click", () => {
    const back = stash[stash.length - 1];
    if (!back) return;
    // The cube on screen may hold moves made on the pattern: ask once before replacing it.
    if (store.state.cube !== handed && restore.textContent === RESTORE) {
      restore.textContent = `${RESTORE}: press again to replace what is on screen`;
      announce.textContent = "Press the button again to replace what is on screen.";
      armed = setTimeout(disarm, 6000);
      return;
    }
    stash.pop();
    handed = null;
    restore.hidden = stash.length === 0;
    disarm();
    showCube(back);
    (restore.hidden ? camera : restore).focus();
  });
  actions.append(restore);
  const patterns = new PatternsPanel({
    needsConfirm: () => hasWork(real),
    onTry: (cube) => {
      if (hasWork(real)) {
        stash.push(real); // a stack, so trying pattern after pattern never loses an earlier cube
        if (stash.length > 5) stash.splice(1, 1); // keep the cube you entered first
        restore.hidden = false;
      }
      handed = cube;
      showCube(cube);
      setMode("learn");
      guide.root.scrollIntoView({ block: "start" });
      (restore.hidden ? status : restore).focus();
    },
  });
  status.tabIndex = -1;
  /** A shared link opens the sandbox with its moves. It never touches the cube on the Learn page. */
  const openLink = (): void => {
    if (!location.hash.startsWith("#m=")) return;
    const moves = fromHash(location.hash);
    // Read once: a reload must not load it again over the person's own changes.
    history.replaceState(null, "", `${location.pathname}${location.search}`);
    setMode("patterns");
    if (moves) {
      patterns.sandbox.load(moves);
      patterns.sandbox.say("Opened a shared pattern.");
    } else patterns.sandbox.say("That link could not be read.");
    patterns.sandbox.root.scrollIntoView({ block: "start" });
  };
  window.addEventListener("hashchange", openLink);
  guide.onQuizChange = () => {
    solveMap.setQuiz(guide.quizActive);
  };
  const main = el("main", "layout");
  main.append(
    stage,
    guide.root,
    entry,
    status,
    solveMap.root,
    timer.root,
    challenge.root,
    letters.root,
    patterns.root,
    read.root,
  );
  const learnParts = [stage, entry, status];
  const setMode = (mode: string): void => {
    const learn = mode === "learn";
    main.dataset["mode"] = mode;
    for (const part of learnParts) part.hidden = !learn;
    if (!learn) guide.root.hidden = true;
    else guide.refreshVisibility();
    sizeLabel.hidden = !learn;
    solveMap.visible = learn;
    if (!learn && scan.isOpen) scan.close(); // never leave the camera on behind the timer
    timer.visible = mode === "timer";
    challenge.visible = mode === "challenge";
    letters.visible = mode === "letters";
    patterns.visible = mode === "patterns";
    read.visible = mode === "read";
    for (const b of modeButtons) b.setAttribute("aria-pressed", String(b.dataset["mode"] === mode));
  };
  for (const b of modeButtons) {
    b.addEventListener("click", () => {
      setMode(b.dataset["mode"] ?? "learn");
    });
  }
  root.replaceChildren(header, tabs, main);
  setMode("learn");
  openLink();

  sizeSelect.addEventListener("change", () => {
    store.update((s) => resize(s, Number(sizeSelect.value)));
  });

  let lastKind = "";
  const render = (): void => {
    const { cube, selected } = store.state;
    sizeNote.hidden = cube.n === 3;
    // The pointer is for people who have not entered anything yet.
    newHere.hidden = cube.f.some((v, i) => v !== EMPTY && !isCentre(cube.n, i));
    const base = analyse(cube);
    const { doubt } = store.state;
    const st =
      doubt.size > 0 && base.kind !== "empty"
        ? {
            ...base,
            details: [
              `The camera had trouble reading ${String(doubt.size)} sticker${doubt.size === 1 ? "" : "s"} (outlined). Compare ${doubt.size === 1 ? "it" : "them"} with your cube and tap to fix.`,
              ...base.details,
            ],
          }
        : base;
    const marks = new Set([...st.highlights, ...doubt]);
    const canScan = cube.n % 2 === 1;
    camera.setAttribute("aria-disabled", String(!canScan));
    cameraNote.textContent = !canScan
      ? "(works for 3x3, 5x5, 7x7; even sizes can't use the centres)"
      : cube.n > 3
        ? "(experimental on big cubes: check every sticker afterwards)"
        : "";
    if (scan.isOpen && (!canScan || scan.n !== cube.n)) scan.close(); // the size changed during a scan
    guide.sync(cube, st.kind === "ok" && cube.n === 3);
    solveMap.sync(cube, st.kind === "ok" && cube.n === 3);
    cubeView.render(guide.shown ?? cube, marks, guide.focus);
    net.render(cube, marks, guide.focus);
    const counts = colourCounts(cube);
    for (const s of swatches) {
      s.b.setAttribute("aria-checked", String(s.id === selected));
      s.b.classList.toggle("selected", s.id === selected);
      s.b.tabIndex = s.id === selected ? 0 : -1; // one Tab stop; arrow keys move within the group
      s.count.textContent = `${String(counts[s.id] ?? 0)}/${String(cube.n * cube.n)}`;
    }
    status.dataset["kind"] = st.kind;
    if (statusText.textContent !== st.text) statusText.textContent = st.text;
    const detailKey = st.details.join("\n");
    if (statusList.dataset["key"] !== detailKey) {
      statusList.dataset["key"] = detailKey;
      statusList.replaceChildren(...st.details.map((d) => el("li", undefined, d)));
    }
    if (lastKind !== st.kind) {
      lastKind = st.kind;
      announce.textContent = st.kind === "incomplete" ? "" : st.text;
    }
  };
  store.subscribe(render);
  render();
  // After render, which is where the guide drops a finished "Previous step" view.
  store.subscribe((s) => {
    if (!guide.undoPending) real = s.cube;
    disarm();
  });
  if (persist) {
    let saved = store.state.cube;
    store.subscribe((s) => {
      // After "Previous step" the screen shows an earlier state while the real cube is still where it was:
      // keep the last saved cube (the closest to the real one) until the user moves on or edits.
      if (s.cube === saved || guide.undoPending) return;
      saved = s.cube;
      persist(s.cube);
    });
  }
  return store;
}
