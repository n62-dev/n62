// SPDX-License-Identifier: GPL-3.0-or-later
// R357 (docs/archive/name-rules.md section 1): a name field, the store sheet's filter and Vars', takes any defined name: a Latin or
// Greek letter first, then letters, Greek letters and digits; the subscript goes on the line (Shift + ␣, as there). Its refusals name
// the grammar with the parser's own line, so the sheet and Enter cannot differ. In Vars' chunk (the store sheet and Vars use it), with
// the registry; the sheet's model and Shift + 9's palette over the field (tmplSheet.ts openNamePalette) read it through
// Level.nameField only, so it joins no chunk of theirs.
import { displayOfGroup, isName, latexOf } from "../engine/nameRegistry.ts";
import { parseText } from "../i18n/enParser.ts";
import type { PaletteItem } from "../keyboard/keyboard.ts";
import type { NameField } from "./sheet.svelte.ts";

/** The grammar's line for a text that is no name (`5`, `π`, `ΔT!`). */
export const notAName = (name: string): string => parseText("parse.notAName", { name });

const isDigit = (ch: string): boolean => ch.length === 1 && ch >= "0" && ch <= "9";

/** Why `ch` typed after `filter` makes no name: a digit in first place, or a letter that is no name's (π, ο, ς, a Latin
 *  look-alike capital: GREEK_NAMES marks them `-`); undefined for anything else (a letter of a name, a digit after one, and the
 *  characters a list's filter takes besides, which keep their job). `text` (R1078): a hardware keyboard's character, which is
 *  only itself: one that is no letter or digit is refused too. */
export function nameRefusal(filter: string, ch: string, text = false): string | undefined {
  if (text && !/^[\p{L}\p{Nd}]$/u.test(ch)) return notAName(filter + ch);
  if (isDigit(ch)) return filter === "" ? notAName(ch) : undefined;
  return /^\p{L}$/u.test(ch) && !isName(ch) ? notAName(filter + ch) : undefined;
}

/** The symbols of Shift + 9's palette that are no letter, as the line writes them in the grammar's refusal (`ΔT! is not a name`). */
const GLYPHS: Readonly<Record<string, string>> = { fact: "!", arrow: "→", inf: "∞", deg: "°", minute: "′", second: "″", amp: "&", aring: "Å", percent: "%" };

/** The Greek letter a palette cell types (`\Delta` Δ, `\varepsilon` ε), undefined for a cell that is no letter (!, °, ∞). */
export function cellLetter(cell: PaletteItem): string | undefined {
  const m = /^\\([A-Za-z]+)$/.exec(cell.action.latex);
  return (m && displayOfGroup([{ t: "cmd", v: m[1] as string }])) || undefined;
}

/** Shift + 9's pick in a name field: the letter it types after `filter`, or the grammar's line (any cell that is no letter, or a letter
 *  no name takes). */
export function cellPick(filter: string, cell: PaletteItem): { ch: string } | { why: string } {
  const ch = cellLetter(cell);
  const why = ch === undefined ? notAName(filter + (GLYPHS[cell.id] ?? cell.id)) : nameRefusal(filter, ch);
  return why === undefined ? { ch: ch as string } : { why };
}

/** The name field of the store sheet and Vars (Level.nameField). */
export const NAME_FIELD: NameField = { refuse: nameRefusal, latex: latexOf, pick: cellPick };
