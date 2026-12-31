// SPDX-License-Identifier: GPL-3.0-or-later
// R930 (a start-chunk cut): the entry line's field made and set up, out of EntryController (entry/controller.ts), whose load
// fetches this beside MathLive; it brings field.ts's parts the controller keeps (the key's work on the field, Select's chain,
// the grown matrices, the insert), as field.ts's own import did.
import type { MathfieldElement } from "mathlive";
import type { EntryController } from "./controller.ts";
import type { ChipTable } from "../input/chips.ts";
import { showDesk } from "../keyboard/deskDraw.svelte.ts";
import "../keyboard/routeMore.ts"; // R1113: the keys beyond the start's own, in before the field is up: on a live line each acts in its own press
import { makeField, putText } from "./field.ts";
import { setStored } from "./typedConst.ts";
import { lineEdited } from "../units/kept.ts";
import { entryText } from "../clipboard/plaintext.ts";
import { OWN_TYPE, pasted, writeOwn } from "../clipboard/ownType.ts";
export { Grown, putText, runOnField, SelectChain } from "./field.ts";

type Kept = { latex: string; chips: ChipTable } | undefined;
/** R339: how long the field waits for the kept line's read (R34) in all while a key waits for it (with none, 1 s): the worst
 *  read of R339's measurement at 16 workers (2.8 s) with room. */
export const KEPT_WAIT_MS = 5000;
/** R339: the kept line's read answered nothing within the field's 1 s cap (`l` null): while a key waits for the field (in its
 *  queue, or in route.ts's: Enter, the units key and the keys after them, `keyWaits`) it goes on after the kept line, so the
 *  field waits for the read up to KEPT_WAIT_MS in all (from the 1 s cap on: longer if MathLive was slower); past it, or with
 *  no key waiting, or the line set or cleared meanwhile, it comes without (the line stays stored: `touched` stays as it is). */
async function keptLate(c: EntryController, answer: Promise<Kept | null>, l: Kept | null): Promise<Kept | null> {
  if (l === null && (c.queue.length > 0 || c.keyWaits) && !c.keptStale) l = await Promise.race([answer, new Promise<null>((r) => setTimeout(r, KEPT_WAIT_MS - 1000, null))]);
  if (l !== null) c.touched = true; // R34: the read answered in time, so the line on the field is the user's to store
  return l;
}

/** R930 (a start-chunk cut, out of EntryController): the entry line's field, made once MathLive and this chunk are in
 *  (EntryController.load) and the kept line's read answered or was given up (`l`: its answer within 1 s, else null; keptLate;
 *  a field without the kept line leaves the controller's `kept` at 1, as `empty` reads the field then): the line set or kept
 *  meanwhile goes on it, then the keys and inserts that waited, in their order
 *  (decisions.md R8). */
export async function fieldFor(c: EntryController, Field: typeof MathfieldElement, host: HTMLElement | undefined, answer: Promise<Kept | null>, l: Kept | null): Promise<void> {
  l = await keptLate(c, answer, l);
  if (l && !c.keptStale) c.pendingValue = c.adopt(l.latex, l.chips); // (only set() writes pendingValue, and it marks the kept line stale)
  const mf = await makeField(Field, host, {
    key: (ev) => c.hwKey?.(ev, c) ?? false,
    enter: (repeat) => c.onKey("enter", "primary", repeat),
    escape: (repeat) => c.onKey("esc", "primary", repeat),
    paste: (text) => c.onPaste(text),
    copy: (data, latex, part) => {
      data.setData("text/plain", entryText(latex, { decimalComma: c.decimalComma })); // R1107: what Shift + Select writes
      data.setData(OWN_TYPE, writeOwn(latex, c.table, c.decimalComma, part));
    },
    cut: () => c.run({ kind: "cmd", name: "deleteBackward" }), // ⌫'s own delete of a selection, one Undo step
    sheet: () => !!c.shell?.sheet, // R922
    dead: () => c.onDead(false),
    held: (end) => {
      const held = c.deadHeld === true; // R1122
      if (end) c.deadHeld = false;
      return held;
    },
  });
  c.mf = mf;
  setStored(mf, () => c.stored); // R1110: a stored pi or i stays letters
  showDesk(mf); // R1015: the keyboard's keys on the keypad while one is in use
  void import("./namemarks.ts").then((n) => (c.marks = new n.NameMarks(mf)).setNames(c.stored));
  void import("./productmarks.ts").then((p) => new p.ProductMarks(mf)); // R355: a product of names drawn with its dot
  if (c.pendingValue !== undefined) mf.value = c.pendingValue;
  c.pendingValue = undefined;
  mf.focus();
  mf.executeCommand("moveToMathfieldEnd");
  for (let a = c.queue.shift(); a; a = c.queue.shift()) {
    if (a.kind === "put") putText(c, a.latex, a.term, a.consts);
    else c.run(a);
  }
  keysFromPage(c, mf);
  c.freshUndo = () => freshUndo(mf);
  mf.addEventListener("input", (ev) => {
    c.touched = true;
    c.recalledIn = null;
    lineEdited(mf.value, (ev as InputEvent).inputType?.startsWith("history") ?? false); // R1009: the unit view's boxes
    c.onEdit();
  });
}

/** R1014: a click on the history leaves the focus on the page, where no key did anything: a key the line would take
 *  there still reaches it, and the focus comes back with it. R1107: so do Ctrl+Z and Ctrl+Y (Cmd on a Mac) and a system
 *  paste; every other Ctrl and Cmd chord stays the page's (Ctrl+C copies the text selected there), Tab the browser's; under
 *  the unit pad nothing changes (its view takes its keys itself). */
function keysFromPage(c: EntryController, mf: MathfieldElement): void {
  globalThis.window?.addEventListener("keydown", (ev) => { // (none in the node tests)
    if (ev.target !== document.body || ev.defaultPrevented || ev.key === "Tab") return;
    if ((ev.ctrlKey || ev.metaKey) && (ev.altKey || !["z", "y"].includes(ev.key.toLowerCase()))) return;
    if (document.querySelector('[data-pad="unit"]')) return;
    let used = c.hwKey?.(ev, c) ?? false;
    // (a plain Enter or Escape is the field's own listener's: here its keys, EntryController.onKey)
    if (!used && !ev.shiftKey && (ev.key === "Enter" || ev.key === "Escape")) {
      c.onKey(ev.key === "Enter" ? "enter" : "esc", "primary", ev.repeat);
      used = true;
    }
    if (!used) return;
    ev.preventDefault();
    mf.focus();
  });
  // R1107: the browser sends a paste where the click left its caret, not where the focus goes during the keydown, so the
  // page's paste event is taken itself (the field's own listener stops the ones that reach it); as field.ts takes it
  globalThis.window?.addEventListener("paste", (ev) => {
    if (document.activeElement !== document.body || ev.defaultPrevented || c.shell?.showsEntry === false) return;
    if (document.querySelector('[data-pad="unit"]')) return;
    ev.preventDefault();
    mf.focus();
    if (c.shell?.sheet) c.onDead(false); // R922
    else c.onPaste(pasted(ev.clipboardData));
  });
}

/** R898: the field's undo starts afresh with the line as its one entry. resetUndo leaves no entry at all (the next edit
 *  would be the first, the line before it lost), and a set to the same value is skipped: another value first, then the
 *  line. A set by value fires no input event; the selection is kept. */
function freshUndo(mf: MathfieldElement): void {
  const at = mf.selection;
  const line = mf.value;
  mf.resetUndo();
  mf.value = line === "" ? "0" : "";
  mf.resetUndo();
  mf.value = line;
  mf.selection = at;
}
