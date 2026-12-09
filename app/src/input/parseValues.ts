// SPDX-License-Identifier: GPL-3.0-or-later
// The values of the parser (parse.ts): number literals (ᴇ numbers, base literals), the unit view's ± σ and unit slots,
// and the chips (result, Ans, constant, R315 a stored name with a unit), as functions that take the parser (R316 moved them out of parse.ts).
import { parseError, type ParseKey, type ParseVars } from "../i18n/enParser.ts";
import { ANS_KEY, resKey, type ChipTable } from "./chips.ts";
import { chipName, chipToGiac, nameKey } from "./chip-giac.ts";
import { pureChip } from "./ratioChip.ts";
import type { Json } from "./emit.ts";
import { BASE_PREFIX, type UnitsInfo } from "./parseTables.ts";
import { holdsList } from "../engine/giacPrintStart.ts";
import { percentSigma } from "./pmPercent.ts";
import { CARET, EMARK, PERMILLE, promptId, type Tok } from "./tokenize.ts";
import { eLiteral, tenPowerAt } from "./tenPower.ts";

/** What the value readers use of the parser (parse.ts Parser). */
export interface ValueParser {
  pos: number;
  toks: Tok[];
  /** R28: units mode and what it found (null outside units mode). */
  readonly units: UnitsInfo | null;
  readonly chips: ChipTable;
  readonly named: ChipTable | null;
  inexact: boolean;
  unitDropped: boolean;
  /** F25 (R29): the token index right after the last result chip. */
  resEnd: number;
  /** R315: each stored name with a unit read so far, with the slot its first appearance took (`pasu<i>`; null: none). */
  readonly nameSlots: Map<string, string | null>;
  /** R365: each token's place in the LaTeX read (tokenize's spans); empty for a token list with none. */
  readonly spans: readonly (readonly [number, number])[];
  /** R365: the typed value ± σ entries of UnitsInfo.typed by their pasupm call, so a sign put inside one later finds it. */
  readonly typedBy: WeakMap<object, Typed>;
  peek(k?: number): Tok | undefined;
  fail(key: ParseKey, vars?: ParseVars): never;
  isCh(v: string, k?: number): boolean;
  isCmd(v: string, k?: number): boolean;
  expectCh(v: string): void;
  groupText(): string;
  /** The items up to the closing `close` (parse.ts Parser.list). */
  list(close: string): Json[];
}

/**
 * R14: `1.5ᴇ-3` is one number, 1.5·10⁻³, read exactly as the old `×10^` template was (a literal with an exponent,
 * which the exact-first evaluation turns into 3/2000). The exponent is a whole number with an optional sign; anything
 * else is an error that says so, never a guess. The mark has just been seen after the mantissa `mant`.
 */
export function eNumber(pr: ValueParser, mant: string): Json {
  pr.pos++; // the mark
  const sign = pr.isCh("-") ? "-" : "";
  if (sign || pr.isCh("+")) pr.pos++;
  const t = pr.peek();
  if (t?.t !== "num") throw parseError("parse.needsAWhole");
  if (!/^\d+$/.test(t.v)) throw parseError("parse.theExponentAfter", { v: t.v });
  pr.pos++;
  if (pr.isCmd(EMARK)) throw parseError("parse.oneExponent");
  // x², xʸ after the number put it in brackets; a bare power here would read as 1.5ᴇ3² = 1.5·10⁹ to some, (1.5ᴇ3)² to others
  if (pr.isCh("^") || pr.isCmd(CARET)) throw parseError("parse.putTheNumber");
  return eLiteral(mant, sign + t.v);
}

type Typed = NonNullable<UnitsInfo["typed"]>[number];

/**
 * R28, units mode: after a number, `\pm σ` makes it an uncertain value, `pasupm(value,σ)` (G18; σ a plain number,
 * the standard uncertainty in the slot's unit; R104: `\pm n\%` is σ = |value|·n/100), and a prompt is its unit slot,
 * `pasu<i>` multiplying it. `from`: the number's first token; `eNum`: it is an ᴇ number (or ×10ⁿ, R925).
 */
export function unitsAfter(pr: ValueParser, n: Json, from: number, eNum = false): Json {
  if (!pr.units) return n;
  let v = n;
  if (pr.isCmd("pm")) {
    pr.pos++;
    const t = pr.peek();
    if (pr.isCmd("res")) return sigmaChip(pr, n, from);
    if (t?.t !== "num" || t.gap) throw parseError("parse.pmNeedsSigma");
    pr.pos++;
    const sigma: Json = pr.isCmd(EMARK) ? eNumber(pr, t.v) : { num: t.v.replace(/^0+(?=\d)/, "") };
    // R104: `± n %` is σ = |value|·n/100 in the value's unit (G18), so % here is part of the σ
    const pct = pr.isCmd("%");
    if (pct) pr.pos++;
    else if (pr.isCmd(PERMILLE)) throw parseError("parse.pmPermille"); // R725: ± n ‰ is not read
    if (tenPowerAt(pr.toks, pr.pos)) throw parseError("parse.pmTenPower"); // R925: σ·10ⁿ, or (value ± σ)·10ⁿ?
    v = ["Call", "pasupm", n, pct ? percentSigma(n, sigma) : sigma];
  }
  const to = pr.pos;
  const out = slotAfter(pr, v);
  // vfh-1: the formula puts a σ that is no number after the slot (unitFormula.ts afterSigma): ± there is that σ's
  if (v === n && out !== v && pr.isCmd("pm")) throw parseError("parse.pmNeedsSigma");
  if (v !== n) typedAt(pr, v, from, to);
  powerAfter(pr, v !== n ? "parse.pmPower" : eNum ? "parse.putTheNumber" : undefined);
  return out;
}

/** R365 (vca-1): the unit view puts the slot between a value and a power typed on it (unitFormula.ts afterSigma,
 *  numberEnd), so 3 ± 0.1² and 1.5ᴇ3² never reach the refusal Home has for 1.5ᴇ3² (eNumber): a power after a σ or an
 *  ᴇ number, with only the slot (or nothing) between them, is refused here; (3 ± 0.1)² and 5² ((5 u)², R28) are read. */
function powerAfter(pr: ValueParser, key: "parse.pmPower" | "parse.putTheNumber" | undefined): void {
  if (key && (pr.isCh("^") || pr.isCmd(CARET))) throw parseError(key);
}

/** R365: notes the typed value ± σ `call` read from token `from` to the token before `to` (UnitsInfo.typed), with the
 *  slot the cursor has just passed, if any. */
function typedAt(pr: ValueParser, call: Json, from: number, to: number): void {
  const a = pr.spans[from], b = pr.spans[to - 1];
  if (!a || !b || !pr.units || typeof call !== "object" || call === null) return;
  const slot = pr.pos > to ? promptId(pr.toks[to]) : undefined;
  const t: Typed = { from: a[0], to: b[1], ...(slot !== undefined ? { slot } : {}) };
  (pr.units.typed ??= []).push(t);
  pr.typedBy.set(call, t);
}

/** The pasupm call at the head of `e` (through a slot's product or a division, as negateUncertain walks), or null. */
const pmCall = (e: Json): Json | null =>
  !Array.isArray(e) ? null : e[0] === "Call" && e[1] === "pasupm" ? e : e[0] === "Multiply" || e[0] === "Divide" ? pmCall(e[1] as Json) : null;

/** R365: `fresh` is `old` with a unary minus put inside its pasupm call (negateUncertain): its typed entry flips `neg`. */
export function signedInside(pr: ValueParser, old: Json, fresh: Json): void {
  const a = pmCall(old), b = pmCall(fresh);
  const t = a !== null && typeof a === "object" ? pr.typedBy.get(a) : undefined;
  if (!t || b === null || b === a || typeof b !== "object") return;
  if (t.neg) delete t.neg;
  else t.neg = true;
  pr.typedBy.set(b, t);
}

/** R271: a result chip after ± is the σ of the number `n`, its whole value: `pasupm(n,σ,pasws<j>)`, its facts and unit
 *  by its entry j in UnitsInfo.sigmas (units/build.ts); the slot after it is the value's. A % after it is refused (R104 is for a typed n). */
function sigmaChip(pr: ValueParser, n: Json, from: number): Json {
  const key = resChipKey(pr);
  const c = pr.chips[key];
  if (!c) throw parseError("parse.valueMissing", { what: "result chip" });
  if (pr.isCmd("%") || (promptId(pr.peek()) !== undefined && pr.isCmd("%", 1))) throw parseError("parse.pmChipPercent");
  if (tenPowerAt(pr.toks, pr.pos)) throw parseError("parse.pmTenPower"); // R925, as after a typed σ
  const units = pr.units as UnitsInfo;
  const sigmas = (units.sigmas ??= []);
  const before = units.slots.length;
  const to = pr.pos;
  const call: Json = ["Call", "pasupm", n, ["Chip", { str: chipToGiac(c.value) }], ["Chip", { str: `pasws${sigmas.length + 1}` }]];
  const v = slotAfter(pr, call);
  sigmas.push({ key, slot: units.slots.length > before ? before : null });
  typedAt(pr, call, from, to);
  powerAfter(pr, "parse.pmPower");
  return v;
}

/** `\res{k}{shown}` at the cursor (docs/04 2.8): its table key; the cursor goes past it. */
export function resChipKey(pr: ValueParser): string {
  pr.pos++;
  const k = pr.groupText();
  if (!/^\d+$/.test(k)) throw parseError("parse.unsupportedResultChip", { k });
  skipGroup(pr);
  pr.resEnd = pr.pos;
  return resKey(k);
}

/** Units mode: a prompt right after a number (or a result chip, R63) is its unit slot, `pasu<i>` multiplying it. */
function slotAfter(pr: ValueParser, v: Json): Json {
  const id = promptId(pr.peek());
  if (!pr.units || id === undefined) return v;
  pr.pos++;
  if (pr.units.slots.includes(id)) throw parseError("parse.slotTwice", { id });
  pr.units.slots.push(id);
  return ["Multiply", v, `pasu${pr.units.slots.length}`];
}

/** R63, units mode: a result chip is a number. Its σ (R61: in the unit shown) makes it an uncertain value, G18's
 *  `pasupm(value,σ,key)` with the chip's name as its key (R115: one chip used twice is one input, decisions R61), so
 *  the unit view keeps it; a prompt after it is its unit slot. Elsewhere the chip as it is. */
export function resultChip(pr: ValueParser, key: string, later?: string | null): Json {
  const v = chip(pr, key, "result chip");
  if (!pr.units) return v;
  const unc = pr.chips[key]?.unc;
  const name = chipName(key);
  const u: Json = unc ? ["Call", "pasupm", v, ["Chip", { str: chipToGiac(unc) }], ...(name ? [["Chip", { str: name }] as Json] : [])] : v;
  return later === undefined ? slotAfter(pr, u) : later === null ? u : ["Multiply", u, later]; // (R315: `later`, nameChip's below)
}

/** R315, units mode: a stored name with a unit (`name:<n>`, unitFormula.ts nameChips) is a result chip, its σ one input
 *  (`pasn_<n>`); a later appearance reads its first one's slot (unitFormula.ts puts none there). Elsewhere the name. */
export function nameChip(pr: ValueParser, name: string): Json {
  const key = nameKey(name), n = pr.units?.slots.length ?? 0, slot = pr.nameSlots.get(name);
  if (!pr.units || !pr.chips[key] || slot !== undefined) return pr.units && pr.chips[key] ? resultChip(pr, key, slot) : name;
  const v = resultChip(pr, key);
  pr.nameSlots.set(name, pr.units.slots.length > n ? `pasu${pr.units.slots.length}` : null);
  return v;
}

/**
 * docs/04 5.4 (R191; 2.3 #1): a lone 0, x, b or o in either case (R304: Home's Alpha types 0B101), then a digit run (for
 * hex A-F too) is one whole number, written in decimal (BigInt: 2^64-1 stays exact). A digit outside the base, a point,
 * an ᴇ after it, or a prefix at the end of the line is refused; `0x+1`, `0xy` stay 0 times x. The cursor goes past it.
 */
export function baseLiteral(pr: ValueParser, tok: Tok): Json | undefined {
  if (tok.v !== "0") return undefined;
  const p = pr.peek(1);
  const prefix = p?.t === "ch" ? p.v.toLowerCase() : "", base = BASE_PREFIX[prefix];
  if (!p || !base) return undefined;
  const hexLetter = (t: Tok | undefined): boolean => base === 16 && t?.t === "ch" && /^[A-Fa-f]$/.test(t.v);
  let k = pr.pos + 2;
  if (k === pr.toks.length) throw parseError("parse.baseNeedsDigits", { v: p.v });
  if (pr.toks[k]?.t !== "num" && !hexLetter(pr.toks[k])) return undefined;
  // R191f1: the line draws spacing between the 0 and the prefix, after the prefix or inside the digits: not one number
  if (p.t === "ch" && p.sp) throw parseError("parse.baseSpace");
  let digits = "";
  for (let t = pr.toks[k]; t && (t.t === "num" || hexLetter(t)); t = pr.toks[++k]) {
    if ((t.t === "num" || t.t === "ch") && t.sp) throw parseError("parse.baseSpace");
    digits += t.v;
  }
  if (!/^[0-9A-Za-z]+$/.test(digits)) throw parseError("parse.baseWhole");
  const bad = [...digits].find((d) => parseInt(d, 16) >= base);
  if (bad !== undefined) throw parseError("parse.baseDigit", { d: bad, base: String(base) });
  pr.pos = k;
  if (pr.isCmd(EMARK) || pr.isCmd("tfrac")) throw parseError("parse.baseWhole");
  return { num: BigInt(`0${prefix}${digits}`).toString() };
}

/** The value of a chip from the table, as one factor; a missing chip is an error, never a guess. */
export function chip(pr: ValueParser, key: string, what: string): Json {
  const c = pr.chips[key] && (pr.units ? pr.chips[key] : pureChip(pr.chips[key])); // G782: a ratio's pure number, outside the unit view
  if (!c) throw key === ANS_KEY ? parseError("parse.ansNone") : parseError("parse.valueMissing", { what });
  if (!c.exact) pr.inexact = true;
  if (c.unit && !pr.units) pr.unitDropped = true;
  // a value with an == or ≠ test in it stays a value (R18f3); R353: an exact chip with a unit goes by name, so a store keeps its unit (G371)
  const name = (!c.exact || c.unit !== undefined) && pr.named && !/==|<>|!=/.test(c.value) ? chipName(key) : undefined;
  if (name && pr.named) {
    chipToGiac(c.value); // the same refusals as a value put in
    pr.named[name] = c;
    return ["Chip", { str: name }];
  }
  return ["Chip", { str: chipToGiac(c.value) }];
}

/** R630: `target` (a stored list or matrix, Ans or a result chip holding one: `list`) with a bracket after it is its element,
 *  `L(2)`, `M(1,2)`, `M(2)` a row, from 1 (emit.ts Index, Giac's `of`); else (a number, the unit view) the bracket multiplies. */
export function indexAfter(pr: ValueParser, target: Json, list: boolean): Json {
  const t = pr.peek();
  if (!list || pr.units || t?.t !== "open" || t.v !== "(") return target;
  pr.pos++;
  return ["Index", target, ...pr.list(")")];
}

/** R630: the chip `key` as `read` gives it, indexed when its value (Giac's text) holds a list or matrix. */
export function chipIndex(pr: ValueParser, read: (pr: ValueParser, key: string) => Json, key: string): Json {
  return indexAfter(pr, read(pr, key), holdsList(pr.chips[key]?.value ?? ""));
}

/** Skip one {…} group (a chip's display argument), braces balanced. */
export function skipGroup(pr: ValueParser): void {
  pr.expectCh("{");
  for (let depth = 1; depth > 0; pr.pos++) {
    const t = pr.peek();
    if (!t) pr.fail("parse.unterminatedGroup");
    if (t?.t === "ch" && t.v === "{") depth++;
    else if (t?.t === "ch" && t.v === "}") depth--;
  }
}
