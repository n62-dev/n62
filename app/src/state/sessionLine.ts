// SPDX-License-Identifier: GPL-3.0-or-later
// G210: one result as one JSON line, the session format (v0, a preview: no reader has used it yet). Pure, no runes, a
// type-only import of the session (units/row.ts says why); a lazy module, imported by nothing in the start chunk.
//
// The format (docs/04 2.6): one line per result, UTF-8, each ending in `\n`; appended, never edited. A reader skips a
// torn last line (a crash can leave one), ignores a field it does not know and does not rely on the order of fields; any
// field can be absent or `null`. A repeated `id` that is not `null` (delivery is at least once, G219): the last one wins.
// `gap: n` on a line says n earlier lines were dropped before it (G219). The fields, in the order written:
//   v        0 until a release says the format is kept; from 1 on it rises only when an existing field's meaning changes
//   app      the app's version: `input` and `giac` are N62's own texts (`\res{7}{…}`, `pasr_7`, `pasdeg`, `e_`), read as
//            that version reads them
//   id       the row's uid (G211), the same across runs and store round trips; null for a row without one
//   t        when the line was written, UTC, ISO 8601 ending in `Z`
//   view     `home` or `cas`
//   input    the entry as MathLive LaTeX
//   giac     the Giac text the entry was sent as; null when the row does not keep it
//   chips    each chip key of the row's table (`res:7`, `const:c`): the value it held and whether it was exact; G217:
//            `unc`, its σ (a unit result's in the unit shown, R61, or a constant's), when it had one. R968: outside a
//            unit-view row, a chip in one ratio unit (%, ‰, ppm, ppb) is the pure number the row took (G782: value and
//            σ over its power of ten, a quotient of whole numbers in lowest terms), as `ans` is
//            `\res{k}` in `input` and `pasr_<k>` in `giac` name the entry `res:k` of the same line, never another
//            line. Absent without a table. Ans is not kept (resolved at Enter), so a line with `\ans` has no value for it
//   ok       the row finished with a result
//   error    the error's text, when the row ended in one
//   exact    the exact text (Giac's), when the row has one. Like `giac` it is Giac's text and always read in radians,
//            whatever `angle` says: a DEG row `\sin(x)` has `exact` sin(pi*x/180) and `value` sin(x) (G46f1)
//   value    the value as Copy writes it (every confirmed digit up to 40, docs/04 2.6), always with `.`; the number alone
//            (a unit row's σ and unit are in their fields); a warned row's too, not cut to its shown digits as Copy cuts it
//            (G796: `warn` and `reliableDigits` say so, and Copy as Python matches it against the chips' values)
//   mark     `=`, `≈` or `⚠`: the mark of the row at its digits, as Copy reads it
//   warn     `unaudited` or `unchecked`: why a ⚠ although the digits agree
//   reliableDigits  the digits the agreement check confirmed; null: none in doubt (absent: the row has no facts)
//   unit, dim, sigma, sigmaWhy  a unit-view row's unit, dimension key, σ (2 digits, in `unit`) and why σ has ⚠
//   slots    G216: a unit-view row's filled slots and end slot by prompt id (`u1`, `end`; units/types.ts UnitSlot), as the
//            row keeps them (input/unitFormula.ts puts the prompts in `input`); absent on another row
//   slotNames  R315f1: a unit-view row's stored names with a unit that took a slot (Giac names, in the order they first
//            appear in `input`), so a reader gives them the slots `slots` names; absent when there is none
//   formula  R347: `true` on a unit-view row whose result is a formula with letters and no values (units/formulaRow.ts):
//            `value` is its text, no number; absent on another row
//   row      R368: `solve` or `readout` on an app's row (apps/appRow.ts, a Solve answer, a Function readout): `input` is then its
//            request as text (the equations and the knowns, `V = I·R | I = 2, R = 4700`), no LaTeX; `mark` the worst of its
//            answers' (a ⚠ is never hidden), `value` the one answer's (absent with several); Copy as Python leaves it untranslated
//   answers  R368: an app's row's answers, each `{"name":…,"mark":…,"value":…,"chip":{"value":…,"exact":b}}`: its own mark
//            as the app showed it, its plain decimal (`.`, `E`) and the chip a tap on the row inserts; absent on another row.
//            R521: `"unit":"cm"` after `value` on a Solve answer whose row has a unit: `value` (the line's too) is the number
//            in that unit; absent on an answer without one. A known's unit stands in `input` (`v = 2 m/s`)
//   angle    `rad` or `deg`, the angle mode the row was worked out in; null when the row does not keep it. It applies
//            to `input` and `value` only, never to `giac` or `exact` (radians)
//   digits   the digits setting of the row; null when the row does not keep it
//   word     `{"bits":n,"signed":b}`, the word (R194: 8, 16, 32 or 64 bits) the row's job ran in; null when the row does
//            not keep it. shl, shr, rotl, rotr and bnot read it: `shl(3,7)` is 384 in 64 bits, 128 in 8 bits unsigned,
//            −128 in 8 bits signed (engine/wordOps.test.ts)
//   defs     the stored values the input read: name, preview, the view that stored it
//   ans      G213f1: `{"value":…,"exact":b}`, the value Ans held at Enter, on a line whose input reads `\ans`; kept here, not
//            in `chips`, so a recalled entry resolves Ans again. The row's snapshot holds more (G642: the chip, the LaTeX the
//            source row showed, its uid); the line writes these two only. Absent on a line written before G213f1
//   reads    G213f1: `[{"name":…,"value":…,"exact":b}]`, each stored name the input read (Home and CAS) with Giac's full text
//            of its value before the row ran (radians, as `exact`) and whether it is exact; `[]` when it read none; a
//            value over 2 kB is left out. Absent on a line written before G213f1: such a line says nothing of its names
import { DECIMAL_KEEP } from "../engine/format.ts";
import { copyFull, copyMark, entryText, type CopySource } from "../clipboard/text.ts";
import { rowText, type RowAnswer, type RowMark } from "../apps/appRow.ts";
import { markFor, modeOf, type DisplayContext } from "./displayMode.ts";
import type { HistoryItem } from "./session.svelte.ts";
import type { Chip } from "../input/chips.ts";
import { pureChip } from "../input/ratioChip.ts";
import { isFormulaRow } from "../units/formulaRow.ts";

/** The format's version (see the header): 0, a preview. */
const SESSION_LINE_VERSION = 0;

export interface LineOptions {
  /** When the line is written. */
  t: Date;
  /** The app's version (package.json). */
  app: string;
}

const str = (x: unknown): string | undefined => (typeof x === "string" ? x : undefined);

/** The display settings the row's mark is read at: its own digits and angle; the digits the value is written with
 *  when the row keeps none (the engine's own `facts.digits` comes first in markFor). Format: the row's own, else STD. */
function rowContext(i: HistoryItem): DisplayContext {
  const rd = i.facts?.reliableDigits;
  const own = rd === null || rd === undefined ? DECIMAL_KEEP : Math.max(1, Math.min(rd, DECIMAL_KEEP));
  return { format: "std", digits: i.digits ?? own, fixDecimals: 4, angle: i.angle ?? "rad" };
}

/** The row's mark: Copy's (copyMark) for a number; for a result without one, its facts' (a float in it: ≈ or ⚠), else
 *  `=` for an exact text, `≈` when an inexact chip went in. */
function markOfRow(i: HistoryItem): string {
  const ctx = rowContext(i);
  const m = i.value ? copyMark(i, ctx) : markFor(i, modeOf(i, ctx), ctx);
  if (m) return m.mark;
  return i.inexactInput || i.approximate ? "≈" : "=";
}

/** `(p/q)/10^n` or `(p)/10^n` (ratioChip.ts overPowerOfTen's quotient) as one quotient in lowest terms, so the line
 *  holds the exact text Giac gives for it (`(21/50)/10^2` → `21/5000`); any other text as it is. */
function lowest(text: string): string {
  const m = /^\((-?)(\d+)(?:\/(\d+))?\)\/10\^(\d+)$/.exec(text);
  if (!m || m[3] === "0") return text;
  const [p, q] = [BigInt(m[2] as string), BigInt(m[3] ?? "1") * 10n ** BigInt(m[4] as string)];
  let [a, b] = [p, q];
  while (b !== 0n) [a, b] = [b, a % b];
  const d = a === 0n ? q : a;
  return `${m[1] && p !== 0n ? "-" : ""}${p / d}${q / d === 1n ? "" : `/${q / d}`}`;
}

/** R968: the chip as the row took it: outside the unit view (`units` absent) a ratio unit's pure number, as the parser
 *  reads it (input/parseValues.ts chip, G782), its quotient in lowest terms; in a unit-view row as it is (its slot). */
function taken(c: Chip, unitRow: boolean): Chip {
  if (unitRow) return c;
  const p = pureChip(c);
  return p === c ? c : { ...p, value: lowest(p.value), ...(p.unc !== undefined ? { unc: lowest(p.unc) } : {}) };
}

/** R368: the worst of an app row's marks (⚠ over ≈ over =): the line's one `mark` never hides an answer's ⚠. */
const worst = (answers: readonly RowAnswer[]): RowMark => answers.reduce<RowMark>((m, a) => ("=≈⚠".indexOf(a.mark) > "=≈⚠".indexOf(m) ? a.mark : m), "=");

/** One result as one line of the session format (v0), without its `\n`; undefined for a row that is no result
 *  (pending, a note). */
export function sessionLine(item: HistoryItem, o: LineOptions): string | undefined {
  if (item.status === "pending" || item.status === "note") return undefined;
  const done = item.status === "done";
  const u = item.units as { unit?: unknown; dim?: unknown; unc?: { text?: unknown; why?: unknown }; slots?: unknown; slotNames?: unknown } | undefined; // read back unchecked
  const chips = item.chips ? Object.fromEntries(Object.entries(item.chips).map(([k, x]) => [k, taken(x, !!u)] as const).map(([k, c]) => [k, { value: c.value, exact: c.exact, ...(c.unc !== undefined ? { unc: c.unc } : {}) }])) : undefined;
  // R963: a unit row's Ans with a unit or σ (the view reads R61's chip) is no number: not written, so Python refuses it
  const ans = item.ans && !(u && (item.ans.unit || item.ans.unc !== undefined)) ? taken(item.ans, !!u) : undefined;
  const src: CopySource = { ...item, units: undefined };
  const a = done && item.app ? rowText(item.app, false, (l) => entryText(l)) : undefined; // R368: an app's row, from its own parts
  const used = item.uses ?? item.defsUsed; // G212: a Home row's own field (HistoryItem.defsUsed)
  const line = {
    v: SESSION_LINE_VERSION,
    app: o.app,
    id: item.uid ?? null,
    t: o.t.toISOString(),
    view: item.view,
    input: a ? a.input : item.latex,
    giac: item.giac ?? null,
    chips,
    ok: done,
    error: done ? undefined : item.text,
    exact: done && item.fullExact ? item.full : undefined,
    value: a ? (a.answers.length === 1 ? a.answers[0]?.value : undefined) : done ? copyFull(src, { kept: true }) : undefined,
    mark: a ? worst(a.answers) : done ? markOfRow(item) : undefined,
    warn: done ? item.facts?.warn : undefined,
    reliableDigits: done ? item.facts?.reliableDigits : undefined,
    unit: str(u?.unit),
    dim: str(u?.dim),
    sigma: str(u?.unc?.text),
    sigmaWhy: str(u?.unc?.why),
    slots: u?.slots && typeof u.slots === "object" ? u.slots : undefined,
    slotNames: Array.isArray(u?.slotNames) && u.slotNames.length ? u.slotNames.filter((n): n is string => typeof n === "string") : undefined,
    formula: isFormulaRow(item) || undefined,
    row: a && item.app?.kind,
    answers: a?.answers.map((x) => ({ name: x.name, mark: x.mark, value: x.value, unit: x.unit, chip: { value: x.chip.value, exact: x.chip.exact, ...(x.chip.unc !== undefined ? { unc: x.chip.unc } : {}) } })),
    angle: item.angle ?? null,
    digits: item.digits ?? null,
    word: item.word ?? null,
    defs: used?.length ? used.map((d) => ({ name: d.name, preview: d.preview, view: d.view })) : undefined,
    ans: ans ? { value: ans.value, exact: ans.exact } : undefined,
    reads: item.reads?.map((d) => ({ name: d.name, value: d.value, exact: d.exact })),
  };
  return JSON.stringify(line);
}
