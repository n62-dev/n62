// SPDX-License-Identifier: GPL-3.0-or-later
// The builder of the unit view (P15, docs/04 4.2): a UnitRequest (the formula with a placeholder per slot and per
// constant, the slots as tokens) becomes a UnitJob, Giac text in which every unit is its exact SI factor from the
// Find index times the dimension symbols of dims.ts. Main thread, plain TS, no engine.
import { BASES, dimKeyOf, dimSymbols, isExponent, namedOfBases, parseDimKey, powerSlot, siSlot, unitProduct } from "./dims.ts";
import { isOwnId, OWN_PREFIX, type FactorTable, type UnitFactor } from "./factors.ts";
import { balanced, callsOf, closing, isName, isNameChar, mapNames, names, outerGroups, topLevelArgs, unbracket, walk } from "../engine/giacPrint.ts";
import { basisGiac, basisOf, correlated, LEAF_PREFIX } from "../engine/constBasis.ts";
import { isChipName } from "../engine/ourNames.ts";
import { PASDEG } from "../engine/pasdeg.ts";
import { equationJob, equationSides } from "./equationJob.ts";
import { holdsPlaceholder, withPlaceholders } from "./placeholders.ts";
import { powerOf, splitTop } from "./formulaText.ts";

const letters = (s: string): boolean => s !== "" && [...s].every((c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z"));
const digits = (s: string): boolean => s !== "" && [...s].every((c) => c >= "0" && c <= "9");
/** pasv<n>: an uncertain input's symbol (uncertainValues). */
const uncName = (name: string): boolean => name.startsWith("pasv") && digits(name.slice(4));
/** Our names a formula may hold: the dimension symbols, the uncertain inputs, the degree factor. */
const ourSymbol = (name: string): boolean => (name.startsWith("pasdim") && letters(name.slice(6))) || uncName(name) || name === "pasdeg";
import type { ShownUnit, SigmaFacts, UncVar, UnitError, UnitJob, UnitRequest, UnitSlot, UnitToken } from "./types.ts";

/** The logarithmic units: any unit with the Np dimension, and these. Each is a level of a ratio to a reference:
 *  `k`·log10 of the field ratio (dB 20, bel 2) or the power ratio (dBm, dBW 10), Np the ln of the field ratio; `ref`
 *  the reference in SI (1 mW for dBm). 1 Np = 20/ln(10) dB, as the field-quantity convention has it. */
const LOGARITHMIC: ReadonlyMap<string, { k: number | "ln"; ref: string }> = new Map([
  ["dB", { k: 20, ref: "1" }], ["bel", { k: 2, ref: "1" }], ["Np", { k: "ln", ref: "1" }],
  ["dBm", { k: 10, ref: "1/1000" }], ["dBW", { k: 10, ref: "1" }],
]);

class Refused extends Error {
  readonly why: UnitError;
  constructor(why: UnitError) {
    super(why.error);
    this.why = why;
  }
}

/** -p/q of an exponent text p/q. */
function negate(e: string): string {
  return e.startsWith("-") ? e.slice(1) : `-${e}`;
}

/** G37: °C or °F in a slot with another token or with a power other than 1 (J/(kg·°C), °C⁻¹) is a temperature
 *  interval, 1 °C = 1 K and 1 °F = 5/9 K; alone in its slot it is an absolute temperature with its offset (G17). */
export const isInterval = (slot: UnitSlot, t: UnitToken): boolean => slot.tokens.length > 1 || (t.power ?? "1") !== "1";

/** G319: a dimension key in the number part (UnitJob.number): nothing, but rad as 1/pasdeg, so the parser's degree
 *  factor in sin, cos and tan (`sin(pasdeg*…)`) takes an angle in rad as it is and a pure number in the angle mode, as
 *  pasua does (tan(90 rad) in DEG is no tan(π/2)). */
function numberDims(key: string): string {
  const rad = parseDimKey(key).get("rad");
  return rad === undefined ? "" : `(1/${PASDEG})^(${rad})`;
}

/** One token as Giac text: (prefix · factor · dimension symbols)^power. With `interval`, an affine unit (K = a·x + b)
 *  is its factor a without the offset b. `dims` writes the dimension symbols (numberDims leaves them out, G319). */
function tokenGiac(t: UnitToken, below: boolean, table: FactorTable, interval: boolean, dims = dimSymbols): string {
  const u = table.units.get(t.unit);
  if (!u) throw new Refused(isOwnId(t.unit) ? { error: "own", name: t.unit.slice(OWN_PREFIX.length) } : { error: "engine", detail: `no unit ${t.unit} in the index` });
  if (LOGARITHMIC.has(t.unit) || /Np/.test(u.dim ?? "")) throw new Refused({ error: "logarithmic", unit: u.symbol });
  if (!u.si || u.dim === undefined) throw new Refused({ error: "nofactor", unit: u.symbol });
  const affine = u.si.split("+");
  if (affine.length > 1 && (!interval || affine.length !== 2)) throw new Refused({ error: "temperature", unit: u.symbol });
  let factor = `(${affine[0]!})`;
  if (t.prefix !== undefined) {
    const p = table.prefixes.get(t.prefix);
    if (!p) throw new Refused({ error: "engine", detail: `no prefix ${t.prefix} in the index` });
    factor = `(${p.si})*${factor}`;
  }
  const power = t.power ?? "1";
  if (!isExponent(power)) throw new Refused({ error: "engine", detail: `bad power ${power}` });
  const d = dims(u.dim);
  const body = `(${factor}${d ? `*${d}` : ""})`;
  const p = below ? negate(power) : power;
  return p === "1" ? body : `${body}^(${p})`;
}

/** A slot as Giac text: the product of its tokens, those from `per` on below the ÷; with numberDims its factor (G319);
 *  with `interval` °C and °F alone are an interval too (G370: a side of T1 − T2). */
export function slotGiac(slot: UnitSlot, table: FactorTable, dims = dimSymbols, interval = false): string {
  if (!slot.tokens.length) throw new Refused({ error: "engine", detail: "an empty slot" });
  const per = slot.per ?? slot.tokens.length;
  if (slot.per !== undefined && (per < 1 || per >= slot.tokens.length)) throw new Refused({ error: "engine", detail: `bad ÷ place ${per}` });
  return `(${slot.tokens.map((t, i) => tokenGiac(t, i >= per, table, interval || isInterval(slot, t), dims)).join("*")})`;
}

export const isAffine = (u: UnitFactor): boolean => u.si?.includes("+") === true;
export const isLog = (id: string, u: UnitFactor): boolean => LOGARITHMIC.has(id) || /Np/.test(u.dim ?? "");

/** The first token of a slot that is an absolute temperature or a logarithmic unit, or null. °C and °F as an interval
 *  (G37, isInterval) are neither: the slot is an ordinary product. */
export function specialIn(slot: UnitSlot, table: FactorTable): { id: string; u: UnitFactor; bare: boolean } | null {
  for (const t of slot.tokens) {
    const u = table.units.get(t.unit);
    if (u && ((isAffine(u) && !isInterval(slot, t)) || isLog(t.unit, u)))
      return { id: t.unit, u, bare: slot.tokens.length === 1 && slot.per === undefined && t.prefix === undefined && (t.power ?? "1") === "1" };
  }
  return null;
}

const refuseSpecial = (id: string, u: UnitFactor): Refused => new Refused({ error: isLog(id, u) ? "logarithmic" : "temperature", unit: u.symbol });

/** The number part of a formula that is only `number*pasuN` (or `pasuN`): a unit-free factor with no +/- outside
 *  parentheses (2+3*pasu1 is not (2+3)*pasu1), else null. */
function aloneNumber(formula: string, n: number): string | null {
  const m = numberTimesSlot(formula);
  return m && m.slot === n && plainNumber(m.num) ? m.num : null;
}

/** `number*pasuN` (or `pasuN`, the number 1): the number as typed and N, else null. */
function numberTimesSlot(formula: string): { num: string; slot: number } | null {
  const m = /^\s*(?:(.+?)\s*\*\s*)?pasu(\d+)\s*$/.exec(formula);
  return m ? { num: m[1]?.trim() ?? "1", slot: Number(m[2]) } : null;
}

/** Whether `num` is a unit-free number with no +/- outside parentheses. */
function plainNumber(num: string): boolean {
  // E notation (1.5e-3, as the parser writes it): a digit, e or E, an optional sign, digits.
  const E = /(\d)[eE][+-]?\d+/g;
  if (!/^[0-9.+\-*/^()\s]+$/.test(mapNames(num, (w) => (w.name === "pi" ? "1" : null), "typed").replace(E, "$1"))) return false;
  if (!balanced(num, "typed")) return false;
  const sign = (i: number, d: number, c: string): boolean =>
    d === 0 && (c === "+" || c === "-") && num.slice(0, i).trim() !== "" && !/[*/^(]\s*$/.test(num.slice(0, i)) && !/\d[eE]$/.test(num.slice(0, i));
  return walk(num, 0, sign, "typed") < 0;
}

/** G370: one side of T1 − T2: `number*pasuN` (or `pasuN`), in brackets or not, where the number may hold ± values
 *  (`pasupm(…)`, each a number here). Its slot index and its number with each ± value as its value, else null. G385: no
 *  × or ÷ outside brackets in the number (2*80 °C reads as 2·(80 °C), no temperature). */
function tempSide(term: string): { slot: number; num: string } | null {
  const m = numberTimesSlot(unbracket(term, "typed"));
  if (!m) return null;
  const raw = m.num;
  let num = "";
  let plain = "";
  let i = 0;
  for (const c of callsOf(raw, ["pasupm"], "typed")) {
    if (c.at < i || c.close < 0) return null;
    const value = topLevelArgs(raw.slice(c.open + 1, c.close), "typed")[0]?.trim();
    if (!value) return null;
    num += `${raw.slice(i, c.at)}(${value})`;
    plain += `${raw.slice(i, c.at)}1`;
    i = c.close + 1;
  }
  num += raw.slice(i);
  plain += raw.slice(i);
  const product = walk(plain, 0, (_k, d, c) => d === 0 && (c === "*" || c === "/"), "typed") >= 0;
  return plainNumber(plain) && !product ? { slot: m.slot - 1, num } : null;
}

/** A slot that is one temperature unit alone (°C, °F, K, °R: no prefix, power or ÷), or null. */
function bareTemperature(slot: UnitSlot | undefined, table: FactorTable): { id: string; u: UnitFactor } | null {
  const t = slot?.tokens.length === 1 && slot.per === undefined ? slot.tokens[0]! : undefined;
  const u = t && t.prefix === undefined && (t.power ?? "1") === "1" ? table.units.get(t.unit) : undefined;
  return t && u?.dim === "K1" ? { id: t.unit, u } : null;
}

/** Two terms of a sum, T1 − T2, each one temperature alone (`number*pasuN`, bareTemperature), one of them absolute (°C
 *  or °F): its sides, else null. K − K and °R − °R need no rule, K and °R have no offset. */
function tempPair(first: string, second: string, req: UnitRequest, table: FactorTable) {
  if (!second.startsWith("-") || first.startsWith(",")) return null;
  const a = tempSide(first.startsWith("+") ? first.slice(1) : first);
  const b = tempSide(second.slice(1));
  if (!a || !b || a.slot === b.slot) return null;
  const [ta, tb] = [bareTemperature(req.slots[a.slot], table), bareTemperature(req.slots[b.slot], table)];
  return ta && tb && (isAffine(ta.u) || isAffine(tb.u)) ? { a, b, ta, tb } : null;
}

/** The text and the inside of every round bracket in it that is no call's (`(…)`, `((…))`, not `sin(…)`), at any depth. */
function groupTexts(text: string): string[] {
  return [text, ...outerGroups(text, "typed").flatMap((g) => {
    const inside = groupTexts(text.slice(g.open + 1, g.close));
    return g.caller === "" && text.startsWith("(", g.open) ? inside : inside.slice(1);
  })];
}

/** G370 (owner, 2026-11-14), G385 (owner, 2026-11-16): a group that is exactly two temperatures joined by −, T1 − T2,
 *  one of them absolute (°C or °F): the whole formula, in brackets or not, or any bracket in it. Of one scale (°C − °C,
 *  °F − °F) it is a difference, a point minus a point, an interval in K that takes part in arithmetic: its two slots
 *  are intervals (G37, `slots`) and `kelvin` holds each temperature as a number in K, for the check that none is below
 *  0 K. A group of two scales (K − °C, °C − °F) is refused: `scales` names them as typed. Null without a group: an
 *  absolute temperature anywhere else stays refused (G17), a sum of two, an unbracketed T1 − T2 in a longer formula. */
export function tempDifference(req: UnitRequest, table: FactorTable): { kelvin: string[]; slots: Set<number> } | { scales: [string, string] } | null {
  const kelvin: string[] = [];
  const slots = new Set<number>();
  for (const text of groupTexts(req.formula)) {
    const terms = splitTop(unbracket(text, "typed"), "terms");
    const p = terms.length === 2 ? tempPair(terms[0]!, terms[1]!, req, table) : null;
    if (!p || slots.has(p.a.slot)) continue;
    if (p.ta.id !== p.tb.id) return { scales: [p.ta.u.symbol, p.tb.u.symbol] };
    kelvin.push(specialSource(p.ta.id, p.ta.u, p.a.num, numberDims), specialSource(p.tb.id, p.tb.u, p.b.num, numberDims));
    slots.add(p.a.slot).add(p.b.slot);
  }
  return slots.size ? { kelvin, slots } : null;
}

/** G577 (owner, 2026-11-16: "T + ΔT gives a temperature"): the formula, in brackets or not, a sum A ± D₁ ± D₂ … with
 *  exactly one absolute temperature A (°C or °F alone, `number*pasuN` as tempSide reads it; not subtracted, a first
 *  term's minus is its number's) and every other term an interval: K alone, or a bracketed T1 − T2 of one scale (G385).
 *  It is the absolute temperature A + ΣD: A's slot an interval (`slots`, with the groups' slots) plus the offset of A's
 *  scale in K (`offset`); `kelvin` holds A and the groups' temperatures in K, each checked against 0 K. Null otherwise
 *  (a group of two scales: tempDifference names them). G917 (owner, 2026-12-24): `shown`, A's unit, in which the sum is
 *  shown without an end slot; none when the sum starts with a K term (5 K + 20 °C stays in K). */
export function tempSum(req: UnitRequest, table: FactorTable): { offset: string; kelvin: string[]; slots: Set<number>; shown?: UnitSlot } | null {
  const terms = splitTop(unbracket(req.formula, "typed"), "terms");
  if (terms.length < 2 || terms.some((t) => t.startsWith(","))) return null;
  let abs: { slot: number; offset: string; kelvin: string; unit: string } | null = null;
  let kFirst = false;
  const kelvin: string[] = [];
  const slots = new Set<number>();
  for (const [i, raw] of terms.entries()) {
    const term = raw.trim();
    const group = term.startsWith("+") || term.startsWith("-") ? term.slice(1) : term;
    const inner = unbracket(group, "typed");
    const pair = inner !== group.trim() ? splitTop(inner, "terms") : [];
    const p = pair.length === 2 ? tempPair(pair[0]!, pair[1]!, req, table) : null;
    if (p) {
      if (p.ta.id !== p.tb.id) return null;
      kelvin.push(specialSource(p.ta.id, p.ta.u, p.a.num, numberDims), specialSource(p.tb.id, p.tb.u, p.b.num, numberDims));
      slots.add(p.a.slot).add(p.b.slot);
      continue;
    }
    const side = tempSide(i > 0 || term.startsWith("+") ? group : term);
    const t = side ? bareTemperature(req.slots[side.slot], table) : null;
    if (!side || !t) return null;
    if (t.id === "K") {
      kFirst ||= i === 0;
      continue;
    }
    if (!isAffine(t.u) || abs || (i > 0 && term.startsWith("-"))) return null;
    abs = { slot: side.slot, offset: t.u.si!.split("+")[1]!, kelvin: specialSource(t.id, t.u, side.num, numberDims), unit: t.id };
  }
  return abs ? { offset: abs.offset, kelvin: [abs.kelvin, ...kelvin], slots: slots.add(abs.slot), ...(kFirst ? {} : { shown: { tokens: [{ unit: abs.unit }] } }) } : null;
}

/** G385: an unbracketed T1 − T2 of one scale among more terms (80 °C − 20 °C + 5 K), in the formula or a bracket: the
 *  refusal asks for brackets around it. A list (a comma) is arguments, not terms. */
function bareDifference(req: UnitRequest, table: FactorTable): boolean {
  return groupTexts(req.formula).some((text) => {
    const terms = splitTop(unbracket(text, "typed"), "terms");
    return terms.length > 2 && !terms.some((t) => t.startsWith(",")) && terms.slice(1).some((t, i) => {
      const p = tempPair(terms[i]!, t, req, table);
      return p !== null && p.ta.id === p.tb.id;
    });
  });
}

/** G577: whether the formula, or a bracket in it that is no call's, holds a sum (two terms or more; a comma separates
 *  arguments, not terms). */
function holdsSum(formula: string): boolean {
  return groupTexts(formula).some((text) => splitTop(unbracket(text, "typed"), "terms").filter((t) => !t.startsWith(",")).length > 1);
}

/** A source quantity that is alone and absolute: °C, °F by K = a·x + b, a logarithmic unit by its level's ratio; with
 *  numberDims its number part (G319). */
function specialSource(id: string, u: UnitFactor, num: string, dimsOf = dimSymbols): string {
  const dims = dimsOf(u.dim ?? "");
  const rule = LOGARITHMIC.get(id);
  if (isLog(id, u)) {
    if (!rule) throw refuseSpecial(id, u);
    const ratio = rule.k === "ln" ? `exp(${num})` : `pasup((${num})/${rule.k})`;
    return `((${ratio})*(${rule.ref})${dims ? `*${dims}` : ""})`;
  }
  const [a, b] = u.si!.split("+");
  return `(((${a})*(${num})+(${b}))${dims ? `*${dims}` : ""})`;
}

/** The end slot °C, °F or a logarithmic unit: its factor (a, or the reference) and the offset or the level rule. */
function specialEnd(id: string, u: UnitFactor): { end: string; endOffset?: string; endLog?: string } {
  const dims = dimSymbols(u.dim ?? "");
  const rule = LOGARITHMIC.get(id);
  if (isLog(id, u)) {
    if (!rule) throw refuseSpecial(id, u);
    return { end: `((${rule.ref})${dims ? `*${dims}` : ""})`, endLog: rule.k === "ln" ? "ln(pasux)" : `${rule.k}*log10(pasux)` };
  }
  const [a, b] = u.si!.split("+");
  return { end: `((${a})${dims ? `*${dims}` : ""})`, endOffset: b! };
}

/** The uncertain input `key` of `vars` (`seen` holds those named so far): its symbol pasv<n>, made once. */
function uncVar(key: string, value: string, sigma: string, vars: UncVar[], seen: Map<string, string>): string {
  let name = seen.get(key);
  if (name === undefined) {
    name = `pasv${vars.length + 1}`;
    vars.push({ name, value, sigma, key });
    seen.set(key, name);
  }
  return name;
}

/** A constant as Giac text: its value times its dimension symbols (the worker makes the decimal exact). A constant
 *  with a CODATA uncertainty is an uncertain input (`sigma`: its symbol, G387's note): its number is the symbol `uncVar` names, once per constant. G81:
 *  one in `through` (it shares a leaf with another constant of the formula) is its basis instead, each leaf an
 *  uncertain input once (`pasl_<leaf>` in `seen`), so the two are correlated; a leaf of zero uncertainty is its value. */
function constGiac(id: string, table: FactorTable, vars: UncVar[], seen: Map<string, string>, through: ReadonlySet<string>): { giac: string; number: string; sigma?: string } {
  const c = table.consts.get(id);
  if (!c) throw new Refused({ error: "engine", detail: `no constant ${id} in the index` });
  if (c.dim === undefined) throw new Refused({ error: "nofactor", unit: c.symbol });
  let number = `(${c.value})`;
  const basis = through.has(id) ? basisOf(c) : undefined;
  if (basis !== undefined) {
    number = `(${basisGiac(c, basis, (l, leaf) => uncVar(`${LEAF_PREFIX}${l}`, leaf.value, leaf.unc, vars, seen))})`;
  } else if (c.unc !== undefined) number = uncVar(id, c.value, c.unc, vars, seen);
  const times = (d: string): string => `(${number}${d ? `*${d}` : ""})`;
  return { giac: times(dimSymbols(c.dim)), number: times(numberDims(c.dim)), ...(c.unc !== undefined ? { sigma: c.symbol } : {}) };
}

/** `pasupm(value,sigma)` calls of a formula (G18) become the symbols pasv<n>, appended to `vars`: every typed one an
 *  input of its own (G18), every call with a chip's key `pasupm(value,sigma,key)` one input per key (R115, decisions
 *  R61: one chip used twice is one input), as `uncVar` does for a constant. */
function uncertainValues(formula: string, vars: UncVar[], sigmaIn: SigmaIn): string {
  const CALL = "pasupm(";
  const bad = (): Refused => new Refused({ error: "engine", detail: "a bad ± in the formula" });
  const byKey = new Map<string, UncVar>();
  let out = "";
  let i = 0;
  for (;;) {
    const at = formula.indexOf(CALL, i);
    if (at < 0) return out + formula.slice(i);
    out += formula.slice(i, at);
    const open = at + CALL.length - 1;
    const close = closing(formula, open, "typed");
    if (close < 0) throw bad();
    const commas: number[] = [];
    walk(formula, open + 1, (k, d, c) => {
      if (k < close && c === "," && d === 0) commas.push(k);
      return k >= close;
    }, "typed");
    if (commas.length < 1 || commas.length > 2) throw bad();
    const value = formula.slice(open + 1, commas[0]).trim();
    const sigma = formula.slice(commas[0]! + 1, commas[1] ?? close).trim();
    const key = commas[1] === undefined ? undefined : formula.slice(commas[1] + 1, close).trim();
    const link = key?.startsWith("pasws") && digits(key.slice(5)) ? Number(key.slice(5)) : null;
    if (!value || !sigma || /pas/.test(value + sigma) || (key !== undefined && link === null && !isChipName(key))) throw bad();
    if (link !== null) {
      // R271: a result chip as σ: an input of its own (the value is typed), σ in the value's unit
      const v: UncVar = { name: `pasv${vars.length + 1}`, value, sigma: sigmaIn(link, sigma), chip: true };
      vars.push(v);
      out += v.name;
      i = close + 1;
      continue;
    }
    const known = key !== undefined ? byKey.get(key) : undefined;
    // one key is one chip: the parser writes it with one value and one σ, so anything else is not ours
    if (known && (known.value !== value || known.sigma !== sigma)) throw bad();
    const v: UncVar = known ?? { name: `pasv${vars.length + 1}`, value, sigma, ...(key !== undefined ? { key } : {}) };
    if (!known) {
      vars.push(v);
      if (key !== undefined) byKey.set(key, v);
    }
    out += v.name;
    i = close + 1;
  }
}

/** R271: σ of a result chip (`pasws<j>`, UnitRequest.sigmas[j-1]) in the value's unit. */
type SigmaIn = (j: number, sigma: string) => string;

/** R271: the SigmaIn of a request. A chip with no unit is in the value's unit; one with a unit must have the dimension
 *  of the value's slot (none: a pure number), and its σ is converted to that slot's unit, an interval for °C and °F. */
function sigmaIn(req: UnitRequest, table: FactorTable): SigmaIn {
  return (j, sigma) => {
    const c = req.sigmas?.[j - 1];
    if (!c) throw new Refused({ error: "engine", detail: `no σ chip ${j}` });
    if (!c.unit) return sigma;
    const own = c.slot === null ? undefined : req.slots[c.slot];
    // the factors first: they refuse an unknown unit or power before its dimension is read
    const ratio = `${slotFactor(c.unit, table)}${own ? `/${slotFactor(own, table)}` : ""}`;
    const dims: [string, string] = [slotDim(c.unit, table), own ? slotDim(own, table) : ""];
    if (dims[0] !== dims[1]) throw new Refused({ error: "sigmadim", dims });
    return `(${sigma})*${ratio}`;
  };
}

/** R271: the worst facts of the request's σ chips (the fewest confirmed digits, a ⚠ reason), R271f1 with those of the
 *  chips that carry a σ chip's facts, as stored: only a whole count from 0 and a known ⚠ reason count; undefined
 *  without one. */
function sigmaFacts(req: UnitRequest): SigmaFacts | undefined {
  const all: SigmaFacts[] = [...(req.sigmas ?? []), ...(req.uncChips ?? [])];
  if (!all.length) return undefined;
  const digits = all.flatMap((c) => (Number.isInteger(c.reliableDigits) && c.reliableDigits! >= 0 ? [c.reliableDigits!] : []));
  const warn = all.find((c) => c.warn === "unaudited" || c.warn === "unchecked")?.warn;
  return { reliableDigits: digits.length ? Math.min(...digits) : null, ...(warn ? { warn } : {}) };
}

/** R271: a slot's factor to SI without its dimension symbols, °C and °F as an interval (a σ has no offset). */
export function slotFactor(slot: UnitSlot, table: FactorTable): string {
  const per = slot.per ?? slot.tokens.length;
  return mapNames(`(${slot.tokens.map((t, i) => tokenGiac(t, i >= per, table, true)).join("*")})`, (n) => (n.name.startsWith("pasdim") ? "1" : null), "typed");
}

/** R271: a slot's dimension key, from its units' keys and powers (exact fractions). */
export function slotDim(slot: UnitSlot, table: FactorTable): string {
  const per = slot.per ?? slot.tokens.length;
  const sum = new Map<string, [bigint, bigint]>();
  const frac = (e: string): [bigint, bigint] => {
    const [p, q] = e.split("/");
    return [BigInt(p!), BigInt(q ?? "1")];
  };
  slot.tokens.forEach((t, i) => {
    const [pn, pd] = frac(t.power ?? "1");
    for (const [b, e] of parseDimKey(table.units.get(t.unit)?.dim ?? "")) {
      const [en, ed] = frac(e);
      const [a, c] = sum.get(b) ?? [0n, 1n];
      const n = (i >= per ? -pn : pn) * en;
      const d = pd * ed;
      sum.set(b, [a * d + n * c, c * d]);
    }
  });
  const text = ([n, d]: [bigint, bigint]): string => {
    let [x, y] = [n < 0n ? -n : n, d];
    while (y) [x, y] = [y, x % y];
    const [p, q] = [n / (x || 1n), d / (x || 1n)];
    return q === 1n ? `${p}` : `${p}/${q}`;
  };
  return dimKeyOf(BASES.map((b) => text(sum.get(b.key) ?? [0n, 1n])));
}

/** A slot as text, in the order typed: positive powers, then the ones below the ÷ ("km/h", "cm²"). */
export function slotText(slot: UnitSlot, table: FactorTable): string {
  const per = slot.per ?? slot.tokens.length;
  return unitProduct(slot.tokens.map((t, i) => [tokenSymbol(t, table), signed(t.power ?? "1", i >= per)] as const));
}

function tokenSymbol(t: UnitToken, table: FactorTable): string {
  // G40: the index's chip for the degree is "1°" (qalc's text); in a unit it is °.
  const sym = (table.units.get(t.unit)?.symbol ?? t.unit).replace(/^1(?=°)/, "");
  return (t.prefix !== undefined ? table.prefixes.get(t.prefix)?.symbol ?? "" : "") + sym;
}

const signed = (power: string, below: boolean): string => (below ? negate(power) : power);

/** G32: the id of the first rpm or rev among the slots' tokens, else null. */
function cycleUnit(slots: readonly UnitSlot[]): string | null {
  for (const s of slots) for (const t of s.tokens) if (t.unit === "rpm" || t.unit === "rev") return t.unit;
  return null;
}

/** G161: the power a unit names: VA apparent, var reactive, W real (every other unit of power or energy: W, hp, TR,
 *  dBm, Wh, J, cal, Btu, eV). VA, var and W have one dimension but are three quantities (S, Q, P differ by the power
 *  factor); a unit of energy is real energy, so kVA·h → MJ is refused as kVA·h → kWh is. */
const REAL_DIMS: ReadonlySet<string> = new Set(["kg1m2s-3", "kg1m2s-2"]);
const POWER_KIND: Readonly<Record<string, string>> = { VA: "VA", kVA: "VA", MVA: "VA", var: "var", kvar: "var", Mvar: "var" };

/** G161: the kinds of power the slots' units name, in the order typed; a unit with no power in it (V, A, h, N, m)
 *  names none. */
export function powerKinds(slots: readonly UnitSlot[], table: FactorTable): string[] {
  const kinds = new Set<string>();
  for (const s of slots) for (const t of s.tokens) {
    const dim = table.units.get(t.unit)?.dim;
    const k = POWER_KIND[t.unit] ?? (dim !== undefined && REAL_DIMS.has(dim) ? "W" : undefined);
    if (k) kinds.add(k);
  }
  return [...kinds];
}

/** G40: whether a slot holds a cycle unit: rpm, rev, Hz or a unit made of them (kHz). Find's ids only: a unit of your own
 *  is never one (userUnits.ts refuses one built from them), whatever its name holds (`@brevet`, G233 fix round 1). */
const hasCycles = (slots: readonly UnitSlot[]): boolean => slots.some((s) => s.tokens.some((t) => !isOwnId(t.unit) && /rpm|rev|Hz/.test(t.unit)));

/** G233: a unit whose rules go by its id (a level, a cycle unit, a kind of power): a unit of your own made of it would
 *  lose them, so userUnits.ts refuses it. */
export const rulesById = (id: string): boolean => LOGARITHMIC.has(id) || POWER_KIND[id] !== undefined || hasCycles([{ tokens: [{ unit: id }] }]);

/** The end slot's part of a job. */
function endJob(req: UnitRequest, table: FactorTable): Pick<UnitJob, "end" | "endOffset" | "endLog" | "endUnit" | "endSlot"> {
  if (!req.end) return {};
  const x = specialIn(req.end, table);
  const endUnit = slotText(req.end, table);
  const endSlot = req.end;
  if (!x) return { end: slotGiac(req.end, table), endUnit, endSlot };
  if (!x.bare) throw refuseSpecial(x.id, x.u);
  return { ...specialEnd(x.id, x.u), endUnit, endSlot };
}

/** One unit of a product of typed tokens: the same prefix and unit from different slots add their powers. */
interface Factor {
  token: UnitToken;
  power: bigint;
}

/** `rat` times a unit's or prefix's factor to SI to the power `e`, unreduced; null for a factor that is no fraction (pi/180). */
export function rationalTimes(rat: { p: bigint; q: bigint } | null, si: string | undefined, e: bigint): { p: bigint; q: bigint } | null {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(si ?? "");
  if (!rat || !m) return null;
  const [a, b] = [BigInt(m[1]!), BigInt(m[2] ?? "1")];
  return e > 0n ? { p: rat.p * a ** e, q: rat.q * b ** e } : { p: rat.p * b ** -e, q: rat.q * a ** -e };
}

/** G389f1: Find's m² and m³ ids, m to the power 2 and 3. */
const FIND_M_POWERS: ReadonlyMap<string, bigint> = new Map([["m^2", 2n], ["m^3", 3n]]);

/** The units of some slots as one ShownUnit, or null: a fractional power, a unit with no exact factor or dimension, or
 *  nothing left. `accept` decides from the merged factors and whether the factor to SI is exactly 1. G916: `to` raises
 *  every token to p/q (Find's m² and m³ count as m then), null when a power is not whole. */
function shownOf(slots: readonly UnitSlot[], table: FactorTable, accept: (n: number, one: boolean, prefixed: number) => boolean, to?: { p: bigint; q: bigint }): ShownUnit | null {
  const merged = new Map<string, Factor>();
  // G389f1: Find's m² and m³ ids (the index's symbols m^2, m^3) among other tokens are m to the power 2 or 3, so a product
  // merges them with m and draws m with its superscript (m·m² is m³; kg·m²/s², not kg·m^2/s²); a lone one as before
  for (const slot of slots) {
    const per = slot.per ?? slot.tokens.length;
    for (const [i, t] of slot.tokens.entries()) {
      const p = signed(t.power ?? "1", i >= per);
      if (!/^-?\d+$/.test(p)) return null;
      const area = t.prefix === undefined && (to ?? slots[1] ?? slot.tokens[1]) !== undefined ? FIND_M_POWERS.get(t.unit) : undefined;
      const unit = area === undefined ? t.unit : "m";
      const key = `${t.prefix ?? ""}:${unit}`;
      const f = merged.get(key) ?? { token: { ...(t.prefix !== undefined ? { prefix: t.prefix } : {}), unit }, power: 0n };
      const n = BigInt(p) * (area ?? 1n) * (to?.p ?? 1n);
      if (to && n % to.q) return null;
      f.power += n / (to?.q ?? 1n);
      merged.set(key, f);
    }
  }
  const all = [...merged.values()].filter((f) => f.power !== 0n);
  // G369: a ratio unit (the index's `ratio`, find/units.yaml) is a number, so beside another unit it drops out (5 %·200 m
  // is 10 m, not 1000 %·m); ratios alone name a unit only as one ratio to the power 1 (‰·% or %² is none: each slot
  // alone is tried then)
  const others = all.filter((f) => table.units.get(f.token.unit)?.ratio !== true);
  if (!others.length && (all.length > 1 || all[0]?.power !== 1n)) return null;
  const factors = others.length ? others : all;
  const exps = new Map<string, bigint>();
  let rat: { p: bigint; q: bigint } | null = { p: 1n, q: 1n };
  const giac: string[] = [];
  for (const f of factors) {
    const u = table.units.get(f.token.unit);
    const pfx = f.token.prefix !== undefined ? table.prefixes.get(f.token.prefix) : undefined;
    if (!u?.si || u.dim === undefined || u.si.includes("+") || (f.token.prefix !== undefined && !pfx)) return null;
    for (const [b, e] of parseDimKey(u.dim)) {
      if (!/^-?\d+$/.test(e)) return null;
      exps.set(b, (exps.get(b) ?? 0n) + BigInt(e) * f.power);
    }
    const sis = pfx ? [pfx.si, u.si] : [u.si];
    giac.push(`(${sis.map((x) => `(${x})`).join("*")})^(${f.power})`);
    for (const x of sis) rat = rationalTimes(rat, x, f.power);
  }
  const one = rat !== null && rat.p === rat.q;
  if (!accept(factors.length, one, factors.filter((f) => f.token.prefix !== undefined).length)) return null;
  const dim = dimKeyOf(BASES.map((b) => `${exps.get(b.key) ?? 0n}`));
  const factor = rat ? (rat.q === 1n ? `${rat.p}` : `${rat.p}/${rat.q}`) : giac.join("*");
  const text = unitProduct(factors.map((f) => [tokenSymbol(f.token, table), `${f.power}`] as const));
  // R60: the same factors as tokens, in the order `text` has them
  return { text, dim, factor, slot: powerSlot(factors.map((f) => [f.token, `${f.power}`] as const)) };
}

/** The typed units a result without an end slot may be shown in, best first (G25): all slots together when they come
 *  to one unit, to a product with factor 1 (N·m), to a product with at most one prefixed token (kN·m, kW·h, lbf·ft; not kΩ·nF) or are the only slot, a product of SI
 *  base units as its named unit first (G389, namedOfBases: N, not kg·m/s²); then each slot alone (a sum of km and km). */
export function shownUnits(req: UnitRequest, table: FactorTable): ShownUnit[] {
  const out: ShownUnit[] = [];
  const all = shownOf(req.slots, table, (n, one, prefixed) => n === 1 || one || prefixed <= 1 || req.slots.length === 1);
  // G389: a product of SI base units is its named unit (kg·m/s² is N), the product itself next, among the alternatives
  if (all) out.push(...namedOfBases(all), all);
  if (req.slots.length > 1) for (const s of req.slots) {
    const one = shownOf([s], table, () => true);
    if (one && !out.some((o) => o.text === one.text)) out.push(one);
  }
  return out;
}

/** G916 (F611): shownUnits, and before them, for a formula that is a power or a root (powerOf), the same units raised:
 *  (3 km)² is 9 km², √(9 km²) is 3 km. A unit whose raised power is not whole is left out. */
export function typedUnits(req: UnitRequest, table: FactorTable): ShownUnit[] {
  const base = shownUnits(req, table);
  const e = powerOf(req.formula);
  if (!e) return base;
  return [...base.flatMap((u) => shownOf([u.slot], table, () => true, e) ?? []), ...base];
}

/** G801: the units of the request's constants a result without an end slot may be shown in, best first: their product
 *  (h·c in J·m), each constant's own unit (find/units.yaml constants.ownUnit) or base form standing for it, then each
 *  alone (h·c/c in J·s; a repeat is harmless, the first that fits is taken). All have factor exactly 1. The product of several is taken only when it has fewer symbols than
 *  the base form of its dimension (R·T/p is m³/mol, not J/(mol·Pa)); a pure number's constant (α) has none. */
export function constUnits(req: UnitRequest, table: FactorTable): ShownUnit[] {
  const slots = (req.consts ?? []).flatMap((id) => { const c = table.consts.get(id); return c?.dim ? [c.own ?? siSlot(c.dim)] : []; });
  const all = shownOf(slots, table, () => true);
  const one = slots.flatMap((s) => shownOf([s], table, () => true) ?? []);
  return all && (slots.length < 2 || all.slot.tokens.length < parseDimKey(all.dim).size) ? [all, ...one] : one;
}

/** G35: the formula for the dimension check. In every term with a slot or a constant, the factors beside it that hold
 *  neither (numbers, ± values, brackets of numbers, above or below the ÷) are dropped and the term gets a symbol
 *  pasz<n> of its own (a term of slots alone too, m/s − m/s), so no term is worth 0 and no two terms cancel: `0*pasu1+1*pasu2` is checked as `pasz1*pasu1+pasz2*pasu2`. Brackets with a
 *  slot are checked inside the same way; a power or an argument without one is kept. `n.k` counts the symbols, `n.sum`
 *  is set when some bracket holds a + or a −. G500: `holds` says which factors carry a dimension (Solve's unknowns too),
 *  and with `all` a term of pure numbers gets its symbol as well (not a literal 0). */
export function dimensionForm(text: string, n: { k: number; sum: boolean }, holds: (f: string) => boolean = holdsPlaceholder, all = false): string {
  const terms = splitTop(text, "terms");
  // A comma separates arguments (max(1 m, 50 cm)), not terms that could cancel.
  if (terms.slice(1).some((t) => !t.startsWith(","))) n.sum = true;
  return terms
    .map((term) => {
      const m = /^([+\-,]?)([\s\S]*)$/.exec(term)!;
      const factors = splitTop(m[2]!, "factors");
      if (!factors.some(holds)) return !all || m[2]!.trim() === "0" ? term : `${m[1]!}pasz${++n.k}`;
      const kept = factors
        .filter(holds)
        .map((f) => {
          const op = /^[*/]/.test(f) ? f[0]! : "*";
          return op + insideBrackets(f.replace(/^[*/]/, ""), n, holds, all);
        });
      return `${m[1]!}pasz${++n.k}${kept.join("")}`;
    })
    .join("");
}

/** Each top-level bracket of a factor with a slot, checked as a formula of its own. */
function insideBrackets(f: string, n: { k: number; sum: boolean }, holds: (f: string) => boolean, all: boolean): string {
  let out = "";
  for (let i = 0; i < f.length; i++) {
    const c = f.charAt(i);
    if (")]".includes(c)) return f;
    if (!"([".includes(c)) {
      out += c;
      continue;
    }
    const close = closing(f, i, "typed");
    if (close < 0) return f;
    // a power's and a call's brackets keep their pure terms
    const last = f.slice(0, i).trimEnd().slice(-1);
    out += c + dimensionForm(f.slice(i + 1, close), n, holds, all && last !== "^" && !isNameChar(last)) + f.charAt(close);
    i = close;
  }
  return out;
}

/** G161: whether an end slot converts into another kind of power than the slots name (kVA → W, kVA·h → MJ); an end
 *  slot that names none (s, or no power at all) converts nothing between kinds. */
export function endMixesPowers(slots: readonly UnitSlot[], end: UnitSlot, table: FactorTable): boolean {
  const to = powerKinds([end], table);
  return to.length > 0 && powerKinds(slots, table).some((k) => !to.includes(k));
}

/** G161: whether two terms of one sum (at any depth; a comma separates arguments, atan2(Q, P), not terms) name
 *  different kinds of power: 3 kW + 4 kvar. A product or quotient (P/S, the power factor) is not a sum. */
export function sumMixesPowers(text: string, kindsOf: (n: number) => readonly string[]): boolean {
  const termKinds = (t: string): string =>
    [...new Set([...names(t, "typed")].flatMap((w) => (w.name.startsWith("pasu") ? kindsOf(Number(w.name.slice(4)) - 1) : [])))].sort().join(",");
  const groups: string[][] = [[]];
  for (const t of splitTop(text, "terms")) {
    if (t.startsWith(",")) groups.push([]);
    groups[groups.length - 1]!.push(t);
  }
  if (groups.some((g) => g.length > 1 && new Set(g.map(termKinds).filter(Boolean)).size > 1)) return true;
  for (let i = 0; i < text.length; i++) {
    if (!"([".includes(text.charAt(i))) continue;
    const close = closing(text, i, "typed");
    if (close < 0) return false;
    if (sumMixesPowers(text.slice(i + 1, close), kindsOf)) return true;
    i = close;
  }
  return false;
}

/** The UnitJob for a request, or why it is refused before Giac sees it. G161: a job that converts one kind of power
 *  (W, VA, var) into another, by its end slot or as terms of one sum, carries the kinds its units name, for the
 *  evaluator's refusal; a product or quotient of kinds (P/S, Q/P) is let through. `side`: a side of an equation. */
export function buildJob(req: UnitRequest, table: FactorTable, side = false): UnitJob | UnitError {
  const eq = equationSides(req.formula); // G388: an equation, each side a job of its own (equationJob.ts)
  if (eq === "many") return { error: "equationMany" };
  if (eq) return equationJob(req, eq, (r) => buildJob(r, table, true));
  const job = jobOf(req, table, side);
  if ("error" in job) return job;
  job.names = req.names; // R315f2: the names read as chips, for R121's note
  // G387: the names that took a slot (R121's note leaves them out too); a formula result asked for
  job.slotted = req.slotted;
  job.letters = req.letters;
  const powers = powerKinds([...req.slots, ...(req.end ? [req.end] : [])], table);
  if (powers.length < 2) return job;
  const mixed = (req.end && endMixesPowers(req.slots, req.end, table)) || sumMixesPowers(req.formula, (n) => (req.slots[n] ? powerKinds([req.slots[n]], table) : []));
  return mixed ? { ...job, powers } : job;
}

function jobOf(req: UnitRequest, table: FactorTable, side: boolean): UnitJob | UnitError {
  try {
    // G370, G385: T1 − T2 of one scale, the whole formula or a bracket, is a difference (its slots intervals, and an end
    // slot no absolute temperature); of two scales it is refused, naming them.
    // G577: T + ΔT is an absolute temperature (A's slot an interval plus its offset), an absolute end slot allowed.
    const plus = tempSum(req, table);
    const diff = plus ?? tempDifference(req, table);
    if (diff && "scales" in diff) throw new Refused({ error: "scales", units: diff.scales });
    if (diff && req.end && !plus) {
      const e = specialIn(req.end, table);
      if (e) throw refuseSpecial(e.id, e.u);
    }
    const inGroup = (i: number): boolean => diff?.slots.has(i) === true;
    // An absolute temperature or a logarithmic unit is allowed only alone, as the whole quantity.
    const sp = req.slots.map((s, i) => (inGroup(i) ? null : specialIn(s, table)));
    const alone = sp.findIndex((x) => x !== null);
    if (alone >= 0) {
      const x = sp[alone]!;
      const lone = x.bare && req.slots.length === 1 && !req.consts?.length;
      // A single pasupm(value,sigma) is the lone number of °C and °F (G18f1): K = a·x + b gives σ = a·σx, the offset drops out.
      const uvars: UncVar[] = [];
      const withPm = lone && !isLog(x.id, x.u) && req.formula.includes("pasupm(");
      const symbolic = withPm ? uncertainValues(req.formula, uvars, sigmaIn(req, table)) : "";
      // R115: a chip's call keeps its minus outside it, (-pasv1)
      const pmMatch = withPm && uvars.length === 1 ? new RegExp(`^\\s*(pasv1|\\(\\s*-\\s*pasv1\\s*\\))\\s*\\*\\s*pasu${alone + 1}\\s*$`).exec(symbolic) : null;
      const pm = pmMatch !== null;
      const minus = pmMatch?.[1] !== "pasv1";
      // G387: `lone` (one name times this slot, R346's parser) reads the name as °C's or °F's number (a level never)
      const named = numberTimesSlot(req.formula);
      const num = pm ? "pasv1" : lone && !withPm ? (aloneNumber(req.formula, alone + 1) ?? (req.lone === alone && isAffine(x.u) && named?.slot === alone + 1 && isName(named.num, true) ? named.num : null)) : null;
      if (num === null) {
        // G35: −(5 °C) is a minus before the whole quantity; say where it goes rather than "use K".
        const neg = lone ? /^\s*-\s*\(([\s\S]*)\)\s*$/.exec(req.formula) : null;
        const slot = `pasu${alone + 1}`;
        if (neg && (aloneNumber(neg[1]!, alone + 1) !== null || new RegExp(`^\\s*pasupm\\([^()]*\\)\\s*\\*\\s*${slot}\\s*$`).test(neg[1]!)))
          throw new Refused({ error: "minus", unit: x.u.symbol });
        // G385: 80 °C − 20 °C + 5 K takes part in arithmetic only in brackets
        if (isAffine(x.u) && bareDifference(req, table)) throw new Refused({ error: "bracket" });
        // G577: in a sum an absolute temperature is no difference (20 °C + 30 °C); the message names the last one
        if (isAffine(x.u) && holdsSum(req.formula)) throw new Refused({ error: "absoluteInSum", unit: [...sp].reverse().find((y) => y !== null && isAffine(y.u))!.u.symbol });
        throw refuseSpecial(x.id, x.u);
      }
      // No end slot: °C, °F give K, dBm, dBW give W; a dB, bel or Np ratio has no SI unit (20 dB is not 10).
      if (isLog(x.id, x.u) && !req.end && x.id !== "dBm" && x.id !== "dBW") throw refuseSpecial(x.id, x.u);
      // G316: its dimension too, which a value 0 (absolute zero) does not show
      const abs = isAffine(x.u) ? { absTemp: true as const, sourceDim: x.u.dim ?? "" } : {};
      if (pm) {
        const v = uvars[0]!;
        const sign = minus ? "-" : "";
        const chip = sigmaFacts(req);
        const value = `(${sign}(${v.value}))`;
        return { expr: specialSource(x.id, x.u, value), number: specialSource(x.id, x.u, value, numberDims), ...endJob(req, table), ...abs, inexact: true, unc: { expr: specialSource(x.id, x.u, `(${sign}pasv1)`), vars: uvars, ...(chip ? { chip } : {}) } };
      }
      return { expr: specialSource(x.id, x.u, num), number: specialSource(x.id, x.u, num, numberDims), ...endJob(req, table), ...abs, inexact: false };
    }
    const slots = req.slots.map((s, i) => slotGiac(s, table, dimSymbols, inGroup(i)));
    const slotNumbers = req.slots.map((s, i) => slotGiac(s, table, numberDims, inGroup(i)));
    const vars: UncVar[] = [];
    const formula = uncertainValues(req.formula, vars, sigmaIn(req, table));
    const seen = new Map<string, string>();
    const through = correlated((req.consts ?? []).map((id) => [id, table.consts.get(id) ?? {}] as const));
    const consts = (req.consts ?? []).map((id) => constGiac(id, table, vars, seen, through));
    const used = new Set<string>();
    const replaced = withPlaceholders(formula, (kind, n, all) => {
      const k = n - 1;
      const out = kind === "u" ? slots[k] : consts[k]?.giac;
      if (out === undefined) throw new Refused({ error: "engine", detail: `${all} has no slot or constant` });
      used.add(all);
      return out;
    });
    // G577: T + ΔT, the offset of A's scale in K added to the sum of intervals
    const offset = (dims: (key: string) => string): string => (plus ? `+((${plus.offset})${dims("K1") ? `*${dims("K1")}` : ""})` : "");
    const sym = plus ? `(${replaced})${offset(dimSymbols)}` : replaced;
    if (used.size !== slots.length + consts.length) throw new Refused({ error: "engine", detail: "a slot or constant is not in the formula" });
    // R64, G46: the parser's degree factor `pasdeg` is ours to read, as are the dimension symbols
    if ([...names(sym, "typed")].some((w) => w.name.startsWith("pas") && !ourSymbol(w.name))) throw new Refused({ error: "engine", detail: "a reserved name in the formula" });
    // The value of every uncertain input goes in; the worker differentiates the symbolic text for σ.
    const values = (t: string): string => (vars.length ? mapNames(t, (w) => (uncName(w.name) ? `(${vars[Number(w.name.slice(4)) - 1]!.value})` : null), "typed") : t);
    const expr = values(sym);
    // G319: the number part, each slot and constant as its factor, for Home's refusals in the worker.
    const numbers = withPlaceholders(formula, (kind, n) => (kind === "u" ? slotNumbers[n - 1]! : consts[n - 1]!.number));
    const number = values(plus ? `(${numbers})${offset(numberDims)}` : numbers);
    // G35: the dimension check's text, the slots and constants put in as in `sym`.
    const count = { k: 0, sum: false };
    const form = dimensionForm(formula, count);
    const check = count.k ? values(withPlaceholders(form, (kind, n) => (kind === "u" ? slots[n - 1]! : consts[n - 1]!.giac))) : null;
    // G391: with an end slot too, for the unit a mismatch names (the one the result is shown in without it)
    const shows = typedUnits(req, table);
    const own = constUnits(req, table);
    const chip = sigmaFacts(req);
    const cycle = cycleUnit([...req.slots, ...(req.end ? [req.end] : [])]);
    return {
      expr,
      number,
      ...(check !== null ? { check, ...(count.sum ? { checkSum: true as const } : {}) } : {}),
      // G917: T + ΔT with no end slot is shown in T's unit; the two sides of an equation stay in one unit, K
      ...endJob(plus?.shown && !req.end && !side ? { ...req, end: plus.shown } : req, table),
      ...(shows.length ? { shows } : {}),
      ...(own.length ? { constUnits: own } : {}),
      ...(cycle ? { cycle } : {}),
      ...(hasCycles([...req.slots, ...(req.end ? [req.end] : [])]) ? { cycles: true as const } : {}),
      ...(diff ? { kelvin: diff.kelvin } : {}),
      ...(plus ? { absTemp: true as const, sourceDim: "K1" } : {}),
      inexact: vars.length > 0 || consts.some((c) => c.sigma),
      // G387: a formula result's note names the constants with a σ
      ...(req.letters && { sigmaConsts: consts.flatMap((c) => c.sigma ?? []) }),
      ...(vars.length ? { unc: { expr: sym, vars, ...(chip ? { chip } : {}) } } : {}),
    };
  } catch (e) {
    if (e instanceof Refused) return e.why;
    throw e;
  }
}
