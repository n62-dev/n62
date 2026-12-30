// SPDX-License-Identifier: GPL-3.0-or-later
// R1014: keys mode. A key of the keyboard presses the keypad key at its grid place (KeyboardEvent.code, R1013's place
// table), Shift + it the key's Shift layer, through the tap's path (HwTarget.onDesk, counted `hw:<code>`), so the line, a
// picked row, an app's list and a short sheet take it as a tap. With the decimal comma a typed `,` is the mark instead of
// its place's key (R1108). R1109: on the line a typed sign (SIGNS) types itself, whatever key it sits on. The digits and
// the numpad's digits stay digits by code;
// h j k l are the pad's arrows, and Shift + them (the arrows have no Shift layer) ⇤, Undo, Redo and ⇥. Named keys (Enter, Esc,
// ⌫, Del, the arrows, the numpad with Num Lock off), the unmapped keys, every chord and AltGr's characters keep their own
// path (entry/hwkeys.ts). A filtering sheet and a name prompt keep their letters as text. Tab switches the mode
// (input/deskMode.svelte.ts); Shift + Tab leaves the line (WCAG 2.1.2). The F row's places work in both modes. `?` in keys
// mode, on a code with no place, opens the keyboard help (R1016, keysHelp.ts).
// R1017: in a unit box the same places press the unit pad's cells (hwkeys.ts unitViewKey: the keypad follows the caret).
// Loaded with hwkeys.ts and MathLive: nothing here is in the start chunk.
import type { HwTarget } from "../entry/hwkeys.ts";
import { desk } from "../input/deskMode.svelte.ts";
import { desktop, LINE_ENDS, LINE_STEPS, type PlaceTarget } from "./desktopKeys.ts";
import { keyboard, type ActionBody, type Key, type Layer } from "./keyboard.ts";
import type { EscLast } from "./route.ts";

/** The round pad's keys: h j k l press them in their own layer, whatever Shift or Alpha is armed, as the arrows do. */
const PAD: ReadonlySet<string> = new Set(["up", "down", "left", "right"]);

/** R1109 (the owner, 2026-12-29): signs that type themselves on the line, not the key's place: a US board's Shift + 8 is *,
 *  not the 8 key's Shift layer (which keeps its Alt chord). `+`: a Swiss board's Shift + 1. */
const SIGNS: ReadonlySet<string> = new Set("*()^!%/=<>+");

/** R1109: the event's character is typed. Not an unshifted number-row key's (AZERTY's `(` on 5): that stays its digit. */
function typesSign(ev: KeyboardEvent): boolean {
  return SIGNS.has(ev.key) && (ev.shiftKey || !ev.code.startsWith("Digit"));
}

/** The Escape held now began in type mode: its auto-repeat never goes on to clear the line. */
let escInType = false;

/** Type mode's last step of Esc's chain: back to keys mode, wiping nothing. False: an app's line edited over its stored
 *  text, which comes back first (R261), as in keys mode. */
const toKeys: EscLast = (shell) => {
  if (shell.app !== null && shell.entryBase !== "" && shell.entryEdited) return false;
  desk.mode = "keys";
  return true;
};

/** The physical Escape's key in type mode: Esc's chain (route.ts escape) with `toKeys` in place of the clear. */
function escToKeys(): Key | undefined {
  const key = keyboard.byId.get("esc");
  return key && { ...key, actions: { primary: Object.assign({ last: toKeys }, key.actions.primary as ActionBody) } };
}

/** An F key of the places (F5, F7 to F12; F2 to F4 are the table's own desktop keys): U1 to U6, Shift + one their Shift
 *  slot, and the Units place. False (the browser's): Shift + F5. */
function fKey(ev: KeyboardEvent, place: PlaceTarget, tg: HwTarget): boolean {
  const as = `hw:${ev.code}`;
  if ("key" in place) {
    const key = keyboard.byId.get(place.key);
    if (key) tg.onDesk?.(as, key, ev.shiftKey ? "shift" : undefined, ev.repeat);
    return !!key;
  }
  if (place.action !== "units" || ev.shiftKey) return false;
  tg.shell?.closeSheet?.(); // an open sheet gives way, as to the bar's controls
  tg.shell?.goTo?.("units");
  tg.onDesk?.(as, null, undefined, ev.repeat);
  return true;
}

/** The keypad key at the place of `ev` and the layer it is pressed in (undefined: as a tap, an armed Shift or Alpha
 *  applies). `letter`: the letter the key types, which a sheet that takes letters reads instead (views/sheetKeys.ts): a
 *  key pressed while its code loads waits for it (R8) and is then still the letter. */
function placed(ev: KeyboardEvent, id: string, letter: string | undefined): readonly [Key, Layer | undefined] | undefined {
  const step = ev.shiftKey ? LINE_STEPS[id] : undefined; // (R1031: J and K with Shift)
  const key = keyboard.byId.get(step || (ev.shiftKey && LINE_ENDS[id]) || id);
  if (!key) return undefined;
  const layer = step ? "primary" : ev.shiftKey ? "shift" : PAD.has(id) ? "primary" : undefined;
  return [letter === undefined ? key : Object.assign({ typed: letter }, key), layer];
}

/** A name prompt or a filtering sheet takes letters as text. */
function typesText(tg: HwTarget): boolean {
  const level = tg.shell?.sheet?.level;
  return !!(tg.shell?.prompt || level?.filterable || level?.nameField);
}

/** A keydown that is no chord: what keys mode, the mode's two keys and the F row do with it. True: used here. `box`: in a
 *  unit box, which has no line to type a sign on (R1017: the pad's cells by place). */
export function keysModeKey(ev: KeyboardEvent, tg: HwTarget, box = false): boolean {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.getModifierState?.("AltGraph") || !tg.onDesk) return false;
  if (ev.key === "Tab") {
    // (Shift + Tab: kept from MathLive, so the browser moves the focus off the line)
    if (ev.shiftKey) return ev.stopPropagation(), false;
    if (!ev.repeat) desk.mode = desk.mode === "keys" ? "type" : "keys";
    tg.onDesk("hw:Tab", null, undefined, ev.repeat);
    return true;
  }
  if (ev.key === "Escape") {
    if (!ev.repeat) escInType = desk.mode === "type";
    const esc = desk.mode === "type" ? escToKeys() : undefined;
    if (esc) tg.onDesk("esc:hw", esc, "primary", ev.repeat);
    return !!esc || (ev.repeat && escInType); // (keys mode: the field's own Escape, the clear)
  }
  // R1016: the keyboard help again; on a code with a place, `?` leaves the key there (AZERTY: Shift + KeyM is Paste)
  if (ev.key === "?" && !desktop.places.byCode.has(ev.code) && desk.mode === "keys" && !typesText(tg)) {
    tg.onDesk(`hw:${ev.code}`, null, undefined, ev.repeat);
    if (!ev.repeat) globalThis.window?.dispatchEvent(new Event("n62keys")); // (keysHelp.ts listens: no import, no bytes in the unit view's graph)
    return true;
  }
  // R1108: with the decimal comma a typed `,` is the decimal mark (hwkeys.ts), the comma key's place or not
  if (tg.decimalComma && ev.key === ",") return false;
  const place = desktop.places.byCode.get(ev.code);
  if (!place) return false;
  if (!box && typesSign(ev)) return false; // R1109: typed below (hwkeys.ts)
  if (/^F\d/.test(ev.code)) return fKey(ev, place, tg);
  if (desk.mode !== "keys" || !("key" in place) || (ev.key.length !== 1 && ev.key !== "Dead")) return false;
  if (typesText(tg)) return false;
  const press = placed(ev, place.key, /^\p{L}$/u.test(ev.key) ? ev.key : undefined);
  if (press) tg.onDesk(`hw:${ev.code}`, press[0], press[1], ev.repeat);
  return !!press;
}
