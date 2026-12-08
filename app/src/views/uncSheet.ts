// SPDX-License-Identifier: GPL-3.0-or-later
// R327 (the owner, 2026-11-15): the uncertainty sheet, opened by Shift + 1 (keyboard/route.ts) on a row with σ (hasSigma):
// its head as the mockup draws it (docs/archive/mockups/uncertainty-sheet.html sections 3 and 4): the result it explains with its
// mark, the short form "39.5(12)", the standard uncertainty σ, U = 2σ (k = 2) and relative σ, and the ⚠ line of a σ first
// order does not hold for. A unit row reads G273's fields (U from the unrounded σ, never 2 × the shown σ); a Home row its
// σ facts as the σ line does (state/sigmaLine.ts) and its value for relative σ and the short form (units/uncertainty.ts).
// R328: under the head the inputs' rows, each one's share of σ² (budget/rows.ts, G272's model), as the sheet's items, so
// ▲ ▼ move the highlight over them and a pick keeps the sheet open. A chunk of its own with the model, loaded by the key; a
// row without σ is a dead press from here, so the start chunk carries only the key's import.
import type { HistoryItem } from "../state/session.svelte.ts";
import type { RouteCtx } from "../keyboard/route.ts";
import { decimalToString, isZero } from "../engine/format.ts";
import { uncText } from "../i18n/enUnc.ts";
import { unitText } from "../i18n/enUnits.ts";
import { commaResult, modeOf, withSigmaText, type FmtMode } from "../state/displayMode.ts";
import { expandedSigmaText, sigmaText } from "../state/sigmaLine.ts";
import { shownDigits } from "../state/sigmaDigits.ts";
import { digitsToSigma, relativeSigma, shortForm } from "../units/uncertainty.ts";
import type { UncWhy } from "../units/types.ts";
import type { MenuItem } from "../apps/types.ts";
import { uncRows, type LeafLabels, type ShareTable } from "../budget/rows.ts";
import { userValuesOf } from "../input/latex-to-giac.ts";

// R506f1: a leaf's symbol and name, 16 entries (not the Find index). A glob, not an import: on a tree without the generated
// file (typecheck and npm test before npm run index) it matches nothing, the table is empty and a leaf keeps its spaced id.
const found = import.meta.glob<LeafLabels>("../find/_gen/leaf-labels.json", { eager: true, import: "default" });
export const leafLabels: LeafLabels = Object.values(found)[0] ?? {};

/** A row "with σ": a finished Home row whose facts carry σ and its digits (the σ line's own test, state/sigmaLine.ts), or a
 *  unit row with σ (UnitRow.unc). */
export const hasSigma = (item: HistoryItem | undefined): item is HistoryItem =>
  item?.status === "done" && (item.units?.unc !== undefined || (item.facts?.uncSigma !== undefined && item.facts.uncDigits !== undefined));

/** What the head reads besides the row: its mark and number as the history draws them, its notation and digits. */
export interface HeadCtx {
  /** The row's mark (≈, ⚠; "" for none). */
  mark: string;
  /** The number as the row draws it, without ± σ and the unit. */
  shown: string;
  mode: FmtMode;
  comma: boolean;
  /** The digits the result was worked out at: the short form never shows more. */
  digits: number;
}

/** One line of the head: σ, U or relative σ. */
export interface HeadRow {
  id: "sigma" | "expanded" | "relative";
  label: string;
  value: string;
}

/** The sheet's head (views/UncHead.svelte draws it). */
export interface UncHead {
  title: string;
  /** The result it explains, with its mark: "≈ 39.488 m²". */
  of: string;
  mark: string;
  /** The short form with the unit, "39.5(12) m²"; null where the value's digits do not reach σ's last place. */
  short: string | null;
  rows: HeadRow[];
  /** "⚠ the interval reaches a jump" (G41's reason), or null. */
  warn: string | null;
  /** R328: the inputs' rows under the head and the lines under them; absent or null: none (no terms stored, σ 0). */
  table?: ShareTable | null;
}

const WHY: Readonly<Record<UncWhy, "units.why.order2" | "units.why.singular" | "units.why.jump">> = {
  order2: "units.why.order2",
  singular: "units.why.singular",
  jump: "units.why.jump",
};

/** The head of a row with σ; null for a row without (the key is then a dead press). */
export function uncHead(item: HistoryItem, ctx: HeadCtx): UncHead | null {
  if (!hasSigma(item)) return null;
  const num = (s: string): string => (ctx.comma ? commaResult(s, false) : s).replace("E", "ᴇ");
  const re = item.value?.re;
  const real = item.value !== undefined && isZero(item.value.im);
  const zero = real && re !== undefined && isZero(re);
  const unc = item.units?.unc;
  let sigma: string | null, u: string | null, rel: string | null, short: string | null;
  let unit = "";
  // R327f1: the digits the short form (and a unit row's ± text) shows: the value to σ's last place
  let digits: number | null = null;
  if (unc) {
    unit = item.units?.unit ? ` ${item.units.unit}` : "";
    [sigma, u, rel, short] = [num(unc.text), unc.expanded === undefined ? null : num(unc.expanded), unc.relative ?? null, unc.short === undefined ? null : num(unc.short)];
    digits = shownDigits(unc);
  } else {
    const s = item.facts?.uncSigma as string; // (hasSigma)
    const v = real && re ? decimalToString(re) : null;
    [sigma, u] = [sigmaText(item.facts, ctx.mode, ctx.comma), expandedSigmaText(item.facts, ctx.mode, ctx.comma)];
    rel = v === null ? null : relativeSigma(v, s);
    const sf = v === null ? null : shortForm(v, s, ctx.digits);
    short = sf === null ? null : num(sf);
    digits = sf === null || v === null ? null : digitsToSigma(v, s);
  }
  const rows: HeadRow[] = [];
  if (sigma !== null) rows.push({ id: "sigma", label: uncText("unc.sheet.sigma"), value: sigma + unit });
  if (u !== null) rows.push({ id: "expanded", label: uncText("unc.sheet.expanded"), value: uncText("unc.sheet.u", { u: u + unit }) });
  const relText = rel !== null ? uncText("unc.sheet.percent", { p: ctx.comma ? commaResult(rel, false) : rel }) : zero ? uncText("unc.sheet.zero") : null;
  if (relText !== null) rows.push({ id: "relative", label: uncText("unc.sheet.relative"), value: relText });
  const why = unc?.why;
  // R327f1: ⚠ when those digits are more than the value has confirmed, whatever the digits setting gave the row
  const rd = item.facts?.reliableDigits;
  const mark = ctx.mark !== "" && ctx.mark !== "⚠" && withSigmaText({ mark: "≈" }, rd, digits)?.mark === "⚠" ? "⚠" : ctx.mark;
  return {
    title: uncText("unc.sheet"),
    of: [mark, ctx.shown + unit].filter(Boolean).join(" "),
    mark,
    short: short === null ? null : short + unit,
    rows,
    warn: why ? `⚠ ${unitText(WHY[why])}` : null,
  };
}

/** R505: the sheet as plain text, for a report or a lab book: the title with the result and the short form, each head row as
 *  `label: value`, then the table, its columns joined by ` | ` (a row's sub and note in brackets after its label), then the
 *  lines under it. Every string is the one the sheet draws; no table (or no rows) leaves the head and the table's one line. */
export function uncCopyText(head: UncHead, table: ShareTable | null | undefined): string {
  const out = [head.short === null ? `${head.title}: ${head.of}` : `${head.title}: ${head.of}  (${head.short})`];
  for (const r of head.rows) out.push(`${r.label}: ${r.value}`);
  if (head.warn) out.push(head.warn);
  if (table?.rows.length) {
    out.push(table.columns.join(" | "));
    for (const r of table.rows) {
      const label = [r.label, r.sub, r.note].filter(Boolean).map((x, i) => (i ? `(${x})` : x)).join(" ");
      out.push(`${label} |${r.uy ? ` ${r.uy}` : ""} | ${r.share}`); // an empty uᵢ (second order) leaves ` | | `
    }
  }
  if (table) out.push(...table.lines);
  return out.join("\n");
}

/** Open the sheet of `item` over the view (Esc closes it); no row, or one without σ, is a dead press. */
export function showUncertainty(c: RouteCtx, item: HistoryItem | undefined): void {
  if (!hasSigma(item)) return c.dead();
  const s = c.session;
  const { units: _, ...bare } = item; // (the number alone: the head puts the unit after it)
  const head = uncHead(item, {
    mark: s.mark(item)?.mark ?? "",
    shown: s.display(bare).text,
    mode: modeOf(item, s.settings) ?? s.settings.format,
    comma: s.decimalComma,
    digits: item.digits ?? s.settings.digits,
  });
  if (!head) return c.dead();
  // the stored values the unit view parsed the line with (units/open.ts values), so a typed ± beside one keeps its label
  const table = uncRows(item, s.decimalComma, modeOf(item, s.settings) ?? s.settings.format, userValuesOf(s.userNames), leafLabels);
  // each row an item: ▲ ▼ and its digit highlight it, a pick keeps the sheet open; read aloud as label, uᵢ, share
  const items: MenuItem[] = (table?.rows ?? []).map((r) => ({ id: r.id, label: [r.label, r.uy, r.share].filter(Boolean).join(", "), keep: true }));
  // R505: the last item copies the sheet as plain text and the sheet stays open (counted, no press: event:unc-copy)
  const text = uncCopyText(head, table);
  items.push({
    id: "copy",
    label: uncText("unc.copy"),
    keep: true,
    run: () => {
      void s.taps.load().then((t) => t?.event("unc-copy")); // R505 (R361's event, as an app's)
      void c.shell.clip?.copyRaw(text);
    },
  });
  c.shell.showMenu(head.title, items, { remember: false, filterable: false, unc: { ...head, table } });
}
