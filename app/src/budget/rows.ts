// SPDX-License-Identifier: GPL-3.0-or-later
// R328 (the owner, 2026-11-15; mh-C1, variant A): the uncertainty sheet's rows under R327's head, each input's share of σ²
// as docs/archive/mockups/uncertainty-sheet.html sections 2 to 4 draw them: the input as typed (or the chip, the constant), its uᵢ
// in the result's unit, its % of σ², then one signed "second order" row last; the lines under them (over 100 %, rounded,
// or why there are no shares). Every number is G272's (budget/model.ts budgetOf); this module only words and places
// them. A unit row reads G273's terms (UnitRow.unc), a Home row G274's uncTerms (first order: no second-order row). Pure:
// views/uncSheet.ts and UncHead.svelte draw it, in the sheet's chunk with the model.
import { entryText } from "../clipboard/plaintext.ts";
import { ANS_KEY, type Chip } from "../input/chips.ts";
import { uncText } from "../i18n/enUnc.ts";
import { storedNameOf } from "../engine/ourNames.ts";
import { parseLatexInfo, type UnitsInfo } from "../input/parse.ts";
import { storedNames } from "../input/parseNames.ts";
import { END, nameTable, slotFormula, type SlotFormula } from "../input/unitFormula.ts";
import { typedName } from "../engine/nameRegistry.ts";
import { commaResult, type FmtMode } from "../state/displayMode.ts";
import type { HistoryItem } from "../state/session.svelte.ts";
import { sigmaShown } from "../state/sigmaLine.ts";
import type { UncWhy } from "../units/types.ts";
import { parseDecimal } from "../units/uncertainty.ts";
import { budgetOf, type BudgetInput, type BudgetReason, type BudgetRow, type BudgetShare } from "./model.ts";

/** R506: the symbol (LaTeX) and name of each basis leaf, as the Find index generator writes them (find/_gen/leaf-labels.json). */
export type LeafLabels = Readonly<Record<string, { sym: string; name: string }>>;

/** One row of the table: an input, or the second-order part (`second`). */
export interface ShareRow {
  id: string;
  /** The input as typed ("3.2 ± 0.1 m"), the chip's or constant's text, or "second order". */
  label: string;
  /** What the label stands for, under it: "result chip", "via μ₀, ε₀" (a basis leaf). */
  sub?: string;
  /** |∂f/∂xᵢ · uᵢ| at 2 significant digits in the result's unit; "" for the second-order row. */
  uy: string;
  /** "98.3 %", "< 0.1 %", "−4.2 %". */
  share: string;
  /** The bar under the share, its width in % of the cell: `over` ends it in a stripe (above 100 %), `neg` draws it from
   *  the right in the warn colour (a negative second order). */
  bar: { width: number; over?: true; neg?: true };
  /** The warn-coloured note of an input the model takes as independent (a result chip, a constant with no basis). */
  note?: string;
  second?: true;
}

export interface ShareTable {
  /** The column heads: Input, uᵢ, % of σ². */
  columns: readonly [string, string, string];
  rows: ShareRow[];
  /** The muted lines under the rows, or the one line that says why there are none. */
  lines: string[];
}

const LINE: Readonly<Record<BudgetReason, "unc.rows.jump" | "unc.rows.singular" | "unc.rows.firstOrderZero">> = {
  jump: "unc.rows.jump",
  singular: "unc.rows.singular",
  firstOrderZero: "unc.rows.firstOrderZero",
};

const isTerm = (x: unknown): x is { key?: string; t: string; uy: string } => {
  if (typeof x !== "object" || x === null) return false;
  const o = x as Record<string, unknown>;
  return typeof o["t"] === "string" && typeof o["uy"] === "string" && (o["key"] === undefined || typeof o["key"] === "string");
};

/** What the model is made from: a unit row's terms and second-order part (G273), else a Home row's terms (G274; G932: a
 *  Units store row is a Home run, so its terms are these). Both
 *  are read back unchecked from the history: a bad shape is no table. G556: a unit row with σ 0 has no budget, whatever
 *  terms it stored (a row from before G556 kept evalf's noise, μ₀·ε₀·c²'s 5E-80, as a term of 100 %). */
function inputOf(item: HistoryItem): (BudgetInput & { unit: string; home: boolean }) | null {
  const unc = item.units?.unc;
  if (unc && typeof unc.text === "string" && parseDecimal(unc.text)?.m === 0n) return null;
  const terms: unknown = unc && !item.units?.stored ? unc.terms : (item.uncTerms ?? alone(item));
  if (!Array.isArray(terms) || !terms.length || !terms.every(isTerm)) return null;
  if (unc && unc.second !== undefined && typeof unc.second !== "string") return null;
  const why: UncWhy | undefined = unc?.why;
  // a constant with no basis (G81): its chip has σ and no basis; it is taken as independent of the other terms
  const noBasis = Object.entries(item.chips ?? {})
    .filter(([k, c]) => k.startsWith("const:") && c.unc !== undefined && c.basis === undefined)
    .map(([k]) => k.slice("const:".length));
  return {
    terms,
    ...(unc?.second !== undefined ? { second: unc.second } : {}),
    ...(why ? { why } : {}),
    noBasis,
    unit: unc ? (item.units?.unit ?? "") : "",
    home: !unc,
  };
}

/** The chip keys of the line as the terms name them: `const:G` is G, `res:3` is pasr_3, `ans` is pasr_ans. */
const termKey = (chip: string): string | null =>
  chip.startsWith("const:") ? chip.slice("const:".length) : chip.startsWith("res:") ? `pasr_${chip.slice("res:".length)}` : chip === "ans" ? "pasr_ans" : null;

/** The one uncertain leaf (a nonzero σ) that the chips' bases name together, or null: some chip has no basis, or
 *  they name none or several. */
function oneLeaf(chips: readonly Chip[]): string | null {
  const leaves = new Set<string>();
  for (const c of chips) {
    if (c.basis === undefined || c.basisLeaves === undefined) return null;
    for (const [l, x] of Object.entries(c.basisLeaves)) {
      const u = parseDecimal(x.unc);
      if (!u) return null;
      if (u.m !== 0n) leaves.add(l);
    }
  }
  return leaves.size === 1 ? [...leaves][0]! : null;
}

/** A Home row with σ from one input alone: G274 keeps no terms for it (one input says nothing σ does not), so its one
 *  term is σ itself, t = σ² and uy = σ, keyed by the line's one chip with σ, or, where two or more chips with σ rest on
 *  one uncertain leaf alone (√(μ₀/ε₀): α), by that leaf, `pasl_<leaf>`; undefined for anything else (R551: a stored name
 *  alone is recorded with the run, host.ts, never guessed here from what the names hold now). */
function alone(item: HistoryItem): { key: string; t: string; uy: string }[] | undefined {
  const sigma = item.facts?.uncSigma;
  const d = typeof sigma === "string" ? parseDecimal(sigma) : null;
  const withSigma = Object.entries(item.chips ?? {}).filter(([, c]) => c.unc !== undefined);
  const leaf = withSigma.length > 1 ? oneLeaf(withSigma.map(([, c]) => c)) : null;
  const key = leaf !== null ? `pasl_${leaf}` : withSigma.length === 1 ? termKey(withSigma[0]![0]) : null;
  return d && key ? [{ key, t: `${d.m * d.m}E${2 * d.k}`, uy: sigma as string }] : undefined;
}

// ---- the labels: the inputs as the line holds them ----

type Tok = string;
/** LaTeX as tokens: a command (`\pm`, `\,`), a brace, or one character. */
const tokens = (latex: string): Tok[] => latex.match(/\\[A-Za-z]+|\\.|[\s\S]/g) ?? [];

/** The end of the braced group starting at `i` (its `{`), or `i` when there is none. */
function group(t: readonly Tok[], i: number): number {
  if (t[i] !== "{") return i;
  for (let d = 0, k = i; k < t.length; k++) {
    if (t[k] === "{") d++;
    else if (t[k] === "}" && --d === 0) return k + 1;
  }
  return t.length;
}

const SUPER: Readonly<Record<string, string>> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };

/** A piece of the line as plain text, as the head writes numbers: ± spaced, `ᴇ`, a unit's powers raised. */
function plain(latex: string, comma: boolean): string {
  const s = entryText(latex, { decimalComma: comma })
    .replace(/(\d)E/g, "$1ᴇ")
    // brackets go only as a pair: the `)` after `10^-7` may close the chip's own (F672)
    .replace(/\^(?:\((-?\d+)\)|(-?\d+))/g, (_, a?: string, b?: string) => [...(a ?? b ?? "")].map((c) => SUPER[c] ?? c).join(""));
  return s.replace(/\s*±\s*/g, " ± ");
}

/** R365 (ca-5): the unit LaTeX each slot of `f` drew in `drawn` (units/view.ts drawn: `f` with each prompt replaced by
 *  `\,` and its unit, the end slot's by `\to` and its unit, an empty one by nothing), by prompt id; {} when `drawn` is not
 *  that. The rest of the line is the same text in both, so it is matched as it stands. */
function slotUnits(f: SlotFormula, drawn: string): Record<string, string> {
  const esc = (x: string): string => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const ids: string[] = [];
  let pat = "^";
  let i = 0;
  for (const m of f.latex.matchAll(/\\to\\placeholder\[end\]\{\}|\\placeholder\[(\w+)\]\{\}/g)) {
    pat += esc(f.latex.slice(i, m.index)) + (m[1] === undefined ? "(\\\\to[\\s\\S]*|)" : "(\\\\,[\\s\\S]*?|)");
    ids.push(m[1] ?? END);
    i = m.index + m[0].length;
  }
  const m = new RegExp(`${pat}${esc(f.latex.slice(i))}$`).exec(drawn);
  return m ? Object.fromEntries(ids.map((id, k) => [id, m[k + 1] ?? ""])) : {};
}

/** Each typed ± of a unit row, in the order the parser reads them, the order of their terms (input/parseTables.ts
 *  UnitsInfo.typed, R365): the value ± σ as the line holds it (no brackets around them; a chip as σ by its text, R271;
 *  `± n %` with its %, R104), the sign the parser put inside it (−20 ± 0.5: parse.ts negate), and the unit its slot drew
 *  in the row's input. The line is parsed with the chips it ran with: Ans from `item.ans` (a unit row stores it there, not in
 *  `chips`: units/open.ts), and with the session's stored values `values` the view parsed with (units/view.ts request,
 *  userValuesOf: `\operatorname{rate}` is refused without them). Null when the line does not parse in units mode (a row
 *  stored before a refusal: 3 ± 0.1², R365). */
export function typedInputs(item: HistoryItem, comma: boolean, values?: ReadonlySet<string>): string[] | null {
  const names = (item.units?.slotNames ?? []).filter((n): n is string => typeof n === "string");
  const f = slotFormula(item.latex, true, nameTable(names));
  let typed: NonNullable<UnitsInfo["typed"]>;
  try {
    const chips = { ...nameTable(names), ...item.chips, ...(item.ans ? { [ANS_KEY]: item.ans } : {}) };
    typed = storedNames((registry) => parseLatexInfo(f.latex, { units: true, chips, registry, ...(values ? { userValues: values } : {}) })).units?.typed ?? [];
  } catch {
    return null;
  }
  const units = slotUnits(f, item.units?.input ?? "");
  return typed.map((t) => {
    const piece = f.latex.slice(t.from, t.to).replace(/\\%$/, "\\,\\%");
    return (t.neg ? "−" : "") + plain(piece + (t.slot !== undefined ? (units[t.slot] ?? "") : ""), comma);
  });
}

/** The text of the chip `macro{k}{…}` in the line (a result chip `\res`, a constant `\const`), or null. */
function chipText(latex: string, macro: string, k: string, comma: boolean): string | null {
  const t = tokens(latex);
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== macro) continue;
    const a = group(t, i + 1);
    const name = t.slice(i + 2, a - 1).join("");
    const b = group(t, a);
    if (name === k) return plain(t.slice(i, b).join(""), comma);
  }
  return null;
}

/** The result chips with σ in the line (`\\res{k}{…}`, `\\ans`), each once, in the order they first appear: the order
 *  of their inputs (units/build.ts uncertainValues, the parser writes the line left to right). */
function resultChips(item: HistoryItem, comma: boolean): string[] {
  const t = tokens(item.latex);
  const chips = item.chips ?? {};
  const seen = new Set<string>();
  const out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    const res = t[i] === "\\res";
    if (!res && t[i] !== "\\ans") continue;
    const a = res ? group(t, i + 1) : i + 1;
    const key = res ? `res:${t.slice(i + 2, a - 1).join("")}` : "ans";
    const b = res ? group(t, a) : a;
    if (chips[key]?.unc !== undefined && !seen.has(key)) {
      seen.add(key);
      out.push(plain(t.slice(i, b).join(""), comma));
    }
    i = b - 1;
  }
  return out;
}

/** The label of each term: a typed ± by its place among the typed ones, a result chip by its place among the line's
 *  chips with σ (a `pasr_` key's number is its run's, never read: decisions.md pass 199), a constant by its text in the
 *  line, a basis leaf by its symbol and name (R506: `leafLabels`, the index generator's table; the spaced id where it has
 *  none) with the constants that share it. */
function labels(item: HistoryItem, terms: readonly { key?: string }[], comma: boolean, values?: ReadonlySet<string>, leafLabels?: LeafLabels): { label: string; sub?: string }[] {
  const line = item.latex;
  const typed = (item.units ? typedInputs(item, comma, values) : null) ?? [];
  const results = resultChips(item, comma);
  let n = 0;
  let r = 0;
  return terms.map(({ key }) => {
    if (key === undefined) {
      n++;
      return { label: typed[n - 1] ?? uncText("unc.rows.typed", { n: String(n) }) };
    }
    if (key.startsWith("pasr_")) return { label: results[r++] ?? uncText("unc.rows.chip"), sub: uncText("unc.rows.chip") };
    const stored = storedNameOf(key);
    if (stored !== undefined) return { label: typedName(stored), sub: uncText("unc.rows.stored") }; // a stored name's σ (G371, R315), as typed (R260: e_ e, beta_ β)
    if (key.startsWith("pasl_")) {
      const leaf = key.slice("pasl_".length);
      const via = Object.entries(item.chips ?? {})
        .filter(([c, x]) => c.startsWith("const:") && x.basisLeaves !== undefined && leaf in x.basisLeaves)
        .map(([c]) => chipText(line, "\\const", c.slice("const:".length), comma) ?? c.slice("const:".length));
      const own = leafLabels?.[leaf];
      const shared = via.length ? uncText("unc.rows.via", { names: via.join(", ") }) : undefined;
      const sub = own ? [own.name, shared].filter(Boolean).join(" · ") : shared;
      return { label: own ? plain(own.sym, comma) : leaf.replace(/_/g, " "), ...(sub ? { sub } : {}) };
    }
    return { label: chipText(line, "\\const", key, comma) ?? key };
  });
}

// ---- the shares ----

function shareText(s: BudgetShare, comma: boolean): string {
  const num = (x: string): string => (comma ? x.replace(".", ",") : x).replace("-", "−");
  if (s.small) return uncText(s.share.startsWith("-") ? "unc.rows.smallNeg" : "unc.rows.small", { p: num(s.share) });
  return uncText("unc.sheet.percent", { p: num(s.share) });
}

/** The bar of a share, drawn only: a small share has none; every sum is the model's (BudgetShares.total). */
function bar(s: BudgetShare): ShareRow["bar"] {
  const v = s.small ? 0 : Number(s.share);
  if (v > 100) return { width: 100, over: true };
  if (v < 0) return { width: Math.min(-v, 100), neg: true };
  return { width: v };
}

const columns = (): ShareTable["columns"] => [uncText("unc.rows.input"), uncText("unc.rows.uy"), uncText("unc.rows.share")];

/** The rows of `item`'s sheet; null where the model gives no budget (no terms, σ 0, a term that is not a decimal).
 *  `values`: the session's stored values, as the unit view parsed the line with them (typedInputs). `leafLabels`: R506. */
export function uncRows(item: HistoryItem, comma: boolean, mode: FmtMode = "std", values?: ReadonlySet<string>, leafLabels?: LeafLabels): ShareTable | null {
  const input = inputOf(item);
  if (!input) return null;
  // the model sorts its rows and keeps each one's key: a typed ± (no key) gets its place as a key of ours, `#<i>`, which
  // is no chip and no constant, so the model's `independent` is the same as without it
  const at = (i: number): string => `#${i}`;
  const b = budgetOf({ ...input, terms: input.terms.map((x, i) => (x.key === undefined ? { ...x, key: at(i) } : x)) });
  if (b === null) return null;
  if ("reason" in b) return { columns: columns(), rows: [], lines: [uncText(LINE[b.reason])] };
  const names = labels(item, input.terms, comma, values, leafLabels);
  const nameOf = (r: BudgetRow): { label: string; sub?: string } => {
    const i = input.terms.findIndex((x, k) => (x.key ?? at(k)) === r.key);
    return names[i] ?? { label: r.key ?? "" };
  };
  const uy = (u: string): string => {
    const s = input.home ? (sigmaShown(u, mode, comma) ?? u) : comma ? commaResult(u, false) : u;
    return s.replace("E", "ᴇ") + (input.unit ? ` ${input.unit}` : "");
  };
  const rows: ShareRow[] = b.rows.map((r, i) => ({
    id: `in${i + 1}`,
    ...nameOf(r),
    uy: uy(r.uy),
    share: shareText(r, comma),
    bar: bar(r),
    ...(r.independent ? { note: uncText("unc.rows.independent") } : {}),
  }));
  if (b.second) rows.push({ id: "second", label: uncText("unc.rows.second"), uy: "", share: shareText(b.second, comma), bar: bar(b.second), second: true });
  const lines: string[] = [];
  if (b.over100) lines.push(uncText("unc.rows.over100"));
  if (b.rounded) lines.push(uncText("unc.rows.rounded", { p: (comma ? b.total.replace(".", ",") : b.total).replace("-", "−") }));
  return { columns: columns(), rows, lines };
}
