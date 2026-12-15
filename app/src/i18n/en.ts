// SPDX-License-Identifier: GPL-3.0-or-later
// English strings. Every user-facing string of the app lives here (CLAUDE.md: i18n from the start).
import { enEngineShown } from "./enEngine.ts";

export const en = {
  ...enEngineShown,
  "view.home": "Home",
  "view.cas": "CAS",
  "view.units": "Units",
  "view.units.short": "Unit", // R1008: the bar's slot-2 pill (at most 4 letters, as an app's short)
  "key.shift": "shift",
  "key.alpha": "alpha",
  /** Help (R197): Shift + the ⚙ key, row 0, col 4 (R863). */
  "key.help": "Help",
  /** The face of row 0, col 4, Settings (R863): U+2699 U+FE0E, the text style ("Settings" does not fit the key at 360 px). */
  "key.gear": "⚙︎",
  /** The Settings sheet's title, and its name in Your keys. */
  "key.settings": "Settings",
  /** An empty user key (U1–U6, R15c): nothing set yet. */
  "key.user": "＋",
  "key.select": "Select",
  "key.deselect": "Deselect",
  "key.undo": "Undo",
  "key.redo": "Redo",
  "key.fmt": "Fmt",
  /** Shift + Fmt (R871): the Fmt key cycle's page (at most 8 characters). */
  "key.fmtSettings": "Cycle",
  "key.clear": "Clear",
  "key.sto": "Store",
  "key.emark": "ᴇ",
  "key.esc": "Esc",
  "key.del": "Del",
  "key.vars": "Vars",
  /** Shift + Vars (R725): the Chars sheet, Greek letters and an engineer's symbols. */
  "key.chars": "Chars",
  /** Shift + Select (R723): what a hold on the picked or last row's result copies. */
  "key.copy": "Copy",
  /** Shift + Deselect (R723): ☰ → Paste on a key. */
  "key.paste": "Paste",
  /** The Math key opens Find (R4a); its face says so (R802, owner 2026-11-20). The id `math` stays. */
  "key.math": "Find",
  "key.memory": "Mem",
  "key.tmpl": "Tmpl",
  "key.units": "Units",
  "key.base": "Base",
  "key.matrix": "Mat",
  "key.list": "List",
  "key.enter": "Enter",
  "key.eval": "Eval",
  "entry.label": "Entry line",
  "app.function": "Function",
  "app.solve": "Solve",
  "app.function.short": "Func",
  "app.solve.short": "Solv",
  "apps.loading": "Loading…",
  "view.symb": "Symb",
  "view.plot": "Plot",
  "view.num": "Num",
  "history.label": "History",
  "history.empty": "Type a calculation and press Enter.",
  "history.working": "Working…",
  "history.cancel": "Cancel",
  "history.cancelled": "Cancelled",
  /** R98: the note under the history after Clear history or Delete; Undo (or a tap on it) brings the rows back. */
  "history.cleared": "History cleared · Undo",
  "history.deleted": "Row deleted · Undo",
  /** R98: Clear or Delete found its Undo code missing (a chunk that will not load), so it removed nothing. */
  "history.notRemoved": "Not removed: restart the app",
  "mark.exact": "Exact: every digit shown is the value",
  "mark.warn": "Warning: fewer digits are confirmed than shown",
  "mark.approx": "Approximate: the digits shown are confirmed",
  "mark.noDigit": "⚠ no digit confirmed",
  /** R135: a result too long to draw (or one MathLive refuses): drawn in its place; Copy holds the text. */
  "render.tooLong": "Too long to draw ({size}): Copy holds it",
  "history.recall": "Use this entry again",
  "history.usesHome": "stored in Home",
  "history.usesCas": "stored in CAS",
  "history.usesUnits": "stored in Units",
  "history.settingReset": "An engine setting this changed was not kept",
  "history.unitDropped": "unit dropped: Home has no units",
  "history.unitDroppedUnits": "unit dropped: computed without units",
  /** R265: a recall of a row typed in the other angle mode ran in this one. */
  "history.angleNote": "Ran in {now}; typed in {was}",
  /** R836: a history row's input read aloud where it used Ans: the name and the value Ans had. */
  "history.ansValue": "Ans, {value}",
  "history.insert": "Put this result on the entry line",
  "error.syntax": "Syntax error",
  "error.engine": "The calculation failed",
  "error.ansTooLong": "Ans: the last result is too long to reuse (over 2 kB)",
  "error.ansFormula": "The last result is a formula: no value", // R347: a unit view's formula row has no value for Ans
  "engine.starting": "Starting the engine…",
  "engine.error": "The engine failed to start.",
  /** R284: the failure note's button (in the start chunk: it must show when the note's own chunk did not load). */
  "engine.reload": "Reload",
  "engine.safeStart": "Your stored definitions were not loaded because they stopped the engine; Memory lists them.",
  "settings.newer": "Data from a newer version: changes here are not kept",
  "mode.title": "Mode",
  "format.std": "Standard",
  "format.sci": "Scientific",
  "format.eng": "Engineering",
  "format.pfx": "Prefixes (k, M, µ …)",
  "flick.shiftLock": "⇧",
  "flick.capsLock": "A",
  "flick.lowerLock": "a",
  "status.place": "Place: {place}. Tap to open the apps list.",
  "status.places": "Home and slot 2",
  "status.slot": "{place}, slot 2",
  "status.bar": "Places and modes",
  "status.menu": "Menu",
  "status.fold": "Fold the keys",
  "status.angle.rad": "Angle: radians",
  "status.angle.deg": "Angle: degrees",
  /** R709: the `STD 12 ▾` chip, read in words (the walk heard "STD" and "12"); a tap opens Mode on Format. */
  "status.format": "Number format: {format}. Tap to choose.",
  "status.digits": "Significant digits: {digits}. Tap to choose.",
  /** R1039: the one button (Digits as their own button off, the default): the whole chip in words; a tap opens Mode on Format. */
  "status.chip": "Number format: {format}. Significant digits: {digits}. Tap to choose.",
  "status.modOff": "{mod} on. Double-tap to turn it off",
  "status.busy": "Working",
} as const;

export type MessageKey = keyof typeof en;
