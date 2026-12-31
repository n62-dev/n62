// SPDX-License-Identifier: GPL-3.0-or-later
// The entry line's field once MathLive is up (R70f1): its set-up and listeners, and how a key acts on it. Everything
// here needs the field, so it loads with MathLive (EntryController.load), outside the start chunk; keys pressed before
// it is there are queued by the controller and replayed through runOnField.
import type { MathfieldElement } from "mathlive";
import type { ActionBody, TypedCall } from "../keyboard/keyboard.ts";
import { APPROX_TEMPLATE } from "./approx.ts";
import { pasted, type Pasted } from "../clipboard/ownType.ts";
import { appAction, appText, lineKind, type Where } from "./appValue.ts";
import type { Chip, ChipTable } from "../input/chips.ts";
import type { EntryController } from "./controller.ts";
import { bracketBack, emptyBase, keyDone, lineHole, press, signBeforeBase, signIntoBase, wholeOp, type KeyBack } from "./delete.ts";
import { mendChips, mendDelete, raiseChip } from "./chipBrackets.ts";
import { endWord, isWordLetter, joins, joinWord, started, wordBack } from "./alphaWord.ts";
import { typedConst } from "./typedConst.ts";
import { contentBase, inBaseForm } from "./expBase.ts";
import { baseKey, fromBase } from "./numberBase.ts";
import { ownBox } from "./keyCaret.ts";
import { asOneTerm, asPick, beforeFraction, chipNeedsBrackets, fracTimes, isPlainTerm, resultOnLine, pastePart } from "./oneTerm.ts";
import { withEntryMacros } from "../render/macros.ts";
import { EMARK, isChipLatex } from "./macros.ts";
import { lineTouch } from "./lineTouch.ts";
import { eNumberStart, isNumberLatex, numberRunStart } from "./numberRun.ts";
import { crossRun, nextBox, settle } from "./stops.ts";
import { GROW_MATRIX, toCellEnd, type Grown } from "./matgrow.ts";
import { PLACEHOLDER, atomStart, depthAt, isOperator, isPair, latexAt } from "./boxes.ts";
import { termRange } from "./term.ts";
import { undoStep } from "./undoStep.ts";
import { linePowerStart, noLineBase } from "./linePower.ts";
import { baseForm, CARET, emptyLineForm, infixForm, isDmsInsert, isExpKeyInsert, isPowerInsert, keyBaseForm, TEN_POW, tenPowAfterDigit, wrapForm, wrapRest } from "./runtimeForms.ts";

export { isInfixWord } from "./boxes.ts"; // R197: for the Help key's chunk (cursorFn.ts FnWords), from the chunk that holds boxes.ts

export { SelectChain } from "./grow.ts"; // R279: Select and Deselect, loaded with the field
export { bare, callRange } from "./callRange.ts"; // R324: the call Help's Insert replaces, for the Help key's chunk
export { Grown } from "./matgrow.ts"; // R185: the matrices Shift + 5 made, loaded with the field

/** `latex` at the cursor (EntryController.put): R747, on an app's line a constant as its value (one term: a × beside a number,
 *  as for a result) and any chip refused; R746, a history result (`term`) as it goes on the line, maths or chip, one term
 *  (oneTerm.ts). `consts`: chips the text brings (insertConst), in the line's table once the line takes them. Nothing before the field is up. */
export function putText(c: EntryController, latex: string, term: boolean | Chip | "pick" | "paste" | "part", consts?: ChipTable): void {
  const mf = c.field;
  const kind = lineKind(c.shell);
  let l = mf && appText(latex, c.shell, consts ? { ...c.table, ...consts } : c.table);
  if (!mf || l === undefined) return;
  c.grown?.fixed.refresh(mf); // R1068: a line cleared since the last key holds no key's exponent
  const put = l;
  const back = mendChips(mf, () => fromBase(mf, "in", () => { // R1094: Ans, a pick or a Paste in a power's base goes into it too
    let l = put;
    if (kind === "expr" && l !== latex && typeof term !== "string") l = asOneTerm(mf, l); // (a pick: asPick adds its own ×)
    else if (!kind) Object.assign(c.table, consts);
    if (term === "part") return void pastePart(mf, l); // R1107
    // R937: a pick (a recalled input, a result's chip, a pasted number) is one term; undefined: refused (after ᴇ); R988: a Paste on the empty line too
    const at = term === "pick" || term === "paste" ? asPick(mf, l, term === "paste") : term ? resultOnLine(mf, l, term === true ? undefined : (s) => c.chip(s, term)) : l;
    if (at === undefined) return void c.onDead(false);
    mf.insert(at, { format: "latex", selectionMode: "after" });
  }));
  if (back) keyDone(mf, back);
  mf.focus();
}

/** Shift + Enter, ≈ (R576, F353): Home or CAS with no sheet open, and nothing selected, a line with text is wrapped whole in approx(…), and an
 *  empty line in a view with a result (`result`) is approx(Ans); true then: Enter goes on it. A selection, an empty line with no result and
 *  an app's or a sheet's line (a matrix cell's) get the template at the cursor (approx(selection), approx(□)), as the key did before. */
export function approxLine(c: EntryController, result: boolean): boolean {
  const mf = c.field;
  const plain = !!(c.shell?.app || c.shell?.sheet);
  if (!mf) return false;
  const wrap: ActionBody = { kind: "insert", latex: APPROX_TEMPLATE };
  if (plain || !mf.selectionIsCollapsed || (!mf.value && !result)) return c.run(wrap), false;
  if (!mf.value) c.insertAns(); // docs/04 2.8: Ans is the line
  mf.executeCommand("selectAll");
  c.run(wrap); // #0 takes the whole line
  return true;
}

const FRAC = "\\frac{#@}{#?}";
/** An atom a bare ^ would not read as raising whole (L8): a fraction or a root. */
const COMPOUND = /^\\(?:[dt]?frac|sqrt)(?![A-Za-z])/;
const MIXED_FRAC = /^\\tfrac(?![A-Za-z])/;
/** A matrix or vector (an array environment), or i or e (MathLive's macros \imaginaryI, \exponentialE): one atom
 *  MathLive's #@ does not take as the previous term (F68, R75; F184, R334). */
const WHOLE_ATOM = /^(?:\\begin\{[a-z]*matrix\}|\\(?:imaginaryI|exponentialE)$)/;

/** The ÷ / a/b template (stacked fraction); the one-line mode inserts \\div instead. */
function isDivide(a: ActionBody): boolean {
  return a.kind === "insert" && a.latex === FRAC;
}

/** True if `latex` has a superscript outside every {…} group and \left…\right pair. */
function hasOuterSup(latex: string): boolean {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === "\\") {
      if (latex.startsWith("\\left", i)) depth++;
      else if (latex.startsWith("\\right", i)) depth--;
      i++; // skip the escaped character (\{ \} \^ count as text)
    } else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === "^" && depth === 0) return true;
  }
  return false;
}

/** A power key's template (R17): x², xʸ and x⁻¹ (`#@^…`), or the bare caret of the one-line mode. */
function isPower(a: ActionBody): boolean {
  return a.kind === "insert" && isPowerInsert(a.latex);
}

/** DMS (Tmpl palette, R27a): its degrees are the key's argument (`#@`), as a power's base is. */
function isDms(a: ActionBody): boolean {
  return a.kind === "insert" && isDmsInsert(a.latex);
}

/**
 * R68: the atom before the cursor ends no number, so ᴇ starts one: a box's sentinel (""), + − × ÷ ·, a relation, an
 * opening bracket or an argument separator, `,` or `;`. The decimal comma (R57) is MathLive's `{,}`, a group: it is not
 * in the list, so `3,ᴇ3` types no 1.
 */
const OPENS_TERM = /^(?:|[-+=<>,;([]|\\(?:times|div|cdot|lt|gt|le|leq|ge|geq|ne|neq|lbrack|lbrace|\{)(?![A-Za-z]))$/;

/** R585: atoms term.ts reads as a term that are no value for ∥ to take in: the polar sign ∡, store ▶, the DMS marks, a lone ᴇ. */
const NO_OPERAND = /^\\(?:mathbin|blacktriangleright|degree|prime|doubleprime|emark)(?![A-Za-z])/;
/** R585: a mark after its term, one operand with it: 5 % and 5!. */
const POSTFIX = /^(?:!|\\%)$/;

/** R985f1: the + − × keys, the infix operators that take the place of the × a digit gained before a stacked fraction. */
function isInfixKey(a: ActionBody): boolean {
  return (a.kind === "type" && (a.text === "+" || a.text === "-")) || (a.kind === "insert" && a.latex === "\\times");
}

/** The exponent key (R14): the mark ᴇ, one token. */
function isEMark(a: ActionBody): boolean {
  return a.kind === "insert" && a.latex === EMARK;
}

/** What the field's own listeners hand back to the entry line (EntryController). */
export interface FieldEvents {
  /** A keydown, before MathLive sees it (entry/hwkeys.ts). True: handled, and the event stops. */
  key(ev: KeyboardEvent): boolean;
  /** A physical Enter or Escape; `repeat` is KeyboardEvent.repeat (a held key's auto-repeat, docs/04 5.2). */
  enter(repeat: boolean): void;
  escape(repeat: boolean): void;
  /** A system paste on the field (Ctrl+V, Shift+Insert, the context menu), with its text (R114) and our own type (R1107). */
  paste(text: Pasted): void;
  /** R1107: a copy or cut of `latex`, the selection or the whole line (`part`: not all of it): writes it on `data`, the
   *  event's clipboard. */
  copy(data: DataTransfer, latex: string, part: boolean): void;
  /** R1107: the cut's delete of the selection. */
  cut(): void;
  /** R922: a sheet is open: it takes what follows the focus, so a paste, MathLive's own text input and a cut are `dead`. */
  sheet(): boolean;
  /** R922: the dead press (docs/05 3.7), a press all the same (R107). */
  dead(): void;
  /** R1122: a dead `^` was typed and the system may still hold it: what it composes is no text of the line's. `end`: the
   *  composition is over, and the hold with it. */
  held(end?: boolean): boolean;
}

/**
 * R748: a chip is inline-block (its tint covers its whole box, tall content too; not in macros.ts: the start chunk is at its pin), a selected chip is drawn in the selection colour over its whole box (inline `background` in macros.ts, hence
 * `!important`). MathLive's own selection box is the height of the line, so a tall chip (a matrix) would show white
 * glyphs on the pale field outside it; this way --on-sel (R274) always sits on --sel, as on any other selected text.
 */
const CHIP_SELECTED = '[style*="--chip-tint"]{display:inline-block;border-radius:4px;padding:0 3px}.ML__focused [style*="--chip-tint"].ML__selected{background:var(--sel)!important}';

/** Make the field in `host`, set its options and listeners; resolves with it once it is mounted and laid out. */
export async function makeField(Field: typeof MathfieldElement, host: HTMLElement | undefined, on: FieldEvents): Promise<MathfieldElement> {
  // Fonts come from mathlive/static.css (bundled by Vite), not from a fonts folder at run time.
  Field.fontsDirectory = null;
  Field.soundsDirectory = null;
  Field.plonkSound = null;
  Field.keypressSound = null;
  // Off: it refocuses the entry when the window regains focus, which opens the system keyboard on return (K0, F9).
  Field.restoreFocusWhenDocumentFocused = false;
  const mf = new Field();
  // MathLive only accepts options once the field is mounted, and it is only fully laid out a frame later.
  const mounted = new Promise<void>((resolve) => {
    mf.addEventListener("mount", () => resolve(), { once: true });
    setTimeout(resolve, 1000); // safety net if the event never comes
  });
  host?.append(mf);
  await mounted;
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  mf.mathVirtualKeyboardPolicy = "manual"; // never open MathLive's own keyboard; ours is the only one
  mf.menuItems = [];
  mf.smartFence = true;
  mf.smartMode = false;
  mf.inlineShortcuts = {};
  mf.removeExtraneousParentheses = true;
  // R27c: a typed key takes no style from its neighbour. MathLive's default gave a 7 next to an upright letter that
  // letter's style, on the side its hidden style bias picked: 2\mathrm{i} 7 became \mathrm{i7}, one unknown name.
  mf.onInsertStyle = () => ({});
  mf.macros = withEntryMacros(mf.macros);
  mf.shadowRoot?.append(Object.assign(document.createElement("style"), { textContent: CHIP_SELECTED })); // R748
  const enforce = (): void => forceNoSystemKeyboard(mf);
  void customElements.whenDefined("math-field").then(() => requestAnimationFrame(enforce));
  mf.addEventListener("focusin", enforce);
  // Capture on the host runs before MathLive's own handler inside the shadow root.
  mf.addEventListener(
    "keydown",
    (ev) => {
      // R26b, R31 (F16, F27): Backspace, Delete and the printable keys take the keypad's path (entry/hwkeys.ts)
      if (on.key(ev)) {
        ev.preventDefault();
        ev.stopPropagation();
      } else if (ev.key === "Escape") {
        // R582 (F362): Escape is the Esc key (R15c2), here before MathLive's keybinding switches the field to its LaTeX
        // mode, where every key after it went into MathLive's LaTeX buffer and the line stayed empty
        ev.preventDefault();
        ev.stopPropagation();
        on.escape(ev.repeat);
      }
    },
    { capture: true },
  );
  // R114 (F157): every system paste takes the Paste key's path (the comma mode, E notation, a refusal with its notice);
  // MathLive read the text as maths (1e-3 was e − 3). The capture on the host runs before MathLive's handler; the
  // text comes with the event, so no clipboard permission is asked.
  mf.addEventListener(
    "paste",
    (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (on.sheet()) on.dead(); // R922 (F372): never through a sheet to the line
      else on.paste(pasted(ev.clipboardData));
    },
    { capture: true },
  );
  sheetShut(mf, on);
  typedRoot(mf, on);
  copyCut(mf, on);
  mf.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    on.enter(ev.repeat);
  });
  settleClick(mf);
  lineTouch(mf, mf.parentElement ?? mf, (dx) => scrollLine(mf, dx));
  return mf;
}

/** R1108: a `√` the browser hands the field as text, with no keydown of its own (an Alt code, a character viewer, a Mac's
 *  Option + V), takes the typed `√`'s path (hwkeys.ts), not MathLive's bare \surd. Under a sheet it is sheetShut's. */
function typedRoot(mf: MathfieldElement, on: FieldEvents): void {
  mf.addEventListener(
    "beforeinput",
    (ev) => {
      if (!(ev instanceof InputEvent) || ev.data !== "√" || ev.composedPath()[0] === mf || on.sheet()) return;
      if (!on.key(new KeyboardEvent("keydown", { key: "√" }))) return;
      ev.preventDefault();
      ev.stopPropagation();
    },
    { capture: true },
  );
}

/**
 * R922 (F373): under a sheet the line takes no text the browser hands the field itself: MathLive's own text input (µ from a
 * keyboard layout, an IME's composition, the browser's insertText) and a cut from a menu (Ctrl+X is hwkeys.ts's). The capture
 * on the host runs before MathLive's listeners on its hidden textarea; MathLive's own events on the host (its `input` after
 * an insert of ours) are left alone. A composition's text never reaches MathLive, so the textarea is emptied, else it would
 * come with the next character typed once the sheet is closed. The dead press once per character or composition.
 * Not MathLive's read-only mode: it blocks our own edits made through executeCommand (an `insert` command left the line empty,
 * measured 2026-11-24; runOnField types and deletes that way), while a sheet's pick may still have to edit the line.
 * R1122: after a dead `^` typed as `^` the system's own composition (the `^` or `ê` it makes of the held key) is shut out
 * the same way, with no dead press.
 */
function sheetShut(mf: MathfieldElement, on: FieldEvents): void {
  const shut = (ev: Event, held = false): boolean => {
    if (ev.composedPath()[0] === mf || !(held || on.sheet())) return false;
    ev.preventDefault();
    ev.stopPropagation();
    return true;
  };
  const empty = (ev: Event): void => {
    const t = ev.composedPath()[0];
    if (t instanceof HTMLTextAreaElement) t.value = "";
  };
  const capture = { capture: true };
  mf.addEventListener("cut", (ev) => void (shut(ev) && on.dead()), capture);
  mf.addEventListener("beforeinput", (ev) => void (shut(ev, on.held()) && !ev.isComposing && on.sheet() && on.dead()), capture);
  mf.addEventListener("input", (ev) => void (shut(ev, on.held()) && empty(ev)), capture);
  mf.addEventListener("compositionstart", (ev) => void shut(ev, on.held()), capture);
  mf.addEventListener("compositionupdate", (ev) => void shut(ev, on.held()), capture);
  mf.addEventListener("compositionend", (ev) => void (shut(ev, on.held(true)) && (empty(ev), on.sheet() && on.dead())), capture);
}

/**
 * R1107: Ctrl+C, Ctrl+X and a menu's Copy and Cut. MathLive wrote `$$ latex $$`, which Paste refused, so a cut line was
 * gone. As MathLive did, they take the selection, else the whole line, and only a selection is cut. The unit view's field
 * (read-only) stays MathLive's; a cut under a sheet is sheetShut's dead press (R922).
 */
function copyCut(mf: MathfieldElement, on: FieldEvents): void {
  const take = (ev: ClipboardEvent): void => {
    if (mf.readOnly || (ev.type === "cut" && on.sheet())) return;
    ev.preventDefault();
    ev.stopPropagation();
    const selection = !mf.selectionIsCollapsed;
    const latex = selection ? mf.getValue(mf.selection, "latex") : mf.value;
    if (!latex || !ev.clipboardData) return; // (an empty line leaves the clipboard as it was)
    const [a = 0, b = 0] = selection ? (mf.selection.ranges[0] ?? []) : [0, mf.lastOffset];
    on.copy(ev.clipboardData, latex, Math.min(a, b) > 0 || Math.max(a, b) < mf.lastOffset);
    if (ev.type === "cut" && selection) on.cut();
  };
  mf.addEventListener("copy", take, { capture: true });
  mf.addEventListener("cut", take, { capture: true });
}

/**
 * R47 (F39): after a mouse click, a caret where ◀ ▶ cannot stop (between a function's name and its bracket, inside a
 * name) moves forward to the next stop, as ▶ would settle (stops.ts). A selection (drag, double click) is left alone.
 * A finger or a pen is lineTouch.ts's (R277), which settles its tap itself; R42's (F33) second caret placement on a
 * touch's lift, from stale atom bounds, went with MathLive's touch handling.
 */
function settleClick(mf: MathfieldElement): void {
  let onField = false;
  mf.addEventListener("pointerdown", (ev) => {
    onField = ev.pointerType === "mouse";
  });
  window.addEventListener("pointercancel", () => {
    onField = false;
  });
  window.addEventListener("pointerup", () => {
    if (!onField) return;
    onField = false;
    setTimeout(() => {
      if (mf.selectionIsCollapsed) settle(mf, "moveToNextChar");
    }, 0);
  });
}

/**
 * R277: scroll the line's content sideways by `dx` px (a finger's drag, lineTouch.ts). MathLive 0.111 has no public
 * sideways scroll (M6 asks for one): its scroller is the shadow `[part=content]`, whose scrollLeft it sets itself only to
 * follow the caret. Our one write into MathLive's shadow DOM; without the part the drag does nothing (false). The e2e
 * test linetouch.spec.ts fails when the part is gone or its scrollLeft no longer moves the drawn line.
 */
export function scrollLine(mf: Pick<MathfieldElement, "shadowRoot">, dx: number): boolean {
  const el = mf.shadowRoot?.querySelector<HTMLElement>("[part=content]");
  if (!el) return false;
  el.scrollLeft += dx;
  return true;
}

/**
 * R577 (F355): the unit view's line follows its active slot. The active slot draws a caret (`.pas-caret`, units/view.ts); the prompt box
 * that holds it (found by geometry: the bar is drawn beside the box in the DOM) is scrolled into the content by the least amount, with one
 * prompt width of margin on the side it came in from. A prompt already inside stays where it is (a tap on a visible slot never jumps the
 * line); one wider than the content shows its left edge. The view's field is locked, so MathLive's follow-the-caret scroll never runs for
 * its slots. Writes through `scrollLine`, the one place that touches MathLive's shadow DOM.
 */
export function followCaret(mf: Pick<MathfieldElement, "shadowRoot" | "parentElement">): void {
  requestAnimationFrame(() => followNow(mf)); // (once the field has drawn what the view wrote)
}

function followNow(mf: Pick<MathfieldElement, "shadowRoot" | "parentElement">): boolean {
  const root = mf.shadowRoot;
  const at = root?.querySelector(".pas-caret")?.getBoundingClientRect();
  const part = root?.querySelector<HTMLElement>("[part=content]")?.getBoundingClientRect();
  if (!at || !part) return false;
  const [x, y] = [(at.left + at.right) / 2, (at.top + at.bottom) / 2];
  const box = mf.parentElement; // R1106: a formula taller than its box (units/panel.css) has the active slot in its middle
  box?.scrollBy(0, y - box.getBoundingClientRect().top - box.clientHeight / 2);
  const p = [...(root?.querySelectorAll(".ML__prompt") ?? [])].map((b) => b.getBoundingClientRect()).find((r) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top && y <= r.bottom);
  if (!p) return false;
  if (p.left >= part.left && p.right <= part.right) return true;
  return scrollLine(mf, p.left < part.left ? p.left - p.width - part.left : Math.min(p.right + p.width - part.right, p.left - part.left));
}

/** The field's hidden textarea must never summon the system keyboard (inputmode=none, again after upgrade). */
function forceNoSystemKeyboard(mf: MathfieldElement): void {
  for (const el of mf.shadowRoot?.querySelectorAll("[inputmode], textarea") ?? []) {
    el.setAttribute("inputmode", "none");
    el.setAttribute("virtualkeyboardpolicy", "manual");
  }
}

/** A type / insert / cmd action on the field (EntryController.run once the field is up). `grown`: the line's Shift + 5
 *  matrices (R185); `decimalComma`: the decimal comma is on (R57), so an argument separator is `;` (R585). */
export function runOnField(mf: MathfieldElement, a: ActionBody, grown?: Grown, decimalComma = false, w?: Where): void {
  const b = w ? appAction(a, w) : a; // R747
  if (!b) return;
  if (b !== a && b.kind === "insert" && lineKind(w) === "expr") a = { ...b, latex: asOneTerm(mf, b.latex) }; // (a constant's value, one term)
  else a = b;
  // R185: the matrices are found again after what changed the line since the last key (a result put on it, a character
  // MathLive typed itself) and after this key
  grown?.refresh(mf);
  const joining = a.kind === "type" && a.word !== undefined && isWordLetter(a.text) && joins(mf, a.word); // (a word stays one atom)
  let back: KeyBack | undefined;
  const key = (): void => fromBase(mf, joining ? undefined : baseKey(a), () => onField(mf, a, grown, decimalComma)); // R1094: a key in a power's base
  // R1110 (pi, i) goes round R1124 (× or ÷ beside a picked sum): the line the word rule remembers holds the brackets
  typedConst(mf, a, !!w?.prompt, () => void (back = a.kind === "cmd" ? void key() : mendChips(mf, key)));
  if (back) {
    keyDone(mf, back);
    if (a.kind === "type" && a.word !== undefined && isWordLetter(a.text)) started(mf, a.text, a.word); // (the word's atom moved)
  }
  grown?.refresh(mf, a.kind === "cmd" && (a.name === "undo" || a.name === "redo"));
}

function onField(mf: MathfieldElement, a: ActionBody, grown: Grown | undefined, decimalComma: boolean): void {
  if (a.kind !== "cmd" || a.name !== "deleteBackward") keyDone(mf); // R973f1, R989: only the ⌫ right after the key takes it back
  // R358: a letter or ⌫ under Alpha lock, its lock run (route.ts wordKey); any other key closes the word
  const word = (a.kind === "type" && isWordLetter(a.text)) || (a.kind === "cmd" && a.name === "deleteBackward") ? a.word : undefined;
  if (word === undefined) endWord(mf);
  // R982 (F526): the separator key (`,`; `;` with the decimal comma) in a matrix cell outside any bracket is ▶ from the cell's end
  if (a.kind === "type" && a.text === (decimalComma ? ";" : ",") && toCellEnd(mf))
    return onField(mf, { kind: "cmd", name: "moveToNextChar" }, grown, decimalComma);
  // R185: a tapped ▶ or ▼ (or a hardware arrow) at the edge of Shift + 5's matrix adds a column or row, or takes back an
  // empty one; a drag step on the pad (its action marked `drag` by the Keypad) only moves
  if (a.kind === "cmd" && !("drag" in a) && grown?.key(mf, a.name)) {
    mf.focus();
    return;
  }
  // R1068: ▶ from before a key's exponent is the plain step over it, not R10's jump to the next empty box
  if (a.kind === "cmd" && a.name === "moveToNextChar" && !(mf.selectionIsCollapsed && grown?.fixed.follows(mf, mf.position)) && nextBox(mf)) {
    mf.focus();
    return;
  }
  if (a.kind === "cmd" && (a.name === "deleteBackward" || a.name === "deleteForward")) {
    const dir = a.name === "deleteBackward" ? -1 : 1;
    let back = false; // R358: ⌫ inside the Alpha-lock word takes its last letter
    if (dir < 0 && word !== undefined && !bracketBack(mf)) undoStep(mf, () => void (back = wordBack(mf, word)));
    if (back) return void mf.focus();
    // R186: ⌫ in an empty last row or column of Shift + 5's matrix takes it back; R945: every other ⌫ and Del press on the line
    // is ours (entry/delete.ts, rules 1-4), MathLive's own delete is not reached. R987: each press is its own Undo step
    undoStep(mf, () => mendDelete(mf, () => void ((dir < 0 && grown?.back(mf)) || press(mf, dir)))); // R1124: × brought to a chip
    mf.focus();
    return;
  }
  // R27b (F23): right after piecewise's `if ` MathLive would type text; our keys only ever type maths
  if (a.kind !== "cmd" && mf.mode === "text") mf.mode = "math";
  // R1002f1: an operator key is a typed character (+ −) or an insert (× \times, one-line ÷ \div): both take this path
  const op = a.kind === "type" ? a.text : a.kind === "insert" && !a.call && !a.infix ? a.latex : "";
  if (op !== "" && isOperator(op)) {
    // R1002: a sign typed on a power's selected □ base goes into it, bracketed; ⌫ right after takes it back to the □. Its two
    // edits (an insert, then a delete of the □ after the sign) are one Undo step: the delete's own snapshot held (−□)²
    let into: number | undefined;
    const [hole, last] = [lineHole(mf), mf.lastOffset]; // (R1100: a one-line base's □ too, ⌫ shows it again)
    undoStep(mf, () => void (into = signIntoBase(mf, op)));
    if (into !== undefined) {
      keyDone(mf, hole === undefined ? { base: into } : { hole, end: hole + 1 + mf.lastOffset - last });
      mf.focus();
      return;
    }
    // R989: another operator typed there goes before it, the □ selected; ⌫ right after takes it back
    const sign = signBeforeBase(mf, op);
    if (sign !== undefined) {
      keyDone(mf, { sign });
      mf.focus();
      return;
    }
  }
  if (a.kind === "type" && word !== undefined && joinWord(mf, a.text, word)) return void mf.focus(); // R358: the next letter of the word
  if (a.kind === "insert" || a.kind === "type") wholeOp(mf, a.kind === "type" && /^[\p{L}\d]$/u.test(a.text));
  if (a.kind === "insert" && a.call) {
    typedCall(mf, a.latex, a.call);
    mf.focus();
    return;
  }
  if (a.kind === "insert" && a.infix && selectOperand(mf)) {
    // R585 (F365): ∥ right after a value takes it in, par(value, □), the cursor in the second box: 5 ∥ 20 is par(5, 20),
    // not the product 5·par(20). The separator is the `,` key's own (`;` with the decimal comma, R57)
    const from = Math.min(...(mf.selection.ranges[0] ?? [mf.position]));
    apply(mf, { kind: "insert", latex: infixForm(a.latex, decimalComma) });
    secondBox(mf, from);
    mf.focus();
    return;
  }
  if (isEMark(a) && noNumberBefore(mf)) {
    // where no number can come before the mark it gets a leading 1, as on the reference: on an empty line (1ᴇ;
    // spec/mapping/vc-2026-10-11/keys.yaml r7c1) and after an operator (2×1ᴇ; G2 item 40, R68)
    apply(mf, { kind: "insert", latex: `1${EMARK}` });
    mf.focus();
    return;
  }
  if (a.kind === "insert" && a.latex === TEN_POW && afterDigit(mf) && contentBase(mf) === undefined) {
    // R27a (F22): after a digit its 10 would join the number (5 10ˣ 2 was 510²); the line says 5×10² instead
    apply(mf, { ...a, latex: tenPowAfterDigit(TEN_POW) });
    mf.focus();
    return;
  }
  if (a.kind === "type" && /^\d$/.test(a.text) && beforeFraction(mf)) {
    // R985: a digit typed straight before a stacked fraction is a factor, and the line says so: 3×½, never "3 ½", which looks
    // like the mixed-number template's 3½ (asOneTerm's rule for a typed key); the caret before the ×, so a next digit joins
    // R985f2: its Undo step is taken after the caret is back, so an Undo to this line leaves a next + or digit where the key did
    undoStep(mf, () => {
      mf.insert(`${a.text}\\times`, { format: "latex", selectionMode: "after" });
      mf.position -= 1;
    });
    mf.focus();
    return;
  }
  if (isInfixKey(a) && mf.selectionIsCollapsed && /^\d$/.test(latexAt(mf, mf.position)) && fracTimes(mf, mf.position) !== undefined) {
    // R985f1 (pass 308): that × goes with its digit, so + − × typed between them takes its place: 3+½, never 3+×½. The × goes by
    // MathLive's own delete, then the key as typed. R985f2: both are one Undo step (the delete's own snapshot held 3×½ twice, so one
    // Undo press did nothing); × leaves the line as it was, so it is no step
    undoStep(mf, () => {
      mf.executeCommand("deleteForward");
      apply(mf, a);
    });
    mf.focus();
    return;
  }
  // R14: a number with an exponent mark is one term, so x², xʸ, x⁻¹, ÷ and a/b take all of it (1.5ᴇ-3 ÷ 2 is not 1.5ᴇ-3/2
  // with the 3 alone as the numerator); a power puts it in brackets below, since it is not a plain term
  // R973: a key that takes what stands before the caret: where it inserts, and the line's length then (keyCaret.ts ownBox)
  const from = a.kind === "insert" && a.latex.startsWith("#@") && mf.selectionIsCollapsed ? mf.position : undefined;
  const last = mf.lastOffset;
  const base = a.kind === "insert" ? emptyBase(mf) : undefined; // R989: a key into a power's empty base, which ⌫ takes back
  const hole = a.kind === "insert" ? lineHole(mf) : undefined; // F596: a one-line base's □, which ⌫ shows again
  // R1020: where the key inserts; R1069f1: not for a key that brings the one-line caret, whose base ⌫ never takes alone (F502)
  const at = a.kind === "insert" && mf.selectionIsCollapsed && !a.latex.includes(CARET) ? mf.position : undefined;
  const powers = grown?.fixed.count ?? 0; // R1068
  const stood = mf.position;
  if (a.kind === "insert" && a.latex.includes("#@")) selectENumber(mf);
  let chip: KeyBack | undefined; // R1102: the brackets a key put round the chip it raised
  let inBase: number | undefined; // R1054: where the base of the power after the caret starts (expBase.ts)
  if (a.kind === "insert" && (isPower(a) || isDms(a)) && !mf.selectionIsCollapsed) {
    // R17: a selection is the base of a power key, in brackets unless it is one plain term (#@^{2} alone would raise
    // only its last character: 1+2 selected, x² gave 1+2² = 5); the same for DMS's degrees (1+2° is 1 + 2°)
    const rest = wrapRest(a.latex);
    const sel = mf.getValue(mf.selection, "latex");
    // R43b: DMS takes one lone □ bare (sin(□°□′□″): ▶ goes to the minutes), R1022: textbook's power keys too ((□⁻¹); a one-line ^
    // keeps the bracket, F502); not on the degrees □ of another DMS, where the bare form reads as a different number
    const bare = (isPlainTerm(sel) && !chipNeedsBrackets(sel)) || ((isDms(a) || a.latex.startsWith("#@^")) && sel.trim() === "\\placeholder{}" && !beforeDegree(mf));
    apply(mf, { ...a, latex: sel.trim() === PLACEHOLDER && beforeScript(mf) ? baseForm(rest) : wrapForm(rest, bare) });
  } else if (a.kind === "insert" && isExpKeyInsert(a.latex) && !mf.selectionIsCollapsed && mf.getValue(mf.selection, "latex").trim() === PLACEHOLDER && beforeScript(mf)) {
    // R1051 (F577): eˣ and 10ˣ on a power's lone □ base fill it in the same bracket, (e^□)², never the double script e^□^2; a
    // selected term is not touched (they have no #@: the selection is their exponent)
    apply(mf, { ...a, latex: keyBaseForm(a.latex) });
  } else if (a.kind === "insert" && isExpKeyInsert(a.latex) && (inBase = contentBase(mf)) !== undefined) {
    // R1054 (F577): eˣ and 10ˣ at the end of a power's base that holds atoms: the base and the key's power are one bracketed term,
    // (83×10^□)², never the double script 83×10^□^2 (expBase.ts)
    const latex = inBaseForm(mf, inBase, a.latex);
    mf.selection = { ranges: [[inBase, mf.position]] };
    apply(mf, { ...a, latex });
  } else if ((chip = raiseChip(mf, a))) {
    // R1102 (F681): x², xʸ, x⁻¹ and ! on a chip that is a negative, a sum or a product wrote it in brackets
  } else if (a.kind === "insert" && a.latex.includes("#@") && selectChip(mf)) {
    // a chip is one term: ÷, a/b and the keys above take all of it
    apply(mf, a);
  } else if (a.kind === "insert" && a.latex.includes("#@") && selectAtom(mf)) {
    // R75 (F68): a matrix is one term, as a bracket group is: x², xʸ, x⁻¹ raise all of it and ÷ divides it, no brackets;
    // R334 (F184): so are i and e, as a letter is (iⁱ, 2i³ raises the i alone)
    apply(mf, a);
  } else if (a.kind === "insert" && a.latex.startsWith("#@^") && selectCompound(mf)) {
    apply(mf, { ...a, latex: wrapForm(wrapRest(a.latex), false) });
  } else if (isDivide(a) && selectCompound(mf)) {
    // L9: with the term selected, #@ takes all of it as the numerator: \frac{\frac12}{□}
    apply(mf, a);
  } else if (a.kind === "insert" && a.latex.startsWith(CARET) && (!mf.value || (a.typed !== true && (noLineBase(mf, mf.position) || selectLinePower(mf))))) {
    // R986: one-line x² and xʸ after a base that ends in a power bracket it, as x⁻¹ does ((2²)² = 16, not 2^2^2); a typed ^ does
    // not. R1069: on an empty line (Ans, where there is one, is on it by now) they and a typed ^ bracket a box, not a bare ^;
    // R1100: so do x² and xʸ wherever no term ends before the caret (2−, 2×, `=`, `,`)
    apply(mf, { ...a, latex: mf.selectionIsCollapsed ? emptyLineForm(a.latex, mf.value ? "#?" : "#@") : wrapForm(a.latex, false) });
  } else apply(mf, a);
  if (from !== undefined) ownBox(mf, from, mf.lastOffset - last);
  if (a.kind === "type" && word !== undefined) started(mf, a.text, word); // R358: a word's first letter
  if (chip) keyDone(mf, chip);
  else if (base !== undefined) keyDone(mf, { base }); // (R1056: DMS too: ⌫ takes back its brackets on a power's □ base with it)
  else if (hole !== undefined) keyDone(mf, { hole, end: hole + 1 + mf.lastOffset - last });
  else if (isDms(a)) keyDone(mf, { dms: true });
  else if (at !== undefined) keyDone(mf, { before: at });
  if (a.kind === "insert" && a.latex === GROW_MATRIX) grown?.add(mf); // R185: this matrix grows
  if (a.kind === "insert") grown?.fixed.wrote(mf, a.latex, powers); // R1068: x², x⁻¹ wrote their own exponent
  // R1068: ◀ and ▶ (not ▲ ▼, not a tap) go past a key's exponent in one step
  const over = a.kind === "cmd" && (a.name === "moveToNextChar" || a.name === "moveToPreviousChar") ? (p: number) => !!grown?.fixed.inside(mf, p, stood) : undefined;
  if (a.kind === "cmd") settle(mf, a.name, over); // R27b (F23): ◀ ▶ ▲ ▼ and the trackpad stop only at a box
  if (a.kind === "cmd" && "drag" in a) crossRun(mf, a.name, over); // R867: a drag step goes over a whole number or name
  mf.focus();
}

/** R198: a function's name typed on a hardware keyboard, then `(` (hwkeys.ts): the name's letters give way to the
 *  function, the cursor in its argument (a box: #0 and #@ would take the selected letters in). The letters are read
 *  again here; a line that no longer ends in them (it changed while the key waited for a load) gets the bracket pair. */
function typedCall(mf: MathfieldElement, latex: string, call: TypedCall): void {
  const end = mf.position;
  const start = call.typed ? typedStart(mf, call.typed) : end - call.name.length; // one atom per letter or digit
  if (!mf.selectionIsCollapsed || start < 0 || (!call.typed && mf.getValue(start, end, "latex") !== call.name)) return apply(mf, call.paren);
  mf.selection = { ranges: [[start, end]] };
  apply(mf, { kind: "insert", latex: latex.replace(/#[0@]/g, "#?") });
}

/** R312: the offset where the atoms `typed` (their LaTeX, in order) start when they end at the cursor, at its depth (the
 *  ᴇ's own parts, listed deeper before it, skipped); -1 where the line no longer ends in them. */
function typedStart(mf: MathfieldElement, typed: readonly string[]): number {
  const depth = (o: number): number => mf.getElementInfo(o)?.depth ?? 0;
  const d = depth(mf.position);
  let k = mf.position;
  for (let i = typed.length - 1; i >= 0; i--) {
    if (k <= 0 || depth(k) !== d || mf.getElementInfo(k)?.latex !== typed[i]) return -1;
    for (k--; k > 0 && depth(k) > d; k--);
  }
  return k;
}

/** R986: with nothing selected, select the power chain that ends at the cursor (linePower.ts); false where none does. */
function selectLinePower(mf: MathfieldElement): boolean {
  const start = mf.selectionIsCollapsed ? linePowerStart(mf, mf.position) : undefined;
  if (start === undefined) return false;
  mf.selection = { ranges: [[start, mf.position]] };
  return true;
}

/**
 * R585: with nothing selected, if a term ends right before the cursor (term.ts: a number with its ᴇ part, a name, a chip,
 * a bracket group with its function's name, a fraction, a root, a matrix, each with its power; a % or ! after it goes
 * with it), select it and return true. After an operator, a separator, at a box's start or inside a number: false.
 */
function selectOperand(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const end = mf.position;
  if (end < 1) return false;
  const o = POSTFIX.test(latexAt(mf, end)) ? atomStart(mf, end) : end;
  if (o < 1 || NO_OPERAND.test(latexAt(mf, o))) return false;
  const r = termRange(mf, o);
  if (!r || r[1] !== o) return false;
  mf.selection = { ranges: [[r[0], end]] };
  return true;
}

/**
 * R958 (F507): after ∥ took the value from position `from`, its second box's □ selected. MathLive selects the first □ it inserted,
 * which is the value's own when it holds one (`(□) ∥` selected the bracket's □, and ⌫ there emptied the value).
 */
function secondBox(mf: MathfieldElement, from: number): void {
  const d = depthAt(mf, from);
  let q = from + 1;
  while (q <= mf.lastOffset && !(depthAt(mf, q) === d && isPair(mf, q))) q++;
  const sep = q - 2;
  if (q > mf.lastOffset || sep < 1 || depthAt(mf, sep) !== d + 1 || !/^[,;]$/.test(latexAt(mf, sep)) || latexAt(mf, q - 1) !== PLACEHOLDER) return;
  mf.selection = { ranges: [[sep, q - 1]] };
}

/** R958 (F508): true if the selection is a power's base (an exponent's atom right after it, on its level). */
function beforeScript(mf: MathfieldElement): boolean {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const e = Math.max(a, b);
  let q = e + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > depthAt(mf, e)) q++;
  return q <= mf.lastOffset && depthAt(mf, q) === depthAt(mf, e) && latexAt(mf, q).startsWith("^");
}

/** True if the selection is followed by a ° (it is the degrees box of a DMS). */
function beforeDegree(mf: MathfieldElement): boolean {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  return mf.getValue(Math.max(a, b), mf.lastOffset, "latex").trimStart().startsWith("\\degree");
}

/**
 * R68 (G2 item 40): no number can stand before the cursor, so ᴇ types 1ᴇ. True at a box's start (the line's too: an
 * empty line) and after an operator, a relation, an opening bracket or an argument comma; with a lone □ selected (a
 * template's empty box), at its start. After a digit, a letter, a closing bracket or a chip it is false: the mark stays
 * bare there and Enter refuses it, where 1ᴇ3 would be a silent factor of an implicit product.
 */
function noNumberBefore(mf: MathfieldElement): boolean {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const o = Math.min(a, b);
  if (a !== b && mf.getValue(o, Math.max(a, b), "latex") !== "\\placeholder{}") return false;
  return o <= 0 || OPENS_TERM.test(mf.getElementInfo(o)?.latex ?? "");
}

/** True if the atom before the cursor (or the selection) is a digit or a decimal mark. */
function afterDigit(mf: MathfieldElement): boolean {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const o = Math.min(a, b);
  return o > 0 && isNumberLatex(mf.getElementInfo(o)?.latex ?? "");
}

/**
 * If the term before the cursor is a number with an exponent mark (`1.5ᴇ-3`, at the cursor's own depth), select all
 * of it and return true. MathLive's own #@ would take only the digits after the mark. Offsets list an atom's parts
 * before the atom itself, so the mark's drawing (depth below the cursor's) is skipped on the way back.
 */
export function selectENumber(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const end = mf.position;
  const k = eNumberStart(mf, end, mf.getElementInfo(end)?.depth ?? 0); // numberRun.ts: the one number rule (R57, R256, R277)
  if (k === undefined) return false;
  mf.selection = { ranges: [[k, end]] };
  return true;
}

/** If a chip is right before the cursor, select it (MathLive's #@ does not take a macro by itself) and return true. */
function selectChip(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed || !isChipLatex(mf.getElementInfo(mf.position)?.latex ?? "")) return false;
  const end = mf.position;
  mf.executeCommand("moveToPreviousChar"); // a chip is one step (captureSelection)
  mf.selection = { ranges: [[mf.position, end]] };
  return true;
}

/**
 * R75 (F68), R334 (F184): if a matrix or vector, or i or e, is right before the cursor, select it whole and return true.
 * MathLive's #@ takes only the atom types of its isImplicitArg (mathlive.mjs, 0.111.1); an array is not one of them,
 * nor a macro atom (\imaginaryI and \exponentialE are macros of MathLive's default table), so the template would
 * open on an empty base after it. Its parts (cells, the macro's expansion) are listed before it, one level deeper.
 */
function selectAtom(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const end = mf.position;
  const info = mf.getElementInfo(end);
  if (end <= 0 || !WHOLE_ATOM.test(info?.latex ?? "")) return false;
  const d = info?.depth ?? 0;
  let start = end - 1;
  while (start > 0 && (mf.getElementInfo(start)?.depth ?? 0) > d) start--;
  mf.selection = { ranges: [[start, end]] };
  return true;
}

/**
 * L8 / L9: if the term before the cursor is a fraction, a root, a power or a mixed number, select all of it and
 * return true, so a #@^ key (x², xʸ, x⁻¹) raises the whole term in brackets and ÷ / a/b divide it. Inside a mixed number the term is
 * the whole number; inside a fraction's part the key raises the last term of that part (user, 2026-10-12).
 * MathLive offsets list an atom's parts before the atom itself, and getElementInfo gives each one's depth.
 */
export function selectCompound(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const latexAt = (o: number): string => mf.getElementInfo(o)?.latex ?? "";
  let end = mf.position;
  const d = depthAt(mf, end);
  if (d > 0) {
    // the parent atom is the first one after the cursor that sits higher up
    let o = end + 1;
    while (o <= mf.lastOffset && depthAt(mf, o) >= d) o++;
    if (o <= mf.lastOffset && MIXED_FRAC.test(latexAt(o))) end = o;
  }
  const latex = latexAt(end);
  const de = depthAt(mf, end);
  /** The offset before the atom at `o`, skipping its parts. */
  const before = (o: number): number => {
    let s = o - 1;
    while (s > 0 && depthAt(mf, s) > de) s--;
    return s;
  };
  let start = before(end);
  // R256: a number's digits, its point or its decimal comma `{,}` (R57): the whole number is the base or the whole part
  const run = numberRunStart(mf, start, de);
  if (MIXED_FRAC.test(latex)) {
    start = run;
  } else if (latex.startsWith("^")) {
    // a power whose exponent is an atom of its own: the base comes before it
    if (run < start) start = run;
    else if (start > 0) start = before(start);
    else return false;
  } else if (!COMPOUND.test(latex) && !hasOuterSup(latex)) return false;
  mf.selection = { ranges: [[start, end]] };
  return true;
}

function apply(mf: MathfieldElement, a: ActionBody): void {
  switch (a.kind) {
    case "type":
      mf.executeCommand(["typedText", a.text]);
      break;
    case "insert":
      mf.insert(a.latex, { selectionMode: "placeholder", format: "latex" });
      break;
    case "cmd":
      mf.executeCommand(a.name as never);
      break;
    case "special":
      break;
  }
}
