// SPDX-License-Identifier: GPL-3.0-or-later
import { holdForEngine, idle, idleAfterEngine } from "./idle.ts";
import { mark } from "./marks.ts";
mark("js-start");
import "mathlive/static.css";
import { mount } from "svelte";
import "./style.css";
import App from "./App.svelte";
import { createCalc } from "./calc/index.ts";
import type { Calc } from "./calc/port.ts";
import { loadBackLayer } from "./input/backLayerFront.ts";
import { loadSheetView } from "./views/sheetView.svelte.ts";
import { EntryController } from "./entry/controller.ts";
import { lineKeeper, lineRecord } from "./entry/keep.ts";
import type { ChipTable } from "./input/chips.ts";
import { renderStats } from "./render/mathlive.svelte.ts";
import { loadForms, loadRemoved, loadTidy, Session } from "./state/session.svelte.ts";
import { putBoxes, takeBoxes, type Boxes } from "./units/kept.ts";
import { AppShell } from "./apps/shell.svelte.ts";
import { idbKv } from "./state/storage.ts";
import { UserKeys } from "./keyboard/userKeys.svelte.ts";
import { loadNative } from "./input/haptics.ts";
import { plotHook } from "./apps/function/plotHook.ts";
import { reloadOnMissingChunk } from "./state/chunkReload.ts";
import { claimWriter, yieldWriter } from "./state/writer.ts";
import type { unitPad } from "./units/padView.svelte.ts";
import type { OpenUnitView, UnitHooks } from "./units/open.ts";

// A lazy chunk missing after a deploy (A49): reload once for the new index.html; the half-typed line is kept on pagehide.
addEventListener("vite:preloadError", () => void reloadOnMissingChunk(sessionStorage, Date.now(), () => location.reload()));

// R95: one writer per browser profile. The lock is asked for before anything is read or written; a store write waits
// for the answer. The hand-over (and a second tab's note) is a lazy chunk, loaded once the answer is in.
claimWriter((writer) => setTimeout(() => void import("./state/handOver.ts").then((m) => m.startHandOver(writer, flush)).catch(() => {}), writer ? 2000 : 0));

const entry = new EntryController();
// The engine worker starts at launch (D2): it compiles the wasm on another thread while the page paints.
const calc = createCalc();
holdForEngine(calc.ready()); // R990: the start's preloads wait for it (idle.ts idleAfterEngine)
const session = new Session(calc);
if (import.meta.env.VITE_MEASURE === "1") {
  void calc.ready().then(() => mark("engine-ready"));
  if (new URLSearchParams(location.search).get("bench") === "defs") void import("./bench.ts").then((m) => m.runDefsBench(session));
  else if (new URLSearchParams(location.search).get("bench") === "library") void import("./bench.ts").then((m) => m.runLibraryBench(session));
  else if (new URLSearchParams(location.search).get("bench") === "kv") void import("./bench.ts").then((m) => m.runKvBench(session));
  else if (new URLSearchParams(location.search).get("bench") === "keypad") void import("./keypadBench.ts").then((m) => m.runKeypadBench());
  else if (new URLSearchParams(location.search).get("bench") === "find") void import("./findBench.ts").then((m) => m.runFindBench(shell, entry));
  else if (new URLSearchParams(location.search).get("bench") === "golden") void import("./goldenBench.ts").then((m) => m.runGoldenBench());
  else if (new URLSearchParams(location.search).has("bench")) void import("./bench.ts").then((m) => m.runBench(session));
}
session.saveDelayMs = 400;
// Settings › Appearance (R50e): the stored look goes on the page once the settings are read, and on every change; the
// inline script of index.html has already shown it (lazy chunk, off the start).
session.onLook = (look) => void import("./theme/lookApply.ts").then((m) => m.applyLook(look)).catch(() => {});
// R898: Home and CAS share the line, not its undo. R1008: Units' line is its own: a switch into or out of Units sets the line it
// leaves aside (its unit boxes too, R1009) and puts the other back
let otherLine: { latex: string; chips: ChipTable; boxes?: Boxes | undefined } = { latex: "", chips: {} };
let homeView: "home" | "cas" = "home"; // the view Home/CAS's line was typed in, while it is set aside in Units (R34's record)
let switched = false; // a switch before the kept lines are read: the line set aside is the user's, not the stored one
session.onView = (from, to) => {
  if ((from === "units") === (to === "units")) return entry.freshUndo();
  switched = true;
  if (from !== "units") homeView = from;
  const was = { latex: entry.value, chips: entry.chips, boxes: takeBoxes() };
  entry.set(otherLine.latex, otherLine.chips);
  putBoxes(otherLine.boxes);
  otherLine = was;
  entry.freshUndo(); // after the swap: the line of the place entered is Undo's only entry (R1008f1)
};
const shell = new AppShell(calc, idbKv, entry, () => session.settings, () => session.userNames);
shell.session = session; // R361 an app's event, R367f1 Ans on its Num line, R368 its row in Home's history (apps/shellOpen.ts host)
entry.shell = shell; // R747: an app's line holds no chip: a constant goes in as its value (entry/appValue.ts)
const place = shell.restorePlace();
const settingsRead = session.restoreSettings();
// the free keys U1–U3 (R15b): their defaults are drawn first, the user's slots replace them when read
const userKeys = new UserKeys(idbKv);
void userKeys.restore();
// R34 (F30): the half-typed Home/CAS line survives a kill (an app's line belongs to the app, which keeps its slots). R1008:
// Units' own line too, in the same record: the place's line and the one set aside (otherLine) are both written on every save.
const keeper = lineKeeper(idbKv);
// R270: while an app is open the kept line is Home's line set aside in the shell, and an app's clear leaves it.
const keep = (l: { latex: string; chips: ChipTable } | null): void => {
  const units = session.view === "units";
  const here = l && lineRecord(units ? "units" : session.view, l.latex, l.chips);
  const other = lineRecord(units ? homeView : "units", otherLine.latex, otherLine.chips);
  keeper.save(units ? other : here, units ? here : other);
};
// R302: a matrix cell's edit on Home's line set the user's line aside: a clear of the cell's line leaves it kept.
entry.onClear = () => keep(shell.app !== null ? shell.aside : shell.editAside);
const flush = (): void => {
  session.flushHistory();
  shell.flush();
  // before the kept line is on the field (or the line was typed or cleared) the stored line stays as it is; while a
  // name is typed on the line (R89), or a matrix cell (R302), the line it set aside is the one kept (R123)
  if (entry.settled) keep(shell.app !== null ? shell.aside : (shell.prompt?.aside ?? shell.editAside ?? { latex: entry.value, chips: entry.chips }));
};
// Leaving the app (a swipe, the app switcher): drop the focus. Android restores focus to the focused element when
// the app comes back and opens the system keyboard on it, inputmode=none or not (K0, user 2026-10-13). The next key
// press focuses the entry again. The native layer is android:windowSoftInputMode="stateAlwaysHidden" in the manifest (A46): Android's own auto show on a return is out of reach of this code. Window blur only on touch screens: a desktop keeps its focus across windows.
const dropFocus = (): void => {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (el instanceof HTMLElement) el.blur();
};
addEventListener("pagehide", flush);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) return;
  flush();
  dropFocus();
});
addEventListener("blur", () => matchMedia("(pointer: coarse)").matches && dropFocus());
// A focus can also arrive while the app is away: MathLive focuses its keyboard sink 60 ms after mf.focus(), in a
// timer dropFocus cannot cancel, and a repeat timer or an insert after an await does the same (F11, F13). Drop any
// focus that lands while the page is hidden, or while a touch screen's window is blurred. focusin is composed, so
// it reaches document from inside MathLive's shadow root.
const away = (): boolean => document.hidden || (matchMedia("(pointer: coarse)").matches && !document.hasFocus());
document.addEventListener("focusin", () => away() && dropFocus(), true);
// F99 (R81): a focus() called while the window is blurred fires no focusin then; the browser keeps the element as the
// focused one and hands it the focus when the window comes back, after the window's focus event, when away() is false
// again. So a touch screen's return itself drops the focus: nothing is focused after a return until a key is pressed.
addEventListener("focus", () => matchMedia("(pointer: coarse)").matches && dropFocus());

mount(App, { target: document.getElementById("app") as HTMLElement, props: { session, entry, shell, userKeys } });

// Test hook (desktop Playwright): read the entry line and the session without reaching into the DOM.
declare global {
  interface Window {
    n62: { entry: EntryController; session: Session; shell: AppShell; userKeys: UserKeys; calc: Calc; plot: typeof plotHook; renderStats: { count: number }; unitPad?: typeof unitPad; unitView?: OpenUnitView | undefined; unitHooks?: UnitHooks | undefined; yieldWriter: typeof yieldWriter };
  }
}
// yieldWriter: a kill in the e2e tests (persist.spec.ts) lets go of the store without the pagehide flush (R95)
window.n62 = { entry, session, shell, userKeys, calc, plot: plotHook, renderStats, yieldWriter };
if (import.meta.env.DEV && new URLSearchParams(location.search).has("pad")) void import("./units/padView.svelte.ts").then((m) => { window.n62.unitPad = m.unitPad; m.devPad(); }); // the unit pad alone on the keys, dev server only: unitpad-draw.spec.ts and the gallery (gallery.spec.ts) use it; the units key opens it with the unit view (R24c)

// Offline support (web build only): after the engine is up and the browser is idle, so the install's downloads
// (the whole build, ~10 MB with both wasm files) never compete with the first paint or the engine's own load.
void calc.ready().then(() => {
  const register = (): void => void import("./pwa.ts").then((m) => m.registerServiceWorker());
  idle(register, 5000, 2000);
});

// Keypad first: MathLive (the biggest chunk) is fetched and parsed only after the keypad has been painted.
// Keys pressed before it is ready are queued by the entry controller.
requestAnimationFrame(() =>
  requestAnimationFrame(() => {
    mark("keyboard-ready");
    // Key vibration with strength needs @capacitor/core, which stays out of the start chunk (R35): load it when idle.
    idle(() => void loadNative());
    // R1116: WebKit only (iOS), where the viewport meta does not stop a pinch zoom.
    if ("ongesturestart" in window) idle(() => void import("./input/noZoom.ts").then((m) => m.noZoom(document), () => {}));
    // The preloads wait for the engine's start (R990, idle.ts): a key that needs one before it loads it on demand.
    idleAfterEngine(() => void import("./views/modeSheet.ts")); // fetched when idle, so the first Mode or Settings open is not slower
    idleAfterEngine(() => void loadSheetView().catch(() => {})); // the sheet's view (R46), likewise (R991: a press before it waits for it); its Base menu brings the forms' code (cycleForms.ts)
    idleAfterEngine(() => void loadTidy().catch(() => {})); // the result tidy-up (R91), likewise
    idleAfterEngine(() => void loadForms()); // the Format and a b/c keys (R135), likewise
    idleAfterEngine(() => void loadRemoved()); // the Undo copy of Clear and Delete (R98), likewise
    idleAfterEngine(() => void loadBackLayer()); // Android back's layers (R782), likewise
    // The history is read after the keypad is up, so it does not compete with the first paint. The kept line comes
    // after it (an Ans on it is the restored last result) and only into the view it was typed in.
    const history = session.restoreHistory();
    // With an app open at the last exit the kept line is Home's, set aside in the shell (R270): the app opens on an empty line.
    // R1008: the line of the place left aside (Home/CAS's in Units, Units' elsewhere) is read back with it.
    const kept = Promise.all([settingsRead, history, place]).then(async ([, , app]) => {
      const { line, units } = await keeper.read(session.view);
      const inUnits = session.view === "units";
      const other = inUnits ? line : units;
      if (other && !switched) {
        otherLine = { latex: other.latex, chips: other.chips };
        if (inUnits && other.view !== "units") homeView = other.view;
      }
      const l = inUnits ? units : line;
      if (!app || !l) return l;
      shell.aside = l;
      return undefined;
    });
    void entry.load(kept);
    // R128: the sync folder (sync/hook.ts, lazy; Android only): from here a hide writes this device's files into it, and
    // the other devices' backups are looked at once
    void kept.then(() => idle(() => void import("./sync/hook.ts").then((m) => m.start(session, shell), () => {})), () => {});
    // An app that was open at the last exit comes back once the keypad is up (its code loads lazily).
    void place.then((app) => app && shell.open(app));
  }),
);
