// SPDX-License-Identifier: GPL-3.0-or-later
// Key routing (R15c2, split out of App.svelte): what a key press does in the place it lands in. An open sheet (Settings
// too, a level of it since R49) takes its keys first (docs/05 3.1), a picked history row takes the arrows, Enter, Esc and Menu (P4, R11),
// a key pressed while an app's or a sheet's code loads waits in the queue (decisions.md R8), and every other key runs
// its action on the entry line, the app or the app shell. Plain functions over a context object (RouteCtx) that
// App.svelte gives them; this module draws nothing and holds no state of its own.
import type { AppShell } from "../apps/shell.svelte.ts";
import { isHomePlace } from "../apps/registry.ts";
import type { NavDir } from "../apps/types.ts";
import type { ClipActions } from "../clipboard/actions.svelte.ts";
import { startsWithAns } from "../entry/ans.ts";
import type { EntryController } from "../entry/controller.ts";
import { ANS_CHIP } from "../entry/macros.ts";
import { canPick, pickAfter, pickAtOrBefore, targetRow, type PickPart } from "../state/pickRows.ts";
import type { HistoryItem, Session, View } from "../state/session.svelte.ts";
import { sheetChunk, loadSheetView } from "../views/sheetView.svelte.ts";
import { actionFor, keyboard, OPENS_SHEET, STORE_ARROW, type ActionBody, type Key, type Layer, type Special } from "./keyboard.ts";
import type { SheetKey } from "../views/sheetKeys.ts";
import { isFormulaRow } from "../units/formulaRow.ts";

/** Shift and Alpha as one key would see them: the session's state, or the layer a gesture chose. */
export type Mods = { shift: boolean; alpha: boolean };
/** A key (or a hardware letter, R45; Android back on a sheet, R991: its `back`) waiting for an app's or a sheet's code. R991:
 *  an Enter replayed while the row a queued Enter before it started runs would be refused (docs/05 3.5): it waits once more,
 *  for that row (`row`; at most HOLD_MS, so an Esc behind it still stops a long job), with the keys after it, and is not lost (R8).
 *  (Shift + Enter, an app's or a sheet's Enter waits too.) */
export type Waiting = { key: Key; mods: Mods; layer?: Layer; line?: boolean; row?: boolean } | { letter: string } | { back: () => void };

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

const NAV: Record<string, NavDir> = {
  moveUp: "up",
  moveDown: "down",
  moveToPreviousChar: "left",
  moveToNextChar: "right",
};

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

/** R782: the bar's second place. Its place when it is not the current one; the current one's second tap is the Apps sheet
 *  titled "Slot 2" (a tap on it again closes it). Any other open sheet gives way. */
function slotKey(c: RouteCtx): void {
  const { shell, session } = c;
  const slot = session.settings.barSlot;
  const place = isHomePlace(slot); // (R1008: Units is a place as CAS is, no app)
  if (shell.slotOpen || (place ? shell.app === null && session.view === slot : shell.app === slot)) return shell.toggleApps(true);
  shell.closeSheet();
  if (isHomePlace(slot)) c.goTo(slot);
  else void shell.open(slot);
}

export function special(c: RouteCtx, name: Special, last?: EscLast): void {
  switch (name) {
    case "enter":
      c.enter();
      break;
    case "esc":
      void escape(c, last);
      break;
    case "clear":
      c.clearKey();
      break;
    case "switch":
      // the place name (R15b): from an app back to Home/CAS, else switch between the two
      c.picked = null;
      if (c.shell.app !== null) c.shell.close();
      else c.session.toggleView();
      break;
    case "home":
    case "cas":
      c.goTo(name); // a user key that holds Home or CAS
      break;
    case "settings":
      c.openSettings();
      break;
    case "mode":
      c.openMode();
      break;
    case "apps":
      c.shell.toggleApps();
      break;
    case "slot":
      slotKey(c);
      break;
    case "symb":
    case "plot":
    case "num":
      void c.shell.setView(name);
      break;
    case "menu":
      c.withClip(() => {
        if (!c.shell.toggleMenu()) c.dead(); // the view has no menu
      }); // the Home/CAS menu comes with the clipboard code
      break;
    case "fmt":
      // Format key: Home and CAS show the last result in the next mode; the apps have no such result, and a press with no row
      // to take is dead (deadPress, asked by run). R871: a text back (Say the format on, cycleForms.ts) shows as Copied does
      if (c.shell.app === null) void c.session.formKey("cycleFormat", c.picked, c.dead).then((say) => typeof say == "string" && c.withClip((x) => x.say(say, 1500)));
      break;
    case "fmtSettings":
      c.openSettings(["numbers", "fmtCycle"]); // R871 (in an app a dead press: deadPress)
      break;
    case "tmpl":
      c.openShiftPalette("tmpl");
      break;
    case "units":
      units(c);
      break;
    case "base":
      sheetChunk.palette?.showBase(c); // R193 (its sheet chunk is in: "base" is a SHEET_KEY, so the press waited for it)
      break;
    case "relations":
      c.openShiftPalette("rel");
      break;
    case "symbols":
      c.openShiftPalette("sym");
      break;
    case "chars":
      c.openShiftPalette("chars"); // R725: Shift + Vars
      break;
    case "find":
      c.openFind();
      break;
    case "help":
      c.openHelp();
      break;
    case "matrix":
    case "lists":
      c.openMatrix(name === "lists");
      break;
    case "uncertainty":
      uncertainty(c); // R327: no pick, the last row (as Fmt)
      break;
    case "copy":
      copyKey(c); // R723: Shift + Select with no pick, the last finished row
      break;
    case "approxLine":
      if (c.session.view === "units" && c.shell.app === null) layBoxes(c, true) || (c.entry.empty ? c.dead() : c.enter()); // R1009: Eval in Units, no ≈
      else lazy(c, import("../entry/field.ts").then((m) => m.approxLine(c.entry, c.session.hasResult()) && c.enter())); // R576
      break;
    case "selectGrow":
    case "selectShrink":
      // R279: the entry line only (a view without one, Plot, is a dead press: deadPress)
      if (!c.entry.select(name === "selectGrow")) c.dead();
      break;
    case "vars":
    case "memory":
      c.openNames(name === "memory");
      break;
    case "paste":
      // R723: Shift + Deselect (R329 had it on Shift + Vars), Paste's own path (the keys pressed meanwhile wait for it); a
      // view without an entry line (Plot) has nowhere to put it: a dead press, no clipboard read (deadPress)
      pasteText(c);
      break;
    case "shift":
    case "alpha":
    case "none":
      c.dead();
      break;
  }
}

/** The units key (R24c): the unit view (a lazy chunk) on the line or `row`; keys pressed while it loads wait (R8). It
 *  reads the line, so before the field is up press holds it as it holds Enter (R255f1). */
const units = (c: RouteCtx, row?: HistoryItem, now?: boolean): void => lazy(c, import("../units/open.ts").then((m) => m.openUnits(c, row, undefined, now)));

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

/** Shift + Select (R723): Copy, the line's selection (R727), else the picked `row`, else the last finished row (clipboard/actions.svelte.ts keyCopy); none, or
 *  an app, is a dead press with no clipboard write. */
const copyKey = (c: RouteCtx, row?: HistoryItem): void => {
  const lit = c.part; // (read before the pick is let go: the setter resets it)
  c.withClip((x) => x.keyCopy(c.dead, row, () => (c.picked = null), lit));
};

/** Shift + 1 (R327): the uncertainty sheet of the picked row, else the last (views/tmplSheet.ts, the sheet's code: the press
 *  waited for it, as for Base); no row, an app, or a row without σ is a dead press there. */
const uncertainty = (c: RouteCtx, row?: HistoryItem): void => (sheetChunk.palette ? sheetChunk.palette.showUncertainty(c, row) : c.dead());

/** P4: Up on an empty entry line picks the last history row (Home/CAS); Up/Down walk the rows, Enter puts the picked
 *  result on the entry line (L5; an entry without a result puts its input back on an empty line, else the line stays, R273), ◀ on an
 *  empty line puts the entry back too, with chips (R720), Shift + Enter does Enter's job and then ≈, Esc and Shift + Esc drop the pick (R1074), Menu acts
 *  on the picked row, Store ▶ stores it (R280). Shift + Select (Copy) keeps the pick when the line has a selection (run keeps it for Fmt, Settings and Mode, R901); any other key drops the pick and does its normal job. True: the key was used up here. */
export function historyKey(c: RouteCtx, action: ActionBody): boolean {
  const items = c.session.items;
  const n = items.length;
  const isCmd = (name: string) => action.kind === "cmd" && action.name === name;
  const picked = c.picked;
  const lit = c.part; // (R832: read before a key drops the pick, which resets it)
  // a "note" row (the safe-start line) is drawn without a pick, so it is never picked
  if (picked === null || picked >= n || !canPick(items, picked)) {
    c.picked = null;
    if (!isCmd("moveUp") || n === 0 || !c.entry.empty) return false;
    c.picked = pickAtOrBefore(items, n - 1);
    if (c.picked === null) return false; // only notes: Up does its normal job
    c.loadClip(); // the row buttons come from its list
    return true;
  }
  if (isCmd("moveUp")) {
    c.picked = pickAtOrBefore(items, picked - 1) ?? picked;
    return true;
  }
  if (isCmd("moveDown")) {
    c.picked = pickAfter(items, picked);
    return true;
  }
  if (isSelect(action)) {
    // R279: Select and Deselect act on the line only; the pick stays. Copy (R723, R727): the line's selection, else the picked row;
    // the pick stays when the line has a selection (a copy changes nothing), and is let go otherwise (R723)
    if (action.name === "copy") copyKey(c, items[picked]);
    return true;
  }
  const item = items[picked];
  c.picked = null;
  if (isCmd("moveToPreviousChar") && item && c.entry.empty) {
    // R720: ◀ on a pick with an empty line gives the row's input back (Recall's job since ☰ lost its row); a running row is a dead
    // press (deadPress, asked by run). With text on the line ◀ keeps its job (the caret), as Enter keeps its (R273).
    c.recallRow(item);
    return true;
  }
  if (action.kind === "insert" && action.latex === STORE_ARROW && item) {
    // R280 (sd-2): Store ▶ (Shift + ᴇ, its flick, a user key) stores the picked row as the row bar's Store ▶ does: its
    // chip and ▶ on the line; a row without a result has nothing to store (the bar's Store ▶ is off there: deadPress)
    c.withClip((x) => void x.storeRow(item, lit));
    return true;
  }
  if (action.kind !== "special") return false;
  if (action.name === "esc" || action.name === "clear") return true; // R1074: Clear drops the pick first, the history stays
  if (action.name === "uncertainty") {
    uncertainty(c, item); // Shift + 1 on the picked row (R327)
    return true;
  }
  if (action.name === "units" && item) {
    units(c, item); // the units key on the picked row (docs/04 4.3)
    return true;
  }
  if (action.name === "menu" && item) {
    c.withClip((x) => x.openMenu(item, lit)); // ☰ acts on the picked row (R13)
    return true;
  }
  const approx = action.name === "approxLine" && c.session.view !== "units"; // R1074: ≈ takes the pick, not Ans (Units: Eval)
  if ((approx || action.name === "enter") && item) {
    const put = (): void => {
      if (lit === "input") c.withClip((x) => x.enterInput(item)); // R832: the lit input, at the caret (an empty line: the recall)
      else if (item.status === "done") c.insertResult(item, approx);
      else if (c.entry.empty) c.recallRow(item); // an empty line: the entry comes back with its chips
      // (R273: text on the line stays; the pick is dropped above)
    };
    if (!approx) put(); // Enter does not wait for the clipboard and Mode code: a done row or a recall is on the line at once
    else
      c.withClip(() => {
        const before = c.entry.value;
        put();
        if (isFormulaRow(item)) return; // R347: a formula row's request only goes back; ≈ would drop its slots' units
        // R1074: ≈ only when the row went on the line (not an error row beside text, a too-long result or a pick after ᴇ)
        const go = (): void => void (c.entry.value !== before && special(c, "approxLine"));
        if (lit === "input" && c.sheetLoad) void c.sheetLoad.then(go); // a lit input waits for a load (App.svelte tapped): ≈ comes after it
        else go();
      });
    return true;
  }
  return false;
}

const NEEDS_LINE = /^(select|paste|approx|find|help|matrix|lists|vars|tmpl|relations|symbols|chars)/;
const isStore = (a: ActionBody): boolean => a.kind === "insert" && a.latex === STORE_ARROW;

/** R777 (docs/05 3.7): the one rule of a press that does nothing by the state it lands in, asked without acting. `run` and
 *  `sheetPress` call c.dead() where it says true, and Keypad asks it at finger-down (quietDown), so such a press gets no look, no
 *  pop and no click, only the double pulse. Home and CAS: Fmt, and a b/c on an empty line, with no row to take or no step that
 *  changes it (Session.formRow, G785), Store ▶ with no value on the line and no result to store (R702, a picked row that is not
 *  done too, R280), ◀ on a picked row still running with an empty line (R720). An app: Fmt and Shift + Fmt (R871), and Ans (± too, R71: the unit view's
 *  line reads it); Plot (no entry line, R279) also the keys that need the line (Select, Deselect, Paste, Find, Help, the matrix and list sheets,
 *  Vars, the palettes) and every command (⌫, Del, Undo, Redo, ⇤ ⇥), not the four arrows, which the shell may take (nav). A sheet:
 *  ⌫ with nothing typed in a list that is not Find's (R770). The unit pad's own dead presses are not asked (its cells take keys
 *  before run: three pulses, R112's form, docs/05 3.7). */
export function deadPress(c: RouteCtx, key: Key, mods: Mods = modsFor(c, undefined)): boolean {
  const { session, shell, entry } = c;
  if (shell.sheet) return sheetChunk.keys !== null && shell.sheet.deadKey(key, layerOf(modsFor(c, undefined)));
  const action = actionFor(key, mods.shift, mods.alpha, session.settings.entry === "line", c.casKeys);
  if (!action) return false;
  const app = shell.app !== null;
  const noLine = app && !shell.showsEntry; // Plot
  if (action.kind === "special" && action.name === "approxLine" && !app && session.view === "units") return entry.empty; // R1009: Eval needs a formula
  if (action.kind === "special") return /^fmt/.test(action.name) ? app || (action.name === "fmt" && !session.formRow("cycleFormat", c.picked)) : noLine && NEEDS_LINE.test(action.name); // (the rest open a sheet or edit the line, and Plot has none)
  if (noLine) return action.kind !== "cmd" || NAV[action.name] === undefined;
  if (app) return action.kind === "insert" && ((action.latex === ANS_CHIP && shell.view !== "num") || action.units === true); // R367: Num's line takes Ans
  if (entry.empty && key.id === "frac" && layerOf(mods) === "primary") return !session.formRow("cycleForm", c.picked); // a b/c on an empty line (G785)
  const items = session.items;
  const at = c.picked;
  const row = at !== null && at < items.length && canPick(items, at) ? items[at] : undefined;
  if (row) return action.kind === "cmd" && action.name === "moveToPreviousChar" ? entry.empty && row.status === "pending" : isStore(action) && (c.part === "input" ? row.status === "pending" : row.status !== "done");
  return isStore(action) && entry.empty && !session.hasResult();
}

/** Keypad at finger-down (R777): is a tap on `key` a dead press, to be given no look, pop or click? `drawnDead`: the key is drawn
 *  dead (its layer, or the sheet's reading); the open sheet still acts on it when it takes the key (Sheet.takes). Otherwise the rule
 *  (deadPress), unless the press would wait (a load, the field to come, keys queued: false leaves it its feedback) or a name prompt may take it. */
export function quietDown(c: RouteCtx, key: Key, drawnDead: boolean): boolean {
  const { shell, entry } = c;
  if (drawnDead) return !shell.sheet?.takes(key, layerOf(modsFor(c, undefined)));
  if (c.sheetLoad !== null || shell.loading !== null || entry.fieldPending || c.waiting.length > 0 || shell.prompt) return false;
  return deadPress(c, key);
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
export function pasteText(c: RouteCtx, text?: string): void {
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
    else if (!(c.shell.sheet && sheetPress(c, w.key, w.layer, w.mods)) && !sheetChunk.pad?.route(c, w.key, w.mods)) run(c, w.key, w.mods); // a sheet or the unit pad opened meanwhile takes its keys
}

const SHEET_KEYS: readonly string[] = OPENS_SHEET.slice(3); // all but settings, mode and fmtSettings (OPENS_SHEET lists those three first)
/** Does this key open a sheet? (Mode and Settings load the view with their lists.) */
function opensSheet(key: Key, mods: Mods): boolean {
  const a = actionFor(key, mods.shift, mods.alpha);
  return a?.kind === "special" && SHEET_KEYS.includes(a.name);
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
  if (c.sheetLoad === null && sheetChunk.C === null && opensSheet(key, mods)) {
    c.sheetLoad = loadSheetView()
      .catch(() => {})
      .finally(() => (c.sheetLoad = null)); // if it fails, the queued keys run without a sheet
  }
  if (c.sheetLoad !== null) return wait(c, { key, mods, layer });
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
const wordKey = (s: Session, a: ActionBody, on: boolean): ActionBody => (on && s.alphaLock && a.kind != "special" ? ({ ...a, word: s.wordRun } as ActionBody) : (s.wordRun++, a));

/** The key's action in the layer it was pressed in. */
export function run(c: RouteCtx, key: Key, mods: Mods): void {
  const { session, shell, entry } = c;
  const a = actionFor(key, mods.shift, mods.alpha, session.settings.entry === "line", c.casKeys);
  const action = a && wordKey(session, a, !shell.prompt); // R358: a letter or ⌫ under the lock goes on with its word, any other key ends it (a name prompt's text: no word)
  // R300: a matrix grid's cell is edited on this line (matrixGrid.svelte.ts): the line's own jobs on an empty line (Ans
  // first, a b/c's form cycle, Undo of what Clear took, ▲'s pick of a history row) do not reach behind the grid
  const cell = shell.sheet?.level.grid?.editing != null;
  // R279: any other key ends the chain of Select presses
  if (!isSelect(action)) entry.endSelect();
  // R848 (docs/05 3.4; R705 before it): a free key's empty slot (its tap, or a Shift slot it lacks; Alpha falls back to the tap, docs/04 5.1)
  // opens that key's own sheet on the slot's row, no dead press; a name prompt keeps its own reading
  if (key.user && (!action || (action.kind === "special" && action.name === "none")) && !shell.prompt) return c.openKey({ id: key.id, layer: layerOf(mods) });
  if (!action) return c.dead();
  if (shell.prompt?.key(action)) return; // a name on the line (R89)
  // R775: Fmt and a b/c on an empty line act on the picked row and keep the pick (Session.formKey), so the next press goes on round on the same row
  const abc = entry.empty && key.id === "frac" && layerOf(mods) === "primary";
  // R777: the one rule of the presses that do nothing by the state they land in (a pick the key would drop is dropped; Fmt and a b/c keep it)
  if (deadPress(c, key, mods)) {
    if (action.kind !== "special" && !abc) c.picked = null;
    return c.dead();
  }
  // R901: Fmt, and a look at Settings or Mode (⚙, the format chip, a user key, Shift + Fmt R871), keep the pick: Fmt and Copy act on it after Esc
  if (shell.app === null && !cell && !abc && !(action.kind === "special" && /^(fmt|settings|mode)/.test(action.name)) && historyKey(c, action)) return;
  if (action.kind === "special") return special(c, action.name, (action as { last?: EscLast }).last);
  if (shell.app !== null) {
    const dir = action.kind === "cmd" ? NAV[action.name] : undefined;
    if (dir && shell.nav(dir)) return;
    if (dir && !shell.showsEntry) return c.dead(); // an arrow the shell did not take: the one Plot press deadPress cannot know
    // (a view without an entry line (Plot) ignores typing, ⇤ ⇥, Undo and Redo, and Ans belongs to Home and CAS, ± (R71) to the unit
    // view's line: deadPress)
    if (action.kind === "cmd" && action.name === "undo" && shell.undo()) return; // R261: what Menu › Clear took
  } else if (cell) {
    // (the cell's line: the key runs on it as typed)
  } else if (entry.empty && action.kind === "cmd" && action.name === "undo" && session.undoRemoved()) {
    return; // R98: on an empty line Undo brings back what Clear or Delete took first; then the line's own undo (P13)
  } else if (abc) {
    // a b/c on an empty line (R10): the last result in its next form (decimal ↔ fraction, a+bi ↔ polar), as on the
    // G2; while typing it is the stacked fraction below
    void c.session.formKey("cycleForm", c.picked, c.dead);
    return;
  }
  const store = isStore(action) && shell.app === null;
  const ans = shell.app === null && !cell && entry.empty && startsWithAns(key.id, layerOf(mods)) && session.hasResult();
  if (ans) entry.insertAns(); // docs/04 2.8: an operator (or Store ▶) on an empty line starts with Ans
  entry.run(action);
  // R281: Store ▶ in Home or CAS opens "Store in" (the value on the line, Ans's row when it put Ans there)
  if (store) c.openStore(ans ? targetRow(session.items) : undefined);
}
