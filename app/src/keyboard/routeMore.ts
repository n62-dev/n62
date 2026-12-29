// SPDX-License-Identifier: GPL-3.0-or-later
// R1113 (a start-chunk cut): what a key press does beyond the start's own keys (keyboard/route.ts `plain`: a digit, text on
// the line, Enter, Esc): the picked history row, the presses that do nothing by the state they land in, every key that opens,
// switches or copies something, and every key in an app. A lazy chunk, loaded with the entry field (entry/fieldUp.ts) and with the
// sheet's keys (views/sheetKeys.ts); it hands itself in to route.ts when it loads. A press that needs it before the field is up
// waits for it with the keys behind it (route.ts run). Plain functions over RouteCtx, as route.ts: no state of its own.
import { isHomePlace } from "../apps/registry.ts";
import type { NavDir } from "../apps/types.ts";
import { startsWithAns } from "../entry/ans.ts";
import { ANS_CHIP } from "../entry/macros.ts";
import { canPick, pickAfter, pickAtOrBefore, targetRow } from "../state/pickRows.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { sheetChunk } from "../views/sheetView.svelte.ts";
import { actionFor, STORE_ARROW, type ActionBody, type Key, type Special } from "./keyboard.ts";
import { isFormulaRow } from "../units/formulaRow.ts";
import { escape, isSelect, layBoxes, layerOf, lazy, modsFor, pasteText, setMore, units, wordKey, type EscLast, type Mods, type RouteCtx } from "./route.ts";

const NAV: Record<string, NavDir> = {
  moveUp: "up",
  moveDown: "down",
  moveToPreviousChar: "left",
  moveToNextChar: "right",
};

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

setMore({ run, deadPress });
