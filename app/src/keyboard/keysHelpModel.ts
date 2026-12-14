// SPDX-License-Identifier: GPL-3.0-or-later
// R1016: what the keyboard help draws, key by key, from R1013's place table (desktopKeys.ts) and the keypad's legends. The
// board's rows are a US keyboard's physical codes (KeyboardEvent.code, a fact of the hardware); what each one presses, or
// that it types its character, is the table's.
import { enDesk } from "../i18n/enDesk.ts";
import { legend } from "../i18n/index.ts";
import { LINE_ENDS, LINE_STEPS, type DesktopMap, type PlaceTarget } from "./desktopKeys.ts";
import { keyboard, type Key, type Layer } from "./keyboard.ts";

/** `[code, width in key units]`; "" is a gap. */
type Cell = readonly [string, number];
const run = (codes: string): Cell[] => codes.split(" ").map((c): Cell => [c, 1]);
const gap = (w: number): Cell => ["", w];
const ROWS: readonly (readonly Cell[])[] = [
  [["Escape", 1], gap(1), ...run("F1 F2 F3 F4"), gap(0.5), ...run("F5 F6 F7 F8"), gap(0.5), ...run("F9 F10 F11 F12")],
  [...run("Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal"), ["Backspace", 2]],
  [["Tab", 1.5], ...run("KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight"), ["Backslash", 1.5]],
  [["CapsLock", 1.75], ...run("KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote"), ["Enter", 2.25]],
  [["ShiftLeft", 2.25], ...run("KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash"), ["ShiftRight", 2.75]],
  [gap(3.75), ["Space", 6.25]],
];

/** The caps no layout changes. */
const FIXED: Readonly<Record<string, string>> = {
  Backspace: "⌫", Tab: enDesk["desk.cap.tab"], CapsLock: enDesk["desk.cap.caps"], Enter: enDesk["desk.cap.enter"],
  ShiftLeft: enDesk["desk.cap.shift"], ShiftRight: enDesk["desk.cap.shift"], Space: "",
};

/** `fn`: a keypad key or an action; `num`: a digit block key; `free`: kept for a later key; `none`: types its character;
 *  `gap`: no key. */
export type HelpKind = "fn" | "num" | "free" | "none" | "gap";
export interface HelpKey {
  readonly code: string;
  readonly w: number;
  readonly cap: string;
  readonly face: string;
  /** What Shift + the key presses, "" for nothing of its own. */
  readonly shift: string;
  readonly kind: HelpKind;
}

/** The bar's actions on a place (the F row). */
const ACTIONS: Readonly<Record<string, string>> = { symb: enDesk["desk.map.symb"], plot: enDesk["desk.map.plot"], num: enDesk["desk.map.num"], units: enDesk["desk.map.units"] };

/** A keypad legend as plain text (without the backticks of a template's letter and the menu arrow). */
const plain = (label: string | undefined): string => (label === undefined ? "" : legend(label).replaceAll("`", ""));

/** The face and Shift legend of the keypad key `key`, pressed in `layer`. */
function keyText(key: Key, layer?: Layer): { face: string; shift: string } {
  if (key.user) return { face: key.id.toUpperCase(), shift: "" };
  if (layer) return { face: plain(key.label[layer]), shift: "" };
  if (key.id === "alpha") return { face: enDesk["desk.map.type"], shift: "" };
  if (key.id === "shift") return { face: enDesk["desk.map.shift"], shift: "" };
  const end = keyboard.byId.get(LINE_ENDS[key.id] ?? ""); // (◀ ▶ with Shift: ⇤ ⇥)
  const step = keyboard.byId.get(LINE_STEPS[key.id] ?? ""); // (▼ ▲ with Shift: Undo, Redo)
  return { face: plain(key.label.primary), shift: plain(step ? step.label.primary : (end ?? key).label.shift) };
}

function pressed(map: DesktopMap, code: string): { face: string; shift: string; kind: HelpKind } | undefined {
  const place: PlaceTarget | undefined = map.places.byCode.get(code.startsWith("Shift") ? "Shift" : code);
  if (place && "action" in place) return { face: ACTIONS[place.action] ?? place.action, shift: "", kind: "fn" };
  // an F key with no place of its own may name a keypad key by its desktop keys (F1: Help)
  const named = !place && /^F\d+$/.test(code) ? map.byName.get(code) : undefined;
  const id = place ? place.key : named && "key" in named ? named.key : undefined;
  const key = id === undefined ? undefined : keyboard.byId.get(id);
  if (!key) return undefined;
  const text = keyText(key, named && "key" in named ? named.layer : undefined);
  return { ...text, kind: key.cls === "num" || key.id === "enter" || key.id === "bksp" ? "num" : "fn" };
}

/** The keyboard, row by row, as the table `map` reads it, with the caps `capOf` gives. */
export function keysModel(map: DesktopMap, capOf: (code: string) => string): HelpKey[][] {
  return ROWS.map((row) =>
    row.map(([code, w]): HelpKey => {
      if (code === "") return { code, w, cap: "", face: "", shift: "", kind: "gap" };
      const cap = FIXED[code] ?? (code.startsWith("Digit") ? code.slice(5) : capOf(code));
      const what = pressed(map, code) ?? { face: "", shift: "", kind: map.places.free.includes(code) ? "free" : "none" };
      return { code, w, cap, ...what, face: what.kind === "free" ? enDesk["desk.map.free"] : what.face };
    }),
  );
}
