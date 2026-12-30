// SPDX-License-Identifier: GPL-3.0-or-later
// Key routing (R15c2, split out of App.svelte): what a key press does in the place it lands in. An open sheet (Settings
// too, a level of it since R49) takes its keys first (docs/05 3.1), a picked history row takes the arrows, Enter, Esc and Menu (P4, R11),
// a key pressed while an app's or a sheet's code loads waits in the queue (decisions.md R8), and every other key runs
// its action on the entry line, the app or the app shell. Plain functions over a context object (RouteCtx) that
// App.svelte gives them; this module draws nothing and holds no state of its own but its lazy part. R1113: what the start's
// keys need is here (the queue, a digit, text on the line, Enter, Esc: `plain`); the rest is keyboard/routeMore.ts, a lazy chunk.
import type { Pasted } from "../clipboard/ownType.ts";
import type { AppShell } from "../apps/shell.svelte.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import type { EntryController } from "../entry/controller.ts";
import { lazyOnce } from "../lazyOnce.ts";
import type { PickPart } from "../state/pickRows.ts";
import type { HistoryItem, Session, View } from "../state/session.svelte.ts";
import { sheetChunk, loadSheetView } from "../views/sheetView.svelte.ts";
import { actionFor, keyboard, OPENS_SHEET, STORE_ARROW, type ActionBody, type Key, type Layer } from "./keyboard.ts";
import type { SheetKey } from "../views/sheetKeys.ts";

/** Shift and Alpha as one key would see them: the session's state, or the layer a gesture chose. */
export type Mods = { shift: boolean; alpha: boolean };
/** A key (or a hardware letter, R45; Android back on a sheet, R991: its `back`) waiting for an app's or a sheet's code. R991:
 *  an Enter replayed while the row a queued Enter before it started runs would be refused (docs/05 3.5): it waits once more,
 *  for that row (`row`; at most HOLD_MS, so an Esc behind it still stops a long job), with the keys after it, and is not lost (R8).
 *  (Shift + Enter, an app's or a sheet's Enter waits too.) `view` (R1113): it has waited for the sheet's view (sheetFirst), once. */
export type Waiting = { key: Key; mods: Mods; layer?: Layer; line?: boolean; row?: boolean; view?: boolean } | { letter: string } | { back: () => void };

/** What the routing reads and calls: the models, the App-owned state (as accessors) and the App-owned actions. */
export interface RouteCtx {
  readonly session: Session;
  readonly shell: AppShell;
  readonly entry: EntryController;
  /** The picked history row (P4), or null. */
  picked: number | null;
  /** R832: what the picked row has lit: the whole row (a key picked it), its input or its result (a tap did). Reads "row" once `picked` is set by a key. */
  readonly part: PickPart;
  /** Set while the first Mode or Settings open (or the sheet's view) waits for its code. */
  sheetLoad: Promise<void> | null;
  /** The keys waiting for code to load (R8), in the order pressed. */
  waiting: Waiting[];
  /** The CAS view is under the keys (no app on top): Alpha types lower case there (R58). */
  readonly casKeys: boolean;
  enter(): void;
  insertResult(item: HistoryItem, whole?: boolean): void; // `whole`: R301, no value sheet
  /** A row's entry back on the line (Enter on a pick without a result). */
  recallRow(item: HistoryItem): void;
  goTo(view: View): void;
  clearKey(): void;
  /** The Settings root (R927: Mode is its row 1); `at` a path of row ids (R871): those levels, one in the other. */
  openSettings(at?: readonly string[]): void;
  /** R848: a free key's own sheet (its slots as rows, the pressed `layer`'s lit), for a press on an empty slot. */
  openKey(slot: { id: string; layer: Layer }): void;
  /** The chip, an app's ☰ › Mode or a user key that holds Mode; `list` (R977, the number with Digits as their own button on): that row's list opened. */
  openMode(at?: string, list?: boolean): void;
  openShiftPalette(id: "tmpl" | "rel" | "sym" | "chars"): void;
  /** Math (R4a): open Find (inside Find, Math types b; docs/04 3.7). */
  openFind(slot?: { id: string; layer: Layer }): void;
  /** Vars (R4b): Find on the user's variables and functions; Shift + Math, Memory: the same list with delete and clear all. */
  openNames(memory: boolean): void;
  /** Help (R197; row 0, col 4 since R723): the help sheet of the function at the cursor, else Find. */
  openHelp(): void;
  /** Shift + 4 (R187): the matrix sheet (Find's items for its rows, picked by Find's route); `lists`, Shift + 7's list sheet (R330: then the stored lists). */
  openMatrix(lists?: boolean): void;
  /** Store ▶ (R281): the store sheet; `row`, the result Store ▶ put on the line (Ans on an empty line). */
  openStore(row?: HistoryItem): void;
  /** Run with the clipboard code, now or once it has loaded (a returned promise holds the keys queued for the load). */
  withClip(run: (c: ClipActions) => void | Promise<void>): void;
  loadClip(): void;
  /** A key that does nothing here (docs/05 3.7): the double haptic. */
  dead(): void;
  /** Results mode (R53): bring the folded keypad back; false when it is up. */
  unfold(): boolean;
}

/** Select, Deselect (R279: they act on the entry line only) or Copy (R727: it leaves the selection and its Select chain as they are). */
export const isSelect = (a?: ActionBody): a is { kind: "special"; name: "selectGrow" | "selectShrink" | "copy" } => a?.kind === "special" && /^(select|copy)/.test(a.name);
export const modsFor = (c: RouteCtx, layer: Layer | undefined): Mods =>
  layer === undefined ? { shift: c.session.shift, alpha: c.session.alpha } : { shift: layer === "shift", alpha: layer === "alpha" };
export const layerOf = (m: Mods): Layer => (m.alpha ? "alpha" : m.shift ? "shift" : "primary");

/** R1014: an Escape key that brings its own last step (keyboard/keysMode.ts: a physical Escape in type mode). True: the
 *  press ends there, and nothing is cleared. */
export type EscLast = (shell: AppShell) => boolean;

/** Esc (R15c point 3), once an open sheet or pick has had it: a running job stops, else the folded keypad comes back
 *  (R53), else the line clears; in an app view it goes back to what the app put there (R261: a slot's stored text).
 *  Also a working row's own Cancel button. `last`: see EscLast. */
export async function escape(c: RouteCtx, last?: EscLast): Promise<void> {
  if (await c.shell.cancel()) return;
  if (await c.session.cancel()) return;
  if (c.unfold()) return;
  if (last?.(c.shell)) return;
  if (c.shell.app !== null && c.shell.restoreEntry()) return;
  c.entry.clear();
}

/** The units key (R24c): the unit view (a lazy chunk) on the line or `row`; keys pressed while it loads wait (R8). It
 *  reads the line, so before the field is up press holds it as it holds Enter (R255f1). */
export const units = (c: RouteCtx, row?: HistoryItem, now?: boolean): void => lazy(c, import("../units/open.ts").then((m) => m.openUnits(c, row, undefined, now)));

/** R1009: in Units, Enter on the formula lays out its boxes (the view opens on the line, the caret in the first empty one) and
 *  `now` (Shift + Enter) calculates at once. A line that stores (▶, :=) is sent as ever, an empty one has no boxes. True: taken. */
export function layBoxes(c: RouteCtx, now?: boolean): boolean {
  const line = c.entry.value.trim();
  if (c.session.view !== "units" || c.shell.app !== null || !line || /\\blacktriangleright|▶|:=|\\coloneq/.test(line)) return false;
  units(c, undefined, now);
  return true;
}

/** A key's job in a chunk of its own: the keys pressed meanwhile wait for it (R8); a chunk that does not load is a dead press. */
export function lazy(c: RouteCtx, job: Promise<unknown>): void {
  const load: Promise<void> = job
    .then(() => {}, () => c.dead())
    .finally(() => c.sheetLoad === load && (c.sheetLoad = null));
  c.sheetLoad ??= load;
}

/** Keypad at finger-down (R777): is a tap on `key` a dead press, to be given no look, pop or click? `drawnDead`: the key is drawn
 *  dead (its layer, or the sheet's reading); the open sheet still acts on it when it takes the key (Sheet.takes). Otherwise the rule
 *  (deadPress), unless the press would wait (a load, the field to come, keys queued: false leaves it its feedback) or a name prompt may take it. */
export function quietDown(c: RouteCtx, key: Key, drawnDead: boolean): boolean {
  const { shell, entry } = c;
  if (drawnDead) return !shell.sheet?.takes(key, layerOf(modsFor(c, undefined)));
  if (c.sheetLoad !== null || shell.loading !== null || entry.fieldPending || c.waiting.length > 0 || shell.prompt) return false;
  return !!more?.deadPress(c, key);
}

/** A key while a sheet is open (docs/05 3.1): sheetKeys.ts sheetPress (R930: in the sheet's chunk, which an open sheet has: sheetUndrawn
 *  holds the keys until it is in). False: no sheet is open, or the key is not the sheet's. */
export const sheetPress = (c: RouteCtx, key: Key, layer: Layer | undefined, mods?: Mods): boolean =>
  !!c.shell.sheet && !!sheetChunk.keys?.sheetPress(c, key, layer, mods);

// Keys pressed while an app's code is loading wait for it, so nothing typed is lost (like MathLive's queue). Each
// waits with the layer it was pressed in (Shift and Alpha act at once), so "Plot, Shift, ᴇ" typed fast stores as it
// would after the load (decisions.md R8). A key whose action changes place, opens a sheet or stops a job runs at once:
// the status line's controls too (they go through press(), R15b, R15c1), and a user key while it holds Home or CAS; a
// user key that holds anything else waits like the key it stands for. The exception is a view key (Symb, Plot, Num):
// it runs at once only when no key is waiting, else it joins the queue behind the typing it would overtake (R148f2).
const AT_ONCE: readonly string[] = ["esc", "home", "cas", "switch", "apps", "slot", "symb", "plot", "num", "settings", "mode"];
const VIEW_KEYS: readonly string[] = ["symb", "plot", "num"];
/** During a load: does this action run at once? (AT_ONCE; a view key only when no key is waiting.) */
const runsAtOnce = (c: RouteCtx, name: string): boolean => AT_ONCE.includes(name) && (c.waiting.length === 0 || !VIEW_KEYS.includes(name));

/** R114: a system paste's text (Ctrl+V, Shift+Insert, the context menu) takes Paste's own path, and the keys pressed meanwhile
 *  wait for it as they do after Paste. No `text` (Shift + Deselect, R723): the clipboard's. */
export function pasteText(c: RouteCtx, text?: string | Pasted): void {
  c.withClip((x) => holdKeys(c, x.paste(text)));
}

/** The keys pressed while `job` runs (Paste reads the clipboard asynchronously) wait for it, as for a load (R8), so
 *  Paste then ÷ divides the pasted number; at most HOLD_MS, so a clipboard that never answers cannot stop the keypad.
 *  Returns the hold for withClip, whose load (when the code is not in yet) waits for it. */
const HOLD_MS = 2000;
export function holdKeys(c: RouteCtx, job: Promise<unknown>): Promise<void> {
  const late = new Promise<void>((done) => setTimeout(done, HOLD_MS));
  const capped = Promise.race([job.then(() => {}, () => {}), late]);
  if (c.sheetLoad === null) {
    const hold: Promise<void> = capped.finally(() => {
      if (c.sheetLoad === hold) c.sheetLoad = null;
    });
    c.sheetLoad = hold;
  }
  return capped;
}

/** R298: Enter from code (the store sheet's tap after it typed the name, R281). Before the field is up, or behind keys
 *  that wait, it waits as a pressed Enter does (R255), so it sends the line the queued keys and the name typed; a key
 *  pressed after it waits behind it (R8). */
export function enterLine(c: RouteCtx): void {
  const key = keyboard.byId.get("enter");
  if (key && (c.entry.fieldPending || c.waiting.length > 0)) return wait(c, { key, mods: { shift: false, alpha: false }, line: true });
  c.enter();
}

/** `line` (R255): the key waits for the entry field too, so Enter sends the line the queued keys typed. Enter and the
 *  units key always do, whatever they first waited for (R298: an Enter queued behind ☰'s load, whose Paste ended before
 *  the field, read the empty line of a field still to come and was dropped). */
const forLine = (c: RouteCtx, w: Waiting): boolean =>
  c.entry.fieldPending && "key" in w && (!!w.line || readsLine(actionFor(w.key, w.mods.shift, w.mods.alpha)));
const readsLine = (a?: ActionBody): boolean => a?.kind === "special" && (a.name === "enter" || a.name === "units" || a.name === "approxLine");
function wait(c: RouteCtx, w: Waiting): void {
  c.waiting.push(w);
  if (forLine(c, w)) c.entry.keyWaits = true; // R339: the field waits for the kept line's read for it too (fieldUp.ts keptLate)
  if (c.waiting.length === 1) void Promise.all([c.shell.opening, c.shell.sheetPending, c.sheetLoad, forLine(c, w) && c.entry.fieldUp]).then(() => replay(c));
}
function replay(c: RouteCtx): void {
  const keys = c.waiting;
  c.waiting = [];
  for (const w of keys)
    if (c.waiting.length > 0 || c.shell.loading !== null || c.sheetLoad !== null || c.shell.sheetPending !== null || forLine(c, w)) wait(c, w); // another app or sheet started loading meanwhile (or the field is still to come), and all after it
    else if ("letter" in w) typeLetter(c, w.letter);
    else if ("back" in w) w.back(); // (R991: no sheet open then, as after a load that failed: it closes nothing, the page stays)
    else if (c.session.job && !w.row && w.key.id === "enter") void holdKeys(c, c.session.job), (w.row = true), wait(c, w); // R991: see Waiting
    else if (!w.view && sheetFirst(c, w.key, w.mods)) (w.view = true), wait(c, w); // (it waited for another load: the keys behind it must not overtake its sheet)
    else if (!(c.shell.sheet && sheetPress(c, w.key, w.layer, w.mods)) && !sheetChunk.pad?.route(c, w.key, w.mods)) run(c, w.key, w.mods); // a sheet or the unit pad opened meanwhile takes its keys
}

const SHEET_KEYS: readonly string[] = OPENS_SHEET.slice(3); // all but settings, mode and fmtSettings (OPENS_SHEET lists those three first)
/** Does this key open a sheet? (Mode and Settings load the view with their lists.) */
function opensSheet(key: Key, mods: Mods): boolean {
  const a = actionFor(key, mods.shift, mods.alpha);
  return a?.kind === "special" && SHEET_KEYS.includes(a.name);
}

/** The press of a key that opens a sheet before the sheet's view is in: load it, and the key waits for it with the keys behind it (R8). True: it does. */
function sheetFirst(c: RouteCtx, key: Key, mods: Mods): boolean {
  if (c.sheetLoad !== null || sheetChunk.C !== null || !opensSheet(key, mods)) return false;
  c.sheetLoad = loadSheetView()
    .catch(() => {})
    .finally(() => (c.sheetLoad = null)); // if it fails, the queued keys run without a sheet
  return true;
}

/** F42: a sheet is open but its chunk is not in (a long press on a history row opens one before the idle load), so
 *  nothing is drawn and no key may reach it. Start the load; the caller queues its key (R8), which then runs on the
 *  drawn sheet. If the chunk does not load, the sheet closes and the queued keys run without it. R151: likewise while a
 *  sheet waits for its model (shell.sheetPending), which comes in the same load. */
function sheetUndrawn(c: RouteCtx): boolean {
  if (!(c.shell.sheet || c.shell.sheetPending) || sheetChunk.C) return false;
  c.sheetLoad ??= loadSheetView()
    .catch(() => c.shell.closeSheet())
    .finally(() => (c.sheetLoad = null));
  return true;
}

/** The open level's rows are still loading (R87: About 1 2 typed fast, the 2 reached the Loading… row and was lost):
 *  hold the keys until they are in (R8); Esc and the place keys act at once. No key: a hardware letter (R300). */
function rowsLoading(c: RouteCtx, key?: Key): boolean {
  const load = c.shell.sheet?.level.loading();
  const p = key?.actions.primary;
  if (!load || (p?.kind === "special" && AT_ONCE.includes(p.name))) return false;
  void holdKeys(c, load);
  return true;
}

/** Android back on a sheet (App.svelte's layer, held while a sheet is open or a load is; `close`: one level back, or the sheet
 *  closes). R991: it takes the keys' path: it waits with the keys queued for a load (R8), a sheet's view among them, in order,
 *  and acts on the sheet open then (none: it only drops a pending open); so back on a sheet still to come (Tmpl, APP▾ or ☰
 *  tapped before the view is in) closes it once it opens, and the page stays. With nothing pending, a microtask later. */
export const back = (c: RouteCtx, close: () => void): void => wait(c, { back: close });

/** A key fires. `layer` overrides the Shift/Alpha state for this key only: a trackpad step ("primary"), a flick up
 *  ("shift") or down ("alpha"). */
export function press(c: RouteCtx, key: Key, layer?: Layer): void {
  const p = key.actions.primary;
  if (p?.kind === "special" && (p.name === "shift" || p.name === "alpha")) return modifier(c, p.name, layer);
  // (F42: a tap on a sheet that is open but not drawn yet keeps its flag and closes it once drawn; a key pressed before a
  // sheet opens waits as typed, R8)
  if (sheetUndrawn(c) || rowsLoading(c, key)) return wait(c, { key, mods: modsFor(c, layer), layer });
  if (c.shell.sheet && sheetPress(c, key, layer)) return;
  const mods = modsFor(c, layer);
  if (sheetChunk.pad?.route(c, key, mods)) return; // the unit pad's cell (R24b)
  c.session.clearModifiers(); // a one-shot Shift or Alpha is used up by this key, a tap or a flick
  const view = sheetFirst(c, key, mods);
  if (c.sheetLoad !== null) return wait(c, { key, mods, layer, view });
  const a = actionFor(key, mods.shift, mods.alpha);
  // R255: before the field is up, Enter and every key after it wait for it (R8): Enter then sends what the queued keys
  // typed, and a key after it meets the empty line as live; so does the units key, which reads the line (R255f1)
  if (c.entry.fieldPending && (c.waiting.length > 0 || readsLine(a))) return wait(c, { key, mods, layer, line: true });
  if (c.shell.loading !== null && !(a?.kind === "special" && runsAtOnce(c, a.name))) return wait(c, { key, mods, layer });
  run(c, key, mods);
}

/** A letter from a hardware keyboard (R45, F38): what the keypad's letter key does in this place. R300: an open matrix
 *  grid is asked first, as press asks it (the letter as a type action): it starts the cell's edit, or types into it. */
export function typeLetter(c: RouteCtx, ch: string): void {
  if (sheetUndrawn(c) || rowsLoading(c)) return wait(c, { letter: ch });
  if (c.shell.sheet && sheetChunk.keys?.sheetLetter(c, ch)) return; // (R930: the open sheet's reading of a letter, in its chunk)
  if (c.shell.loading !== null || c.sheetLoad !== null) return wait(c, { letter: ch });
  c.picked = null;
  c.session.clearModifiers();
  if (c.shell.app !== null && !c.shell.showsEntry) return c.dead();
  c.entry.run({ kind: "type", text: ch, name: true });
}

/** Shift and Alpha: a tap is the G2's one-shot (L3's double taps lock), counted for P7 point 4; a flick locks
 *  (P7 point 3): up on Shift = shift lock, down on Alpha = capitals, up on Alpha = lower case. */
function modifier(c: RouteCtx, name: "shift" | "alpha", layer: Layer | undefined): void {
  const s = c.session;
  if (layer === undefined || layer === "primary") {
    s.taps.tap(name);
    if (name === "shift") s.toggleShift();
    else s.toggleAlpha();
  } else if (name === "alpha") s.flickAlphaLock(layer === "shift");
  else if (layer === "shift") s.flickShiftLock();
}

/** R358: under Alpha lock a key that reaches the line carries the lock's word run: the field makes the run's letters one name and
 *  lets ⌫ take its last one (entry/alphaWord.ts), any other key there ends it; so does every other key here (a hardware letter, a
 *  key a sheet takes: the field ends it, as they carry no run). A name prompt (R89: the device's, a preset's) types text: no word. */
export const wordKey = (s: Session, a: ActionBody, on: boolean): ActionBody => (on && s.alphaLock && a.kind != "special" ? ({ ...a, word: s.wordRun } as ActionBody) : (s.wordRun++, a));

/** R1113: keyboard/routeMore.ts, handed in by itself when it loads, whoever loads it (the entry field's set-up, the sheet's keys, a press). */
type More = Pick<typeof import("./routeMore.ts"), "run" | "deadPress">;
let more: More | undefined;
export const setMore = (m: More): void => void (more = m);
export const loadMore = lazyOnce(() => import("./routeMore.ts"));

/** A press that needs nothing of routeMore.ts, in Home, CAS or Units with nothing picked, open or asked: a digit, the point or a space (an
 *  empty line too), any key that types or edits on a line with text but Store ▶, Enter and Esc. Its rules (a dead press, a pick, Ans
 *  first, an empty line's own jobs) say nothing on these; they run the same before that chunk is in and after. */
const plain = ({ picked, shell, entry }: RouteCtx, key: Key, a: ActionBody): boolean =>
  picked === null && shell.app === null && !shell.sheet && !shell.prompt &&
  (a.kind === "special" ? a.name === "enter" || a.name === "esc" : (!entry.empty || key.cls === "num") && !(a.kind === "insert" && a.latex === STORE_ARROW));

/** The key's action in the layer it was pressed in. R1113: a press that needs routeMore.ts before it is in runs as soon as it is,
 *  before the keys behind it, which wait (R8); a chunk that does not load is a dead press. */
export function run(c: RouteCtx, key: Key, mods: Mods): void {
  const { session, entry } = c;
  const a = actionFor(key, mods.shift, mods.alpha, session.settings.entry === "line", c.casKeys);
  if (a && plain(c, key, a)) {
    entry.endSelect(); // R279: any other key ends the chain of Select presses
    const action = wordKey(session, a, true);
    if (action.kind !== "special") entry.run(action);
    else if (action.name === "enter") c.enter();
    else void escape(c, (action as { last?: EscLast }).last);
  } else if (more) more.run(c, key, mods);
  else {
    lazy(
      c,
      loadMore().then(() => {
        if (c.sheetLoad === held) c.sheetLoad = null; // (this load is over: a load the key starts now holds the keys behind it)
        run(c, key, mods);
      }),
    );
    const held = c.sheetLoad;
  }
}
