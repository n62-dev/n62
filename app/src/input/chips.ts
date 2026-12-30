// SPDX-License-Identifier: GPL-3.0-or-later
// Chips on the entry line (docs/04 sections 2.8 and 3.6): a history result `\res{k}{shown}`, the last result
// `\ans` and a constant `\const{ID}{symbol}`. Each chip is one MathLive macro the cursor cannot enter; the
// second argument is only what the chip shows. The value lives in the entry's chip table, which each history
// item stores beside its entry LaTeX, so the parser never waits for an engine or the Find index.
import type { ValueFacts } from "../engine/types.ts";
import type { SigmaFacts, UncWhy, UnitSlot } from "../units/types.ts";

/** R61: the unit a result chip from the unit view was shown in. Home has no units (P8): the unit is the chip's label
 *  ("unit dropped") and the slot the units key fills in again; it never reaches Home's arithmetic. */
export interface ChipUnit {
  /** The unit as shown ("km/h", "m²"), at most 40 characters. */
  text: string;
  /** Its dimension key, as the index writes it ("m1s-1"). */
  dim: string;
  /** Its tokens (Find unit and prefix ids), as Quantity.shownSlot (R60). */
  slot: UnitSlot;
  /** G932: the chip's σ carries ⚠, with this reason (Uncertainty.why). It is here, not on the chip, because a stored chip
   *  and a stored name (engine/nameSigma.ts unitOfStore) keep their `unit` whole: the row of a store from Units draws both
   *  (state/storeRow.ts). */
  uncWhy?: UncWhy;
}

/** The chip's facts are ValueFacts (G76): `exact` false when `value` is not the exact value (a rounded decimal, a
 *  constant with an uncertainty), so a result computed from it is never "="; a result chip that is not exact keeps the
 *  significant digits confirmed when it was shown and its ⚠ reason, which the next line keeps (R65, decisions M4-5).
 *  `reliableDigits` may be absent (stored chips and constants have none): the same as null. */
export interface Chip extends Omit<ValueFacts, "reliableDigits">, Partial<Pick<ValueFacts, "reliableDigits">> {
  /** Giac text the parser puts in place of the chip: an exact text (`1/3`, `sqrt(2)`) or a decimal with every confirmed digit. */
  value: string;
  /** A constant's standard uncertainty (CODATA), or a unit result's σ in the unit shown (R61), cut to σ's confirmed
   *  digits (R271f1); absent when exact. */
  unc?: string;
  /** R271f1: a unit result's σ from a result chip: its confirmed digits and ⚠ reason (units/sigmaFacts.ts), which the
   *  unit view gives σ again when the chip goes in; absent for a typed σ, which limits nothing. A stored one is kept as
   *  read back, unchecked: units/build.ts sigmaFacts checks it where it is used. */
  uncFacts?: SigmaFacts;
  /** R61: a unit result's unit (label and slot); absent on every other chip. A stored one is kept as read back, unchecked
   *  (the check is not in the start chunk, as G81's basis): read it through chipUnit (input/chipUnit.ts), which checks it. */
  unit?: ChipUnit;
  /** G81: an inexact constant's basis (Find's item, G80): its value over `pasl_<leaf>` names; absent on a chip
   *  stored before G81, which keeps its own value and σ. */
  basis?: string;
  /** G81: the leaves `basis` uses, with their values and standard uncertainties. */
  basisLeaves?: Record<string, { value: string; unc: string }>;
}

/** Keys: `res:<k>` for `\res{k}{…}`, `const:<ID>` for `\const{ID}{…}`, `ans` for `\ans` (filled at Enter). */
export type ChipTable = Record<string, Chip>;

export const resKey = (k: number | string): string => `res:${k}`;
export const constKey = (id: string): string => `const:${id}`;
export const ANS_KEY = "ans";

/** The chips a LaTeX string refers to, as table keys (to keep only those in a history item). */
export function chipKeysIn(latex: string): Set<string> {
  const keys = new Set<string>();
  for (const m of latex.matchAll(/\\(res|const)\{([^{}]*)\}|\\ans(?![A-Za-z])/g)) {
    if (m[1] === "res") keys.add(resKey(m[2] as string));
    else if (m[1] === "const") keys.add(constKey(m[2] as string));
    else keys.add(ANS_KEY);
  }
  return keys;
}

/** Only the entries of `table` that `latex` refers to. Ans is resolved at Enter and never kept in a table (a recall
 *  resolves it again, R836: the line and a recall keep the live `\ans`); the row keeps what it was apart, in HistoryItem.ans (G642),
 *  and its history draws that as `\ansv{shown}`. */
export function pruneChips(table: ChipTable, latex: string): ChipTable {
  const used = chipKeysIn(latex);
  const out: ChipTable = {};
  for (const [k, c] of Object.entries(table)) if (k !== ANS_KEY && used.has(k)) out[k] = c;
  return out;
}

/** A stored chip table read back from IndexedDB: keep the well-formed entries only. */
export function validChips(x: unknown): ChipTable | undefined {
  if (!x || typeof x !== "object") return undefined;
  const out: ChipTable = {};
  for (const [k, c] of Object.entries(x as Record<string, unknown>)) {
    if (!/^(res:\d+|const:[A-Za-z0-9_]+)$/.test(k) || !c || typeof c !== "object") continue;
    const { value, exact, unc, reliableDigits: rd, warn, basis, basisLeaves, unit, uncFacts } = c as Record<string, unknown>;
    if (typeof value !== "string" || typeof exact !== "boolean") continue;
    // R61: a value with an uncertainty is never exact (decisions M4-4); such an entry is not ours
    if (exact && typeof unc === "string") continue;
    // G81: a constant's basis and leaves as stored, unchecked: basisOf (constBasis.ts) checks their types and each
    // leaf the basis names before any use, so a malformed or absent one keeps today's path (the check is not in the
    // start chunk)
    const chip: Chip = { value, exact };
    if (typeof unc === "string") Object.assign(chip, { unc }, basis !== undefined ? { basis } : {}, basisLeaves !== undefined ? { basisLeaves } : {});
    if (rd === null || (typeof rd === "number" && Number.isInteger(rd) && rd >= 0 && rd <= 1000)) chip.reliableDigits = rd;
    // R271f1: a σ's facts as stored, as the unit below; units/build.ts sigmaFacts (off the start chunk) checks them before any use
    if (typeof unc === "string" && uncFacts && typeof uncFacts === "object") chip.uncFacts = uncFacts as SigmaFacts;
    if (warn === "unaudited" || warn === "unchecked") chip.warn = warn;
    // R61: a result chip's unit as stored; chipUnit (chipUnit.ts, off the start chunk) checks its shape before any use
    if (k.startsWith("res:") && unit && typeof unit === "object") chip.unit = unit as ChipUnit;
    out[k] = chip;
  }
  return Object.keys(out).length ? out : undefined;
}
