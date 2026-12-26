// SPDX-License-Identifier: GPL-3.0-or-later
// A Num cell and the trace y as text (split from app.svelte.ts by R1073).
// R1073 (F607; owner, 2026-12-24): a cell is a number or says why not, never Giac's print. An answer with no `value` and
// no kind (G365) is no number: a free name's symbols, a list. A value with a unit has no `value` either and keeps its
// print. Which names a slot reads, and why one gives nothing, is the engine's answer (stored.ts).
import { confirmedText } from "../../calc/shown.ts";
import { numberSource } from "../../clipboard/source.ts";
import type { CopySource, TextOptions } from "../../clipboard/text.ts";
import { numText } from "../../i18n/enNum.ts";
import type { Cell } from "./engineApi.ts";
import type { NameRead } from "./stored.ts";

/** The cell's text before the decimal mark is applied. */
export function cellText(c: Cell | undefined, settings: Parameters<typeof confirmedText>[1]): string {
  if (!c) return "…";
  if (!c.ok) return numText("function.undefined");
  if (c.noNumber) return numText("num.cellNotNumber");
  // a pole or an undefined value: NaN, as the reference's Num view and Signed area show it (G2 items 19, 22); G365: from
  // the engine's kind, never Giac's print
  if (c.kind) return numText("function.nan");
  return c.value ? (confirmedText(c, settings) ?? c.display) : c.display;
}

/** The cell's text in the CSV table and on Copy: a value in full, "" for a cell that gives none. */
export function csvCell(c: Cell | undefined, copyFull: (i: CopySource, o?: TextOptions) => string | undefined, o: TextOptions, mark: (s: string) => string): string {
  if (!c || !c.ok || c.noNumber) return "";
  if (c.kind) return "NaN";
  return copyFull(numberSource(c.display, c), o) ?? mark(c.display);
}

/** `c` is an answer that may be no number: the names its slot reads are asked before it is shown. */
export function maybeNoNumber(c: Cell | undefined): boolean {
  return c?.ok === true && !c.value && !c.kind;
}

/** `c` as shown, for a slot that reads the names `uses`, as read in `reads`: marked when it is no number. */
export function judged(c: Cell, uses: readonly string[] | undefined, reads: ReadonlyMap<string, NameRead>): Cell {
  if (!maybeNoNumber(c)) return c;
  const read = (uses ?? []).map((n) => reads.get(n));
  const quantity = read.some((r) => r && "value" in r && r.unit) && !read.some((r) => r && "why" in r);
  return quantity ? c : { ...c, noNumber: true };
}

/** Under the Num table: one line per name that gives a column (`slots`, its cached rows in `cache`) no number, each name
 *  once. A scroll keeps the rows, so the lines do not come and go with the rows on screen. */
export function numNotes(
  slots: readonly number[],
  cache: ReadonlyMap<string, readonly Cell[]>,
  compiled: readonly { uses?: readonly string[] }[],
  reads: ReadonlyMap<string, NameRead>,
): string[] {
  const rows = [...cache.values()];
  const uses = slots.filter((_, c) => rows.some((row) => row[c]?.noNumber)).flatMap((i) => compiled[i]?.uses ?? []);
  return [...new Set(uses)].flatMap((name) => {
    const r = reads.get(name);
    return r && "why" in r ? [numText("num.nameNot", { name, why: numText(r.why === "notReal" ? "plot.whyNotReal" : "plot.whyNoValue") })] : [];
  });
}
