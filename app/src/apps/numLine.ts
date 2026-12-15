// SPDX-License-Identifier: GPL-3.0-or-later
// R367: a Num value line (a Solve known, Function's Start and Step) through Home's path: a plain number as it was typed,
// else the line as Home reads it (an expression, Ans, a stored name) evaluated by Calc.home, kept as Home keeps a result:
// its exact text (`2*pi*50`, `1/3`) or every digit, and its facts. A value that is no real number is refused (undefined),
// as is one with a unit or a ± (Solve has neither yet: docs/archive/r-solveunits.md section 6).
import type { CalcSettings, HomeOutcome, ValueFacts } from "../calc/port.ts";
import { isWarned } from "../calc/shown.ts";
import { confirmedOptions, decimalToString, DECIMAL_KEEP, formatReal, isZero, roundSignificant, toText, trimZeros, type DecimalValue } from "../engine/format.ts";
import type { ChipFactsTable } from "../engine/chipFacts.ts";
import { storedEntry } from "../input/entry.ts";
import { ANS_KEY, type Chip, type ChipTable } from "../input/chips.ts";
import { parseDec, plainNumber, type Dec } from "./decimal.ts";
import type { AppHost } from "./types.ts";

export interface LineValue {
  /** The value as a plain decimal at the digits setting (STD), only its confirmed digits, as Home draws it (Solve's `values`). */
  shown: string;
  /** Every confirmed digit the engine kept (40 at most), as a plain decimal, as Copy writes it: Function's Start and Step. */
  decimal: string;
  /** What the engine takes: the exact text Home keeps (`2*pi*50`, `1/3`, `4700`) or every confirmed digit. */
  text: string;
  facts: ValueFacts;
  /** The line was no plain number (an expression, Ans, a name): `event:known-expr` counts it. */
  expr: boolean;
  /** R367f2: Home draws it with ⚠ (fewer digits confirmed than the settings show, or unchecked): Solve's row carries the
   *  mark, Function refuses it as a Start or Step. */
  warned: boolean;
}

/** R367: a kept text (a result's, or a stored record's before it is read back) that may be handed to the engine as a
 *  known's value: not too long, no `:=` and no second statement (`;`). Not the store rule: what a typed line stores is
 *  the engine's to say (Calc.home's `valueOnly`, engine/stores.ts formOf), which follows calls into stored programs. */
export const valueText = (text: string): boolean => text.length <= 400 && ![":", ";"].some((c) => text.includes(c));

const exactFacts: ValueFacts = { exact: true, reliableDigits: null };

/** A typed plain number: the value as it is, exact. */
function plain(v: string): LineValue {
  return { shown: v, decimal: v, text: v, facts: exactFacts, expr: false, warned: false };
}

/** R367f2: `v` cut to `n` confirmed digits (rounded, as Copy cuts it); null: every digit kept. */
function confirmedDecimal(v: DecimalValue, n: number | null): string {
  if (n === null || isZero(v)) return decimalToString(v);
  const r = roundSignificant(v, Math.max(1, Math.min(n, DECIMAL_KEEP)));
  return decimalToString({ ...r, digits: trimZeros(r.digits), sticky: false });
}

/** The value of a Home outcome when it is one real number with no unit and no ±; else undefined. Its shown and decimal
 *  forms hold only the confirmed digits (R367f2: never a digit Home would not draw); `warned` is Home's ⚠. */
export function realValue(r: HomeOutcome, s: CalcSettings): LineValue | undefined {
  const v = r.value;
  if (!r.ok || !v || !isZero(v.im) || r.items || r.unitNames?.length || r.facts.uncSigma !== undefined) return undefined;
  const rd = r.facts.reliableDigits;
  const decimal = confirmedDecimal(v.re, rd);
  const shown = toText(formatReal(v.re, confirmedOptions(v, rd, { format: "STD", digits: s.digits }))).replace("E", "e");
  // R367f2: only a decimal's exponent mark is a letter to change; an exact text keeps its capitals (`Ei(1)`)
  const e = r.full.replace("E", "e");
  const text = parseDec(e) ? e : r.full;
  if (!parseDec(shown) || !parseDec(decimal) || !valueText(text)) return undefined;
  const f = r.facts; // what a known carries (KnownValue.facts): the rest is the row's, not the solve's
  const facts: ValueFacts = { exact: f.exact, reliableDigits: rd, ...(f.warn ? { warn: f.warn } : {}) };
  return { shown, decimal, text, facts, expr: true, warned: isWarned({ value: v, facts: f }, s) };
}

/** The chips a Num line can hold: Ans, Home's last result (a chip with a unit or a ± is refused, as in the unit view). */
function ansChip(host: AppHost): Chip | undefined {
  const a = host.ans?.();
  return a && !a.unit && a.unc === undefined ? a : undefined;
}

/** The engine's facts of the chips that went in by name (`pasr_<k>`, G49), as Home sends them (resultItem.ts chipFactsOf). */
function factsOf(named: ChipTable): ChipFactsTable {
  const out: Record<string, ChipFactsTable[string]> = {};
  for (const [k, c] of Object.entries(named)) out[k] = { value: c.value, reliableDigits: c.reliableDigits ?? null, exact: c.exact, ...(c.warn ? { warn: c.warn } : {}) };
  return out;
}

/** The value of a Num line, or undefined when it is not a real number (the app says "Not a number"). */
export async function lineValue(host: AppHost, latex: string): Promise<LineValue | undefined> {
  const p = plainNumber(latex);
  if (p !== undefined) return plain(p);
  const chips: ChipTable = {};
  if (latex.includes("\\ans")) {
    const a = ansChip(host);
    if (!a) return undefined;
    chips[ANS_KEY] = a;
  }
  let e: ReturnType<typeof storedEntry>;
  try {
    e = storedEntry(latex, "home", { chips, names: host.userNames }); // R1003: Home's reading of a name; a new one is refused
  } catch {
    return undefined;
  }
  // a definition is no value; a store, also one inside a stored program the line calls (`g(5)` with g(t):=Q:=t), is
  // refused by the engine before it runs (`valueOnly`): Home's names stay
  if (e.defines || e.consts) return undefined;
  await host.calc.ready();
  const r = await host.calc.home(e.giac, host.settings, e.named ? factsOf(e.named) : undefined, undefined, true);
  return realValue(r, host.settings);
}

/** R367: the value Home holds for `name`, when it is a real number with no unit (a Solve unknown starts there). */
export async function storedValue(host: AppHost, name: string): Promise<LineValue | undefined> {
  const u = host.userNames.find((n) => n.name === name && n.kind === "var");
  if (!u || u.shape !== undefined || u.unit !== undefined) return undefined;
  await host.calc.ready();
  return realValue(await host.calc.home(name, host.settings, undefined, undefined, true), host.settings);
}

/** R367: Function's Start or Step line as an exact decimal to `set`: a plain number at once, else through Home's path with
 *  every confirmed digit the engine kept; undefined when it is no real number, "warned" (R367f2) when Home draws it with ⚠
 *  (a table's x would carry digits nobody confirmed). Settles once `set` has run. */
export function lineDec(host: AppHost, latex: string, set: (d: Dec | undefined | "warned") => void): Promise<void> {
  const s = plainNumber(latex);
  if (s !== undefined) return Promise.resolve(set(parseDec(s)));
  return lineValue(host, latex).then(
    (v) => set(v?.warned ? "warned" : v && parseDec(v.decimal)),
    () => set(undefined),
  );
}
