// SPDX-License-Identifier: GPL-3.0-or-later
// R368: the check of an app's row (apps/appRow.ts) read back: the start's reader drops a row that fails it (state/storedItem.ts),
// the backup check refuses one (state/backup.ts), and the put path writes none (apps/appRowPut.ts). One rule: a field it would
// drop is a fault. Imported through storedItem.ts only, so it rides in the stored rows' reader's chunk (no chunk of its own in
// the start chunk's preload list).
import { validChips, type Chip } from "../input/chips.ts";
import { FULL_LIMIT } from "./results.ts";
import type { AppRow, ReadoutRow, SolveRow } from "../apps/appRow.ts";
import { IDENT } from "../calc/port.ts";
import { parseDec } from "../apps/decimal.ts";
import { isObject } from "./guards.ts";

const MARKS: readonly unknown[] = ["=", "≈", "⚠"];
const MAX = 10; // E1…E9, E0
/** `x` has exactly the keys `keys` (an optional one may be absent). */
const keysOnly = (x: Record<string, unknown>, keys: readonly string[]): boolean => Object.keys(x).every((k) => keys.includes(k));
const text = (x: unknown, max = FULL_LIMIT): x is string => typeof x === "string" && x !== "" && x.length <= max;
/** R368f1: the Num views' plain decimal (apps/decimal.ts parseDec, one rule) in the row's form: the exponent's `E`, no space. */
const dec = (x: unknown): x is string => typeof x === "string" && x.length <= 64 && !/[e\s]/.test(x) && parseDec(x) !== undefined;
const name = (x: unknown): boolean => text(x, 64) && IDENT.test(x);
/** R521f1: the longest unit text a slot gives, rounded up: 16 tokens (input/chipUnit.ts validSlot), each a prefix of 8, a unit
 *  of 32 and a power of 21 characters (`^(12345678/12345678)` and a sign), 15 dots, `1/(` and `)`: 995. */
const UNIT_TEXT = 1000;
/** R521: a Solve row's optional unit as written (`cm`), absent on a row from before it. */
const unit = (x: unknown): boolean => x === undefined || text(x, UNIT_TEXT);
/** The chip kept whole by the chips' check: the same keys, each with the same value. */
function keptWhole(chip: Chip | undefined, x: unknown): boolean {
  if (!chip || !isObject(x)) return false;
  const k = Object.keys(x);
  return k.length === Object.keys(chip).length && k.every((key) => JSON.stringify((chip as unknown as Record<string, unknown>)[key]) === JSON.stringify(x[key]));
}

function rowValue(x: unknown, extra: readonly string[] = []): boolean {
  if (!isObject(x) || !keysOnly(x, ["value", "mark", "chip", ...extra])) return false;
  const chip = validChips({ "res:0": x["chip"] })?.["res:0"];
  return dec(x["value"]) && MARKS.includes(x["mark"]) && keptWhole(chip, x["chip"]);
}

/** A stored row when whole, else undefined: every field there with its shape, none other (the chip by the chips' own check,
 *  input/chips.ts validChips, which must keep it as it is). */
export function validAppRow(x: unknown): AppRow | undefined {
  if (!isObject(x)) return undefined;
  if (x["kind"] === "solve") {
    const { equations: e, knowns: k, answers: a } = x;
    const ok =
      keysOnly(x, ["kind", "equations", "knowns", "answers"]) &&
      Array.isArray(e) && e.length >= 1 && e.length <= MAX && e.every((s) => text(s)) &&
      Array.isArray(k) && k.length <= 64 && k.every((v) => isObject(v) && keysOnly(v, ["name", "value", "mark", "unit"]) && name(v["name"]) && dec(v["value"]) && MARKS.includes(v["mark"]) && unit(v["unit"])) &&
      Array.isArray(a) && a.length >= 1 && a.length <= MAX && a.every((v) => rowValue(v, ["name", "unit"]) && name((v as Record<string, unknown>)["name"]) && unit((v as Record<string, unknown>)["unit"]));
    return ok ? (x as unknown as SolveRow) : undefined;
  }
  if (x["kind"] === "readout") {
    const ok =
      keysOnly(x, ["kind", "fn", "slot", "name", "x", "answer"]) &&
      text(x["fn"]) && text(x["slot"], 8) && /^[A-Z]\d$/.test(x["slot"] as string) && text(x["name"], 64) && dec(x["x"]) && rowValue(x["answer"]);
    return ok ? (x as unknown as ReadoutRow) : undefined;
  }
  return undefined;
}
