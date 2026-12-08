// SPDX-License-Identifier: GPL-3.0-or-later
// R357: Shift + 9 in a name field (the store sheet, Vars when it is open): the symbols palette (spec/keyboard.yaml `symbols:`) as a
// level over the sheet. A Greek letter's pick types the letter into the name, in any place the grammar allows, and the sheet goes back
// to the name; every other pick types nothing, and the palette's line names the grammar. A chunk of its own (sheetKeys.ts imports it at
// the press), with the palettes.
import type { MenuItem } from "../apps/types.ts";
import { displayOfGroup } from "../engine/nameRegistry.ts";
import type { PaletteItem } from "../keyboard/keyboard.ts";
import { paletteText, symbols } from "../keyboard/shiftPalettes.ts";
import type { RouteCtx } from "../keyboard/route.ts";
import { notAName } from "./nameField.ts";
import type { Level, Sheet } from "./sheet.svelte.ts";
import { paletteItems } from "./tmplSheet.ts";

/** The symbols that are no letter, as the line writes them in the grammar's refusal (`ΔT! is not a name`). */
const GLYPHS: Readonly<Record<string, string>> = { fact: "!", arrow: "→", inf: "∞", deg: "°", minute: "′", second: "″", amp: "&", aring: "Å", percent: "%" };

/** The Greek letter a cell types (`\Delta` Δ, `\varepsilon` ε), undefined for a cell that is no letter (!, °, ∞). */
export function cellLetter(cell: PaletteItem): string | undefined {
  const m = /^\\([A-Za-z]+)$/.exec(cell.action.latex);
  const ch = m ? displayOfGroup([{ t: "cmd", v: m[1] as string }]) : undefined;
  return ch === "" ? undefined : ch;
}

/** Opens the palette over `field` (the name field the press landed in), unless the sheet moved on meanwhile (a dead press then). */
export function openNamePalette(c: RouteCtx, sheet: Sheet, field: Level): void {
  const rule = field.nameField;
  if (c.shell.sheet !== sheet || sheet.level !== field || !rule) return c.dead();
  const pick = (cell: PaletteItem): void => {
    const ch = cellLetter(cell);
    const why = ch === undefined ? notAName(field.filter + (GLYPHS[cell.id] ?? paletteText(`sym.${cell.id}`))) : rule.refuse(field.filter, ch);
    if (why !== undefined) {
      sheet.level.said = why;
      return c.dead();
    }
    sheet.back();
    field.type(ch as string);
  };
  const items = (): MenuItem[] => paletteItems(symbols.items, pick, (id) => paletteText(`sym.${id}`)).map((it) => ({ ...it, keep: true as const }));
  sheet.openGrid("sym", paletteText("sym.title"), items, symbols.columns);
}
