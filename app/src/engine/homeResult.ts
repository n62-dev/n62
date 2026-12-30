// SPDX-License-Identifier: GPL-3.0-or-later
// Home's result (G372, the split of homeEval.ts): the HomeResult type, and a numeric result built from its element facts,
// with the proofs that make an exact non-rational scalar rational (provedRational, provedByNormal) and the ⚠ of a result
// whose decision did not hold (undecidedResult). homeEval.ts runs them; it re-exports HomePath, HomeResult and
// resultFromFacts, so their importers are unchanged. Only erasable TypeScript syntax, so Node runs this file directly.
import { valueFactsOf, type StoredRead, type StoredUse, type UncTerm, type ValueFacts } from "./types.ts";
import type { GiacValue, NoValueKind } from "./bridge.ts";
import type { Refusal } from "./converge.ts";
import { confirmedDigits, formatConfirmed, isZero, ZERO_VALUE, type ComplexValue, type DecimalValue, type PrecisionWhy } from "./format.ts";
import { decimalFromRational } from "./rational.ts";
import { endsEarly, holdsRootof, valuePrecision, type ElementFacts, type Giac, type Shape } from "./numeric.ts";
import { LIST_TYPE } from "./giacPrint.ts";
import type { StoreRefusal } from "./stores.ts";
import type { CaptureRefusal } from "./capture.ts";
import type { NameUnit } from "./defs.ts";

/** `numeric`: a value from a numeric method (Solve, Function analysis) at work precision, rounded for display. */
export type HomePath = "exact" | "exact-big" | "float-big" | "float-timeout" | "float-error" | "numeric";

export interface HomeResult {
  ok: boolean;
  /** Canonical text: STD at `digits` (format.ts), Giac's text for non-numbers, the error text when !ok. */
  display: string;
  /** The numeric value, for re-formatting in STD/SCI/ENG without the engine (format.ts). Absent for non-numbers. */
  value?: ComplexValue;
  /** Exact Giac result when the exact path finished (may be long). */
  exact?: string;
  /** `exact` is a plain integer or p/q (`3`, `-7/3`, at most 200 digits each), the value of a real result with
   *  `facts.exact`: the Format key's fraction modes read it (G76: the engine says so, the port no longer reads the text). */
  rational?: true;
  path: HomePath;
  /** True when the shown value comes from floating point, not from the exact result. */
  approximate: boolean;
  exactMs: number;
  totalMs: number;
  /** Set when !ok: "syntax" (Giac could not parse the input), "engine", or a refusal of a number for something that does
   *  not exist (G39, converge.ts: a divergent integral or series, no limit), or "timeout" when Home's own steps ran past
   *  HOME_DEADLINE_MS (G58); the UI shows `error.<code>`. */
  error?: "syntax" | "engine" | "timeout" | Refusal | StoreRefusal | CaptureRefusal;
  /** How far the value can be trusted (G76): `exact` with the format decides "=" (docs/04 section 2.4, 8.2). */
  facts: ValueFacts;
  /** G274: two or more uncertain inputs: each one's share of σ² (not in `facts`, which the start reads). */
  uncTerms?: UncTerm[];
  /** The text to copy and the `\res` chip value: the exact text or P digits (docs/04 section 2.6, 3.6). */
  full: string;
  /** What a stateful input defined, for the live Find items (docs/04 section 3.4). */
  defined?: { name: string; kind: "var" | "fn" };
  /** Elements of a numeric list or matrix (rows flattened, with `shape`). */
  items?: HomeResult[];
  /** [rows, columns] of `items` for a matrix; absent for a list. */
  shape?: [number, number];
  /** G109: a value of Giac's list type (a solve result too), shown with braces (`{1,16}`); `exact` and `full` keep
   *  Giac's `list[…]`, which Giac reads back (Ans, chips), and the copy writes it with braces (state/results.ts homeItem). */
  braces?: true;
  /** The digits the input asked for (`evalf(e,n)`, decisions M4-6): the result is shown with them, not the setting. */
  digits?: number;
  /** G365: Giac's undef or an infinity, from the bridge (bridge.ts noValueOf): the Function app shows NaN for it. */
  kind?: NoValueKind;
  /** Giac `latex()` of a result that is not a number (raw; the view tidies it up and draws it, as in CAS). R18f3. */
  latex?: string;
  /** G67: the input changed one of Giac's settings (`approx_mode:=1`), which the engine put back: the result line says
   *  it was not kept. */
  settingReset?: true;
  /** G213f1: each stored name the input read, with its value before the input ran; [] for none. Set on a result only. */
  reads?: StoredRead[];
  /** G212: the stored variables the input read, as CasResult's `uses` (EngineHost.usesOf); absent when there is none. */
  uses?: StoredUse[];
  /** G392: the stored variables the input reached (through a function too) whose entry holds a unit (DefEntry.unit):
   *  Home has no units, so the row says it was dropped. Absent when there is none. Set on a result only. */
  unitNames?: string[];
  /** G932: the unit the name this input stored now holds (nameSigma.ts unitOfStore): that of a unit chip or of a stored
   *  name, alone on the right. Absent when it holds none. Set on a result only. */
  storedUnit?: NameUnit;
  /** R552f1: the stored functions the input reaches (through each other too), each one's definition as typed; the row tells from
   *  them whether a word op runs inside (state/resultItem.ts withJob). Absent when none. Set on a result only. */
  programs?: string[];
}

/** The precision fields of a result built from its element facts (docs/04 section 8.2). */
export interface Built {
  display: string;
  value?: ComplexValue;
  items?: HomeResult[];
  shape?: [number, number];
  braces?: true;
  facts: ValueFacts;
  /** The value as a decimal with every confirmed digit up to P (copy, chips). */
  decimal: string;
}

function element(f: ElementFacts, digits: number, P: number, path: HomePath, approximate: boolean): HomeResult {
  const facts = valueFactsOf(f);
  const p = { ...facts, value: f.value };
  const display = formatConfirmed(p, { format: "STD", digits })!;
  return {
    ok: true,
    display,
    value: f.value,
    facts,
    full: formatConfirmed(p, { format: "STD", digits: P })!,
    path,
    approximate,
    exactMs: 0,
    totalMs: 0,
  };
}

/** A numeric HomeResult from element facts (CAS numeric results use it too). */
export function resultFromFacts(facts: ElementFacts[], shape: Shape, digits: number, path: HomePath, approximate: boolean, ms = 0): HomeResult {
  const { decimal, ...b } = build(facts, shape, digits, path, approximate);
  return { ok: true, ...b, full: decimal, path, approximate, exactMs: 0, totalMs: ms };
}

export function build(facts: ElementFacts[], shape: Shape, digits: number, path: HomePath, approximate: boolean): Built {
  const P = valuePrecision(digits);
  const els = facts.map((f) => element(f, digits, P, path, approximate));
  if (shape.kind === "scalar") {
    const e = els[0]!;
    return {
      display: e.display,
      value: e.value!,
      facts: e.facts,
      decimal: e.full,
    };
  }
  const shp: [number, number] | undefined = shape.kind === "matrix" ? [shape.rows, shape.cols] : undefined;
  const counted = els.reduce<number | null>((n, { facts: { reliableDigits: d } }) => (d === null ? n : n === null ? d : Math.min(n, d)), null);
  const reliable = els.some(({ facts: f }) => !f.exact && f.reliableDigits === null) ? null : counted; // G172: an element with no count, no count
  const warn = els.find((e) => e.facts.warn)?.facts.warn;
  // G109: Giac's list type shows with braces; its full text keeps Giac's `list[…]`, which Giac reads back
  const braces = shape.kind === "list" && shape.braces === true;
  const fmt = (key: "display" | "full") =>
    shp
      ? `[${Array.from({ length: shp[0] }, (_, r) => `[${els.slice(r * shp[1], (r + 1) * shp[1]).map((e) => e[key]).join(",")}]`).join(",")}]`
      : braces && key === "display"
        ? `{${els.map((e) => e[key]).join(",")}}`
        : `${braces ? LIST_TYPE : "["}${els.map((e) => e[key]).join(",")}]`;
  return {
    display: fmt("display"),
    items: els,
    ...(shp ? { shape: shp } : {}),
    ...(braces ? { braces } : {}),
    facts: { exact: els.every((e) => e.facts.exact), reliableDigits: reliable, ...(warn ? { warn } : {}) },
    decimal: fmt("full"),
  };
}

/**
 * An exact non-rational scalar whose value printed as a short decimal (`8^(1/3)` → 2.000…): Giac may prove it rational
 * with `simplify`. Then it is exact (and Ans becomes the rational). Only tried when the digits look like it, so it
 * costs nothing for ordinary irrational results. G923 (F632): simplify's value is taken only when it agrees with the
 * digits already confirmed (agreesWithDigits); null otherwise, so the numeric value and Giac's unsimplified text stay.
 */
export function provedRational(giac: Giac, name: string, f: ElementFacts, digits: number): { facts: ElementFacts; text: string } | null {
  if (f.exact) return null;
  const printedShort = !f.value.re.sticky && !f.value.im.sticky && f.value.re.digits.length <= digits && f.value.im.digits.length <= digits;
  // G103: or its confirmed digits end early (bridge-3 can print such a value one unit off in its last place)
  const r = f.reliableDigits;
  if (!printedShort && !(r !== null && endsEarly(f.value.re, r) && endsEarly(f.value.im, r))) return null;
  let parts: { re: DecimalValue; im: DecimalValue } | null = null;
  {
    // G103 (F73): simplify's value through bridge-3, by its kind: an integer or a rational from its num/den, a complex
    // or symbolic value by the kinds of its re() and im(); a float is none (595872309788 printed without a point)
    const value = (t: string, p: readonly number[]): GiacValue => giac.value(t, p);
    const rational = (v: GiacValue): DecimalValue | null => {
      if ((v.kind !== "integer" && v.kind !== "rational") || v.num === undefined || v.den === undefined || BigInt(v.den) === 0n) return null;
      // a fraction's sign may sit in its denominator (1/-2)
      const sign = BigInt(v.den) < 0n ? -1n : 1n;
      return decimalFromRational(sign * BigInt(v.num), sign * BigInt(v.den));
    };
    const v = value(`simplify(${name})`, []);
    const whole = rational(v);
    if (whole) parts = { re: whole, im: ZERO_VALUE };
    // G60: a value that reads as 0 is proved only by simplify's own 0 (its re() and im() of a symbolic took 0.3 s on
    // DEG exp(cosh(asin(pi))), an underflow, once asin(pi) had a value)
    else if ((v.kind === "complex" || v.kind === "symbolic") && !(isZero(f.value.re) && isZero(f.value.im))) {
      const re = rational(value(`re(simplify(${name}))`, []));
      const im = re && rational(value(`im(simplify(${name}))`, []));
      if (re && im) parts = { re, im };
    }
  }
  if (!parts || !agreesWithDigits(f, parts, digits)) return null;
  // the stored value's print is the exact text (Ans is now the rational)
  const text = giac.eval(`${name}:=simplify(${name})`);
  return { facts: { value: parts, exact: true, reliableDigits: null, big: false }, text };
}

/**
 * G923: whether re and im of `parts` each agree with `f.value` to the digits confirmed, at most `digits`; a part that
 * reads 0 agrees only with 0. Giac's simplify picks a wrong sign for square roots of negative constants. One digit of
 * slack, as numericDisagrees has. With no digit confirmed (no count, or 0) there is nothing to compare; a value that
 * reads 0 at every level is compared, so a noise 0 is exact only when simplify's value is 0 too.
 */
function agreesWithDigits(f: ElementFacts, parts: { re: DecimalValue; im: DecimalValue }, digits: number): boolean {
  const r = f.reliableDigits;
  if (r === null || r <= 0) return true;
  const n = Math.min(r, digits);
  return (["re", "im"] as const).every((k) => {
    const x = f.value[k];
    const y = parts[k];
    if (isZero(x) || isZero(y)) return isZero(x) && isZero(y);
    return confirmedDigits(x, y, n + 2, n) >= Math.max(1, n - 1);
  });
}

/**
 * G616 (F425): an exact scalar whose text holds a rootof and whose check confirmed nothing (no digit, or a 0 no level
 * proves): Giac's `normal` may prove it rational (r[0]+r[1]+r[2] of a cubic's three roots is 0, its levels noise up to
 * the 307 digits Giac gives a rootof, numeric.ts ROOTOF_DIGITS). One Giac call for such a text; then it is exact, and Ans
 * becomes the rational. It runs only with no digit confirmed (or a 0 no level proves), so normal's value has no digits to
 * be compared with (G923: provedRational's comparison has nothing like it here).
 */
export function provedByNormal(giac: Giac, name: string, f: ElementFacts, text: string): { facts: ElementFacts; text: string } | null {
  const r = f.reliableDigits;
  const nothing = r === null || r <= 0 || (f.warn === "unchecked" && isZero(f.value.re) && isZero(f.value.im));
  if (f.exact || !nothing || !holdsRootof(text)) return null;
  const v = giac.value(`normal(${name})`, []);
  if ((v.kind !== "integer" && v.kind !== "rational") || v.num === undefined || v.den === undefined || BigInt(v.den) === 0n) return null;
  // a fraction's sign may sit in its denominator (1/-2)
  const sign = BigInt(v.den) < 0n ? -1n : 1n;
  const value = { re: decimalFromRational(sign * BigInt(v.num), sign * BigInt(v.den)), im: ZERO_VALUE };
  return { facts: { value, exact: true, reliableDigits: null, big: false }, text: giac.eval(`${name}:=normal(${name})`) };
}

/** G38: a result whose decision did not hold at a higher precision: ⚠ without a count, elements too, with the why
 *  "decided at limited precision" (docs/04 2.4 rule 2); G171: one whose check could not run, with its own why. */
export function undecidedResult(r: HomeResult, why: PrecisionWhy = { decided: true }): HomeResult {
  const el = (e: HomeResult): HomeResult => ({ ...e, facts: { ...e.facts, exact: false, reliableDigits: null, warn: "unchecked" }, approximate: true });
  const top = el(r);
  return { ...top, ...(r.items ? { items: r.items.map(el) } : {}), facts: { ...top.facts, why: { ...(r.facts.why ?? {}), ...why } } };
}
