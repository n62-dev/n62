// SPDX-License-Identifier: GPL-3.0-or-later
// R923: the unit view's keys as a table (docs/04 5.5), as a sheet's are (views/sheetKeys.ts sheetJob): what a key that is no pad
// cell (UnitPad.route hands it to `unitPad.other`) does while the view is up. units/open.ts acts on the verdict; this file only
// classifies, so every key is in the table (units/layer.test.ts) and a new one is classified here or dead.
import type { Key, Special } from "../keyboard/keyboard.ts";
import type { Mods } from "../keyboard/route.ts";

/** Store ▶'s LaTeX (Shift + ᴇ, spec/keyboard.yaml). */
const STORE_ARROW = "\\blacktriangleright";

/** Keys that change place: the unit view closes first, then they do their job. Settings and Mode are none (R838): their
 *  sheet opens over the view, which stays as it is. */
const PLACES: readonly (string | undefined)[] = ["home", "cas", "switch", "apps", "slot", "symb", "plot", "num"];

/** The verdict on a key. `pass`: not the view's (a sheet over it, Settings, Mode): the key does its job and the view stays;
 *  `leave`: the view closes, then the key does its job; the rest are the view's own (◀ ▶ ▼ ▲ between slots and the alternatives,
 *  Esc, Clear R896, Undo and Redo, Store ▶ R353, Paste refused R895, Copy R797, ☰ R862, Help R870, the uncertainty sheet R327);
 *  `dead`: any other key, the dead press. */
export type UnitJob =
  | "pass" | "leave" | "left" | "right" | "down" | "up" | "esc" | "clear" | "undo" | "redo"
  | "store" | "paste" | "copy" | "menu" | "help" | "uncertainty" | "dead";

/** The MathLive commands the view reads (own keys only: a command name is any string, `toString` included). */
const CMDS: Readonly<Record<string, UnitJob>> = { moveToPreviousChar: "left", moveToNextChar: "right", moveDown: "down", moveUp: "up", undo: "undo", redo: "redo" };
/** The specials that are the view's own: the verdict is the special's name (the unit chunk is at its size pin). */
const OWN: readonly (Special | undefined)[] = ["esc", "clear", "paste", "copy", "menu", "help", "uncertainty"] satisfies readonly UnitJob[];

/** The action of a key that is no cell, in the layer it was pressed in (keyboard.ts actionFor; Alpha falls back to the tap). */
export function layerAction(key: Key, mods: Mods): Key["actions"]["primary"] {
  const a = key.actions;
  return mods.alpha ? (a.alpha ?? a.primary) : mods.shift ? a.shift : a.primary;
}

/** What the key's action `a` does in the unit view; `sheetOpen`: a sheet is over the view (it takes the keys, as over the cells). */
export function unitJob(a: Key["actions"]["primary"], sheetOpen: boolean): UnitJob {
  const sp = a?.kind === "special" ? a.name : undefined;
  if (sheetOpen || sp === "settings" || sp === "mode") return "pass";
  if (PLACES.includes(sp)) return "leave";
  if (a?.kind === "cmd") return (Object.hasOwn(CMDS, a.name) && CMDS[a.name]) || "dead";
  if (a?.kind === "insert" && a.latex === STORE_ARROW) return "store";
  return OWN.includes(sp) ? (sp as UnitJob) : "dead"; // (an OWN name is a UnitJob: `satisfies` above)
}
