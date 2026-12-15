// SPDX-License-Identifier: GPL-3.0-or-later
// What counts as one press (R70; docs/04 section 5.2): a key tap, a flick (lock flicks too), a held ⌫ (once, when it goes
// down), a trackpad drag (once), a tap on the screen (a history row, a Find result, a chip, a menu item). Nothing is free.
// Pure, so the rules are unit-tested. R320: a lazy chunk with the counter (taps.svelte.ts names each press with them); the
// start chunk hands the raw press to state/tapsFront.svelte.ts, which holds `counted` and the screen-tap listener.

/** A finished touch on the keypad, as Keypad.svelte holds it (only what counting needs). */
export type FinishedTouch =
  | { kind: "pad"; key: { id: string } | undefined; steps: { count: number } }
  | { kind: "key"; key: { id: string } | undefined; flick: { state: "tap" | "up" | "down" | "cancelled" } }
  | { kind: "repeat" };

/** How many presses a touch is when the finger lifts. A repeating key (⌫) counts once at touch-down, so 0 here. */
export function touchPresses(g: FinishedTouch): 0 | 1 {
  if (g.kind === "pad") return g.steps.count > 0 || g.key !== undefined ? 1 : 0;
  if (g.kind === "key") return g.key !== undefined && g.flick.state !== "cancelled" ? 1 : 0;
  return 0;
}

/** The key and layer of a finished touch, for the per-key counts (R127; a count name is "<key id>:<layer>", and a hardware
 *  key's layer is hw): "<key id>:<layer>" with the layer the pad shows for
 *  a tap (Alpha over Shift) and up or down for a flick; a trackpad drag is "trackpad:drag". Undefined where
 *  `touchPresses` is 0. */
export function touchKey(g: FinishedTouch, layer: { shift: boolean; alpha: boolean }): string | undefined {
  if (g.kind === "repeat") return undefined;
  if (g.kind === "pad" && g.steps.count > 0) return "trackpad:drag";
  const st = g.kind === "key" ? g.flick.state : "tap";
  return g.key && st !== "cancelled" ? `${g.key.id}:${st === "tap" ? (layer.alpha ? "alpha" : layer.shift ? "shift" : "primary") : st}` : undefined;
}

/** The count name of a hardware key that is no keypad key (R127): `hw:letter`, `hw:symbol`, `hw:dead`, `hw:other`; and `hw:name` (R198, hwkeys.ts), a
 *  function's name typed before `(`, counted apart from the ( ) key's `paren:hw`. A key the
 *  desktop table adds (R131: an Alt chord, Home, F1, `{`) counts apart from these four as `hw:<desktop name>` (hw:Alt+S,
 *  hw:Home), so the removal test reads the table's own presses; a hardware key R31, R45 or R119 had before the table and
 *  that runs a keypad key, Enter and Esc included, is "<key id>:hw". (desktopKeys.test.ts: no desktop name is a kind.)
 *  R1014: a keys-mode press, Tab and F5 to F12 count as `hw:<KeyboardEvent.code>` (hw:KeyA). */
export const HW_KINDS = ["letter", "symbol", "dead", "other"] as const;
export type HwKind = (typeof HW_KINDS)[number];
export const hwKind = (kind: HwKind): string => `hw:${kind}`;

/** What a finger can tap on the screen outside the keypad. */
const TAPPABLE = "button, [role^=menuitem], [role=button]";
const KEYPAD = "[data-key], [data-trackpad]";

/** Whether a click is a screen tap that counts: on a button or a row, and not on a keypad key (its gesture counts it). */
export function isScreenTap(target: { closest(selector: string): unknown } | null): boolean {
  if (target === null) return false;
  return target.closest(TAPPABLE) !== null && target.closest(KEYPAD) === null;
}

/** What a screen tap hit, as the count's kind (R127): a menu row's `data-count` (its own kind, R92: units-const,
 *  units-tools; else "row"), else button. */
export function screenKind(target: { closest(selector: string): unknown }): string {
  return `screen:${(target.closest("[data-count]") as { dataset: { count: string } } | null)?.dataset.count ?? "button"}`;
}

/** A screen tap's count name, or undefined when the event is no counted tap (tapsFront.svelte.ts listens): a click on a
 *  button or a row that is no keypad key; a touchend only when its control cancelled it (R159f1: no click follows). */
export function screenTapKind(ev: { type: string; target: unknown; defaultPrevented: boolean }): string | undefined {
  const el = ev.target as { closest(selector: string): unknown } | null;
  return (ev.type === "click" || ev.defaultPrevented) && typeof el?.closest === "function" && isScreenTap(el) ? screenKind(el) : undefined;
}
