// SPDX-License-Identifier: GPL-3.0-or-later
// R31 (F27): the keys of a hardware keyboard (a desktop, a Bluetooth keyboard on the phone or the Tab One) take the
// keypad's path, so the line they leave parses as the same keys pressed on the keypad. Before, MathLive took them with
// its own rules: `1e-3` was 1·e − 3, `*` stayed a bare star, `\` started a LaTeX command and `|` swallowed the rest of
// the line.
// - Backspace and Delete are ⌫ and Del (R26b, F16); the arrows are the pad's keys (R45, F38).
// - One table, spec/keyboard.yaml `desktop:` (R131, keyboard/desktopKeys.ts), names the hardware key of every keypad
//   key and layer, and of the status line's controls and results mode; this handler acts on it.
// - A character a keypad key types runs that key (in that layer) through the shell, as a tap would: digits, `.`, `+`,
//   `-` (the − key: on an empty line it starts with Ans), `,`, space, and `=` `_` `%` (Shift) and `#` `:` `;` (Alpha).
// - `*` is ×, `/` is ÷ (a stacked fraction in textbook entry), `^` is xʸ (R986: in one-line entry the caret as typed, which
//   never brackets a base that ends in a power, so 2^3^2 stays 2^(3²); counted as the key, `pow:hw`), `(` is the bracket pair ( ), `|` the absolute
//   value |x|, `{` the list braces { } and `[` the matrix [ ] (R131); `)`, a second `|`, `}` and `]` leave the pair they
//   close (with no such pair, a dead press); R1049 (the owner, 2026-12-17): a `)` with no pair around the caret closes the nearest
//   EMPTY pair before it on the same level and takes what lies between (`(□)3+4` then `)` is `(3+4)`; closeEmpty.ts).
//   R1077 (F617): `)` leaves a root (√, ∛, the nth root) as it leaves a pair, the box a typed `sqrt(` or `cbrt(` or a √
//   key opens, so `sqrt(2)+1` is √2 + 1.
// - `e` or `E` right after a number's digits (or its point) is the exponent key ᴇ; R312: at `(`, a ᴇ right after a
//   number followed by letters that with `e` form a known name (`2exp(`, `3erf(`) becomes that function (callKey).
// - `<`, `>` and `!` insert the Shift palettes' own symbols (Shift + 6, Shift + 9). `%` is Shift + 0 (R323), which
//   inserts the Shift + 9 palette's `\%` (R131: a bare `%` is a LaTeX comment).
// - Other letters stay name letters. R198 (the owner, 2026-11-12; R31 had them stay letters): a function's name typed
//   before `(` becomes the function, as Find's pick of it puts it on the line (`sin(` is \sin with the cursor in its
//   bracket): a name of the parser's FUNCS, or of a function or template of Find's index (tier 1 too), which the first
//   letter loads (finder.ts loadIndex; until it is in, FUNCS alone). One letter (`f(`), pi and the user's own names stay
//   as before. The keypad's letters and ( ) key are untouched.
// - R1110: the word `pi` typed alone is π, and an `i` right after a number is the imaginary unit (typedConst.ts).
// - R1108: `_` after a letter is part of the name (`x_1`, `student_cdf`). A typed subscript holds letters, digits and the
//   decimal mark: another key ends it first (`x_1+2`), a second `_` stays in it (`number_of_edges`), and a `(` after a
//   word that names no function stays in it (leaveSubscript). A typed `√` is the √ key.
// - R1122: a dead `^` (German and Swiss boards) is `^`; where no event says so, a dead press (deadCaret.ts).
// - R995: the number pad's decimal key (`code` NumpadDecimal) is the keypad's . key, the decimal mark, whatever character the
//   layout sends (`,` on a German, French or Nordic layout), on the line and in the unit view (typedChar); every other key is its `ev.key`.
// - Every other character (`\ ' " $ & ? @ ~` and the backtick) does nothing: no key types it (a dead press, R107).
// - Alt + a letter (or a digit, F1 to F4, Home, End, Shift+Enter, …) presses the key or the action the table names;
//   Ctrl+Z is the Undo key, Ctrl+Y and Ctrl+Shift+Z the Redo key (R119; Cmd on a Mac): on an empty line Undo brings
//   back what Clear or Delete took first (R98), which MathLive's own undo never did.
// - Counting (R127, R131's removal test): a key the table adds (an Alt chord, Home, F1, Shift+Enter, `{`, `[`) goes to
//   onDesk with its desktop name, counted `hw:<name>`; the keys R31, R45 and R119 had before it keep onKey (`<key id>:hw`).
// R1095 (the owner, 2026-12-28): `=` and the argument separator typed directly in a power's exponent leave it first
// (`leaveExponent`), so `solve(x^2=4,x)` can be typed; R1123: `<` and `>` too (`x^2>=4`).
// Loaded with MathLive (EntryController.load), outside the start chunk; R198's names load on the first letter (askIndex).
// R1014: in keys mode (a desktop's start mode; Tab switches) a key presses the keypad key at its place instead, and a physical
// Esc's last step depends on the mode (keyboard/keysMode.ts): what this header says of typed characters is type mode.
// R867: Ctrl+← → take the round pad's drag step (wordStep). The Ctrl, Alt and Meta combinations the table does not name stay with MathLive and the browser (select
// all); a paste, Ctrl+V included, is field.ts's paste listener (R114), and copy and cut are its own too (R1107). AltGr characters count as typed, and so do a Mac's Option characters that are ASCII punctuation
// (Option + 5 is `[` on a German Mac; R131f1, optionChar).
// R922 (F373): under an open sheet the line takes nothing that follows the focus (docs/05 rule 4): a key goes to the shell as
// above (the sheet's own keys), and what would act on the line by itself here is the dead press: `<` `>` `!`, a character
// outside ASCII (µ), a `)` `}` `]` that would leave its pair, Select all, cut and a word delete. field.ts does the same for a
// system paste, MathLive's own text input and a cut from a menu.
// R1078 (F618): under a sheet whose level takes text (a filter, a name field) a character that is no letter or digit is text
// (sheetText): it goes to the sheet as a typed letter does, never as a key press, which reads the key's Alpha letter there.
import type { MathfieldElement } from "mathlive";
import type { Where } from "./appValue.ts";
import { numberRunStart } from "./numberRun.ts";
import { depthAt, isPowerNode, latexAt, nodeAt, PLACEHOLDER } from "./boxes.ts";
import { closeEmptyPair } from "./closeEmpty.ts";
import { afterDeadCaret, deadCaret } from "./deadCaret.ts";
import { EMARK } from "./macros.ts";
import { scriptsEnd } from "./stops.ts";
import { keyboard, type Key, type Layer, type Special } from "../keyboard/keyboard.ts";
import { chordOf, desktop, type DeskTarget } from "../keyboard/desktopKeys.ts";
import { keysModeKey } from "../keyboard/keysMode.ts";
import type { FindItem } from "../find/types.ts";

/** The desktop key map (R131), for the help text: it reaches it through this chunk, so the map stays in it and no
 *  dynamic import of hwkeys lists a chunk more. */
export { desktop };

/** What the entry line (EntryController) lets the handler do. */
export interface HwTarget {
  readonly field: MathfieldElement | undefined;
  /** R57: the decimal comma is on. */
  readonly decimalComma: boolean;
  /** R198: the user's names (session.userNames): typed before `(`, they stay the user's. */
  readonly stored?: readonly string[];
  /** R922: the shell, whose open sheet takes what follows the focus. */
  readonly shell?: Where | undefined;
  /** R1122: a dead `^` was typed and the system may still hold it (deadCaret.ts, field.ts). */
  deadHeld?: boolean;
  /** A palette symbol typed on the hardware keyboard (`<`, `>`, `!`): `latex`, the Shift palettes' own insert. */
  onSymbol(latex: string, repeat: boolean): void;
  /** Press a keypad key in a layer, as a tap would (the shell's path: Ans first, one-line forms, open sheets). `repeat`
   *  is the event's KeyboardEvent.repeat: a held key's auto-repeat acts again but is no new press (docs/04 5.2). */
  onKey(id: string, layer: Layer, repeat: boolean): void;
  /** A typed letter, through the shell's checks (open sheet, picked row, apps) before it reaches the line; R1078: an open
   *  sheet's text too, a character that is none. */
  onLetter(ch: string, repeat: boolean): void;
  /** A key that does nothing here (docs/05 3.7); it is a press all the same (R107). */
  onDead(repeat: boolean): void;
  /** A key the handler acts on itself (a `)` or `|` that leaves its pair): a press all the same (R107f1). */
  onPress(repeat: boolean): void;
  /** R131: a desktop key the table adds, resolved here (this chunk), so the start chunk only presses it: `as`, its count
   *  name (`hw:<desktop name>`, apart from the keypad's taps); `key`, a keypad key pressed in `layer`, or a control no
   *  keypad key holds as a key (controlAsKey) (`desktop.actions`: the status line's Apps, the place switch, Symb, Plot,
   *  Num); no key: results mode's fold, which the shell folds or unfolds; null: nothing to press, the count alone (R1014:
   *  Tab, F5). */
  onDesk?(as: string, key: Key | null | undefined, layer: Layer | undefined, repeat: boolean): void;
}

/** One letter of the keyboard's own alphabet: a name's letter (R198), a sheet's filter letter. */
const isLetter = (s: string): boolean => /^[A-Za-z]$/.test(s);
/** The keypad key that each character types, and its layer: the table's one-character names that are no letter
 *  (letters go to onLetter, R45). */
const KEYS: ReadonlyMap<string, readonly [string, Layer]> = new Map(
  [...desktop.byName].flatMap(([name, t]) =>
    "key" in t && (name.length === 1 || name === "Space") && !isLetter(name) ? [[name === "Space" ? " " : name, [t.key, t.layer] as const]] : [],
  ),
);
/** R131's characters (onDesk). */
const DESK_CHARS = new Set(["{", "["]);
/** The keys the handler pressed before the table (R45, R119): still onKey, counted `<key id>:hw` as before. */
const BEFORE = new Set(["Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
/** The characters that the unit view's field does not take (units/open.ts: it keeps R24c's set; `%`, Shift + 0 since
 *  R323, stays out of it as before). */
const LINE_ONLY = new Set([...DESK_CHARS, "|", "%"]);
/** The pairs a closing character leaves (`leave`): the LaTeX its opening atom starts with. R1077: `)` leaves a radical
 *  too. */
const CLOSES: Readonly<Record<string, RegExp>> = { ")": /^(?:\\left\(|\\sqrt)/, "|": /^\\left\|/, "}": /^\\left\\\{/, "]": /^\\begin\{pmatrix\}/ };
/** The arrow keys and the keypad keys they press (R45, controlKey). */
const ARROWS: Readonly<Record<string, string>> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
/** The Shift palettes' symbols typed by one ASCII character, and their inserts (spec/keyboard.yaml `relations` lt, gt;
 *  `symbols` fact). `%` is a key's since R323 (Shift + 0, KEYS). */
const PALETTE: Readonly<Record<string, string>> = { "<": "<", ">": ">", "!": "!" };
/** R922: the chords the table names none for that MathLive acts on the line with (Select all, cut, a word delete), lower case:
 *  dead under a sheet. Copy, paste (field.ts's listener) and the browser's own chords stay theirs. */
const LINE_CHORDS = new Set(["a", "x", "backspace", "delete"]);

/** The open sheet's level when it takes text: a filter or a name field (a matrix grid's keys are its cells'). */
function textLevel(tg: HwTarget): NonNullable<NonNullable<Where["sheet"]>["level"]> | undefined {
  const level = tg.shell?.sheet?.level;
  return level && !level.grid && (level.filterable || level.nameField) ? level : undefined;
}

/** R1078: `ch` is text to the open sheet: its level takes text and `ch` is no letter or digit. Not `.` or the space bar where
 *  they number a row of the empty query (R780), nor `_` after a name in Store in: the line's subscript (R357). */
function sheetText(ch: string, tg: HwTarget): boolean {
  const level = textLevel(tg);
  if (!level || ch.length !== 1 || /^[\p{L}\p{Nd}]$/u.test(ch)) return false;
  if (ch === "_" && tg.shell?.sheet?.id === "store" && level.filter !== "") return false;
  const [id, layer] = KEYS.get(tg.decimalComma && ch === "," ? "." : ch) ?? [];
  const row = layer !== "primary" ? 0 : id === "dot" ? 11 : id === "space" ? 12 : 0;
  return !(row && level.filter === "" && (level.numbered ?? 0) >= row);
}

/** The keypad key and layer a hardware control key presses (R45, F38): Backspace is ⌫, Delete is Shift + ⌫ (Del), the
 *  arrows are the pad's arrow keys, Enter is Enter and Escape is Esc. Shift + an arrow is none (MathLive's selection on
 *  the entry line), nor are Home and End. One map for the entry line and the unit view's field (R24c). */
export function controlKey(ev: Pick<KeyboardEvent, "key" | "shiftKey">): readonly [string, Layer] | undefined {
  const k = ev.key;
  if (k === "Backspace" || k === "Delete") return ["bksp", k === "Backspace" ? "primary" : "shift"];
  if (k === "Enter") return ["enter", "primary"];
  if (k === "Escape") return ["esc", "primary"];
  const arrow = ARROWS[k];
  return arrow && !ev.shiftKey ? [arrow, "primary"] : undefined;
}

/** R995: the character a keydown types: the number pad's decimal key is `.` (the decimal-mark key, R57 types the comma with
 *  it) whatever character the layout sends; with Num Lock off (Delete) and for every other key, `ev.key`. One rule for the
 *  entry line and the unit view's field. */
export function typedChar(ev: Pick<KeyboardEvent, "key" | "code">): string {
  return ev.code === "NumpadDecimal" && ev.key.length === 1 ? "." : ev.key;
}

/** The keypad key (and its layer) that types `ch` (R24c: the unit view's field takes the same path). */
export function keypadKeyOf(ch: string, decimalComma: boolean): readonly [string, Layer] | undefined {
  return LINE_ONLY.has(ch) ? undefined : KEYS.get(decimalComma && ch === "," ? "." : ch);
}

/** A chord (Ctrl, Alt or Meta held), not a typed character: AltGr's and a Mac's Option punctuation type (optionChar). */
function isChord(ev: KeyboardEvent): boolean {
  return (ev.ctrlKey || ev.metaKey || ev.altKey) && !ev.getModifierState("AltGraph") && !optionChar(ev);
}

/** R867: Ctrl+← and Ctrl+→ on the line (Cmd on a Mac) and the pad key whose drag step they take. */
const WORD_STEPS: Readonly<Record<string, string>> = { "Ctrl+ArrowLeft": "left", "Ctrl+ArrowRight": "right" };

/** R867: Ctrl+← → press ◀ ▶ as a drag on the round pad does (Keypad.svelte step: the action marked `drag`), so the step
 *  goes over a whole number or name (entry/stops.ts crossRun); counted `hw:<name>`. False: no such chord. */
function wordStep(ev: KeyboardEvent, tg: HwTarget): boolean {
  const name = chordOf(ev);
  const key = name === undefined ? undefined : keyboard.byId.get(WORD_STEPS[name] ?? "");
  const p = key?.actions.primary;
  if (name === undefined || !key || !p || !tg.onDesk) return false;
  tg.onDesk(`hw:${name}`, { ...key, actions: { primary: Object.assign({ drag: true }, p) } }, "primary", ev.repeat);
  return true;
}

/** R131: press what the table names for the chord `ev` (Ctrl+Z, Alt+F); false: the table names none (or `only` refuses
 *  its target). */
function pressChord(ev: KeyboardEvent, tg: HwTarget, only?: (t: DeskTarget) => boolean): boolean {
  const name = chordOf(ev);
  const t = name === undefined ? undefined : desktop.byName.get(name);
  if (!t || name === undefined || (only && !only(t))) return false;
  act(t, name, ev, tg);
  return true;
}

/** R24c: a keydown on the unit view (units/open.ts; `tg`, the entry line, whose `onKey` presses a key as a tap): ⌫, Del,
 *  the arrows, Enter, Esc and the characters a keypad key types (a digit is its prefix cell) take the keypad's path.
 *  R303: a chord of the table presses its key as on the line (Alt+F is Math, Find on units; the fold stays dead: the pad
 *  lives on the keys), and with a sheet open over the view (`sheet`: Find) a letter types into its query (`onLetter`,
 *  route.ts typeLetter); with none a letter does nothing here, as does anything else (`dead`): R313, the view's typing
 *  (units/typed.ts) takes letters into the slot as a unit's symbol before this runs. R512: a dead press is `tg.onDead`, counted as on the line.
 *  A paste (Ctrl+V, no sheet) is `paste()`: the view gives it a notice (R895). Copy and select all stay MathLive's; the bare
 *  modifiers and Shift + Tab the browser's.
 *  R1017: first keys mode (keyboard/keysMode.ts), as on the line: a letter or a digit presses the pad's cell at its place
 *  (Shift: the cell's Shift layer), F7 to F12 the user cells, Tab switches the mode; Esc keeps the view's own step, and F5 has
 *  no tab to open from here. `typed`: the view's typing (R313), which looks next, with no sheet open. Shift + Enter and F1 are
 *  the table's, as on the line: the Enter cell's Shift layer, and Help's, the view's own (R870); F2 to F4 are dead. */
export function unitViewKey(ev: KeyboardEvent, tg: HwTarget, sheet: boolean, paste: () => void, typed?: { key(ev: KeyboardEvent): boolean }): void {
  if (ev.isComposing) return;
  if ((ev.key !== "Escape" && ev.code !== "F5" && keysModeKey(ev, tg, true)) || (!sheet && typed?.key(ev))) {
    ev.preventDefault();
    ev.stopPropagation();
    return;
  }
  const mod = isChord(ev);
  if (mod && (ev.key === "c" || ev.key === "a")) return;
  if (["Tab", "Shift", "Control", "Alt", "Meta"].includes(ev.key)) return;
  ev.preventDefault();
  ev.stopPropagation();
  if (mod && !sheet && ev.key.toLowerCase() === "v") return paste(); // R895: a paste, refused with its notice (no paste event follows a stopped keydown)
  if (mod) return void (pressChord(ev, tg, (t) => !("action" in t && t.action === "fold")) || tg.onDead(ev.repeat));
  if (sheet && (isLetter(ev.key) || sheetText(typedChar(ev), tg))) return tg.onLetter(typedChar(ev), ev.repeat); // (R1078)
  // the table's two that the view takes, as on the line: Shift + Enter, the Enter cell's Shift layer (evaluate now), and F1, Help (R870)
  if (!sheet && (ev.key === "F1" || (ev.key === "Enter" && ev.shiftKey)) && pressChord(ev, tg)) return;
  const ch = typedChar(ev);
  const k = controlKey(ev) ?? (ch.length === 1 ? keypadKeyOf(ch, tg.decimalComma) : undefined);
  if (k) tg.onKey(k[0], k[1], ev.repeat);
  else tg.onDead(ev.repeat);
}

/** Handle a keydown on the entry line. True: handled, and the caller stops the event. */
export function hardwareKey(ev: KeyboardEvent, tg: HwTarget): boolean {
  const mf = tg.field;
  const held = afterDeadCaret(ev, tg); // R1122
  if (!mf || (ev.isComposing && !held)) return false;
  const sheet = !!tg.shell?.sheet; // R922: a sheet takes what follows the focus
  // R119, R131: a chord the table names presses its key (Ctrl+Z, Alt+S); every other one stays MathLive's (copy, select all)
  if (isChord(ev)) return wordStep(ev, tg) || pressChord(ev, tg) || (sheet && lineChord(ev, tg));
  const ch = deadCaret(ev, typedChar(ev), held, !sheet && !tg.shell?.prompt, tg); // R1122
  if (ch === true) return true;
  // R1014: keys mode's places, Tab, type mode's Escape and the F row (keyboard/keysMode.ts); the rest types as below
  if (!(ev.key === "Dead" && ch === "^") && keysModeKey(ev, tg)) return true;
  if (ch.length !== 1) {
    // a plain Enter or Escape: the field's own listener presses the same keys (EntryController: onKey, R45)
    if ((ch === "Enter" || ch === "Escape") && !ev.shiftKey) return false;
    // R131: a named key the table holds (Backspace, Delete, the arrows, Home, End, F1 to F4, Shift+Enter); else R45's
    // (F38) controlKey (Shift + Backspace is ⌫ too); the rest (Shift + an arrow, Tab, Shift + Escape) stays as it was
    const name = chordOf(ev) ?? "";
    const t = desktop.byName.get(name);
    const ctl = t || ch === "Enter" || ch === "Escape" ? undefined : controlKey(ev);
    if (t) act(t, name, ev, tg);
    else if (ctl) tg.onKey(ctl[0], ctl[1], ev.repeat);
    else return false;
    return true;
  }
  if (sheet && sheetText(ch, tg)) return tg.onLetter(ch, ev.repeat), true; // R1078
  if (!sheet && ch === "_" && tg.onDesk && subscriptAt(mf)) {
    tg.onDesk("space:hw", nameUnderscore(), "shift", ev.repeat); // R1108: a second _ of one name
    return true;
  }
  const open = ch === "(";
  if (!sheet) leaveSubscript(mf, ch, open, tg);
  if (!sheet && ch === "√") return tg.onKey("sq", "shift", ev.repeat), true; // R1108
  // a character outside ASCII (é, µ, π from a keyboard layout) is left to MathLive, as before; under a sheet a dead press, but a
  // Greek letter (α, π) goes to the sheet (R357: a name field takes it, or refuses it with its line; any other sheet: dead)
  if (ch < " " || ch > "~") return sheet && (/^\p{Script=Greek}$/u.test(ch) ? (tg.onLetter(ch, ev.repeat), true) : dead(ev, tg));
  if ((ch === "e" || ch === "E") && afterNumber(mf) && !textLevel(tg) && !subscriptAt(mf)) { // (R1078: under a filter e is the letter)
    tg.onKey("emark", "primary", ev.repeat);
    return true;
  }
  const closes = CLOSES[ch];
  if (closes) {
    if (!sheet && (leave(mf, closes) || (closes === CLOSES[")"] && closeEmptyPair(mf)))) {
      mf.focus();
      tg.onPress(ev.repeat);
    } else if (ch === "|") tg.onKey("neg", "shift", ev.repeat);
    else tg.onDead(ev.repeat);
    return true;
  }
  if (!sheet && ("=<>".includes(ch) || ch === (tg.decimalComma ? ";" : ","))) leaveExponent(mf); // R1095, R1123
  // R57: with the decimal comma both `.` and `,` type the decimal mark (the keypad's `.` key); `;` stays the separator
  const k = KEYS.get(tg.decimalComma && ch === "," ? "." : ch);
  const sym = PALETTE[ch];
  const call = open && tg.onDesk && !sheet ? callKey(mf, tg) : undefined;
  if (call) tg.onDesk?.("hw:name", call, "primary", ev.repeat); // R198: counted apart from the ( ) key's `paren:hw`
  else if (k && DESK_CHARS.has(ch)) desk({ key: k[0], layer: k[1] }, ch, ev, tg);
  else if (k && ch === "^" && tg.onDesk && !sheet) tg.onDesk(`${k[0]}:hw`, typedCaret(k[0]), k[1], ev.repeat);
  else if (k) tg.onKey(k[0], k[1], ev.repeat);
  else if (sym !== undefined) void (sheet ? tg.onDead(ev.repeat) : tg.onSymbol(sym, ev.repeat));
  else if (isLetter(ch)) {
    askIndex();
    tg.onLetter(ch, ev.repeat);
  } else tg.onDead(ev.repeat);
  return true;
}

/** R986: the key `^` presses, its one-line caret marked `typed` (field.ts brackets no base for it). */
function typedCaret(id: string): Key | undefined {
  const key = keyboard.byId.get(id);
  const p = key?.actions.primary;
  if (!key || p?.kind !== "insert" || p.line?.kind !== "insert") return key;
  return { ...key, actions: { ...key.actions, primary: { ...p, line: { ...p.line, typed: true } } } };
}

/** R1108: the typed subscript the caret stands in, an empty one aside: `end`, the position past it; `word`, its base is
 *  the last letter of a word. None on the line, in an exponent, or in a template's box or a number's subscript. */
function subscriptAt(mf: MathfieldElement): { end: number; word: boolean } | undefined {
  if (!mf.selectionIsCollapsed) return undefined;
  const pos = mf.position;
  const d = depthAt(mf, pos);
  if (d === 0) return undefined;
  let o = pos + 1; // the parent atom (as in `leave`)
  while (o <= mf.lastOffset && depthAt(mf, o) >= d) o++;
  const node = o <= mf.lastOffset && latexAt(mf, o).startsWith("_") ? nodeAt(mf, o) : undefined;
  const script = isPowerNode(node) ? node : undefined;
  const box = script?.boxes[1];
  if (!script || !box || pos < box.from || pos > box.e) return undefined;
  if (box.e === box.s || (box.e === box.s + 1 && latexAt(mf, box.e) === PLACEHOLDER)) return undefined;
  const b = script.base;
  const base = latexAt(mf, b);
  if (!isLetter(base) && !base.startsWith("\\")) return undefined;
  return { end: o, word: isLetter(base) && depthAt(mf, b - 1) === depthAt(mf, b) && isLetter(latexAt(mf, b - 1)) };
}

/** R1108: a typed key that no name holds puts the caret after the subscript it stands in, so it is not typed into it. A
 *  `(` after a word stays there unless the whole name is a function (callKey): no product of its letters. */
function leaveSubscript(mf: MathfieldElement, ch: string, open: boolean, tg: HwTarget): void {
  if (isLetter(ch) || NAME_MARKS.includes(ch) || (tg.decimalComma && ch === ",")) return;
  if (!(KEYS.has(ch) || ch in PALETTE || ch in CLOSES || ch === "√")) return; // (a dead press leaves the caret)
  const sub = subscriptAt(mf);
  if (!sub) return;
  const was = mf.position;
  mf.position = sub.end;
  if (open && sub.word && !callKey(mf, tg)) mf.position = was;
}

/** R1108: the space key's Shift layer (`_`) as a literal underscore, inside the subscript that the name's first opened. */
function nameUnderscore(): Key | undefined {
  const key = keyboard.byId.get("space");
  return key && { ...key, actions: { ...key.actions, shift: { kind: "insert", latex: "\\_" } } };
}

/** R922: the dead press for a key the line would take by itself under a sheet; true (handled). */
function dead(ev: KeyboardEvent, tg: HwTarget): true {
  tg.onDead(ev.repeat);
  return true;
}

/** R922: a chord MathLive edits or selects the line with (LINE_CHORDS), Ctrl or Cmd without Alt: under a sheet the dead press. */
function lineChord(ev: KeyboardEvent, tg: HwTarget): boolean {
  return (ev.ctrlKey || ev.metaKey) && !ev.altKey && LINE_CHORDS.has(ev.key.toLowerCase()) && dead(ev, tg);
}

/** R198: a name of one letter is a variable's or a user function's (`f(`); pi is π, which Giac's help lists as a function;
 *  R198f1: Giac's program words (do od fi si by in of) and its French operator words (et ou) are syntax, not functions
 *  (Find lists them at tier 1 for its own search; `at` stays the function). */
const NO_CALL = new Set(["pi", "Pi", "do", "od", "fi", "si", "by", "in", "of", "et", "ou"]);
/** R198f1: the names of FUNCS that MathLive has no command for (a typed `\lcm` is an error element, the history row then
 *  reads the raw text): they get Find's own insert (callsOf), not a command. Every other FUNCS name has its command
 *  (the e2e case in hwkeys.spec.ts types each one and looks for an error element). */
const NO_COMMAND = new Set(["lcm"]);
/** A name the hardware letters type as one run (nameBefore): letters, then digits, or parts joined by `_` (R1108). */
const TYPED = /^[A-Za-z]{2,}(?:\d*|(?:_[A-Za-z0-9]+)+)$/;
/** What a subscript of a name holds beside letters (R1108): digits, `_`, and the decimal point, which the parser refuses. */
const NAME_MARKS = "0123456789._";
/** R198: each typed name's insert: none until the parser's FUNCS is in, FUNCS until Find's index is. */
let calls: ReadonlyMap<string, string> = new Map();
let asked = false;

/** R198: the first hardware letter loads the names: the parser's function commands (input/parseTables.ts FUNCS, through
 *  parse.ts, the parser's own chunk: a chunk of the tables alone would join the start chunk's preload list) as calls, then
 *  Find's index (finder.ts loadIndex). A failed load is asked again by the next letter. */
function askIndex(): void {
  if (asked) return;
  asked = true;
  const funcs = import("../input/parse.ts").then((m) => new Map(Object.keys(m.FUNCS).filter((n) => !NO_COMMAND.has(n)).map((n) => [n, `\\${n}\\left(#0\\right)`])));
  void funcs.then((f) => void (calls.size || (calls = f)), () => {});
  const index = import("../find/finder.ts").then((m) => m.loadIndex());
  void Promise.all([funcs, index]).then(([f, ix]) => void (calls = callsOf(f, ix.items)), () => void (asked = false));
}

/** The typed names of Find's functions and templates: FUNCS first, then an item's own name (Giac's `and` for `and`, not
 *  bitand's alias), then the other names, tier 0 before tier 1. */
function callsOf(funcs: ReadonlyMap<string, string>, items: readonly FindItem[]): ReadonlyMap<string, string> {
  const m = new Map(funcs);
  const add = (name: string, insert: string): void => void (TYPED.test(name) && !NO_CALL.has(name) && !m.has(name) && m.set(name, insert));
  const fns = items.filter((it) => it.kind === "fn" || it.kind === "tmpl");
  for (const it of fns) add(it.id.slice(it.id.indexOf(":") + 1), it.insert);
  for (const tier of [0, 1]) for (const it of fns) if (it.tier === tier) for (const n of it.names) add(n, it.insert);
  return m;
}

/** R1108: what the subscript atom at `q` adds to a name: its letters, digits and `_`; none with anything else in it, with
 *  an exponent beside it or with no base. */
function subscriptName(mf: MathfieldElement, q: number): string | undefined {
  const node = nodeAt(mf, q);
  const box = isPowerNode(node) && node.boxes.length === 2 ? node.boxes[1] : undefined;
  if (!box) return undefined;
  let name = "";
  for (let o = box.s + 1; o <= box.e; o++) {
    const latex = latexAt(mf, o);
    const c = latex === "\\_" ? "_" : latex;
    if (c.length !== 1 || (!isLetter(c) && !NAME_MARKS.includes(c)) || c === ".") return undefined;
    name += c;
  }
  return name || undefined;
}

/** R198: the name typed right before the cursor: a run of letters, then digits (`log10`), each an atom of its own at the
 *  cursor's depth, and R1108 the subscript after them (`student_{cdf}` is student_cdf); none with a selection or with no
 *  letter there. `atoms`: their LaTeX. R312: `eName`, e and the name when a ᴇ stands right before its letters and a
 *  number right before the ᴇ (afterNumber's rule: not a name's digits, x2): the hardware `e` typed ᴇ there (`2exp` is
 *  2, ᴇ, x, p). */
function nameBefore(mf: MathfieldElement): { name: string; atoms: readonly string[]; script: boolean; eName?: string } | undefined {
  if (!mf.selectionIsCollapsed) return undefined;
  const d = mf.getElementInfo(mf.position)?.depth ?? 0;
  const at = (o: number): string => (o > 0 && (mf.getElementInfo(o)?.depth ?? 0) === d ? (mf.getElementInfo(o)?.latex ?? "") : "");
  let k = mf.position;
  const script = at(k);
  const sub = script.startsWith("_") ? subscriptName(mf, k) : undefined;
  if (sub !== undefined) for (k--; k > 0 && (mf.getElementInfo(k)?.depth ?? 0) > d; k--);
  let name = "";
  for (; /^\d$/.test(at(k)); k--) name = at(k) + name;
  const digits = name.length;
  for (; /^[A-Za-z]$/.test(at(k)); k--) name = at(k) + name;
  if (name.length === digits) return undefined;
  const atoms = sub === undefined ? [...name] : [...name, script];
  if (sub !== undefined) name += `_${sub}`;
  const plain = { name, atoms, script: sub !== undefined };
  if (at(k) !== EMARK) return plain;
  // the ᴇ at k; its parts (MathLive lists them one and two levels deeper before it), then the number's last atom
  let b = k - 1;
  while (b > 0 && (mf.getElementInfo(b)?.depth ?? 0) > d) b--;
  const run = numberRunStart(mf, b, d);
  return run < b && !/^\p{L}$/u.test(at(run)) ? { ...plain, eName: `e${name}` } : plain;
}

/** R198: the key a `(` presses after a typed function name: the ( ) key with the function's insert (field.ts puts it in
 *  place of the letters); none where the letters before the cursor name no function, or a name of the user's. R312 (the
 *  owner, 2026-11-14): after a number's ᴇ, e and the letters are tried first (`2exp(` is 2·exp, `3erf(` 3·erf): the
 *  insert replaces the ᴇ and the letters (`typed`); a digit after the ᴇ keeps it ᴇ (nameBefore reads no letter run there).
 *  R1108: a subscripted name's atoms go as `typed` too (`student_{cdf}` is not one atom per character). */
function callKey(mf: MathfieldElement, tg: HwTarget): Key | undefined {
  const run = nameBefore(mf);
  const known = (n: string | undefined): string | undefined => (n && !tg.stored?.includes(n) ? calls.get(n) : undefined);
  const eLatex = known(run?.eName);
  const name = eLatex === undefined ? run?.name : run?.eName;
  const latex = eLatex ?? known(run?.name);
  const key = keyboard.byId.get("paren");
  const paren = key?.actions.primary;
  if (!run || !name || latex === undefined || !key || !paren) return undefined;
  const typed = eLatex !== undefined ? [EMARK, ...run.atoms] : run.script ? run.atoms : undefined;
  return { ...key, actions: { primary: { kind: "insert", latex, call: typed ? { name, paren, typed } : { name, paren } } } };
}

/** R131f1: a Mac's Option is Alt with no AltGraph, so its characters (German Mac: Option + 5 is `[`, Option + L is `@`)
 *  would read as Alt chords. With Alt alone (no Ctrl, no Meta), a key that is one printable ASCII character, neither a
 *  letter nor a digit, is typed, as AltGr's characters are. Alt + Shift on a digit's place stays the chord (Windows and
 *  Linux give `!` for Alt + Shift + 1: the user key's Shift slot); Option's other characters (ß) stay chords by place. */
function optionChar(ev: KeyboardEvent): boolean {
  const k = ev.key;
  if (!ev.altKey || ev.ctrlKey || ev.metaKey || k.length !== 1 || k < " " || k > "~" || /^[A-Za-z0-9]$/.test(k)) return false;
  return !(ev.shiftKey && /^Digit\d$/.test(ev.code));
}

/** Press what the table names under `name`: a key R45 or R119 had before it as before (onKey), else through onDesk. */
function act(t: DeskTarget, name: string, ev: KeyboardEvent, tg: HwTarget): void {
  if ("key" in t && BEFORE.has(name)) tg.onKey(t.key, t.layer, ev.repeat);
  else desk(t, name, ev, tg);
}

/** A status-line control as a key (as StatusLine.svelte's statusKey): its press takes a key's path (an open sheet gives
 *  way, it runs at once while an app loads, and waits while a sheet's code loads). Built here, outside the start chunk. */
const controlAsKey = (name: Special): Key => ({ id: name, row: 0, col: 0, span: 1, cls: "nav", label: { primary: "" }, actions: { primary: { kind: "special", name } } });

/** R131: a table key through onDesk, counted `hw:<name>`: a keypad key in its layer, a status-line control as its tap
 *  (controlAsKey), or the fold (no key). */
function desk(t: DeskTarget, name: string, ev: KeyboardEvent, tg: HwTarget): void {
  const as = `hw:${name}`;
  if ("key" in t) {
    const key = keyboard.byId.get(t.key); // (the spec test holds every table key to a keypad key)
    if (key) tg.onDesk?.(as, key, t.layer, ev.repeat);
  } else tg.onDesk?.(as, t.action === "fold" ? undefined : controlAsKey(t.action as Special), "primary", ev.repeat);
}

/** The cursor stands right after a number's digits or its point (not after a name such as x2). */
function afterNumber(mf: MathfieldElement): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const p = mf.position;
  const d = mf.getElementInfo(p)?.depth ?? 0;
  const at = (o: number, re: RegExp): boolean =>
    o > 0 && (mf.getElementInfo(o)?.depth ?? 0) === d && re.test(mf.getElementInfo(o)?.latex ?? "");
  let k = numberRunStart(mf, p, d); // digits, a point or the decimal comma (R57)
  return k < p && !at(k, /^\p{L}$/u);
}

/** R1095: with the caret directly in a power's exponent (no bracket, call or template between) put it after the power, out
 *  of every power it is nested in. An empty exponent keeps the caret. The character typed next is the one Undo step. */
function leaveExponent(mf: MathfieldElement): void {
  if (!mf.selectionIsCollapsed) return;
  let pos = mf.position;
  for (let d = depthAt(mf, pos); d > 0; d = depthAt(mf, pos)) {
    let o = pos + 1; // the parent atom (as in `leave`)
    while (o <= mf.lastOffset && depthAt(mf, o) >= d) o++;
    const power = o <= mf.lastOffset ? nodeAt(mf, o) : undefined;
    if (power?.kind !== "power") break;
    // the exponent is the power's last box; after a `_` the atom has one only with a second script (base, sub, sup)
    const exp = power.boxes.at(-1);
    if (!exp || (latexAt(mf, o).startsWith("_") && (power.boxes.length < 3 || pos < exp.from))) break;
    if (pos === mf.position && (exp.e === exp.s || (exp.e === exp.s + 1 && latexAt(mf, exp.e) === PLACEHOLDER))) return;
    pos = o;
  }
  if (pos !== mf.position) mf.position = pos;
}

/** `)`, `|`, `}` or `]`: put the cursor after the innermost pair (or `)`: box) around it whose LaTeX `open`
 *  matches (CLOSES). False: none. R1059: past the pair's power too, so the next key is no new base of it; an empty
 *  exponent takes the caret. */
function leave(mf: MathfieldElement, open: RegExp): boolean {
  let pos = mf.position;
  let d = depthAt(mf, pos);
  while (d > 0) {
    // the parent atom is the first one after the cursor that sits higher up (offsets list an atom's parts first)
    let o = pos + 1;
    while (o <= mf.lastOffset && depthAt(mf, o) >= d) o++;
    if (o > mf.lastOffset) return false;
    if (open.test(mf.getElementInfo(o)?.latex ?? "")) {
      const end = scriptsEnd(mf, o);
      if (end === o + 3 && latexAt(mf, o + 2) === PLACEHOLDER) mf.selection = { ranges: [[o + 1, o + 2]] };
      else mf.position = end;
      return true;
    }
    pos = o;
    d = depthAt(mf, o);
  }
  return false;
}
