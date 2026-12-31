// SPDX-License-Identifier: GPL-3.0-or-later
// R1122: `^` is a dead key on the default German and Swiss German layouts: its keydown has `key: "Dead"` and no
// character. Keys mode pressed the key at its place (German: Fmt) and type mode lost it, so `2^10` typed 210. The layout
// map says which dead key it is: the `^` is typed as one (R1109's path, hwkeys.ts), on any place (French BÉPO: KeyY).
// Where the event does not say (no map, as in Firefox, Safari and Android's WebView; a shifted dead key, as US
// International's) it is a dead press; keys mode still presses a letter's place (R1014). Another accent's dead key is as
// before. The system may go on holding the dead key, so the next key, and a composition, give no second `^` and no accent
// (field.ts drops the composition).
// Loaded with hwkeys.ts: nothing here is in the start chunk.
import type { HwTarget } from "./hwkeys.ts";
import { desk } from "../input/deskMode.svelte.ts";
import { layoutSign } from "../keyboard/desktopKeys.ts";

/** A dead `^` as the layout maps write it: the ASCII caret, the modifier letter, the combining mark. */
const CARETS: ReadonlySet<string> = new Set(["^", "\u02C6", "\u0302"]);
/** Keys that are no press of their own: the dead key may still be held after them. */
const MODIFIERS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Fn"]);
const SUPERSCRIPTS: ReadonlySet<string> = new Set("\u2070\u00B9\u00B2\u00B3\u2074\u2075\u2076\u2077\u2078\u2079");

/** Whether `ev` is the key after a typed dead `^`, which the system may still hold. It is the only one: the hold ends
 *  here, or with the composition that a composing keydown belongs to (field.ts). */
export function afterDeadCaret(ev: KeyboardEvent, tg: HwTarget): boolean {
  if (!tg.deadHeld || MODIFIERS.has(ev.key)) return false;
  if (!ev.isComposing) tg.deadHeld = false;
  return true;
}

/** What the held dead key leaves of the next key's character: nothing for its own `^` and for the Space that asks for
 *  the sign alone, the plain letter of `ê`, the digit of `²`. */
function plain(ch: string): string {
  if (ch === " " || CARETS.has(ch)) return "";
  const [base = ch, mark] = ch.normalize("NFKD");
  return mark === "\u0302" || SUPERSCRIPTS.has(ch) ? base : ch;
}

/** A keydown on the line that is no chord and under no sheet or name prompt (`line`), before anything else reads it:
 *  `^` for a dead `^`, else the character to go on with (`ch`, without a held accent); true: used up here. */
export function deadCaret(ev: KeyboardEvent, ch: string, held: boolean, line: boolean, tg: HwTarget): string | true {
  if (line && ev.key === "Dead" && !ev.getModifierState?.("AltGraph")) {
    const sign = ev.shiftKey ? undefined : layoutSign(ev.code);
    if (sign !== undefined && CARETS.has(sign)) {
      tg.deadHeld = true;
      return ev.repeat ? true : "^"; // (one press, one ^)
    }
    // another accent, or a letter's place in keys mode, is as before; an unnamed dead key may be a ^
    if (sign !== undefined || (ev.code.startsWith("Key") && desk.mode === "keys")) return ch;
    return tg.onDead(ev.repeat), true;
  }
  const left = held ? plain(ch) : ch;
  if (left !== "") return left;
  tg.onPress(ev.repeat);
  return true;
}
