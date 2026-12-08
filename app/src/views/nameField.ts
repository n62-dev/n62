// SPDX-License-Identifier: GPL-3.0-or-later
// R357 (docs/archive/name-rules.md section 1): a name field, the store sheet's filter and Vars', takes any defined name: a Latin or
// Greek letter first, then letters, Greek letters and digits; the subscript goes on the line (Shift + ␣, as there). Its refusals name
// the grammar with the parser's own line, so the sheet and Enter cannot differ. In Vars' chunk (the store sheet and Vars use it), with
// the registry; the sheet's model reads it through Level.nameField only.
import { isName, latexOf } from "../engine/nameRegistry.ts";
import { parseText } from "../i18n/enParser.ts";
import type { NameField } from "./sheet.svelte.ts";

/** The grammar's line for a text that is no name (`5`, `π`, `ΔT!`). */
export const notAName = (name: string): string => parseText("parse.notAName", { name });

const isDigit = (ch: string): boolean => ch.length === 1 && ch >= "0" && ch <= "9";

/** Why `ch` typed after `filter` makes no name: a digit in first place, or a letter that is no name's (π, ο, υ, ς, a Latin
 *  look-alike capital: GREEK_NAMES marks them `-`); undefined for anything else (a letter of a name, a digit after one, and the
 *  characters a list's filter takes besides, which keep their job). */
export function nameRefusal(filter: string, ch: string): string | undefined {
  if (isDigit(ch)) return filter === "" ? notAName(ch) : undefined;
  return /^\p{L}$/u.test(ch) && !isName(ch) ? notAName(filter + ch) : undefined;
}

/** The name field of the store sheet and Vars (Level.nameField). */
export const NAME_FIELD: NameField = { refuse: nameRefusal, latex: latexOf };
