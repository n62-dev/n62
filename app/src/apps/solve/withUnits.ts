// SPDX-License-Identifier: GPL-3.0-or-later
// R521 (S45 rsu-2, docs/04 4.3; docs/archive/r-solveunits.md section 5): Solve with the units of its Num rows, behind the
// app's lazy import (only a solve with a unit on a row loads it, with G500's builder and the factor table). The rows become
// G500's plain request (units/solveJob.ts); each answer comes back in its row's unit, else the unit view's rule, and the
// row keeps that unit. The table is the unit view's (units/calc.ts unitTable: Find's factors and the units of your own).
import type { Calc, HomeResult, KnownValue, SolveOutcome, SolveRequest } from "../../calc/port.ts";
import { decimalToString, formatConfirmed, isWhole, isZero, type DecimalValue } from "../../engine/format.ts";
import { mapNames } from "../../engine/giacPrint.ts";
import { valuePrecision } from "../../engine/numericRead.ts";
import type { ChipUnit } from "../../input/chips.ts";
import { confirmed } from "../../engine/trust.ts";
import { slotDim } from "../../units/build.ts";
import { unitTable, type IndexSource } from "../../units/calc.ts";
import { siSlot } from "../../units/dims.ts";
import { unitErrorMessage } from "../../units/messages.ts";
import { answerUnit, solveJob, solveUnitErrorText, type SolveUnit } from "../../units/solveJob.ts";
import type { UnitSlot } from "../../units/types.ts";
import type { UnitDef } from "../../units/userUnits.ts";
import type { RowUnit } from "./units.ts";

/** Where the factor table comes from: Find's index and your own units by default (tests pass theirs). */
export interface UnitSource {
  index?: IndexSource;
  own?: readonly UnitDef[];
}

/** A solve's rows: the equations that are on (plain Giac text: slots in an equation are R503's), the knowns and the
 *  unknowns solved for, each with its row's slot when it has one. */
export interface UnitRows {
  equations: readonly string[];
  knowns: readonly (KnownValue & { slot?: UnitSlot })[];
  targets: readonly { name: string; guess: string; slot?: UnitSlot }[];
}

/** An absolute temperature unknown (°C, °F: G500 solves it in K, with an offset) solved in its row's unit itself: each use
 *  of the name in the plain equations is `factor·T + offset` in K, so the root is the row's number and its guess the row's
 *  value; nothing is converted after the solve. Every other unit is solved in its shown unit already, or in coherent SI
 *  whose prefix the answer picks (answerIn). */
function inRowUnit(request: SolveRequest & { kind: "equations" }, units: readonly SolveUnit[], guesses: readonly string[]): [SolveRequest, SolveUnit[]] {
  let equations = request.equations;
  const out = units.map((u): SolveUnit => {
    const { offset, ...rest } = u;
    if (offset === undefined) return u;
    const k = `((${u.factor})*${u.name}+(${offset}))`;
    equations = equations.map((e) => mapNames(e, (w) => (w.call || w.name !== u.name ? null : k), "typed"));
    return { ...rest, scale: u.shown, factor: "1" };
  });
  const next = request.guesses.map((g, i) => (units[i]?.offset === undefined ? g : (guesses[i] ?? g)));
  return [{ ...request, equations, guesses: next }, out];
}

/** The plain request of a solve with units, and the unit of each answer; or the refusal in G500's words. */
export async function unitRequest(calc: Pick<Calc, "unitDims">, rows: UnitRows, from: UnitSource = {}): Promise<{ request: SolveRequest; units: SolveUnit[] } | { refused: string }> {
  const table = await unitTable(from.index, from.own);
  if ("error" in table) return { refused: unitErrorMessage(table) };
  const equations = rows.equations.map((formula) => ({ formula, slots: [] }));
  const job = await solveJob({ equations, knowns: rows.knowns, targets: rows.targets }, table, { unitDims: (e, u) => calc.unitDims(e, u) });
  if ("error" in job) return { refused: solveUnitErrorText(job) };
  if (job.request.kind !== "equations") return job;
  const [request, units] = inRowUnit(job.request, job.units, rows.targets.map((t) => t.guess));
  return { request, units };
}

/** `r` times 10^k: the same digits and facts (a power of ten moves no confirmed digit), the shown and full texts again.
 *  R1070: an exact integer that the power leaves a fraction is its confirmed digits (no chip claims such a decimal exact). */
function timesTen(r: HomeResult, k: number, digits: number): HomeResult {
  if (k === 0 || !r.ok || !r.value) return r;
  const by = (d: DecimalValue): DecimalValue => (isZero(d) ? d : { ...d, exp: d.exp + k });
  const value = { re: by(r.value.re), im: by(r.value.im) };
  const P = valuePrecision(digits);
  const facts = r.facts.exact && !isWhole(value, digits) ? confirmed(P) : r.facts;
  const p = { ...facts, value };
  const { exact: _exact, rational: _rational, ...rest } = r; // Giac's exact text is the SI number's
  return { ...rest, facts, value, display: formatConfirmed(p, { format: "STD", digits }) ?? r.display, full: formatConfirmed(p, { format: "STD", digits: P }) ?? r.full };
}

/** The power of ten of an SI prefix's factor ("1000", "1/1000000"). */
const exp10 = (factor: string): number => (factor.startsWith("1/") ? -(factor.length - 3) : factor.length - 1);

/** One answer in its shown unit (G500's SolveUnit.shown; coherent SI with the prefix that puts it from 1 to 999), and the
 *  unit its row keeps then (null: a pure number with no unit). Coherent SI that takes no prefix (m/s, m², rad) has no slot
 *  of its own in `shown`: its row keeps the one of its dimension. */
export function answerIn(u: SolveUnit, r: HomeResult, digits: number): { result: HomeResult; unit: RowUnit | null } {
  if (!u.shown.prefix) {
    const slot = u.shown.slot ?? (u.dimension === "" ? undefined : siSlot(u.dimension));
    return { result: r, unit: slot ? { slot, text: u.shown.text } : null };
  }
  const a = answerUnit(u, r.value ? Number(decimalToString(r.value.re)) : Number.NaN);
  return { result: timesTen(r, -exp10(a.factor), digits), unit: { slot: siSlot(u.dimension, a.text), text: a.text } };
}

/** A solve's outcome with each answer in its shown unit, and the unit each answered row keeps. */
export function inRowUnits(r: SolveOutcome, units: readonly SolveUnit[], digits: number): { r: SolveOutcome; units: Record<string, RowUnit | null> } {
  const kept: Record<string, RowUnit | null> = {};
  const roots = r.roots.map((root) => {
    const u = units.find((x) => x.name === root.name);
    if (!u || !root.name) return root;
    const a = answerIn(u, root.result, digits);
    kept[root.name] = a.unit;
    return { ...root, result: a.result };
  });
  return { r: { ...r, roots }, units: kept };
}

/** A row's unit as a chip carries it (R61, units/chip.ts quantityChip): its text, dimension and slot; undefined when the
 *  table does not load or the text is over the chip's 40 characters. */
export async function chipUnit(u: RowUnit, from: UnitSource = {}): Promise<ChipUnit | undefined> {
  const table = await unitTable(from.index, from.own);
  if ("error" in table || u.text.length > 40) return undefined;
  try {
    return { text: u.text, dim: slotDim(u.slot, table), slot: u.slot };
  } catch {
    return undefined;
  }
}
