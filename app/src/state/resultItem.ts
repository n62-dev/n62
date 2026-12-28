// SPDX-License-Identifier: GPL-3.0-or-later
// R155f2: what a history item keeps of an engine result (G86's rule, docs/04 2.8), split from state/results.ts: it runs once
// a result is in, never at the first frame or the first key, so it is a lazy chunk (state/itemLoad.ts) and the decimal
// code of engine/format.ts it reads stays out of the start chunk. Pure TypeScript, no runes; the golden runner calls it too.
import { decimalFromString, isZero, type DecimalValue } from "../engine/format.ts";
import { decimalFromRational } from "../engine/rational.ts";
import { PASDEG } from "../engine/pasdeg.ts";
import { bracesOf, callsOf, topLevelArgs } from "../engine/giacPrint.ts";
import { WORD_OP_NAMES, wordOpArgs } from "../engine/wordOps.ts";
import { FULL_LIMIT, HISTORY_LIMIT, ITEMS_LIMIT, rationalOf, rowUid, type CasIn, type FactsSource, type HomeIn, type ItemResult } from "./results.ts";
import type { ResultFacts } from "./displayMode.ts";
import type { CalcSettings } from "../calc/port.ts";
import type { ChipFactsTable } from "../engine/chipFacts.ts";
import type { ChipTable } from "../input/chips.ts";
import { chipUnit } from "../input/chipUnit.ts";
import type { HistoryItem, Session } from "./session.svelte.ts";

/** The chips an input holds by name (`pasr_<k>`), as the engine takes them (G49): the value and the facts. Here, not in
 *  results.ts, since G211: only a job reads it, after this chunk is in (Session.finish), so it is out of the start chunk. */
export function chipFactsOf(named: ChipTable): ChipFactsTable {
  const out: Record<string, ChipFactsTable[string]> = {};
  for (const [k, c] of Object.entries(named)) {
    const unit = chipUnit(c); // G371: a stored chip's unit, checked before a name keeps it
    out[k] = { value: c.value, reliableDigits: c.reliableDigits ?? null, exact: c.exact, ...(c.warn ? { warn: c.warn } : {}), ...(c.unc !== undefined ? { unc: c.unc } : {}), ...(unit ? { unit } : {}) };
  }
  return out;
}

/** R265: whether a row of the Giac text `giac` reads the angle (the tag in the other mode): it holds the degree factor.
 *  The one place that decides it, for a line's row (withJob) and a unit view's row (units/row.ts unitRow, R915). */
export const readsAngleOf = (giac?: string): boolean => giac?.includes(PASDEG) === true;

/** R552: whether a row of the Giac text `giac` calls a word op (shl, shr, rotl, rotr, bnot) by its name, not as part of a longer one,
 *  and leaves out an argument (the word size or its sign): its value then rests on the word in force, so the row keeps the word it
 *  ran in (`word`) and is tagged when another is in force. A call that names its word and sign (`shl(1,7,8,0)`) does not. */
export const readsWordOf = (giac?: string): boolean =>
  giac !== undefined &&
  callsOf(giac, WORD_OP_NAMES, "typed").some((c) => topLevelArgs(giac.slice(c.open + 1, c.close < 0 ? undefined : c.close), "typed").length < wordOpArgs(c.name));

/** G211: what a row keeps of its job: the Giac text sent (none over FULL_LIMIT, as `full`), the angle and digits it ran
 *  in (`s`, the settings at job time), and the word the port says the request carried. Absent ones are not set. */
function withJob(out: ItemResult, r: Pick<ItemResult, "word" | "reads"> & { programs?: string[] }, giac?: string, s?: Pick<CalcSettings, "angle" | "digits">): ItemResult {
  if (giac !== undefined && giac.length <= FULL_LIMIT) out.giac = giac;
  if (s) Object.assign(out, { angle: s.angle, digits: s.digits });
  if (readsAngleOf(giac)) out.readsAngle = true; // R265: not tied to the stored text's length
  if (r.word) out.word = r.word;
  // R552: the word it ran in is `word`, tagged when another is in force; R552f1: also when a stored function it reaches, or a stored value it read, calls one
  if (readsWordOf(giac) || r.programs?.some(readsWordOf) || r.reads?.some((d) => readsWordOf(d.value))) out.readsWord = true;
  if (Array.isArray(r.reads)) out.reads = r.reads.filter((d) => d.value.length <= FULL_LIMIT); // G213f1: as `full`, a longer one not kept
  return out;
}

/** Engine text with a decimal point or an E exponent is rounded digits, not an exact value. */
const isDigitsText = (t: string): boolean => /\.|\d[eE][+-]?\d/.test(t);
/** The facts of an engine result, as kept in a history item: its ValueFacts whole (G76), with its elements'. Undefined:
 *  too large to keep. */
export function factsFrom(r: FactsSource): ResultFacts | undefined {
  const f: ResultFacts = { ...r.facts };
  if (r.digits !== undefined) f.digits = r.digits;
  if (r.items) {
    if (r.items.length > ITEMS_LIMIT) return undefined;
    f.items = r.items.map((it) => ({ ...it.facts, ...(it.value ? { value: it.value } : {}) }));
    if (r.shape) f.shape = r.shape;
  }
  if (r.braces) f.braces = r.braces;
  return f;
}

/** A true or false: as approximate as an inexact chip it came from (R18f1; decisions M4-4). */
const isTruth = (t: string): boolean => /^(true|false)$/.test(t);

/** A Home result as a history item keeps it; `inexactInput`: an inexact chip or constant went into the input; `giac`
 *  and `s`: the text sent and the settings of the job (withJob; absent for the golden runner and a unit row's number). */
export function homeItem(r: HomeIn, inexactInput: boolean, giac?: string, s?: Pick<CalcSettings, "angle" | "digits">): ItemResult {
  const out = withJob({ approximate: r.approximate || (inexactInput && isTruth(r.display)) }, r, giac, s);
  if (r.value) out.value = r.value;
  if (r.ok && r.uncTerms?.length) out.uncTerms = r.uncTerms; // G274: beside the facts, never in them
  if (r.ok && r.uses?.length) out.defsUsed = r.uses; // G212: as a CAS row's `uses`, under its own name (HistoryItem.defsUsed)
  if (r.ok) {
    const f = factsFrom(r);
    if (f) out.facts = f;
  }
  // A result that is not exact (a float, or from an inexact chip or constant) has no exact rational either (G919):
  // no "the exact value is", no Copy as › Exact, no fraction or base form (docs/04 2.4, 2.8).
  const inexact = r.approximate || inexactInput;
  const q = r.value && !inexact ? rationalOf(r.exact) : undefined;
  if (q) out.rational = q;
  // The chip value (docs/04 2.8): an exact result's exact text when it fits in 2 kB, else the engine's `full` (the
  // confirmed decimal), never nothing for a number (R44, F37). A result that is not exact (a float, or from an inexact
  // chip or constant) carries its confirmed decimal, never the rational of more digits (R65, D1, D2).
  const exactText = !inexact && r.exact !== undefined && r.exact.length <= FULL_LIMIT ? r.exact : undefined;
  const full = exactText ?? (r.full || (inexact ? undefined : r.exact));
  if (r.ok && full && full.length <= FULL_LIMIT) {
    out.full = full;
    // A decimal cut from a longer exact text, or from a value with more digits, is not exact, though the value is.
    const cut = r.exact !== undefined || r.value?.re.sticky === true || r.value?.im.sticky === true;
    out.fullExact = !inexact && (full === exactText || (!cut && (r.facts.exact || !isDigitsText(full))));
    // G46f1: a symbolic result whose chip text (radian) differs from the text drawn (DEG) copies the drawn text.
    if (!r.value && !r.items && full !== r.display && r.display.length <= FULL_LIMIT) out.drawn = r.display;
    // G109: a list of Giac's list type: the chip keeps Giac's `list[…]` (Giac reads it back), the copy has braces
    // (the drawn text above when there is one: in DEG it is the degree text, `full` the radian one)
    if (r.braces && out.drawn === undefined) out.drawn = bracesOf(full);
  }
  return out;
}

/** G918f1: the numeric result `n` is proven exact and is the real number `d`, no digit cut off either. */
function isNumber({ value, facts }: HomeIn, d: DecimalValue): boolean {
  const re = value!.re;
  return facts.exact && isZero(value!.im) && !re.sticky && !d.sticky && re.neg === d.neg && re.digits === d.digits && re.exp === d.exp;
}

/** A CAS result (or error) as a history item keeps it; `inexactInput`, `giac` and `s` as for homeItem. */
export function casItem(r: CasIn, inexactInput: boolean, giac?: string, s?: Pick<CalcSettings, "angle" | "digits">): ItemResult {
  const out = withJob({ approximate: false }, r, giac, s);
  if (!r.ok) return out;
  // A plain number (3/4, 2.5): the Format key can show it in the other forms.
  const q = rationalOf(r.text);
  const dec = q ? decimalFromRational(BigInt(q.n), BigInt(q.d)) : decimalFromString(r.text);
  if (dec) out.value = { re: dec, im: decimalFromRational(0n, 1n) };
  // G918f1: a numeric row's text is rounded (cos(10^-10) draws "1"): a rational only from a value proven exact that is the
  // number drawn, no digit cut (its 40 digits alone can round to it too: tanh(200) reads "1")
  if (q && dec && !inexactInput && !r.approximate && (!r.numeric?.value || isNumber(r.numeric, dec))) out.rational = q; // G919: as homeItem
  // A float result: every confirmed digit the engine gave (r.text is drawn at the shown digits only).
  const nf = r.numeric?.full;
  const full = nf !== undefined && nf.length > 0 ? nf : (r.full ?? r.text); // G46: the radian text, not the DEG drawing
  if (full.length <= FULL_LIMIT) {
    out.full = full;
    out.fullExact = !inexactInput && !r.approximate && !isDigitsText(full); // R65 (D2): an inexact chip's result never is; nor a float's (G86f1)
  }
  if (r.full !== undefined && r.full !== r.text && !r.numeric?.value && r.text.length <= FULL_LIMIT) out.drawn = r.text; // G46f1
  // A true or false that rests on a float, or on an inexact chip, is marked approximate (R18f1); a non-number with a
  // float in it comes approximate and unchecked, so ⚠ (G27)
  if (r.approximate || (inexactInput && isTruth(r.text))) out.approximate = true;
  // G914: a result from an inexact input has facts too (docs/04 2.4, 2.8), with the engine's ⚠, count and σ-lost reason
  if (out.approximate || inexactInput) out.facts = { ...(r.numeric ? {} : r.facts), exact: false, reliableDigits: r.numeric ? null : (r.facts.reliableDigits ?? null) };
  // A result with a float in it comes with its value and facts (docs/04 2.9): drawn by our formatter, marked. A list or
  // matrix has no value but its elements' facts (`items`), kept as Home keeps them (G794: it was unmarked).
  const n = r.numeric;
  if (n?.value || n?.items) {
    if (n.value) out.value = n.value;
    const f = factsFrom(n);
    if (f) out.facts = f;
    if (n.full.length <= FULL_LIMIT) {
      out.full = n.full;
      out.fullExact = false;
    }
  }
  // G918: a DEG answer drawn as its value: Ans and chips keep the exact text (an inexact input's keeps the digits, R65)
  if (r.exactFull !== undefined && !inexactInput && r.exactFull.length <= FULL_LIMIT) {
    out.full = r.exactFull;
    out.fullExact = true;
    if (r.exactShown !== undefined && r.exactShown.length <= FULL_LIMIT) out.exactShown = r.exactShown; // G918f1
  }
  // G914: an exact-looking one keeps its own text (a fraction stays one), unless there are digits to cut
  if (inexactInput && !out.approximate && !n?.value && !n?.items && out.facts?.reliableDigits === null) out.asWritten = true;
  return out;
}

/** G211: a unit row (units/row.ts putRow) as Home's history takes it: the id and uid of the row it replaces (`old`: one
 *  uid per unit visit), else new ones; `at` (it finished now), and the angle and digits it was worked out in (the
 *  session's settings now, as the view read them for the request). Here in the item chunk, as the rest of a row's facts. */
export function placed(s: Session, row: Omit<HistoryItem, "id">, old: HistoryItem | undefined, fresh?: number): HistoryItem {
  const id = old ? old.id : (fresh ?? s.newId());
  return { ...row, id, uid: old?.uid ?? rowUid(id), at: Date.now(), angle: s.settings.angle, digits: s.settings.digits };
}

/** Put `row` in Home's history (R1007: Units' with `place` "units"): in place of the row `id` while that is still there,
 *  else as a new last row, or with `fresh` (R521f1: an id taken earlier, Session.newId) above the rows entered since it was
 *  taken. Saved with the history. Returns the row's id. G211: the row it replaces gives its uid (one per visit; placed). The put path of a
 *  row another view writes: the unit view's (units/row.ts, R63) and an app's (apps/appRowPut.ts, R368); here in the item
 *  chunk with placed, so neither adds a chunk of its own to the start's preload list. */
export function putRow(s: Session, row: Omit<HistoryItem, "id">, id?: number, place: "home" | "units" = "home", fresh?: number): number {
  const list = s[place];
  const k = id === undefined ? -1 : list.findIndex((i) => i.id === id);
  const item = placed(s, row, list[k], fresh);
  if (k < 0) {
    let end = list.length;
    while (end > 0 && list[end - 1]!.id > item.id) end--;
    list.splice(end, 0, item);
  } else list[k] = item;
  if (list.length > HISTORY_LIMIT) list.splice(0, list.length - HISTORY_LIMIT);
  s.saveHistory();
  return item.id;
}
