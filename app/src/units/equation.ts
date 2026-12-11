// SPDX-License-Identifier: GPL-3.0-or-later
// G388 (docs/04 4.3): an equation in the unit view, Giac side: a units check, then a value check. Each side is
// evaluated as a formula of its own (unitEval); the two must have one dimension. With no free letter and both sides
// exact, their values in SI are compared exactly, as the bridge gives them (kind and num/den, P20: no Giac text is
// compared): equal or different only when both are rationals; anything else (an exact irrational, G388f1), and a side
// that is not exact (a float, a σ, an inexact constant), leaves the values shown and not compared. Synchronous, UI-free.
// Only erasable TypeScript syntax.
import type { ParseNode } from "../engine/bridge.ts";
import type { HomeSettings } from "../engine/homeEval.ts";
import type { Giac } from "../engine/numeric.ts";
import { dimensionText } from "./dims.ts";
import { unitEval, withNames, type FormulaReader } from "./evaluate.ts";
import { isFormula, isUnitError, type FormulaResult, type Quantity, type UnitCheck, type UnitError, type UnitJob } from "./types.ts";

/** The relations the parser writes at the top of a formula; only `=` is checked. */
const RELATIONS: ReadonlySet<string> = new Set(["=", "==", "<", "<=", ">", ">=", "!=", "≠"]);

/** The SI number of the side unitEval just ran (pasuR[0], pasuq's answer: a term's number, or an exact 0) as `name`;
 *  the answer's tag read through the bridge's value (P20). */
function keepSide(giac: Giac, name: string): void {
  const tag = giac.value("pasuR[0][0]", []);
  giac.eval(`${name}:=${tag.kind === "integer" && tag.num === "0" ? "pasuR[0][2]" : "0"}`);
}

/** The exact rational stored as `name`, from the bridge's value (its kind and num/den, as numberOf reads them), else null. */
function rationalOf(giac: Giac, name: string): { p: bigint; q: bigint } | null {
  const v = giac.value(name, []);
  if ((v.kind !== "integer" && v.kind !== "rational") || v.num === undefined || v.den === undefined) return null;
  try {
    const q = BigInt(v.den);
    return q === 0n ? null : { p: BigInt(v.num), q };
  } catch {
    return null;
  }
}

/** Whether the exact values pasuL and pasuM are equal: both rationals, p₁·q₂ against p₂·q₁; undefined when either is
 *  not a rational (an exact irrational as √2: not compared, never a wrong verdict, G388f1). */
function compared(giac: Giac): boolean | undefined {
  const [l, r] = [rationalOf(giac, "pasuL"), rationalOf(giac, "pasuM")];
  return l && r ? l.p * r.q === r.p * l.q : undefined;
}

/** The value of a side is exact: its facts, no σ, no constant with a σ. */
const exact = (q: Quantity, job: UnitJob): boolean => q.value.facts.exact && !q.unc && !job.inexact;

/** The relation at the top of `text`: the head of the bridge's tree of it unevaluated (`treeOf`, P20), else null. */
function relationOf(text: string, treeOf: (text: string) => ParseNode | null | undefined): string | null {
  const top = treeOf(`quote(${text})`);
  return Array.isArray(top) && top[0] === 1 && RELATIONS.has(top[1]) ? top[1] : null;
}

/** The verdict on an equation's job (`sides`, equationJob.ts): a side's refusal, the mismatch of the two dimensions (the
 *  left's first), or UnitCheck with R121's names (`read`). A side that is a relation itself (Giac reads a = b < c as
 *  a = (b < c)) is refused as the text's split would refuse it: a second `=`, or another relation. */
export function unitCheck(giac: Giac, job: UnitJob, s: HomeSettings, reader: FormulaReader, treeOf: (text: string) => ParseNode | null | undefined, read: () => readonly string[]): UnitCheck | UnitError {
  const t0 = performance.now();
  if (!job.sides) return { error: "engine", detail: "an equation without its sides" };
  const [lj, rj] = job.sides;
  const inner = relationOf(lj.expr, treeOf) ?? relationOf(rj.expr, treeOf);
  if (inner !== null) return { error: inner === "=" ? "equationMany" : "relation" };
  const left = unitEval(giac, lj, s, reader);
  if (isUnitError(left)) return left;
  if (!isFormula(left)) keepSide(giac, "pasuL");
  const right = unitEval(giac, rj, s, reader);
  if (isUnitError(right)) return right;
  if (!isFormula(right)) keepSide(giac, "pasuM");
  const [a, b] = [left.dimension, right.dimension];
  if (a === null || b === null) return { error: "engine", detail: "a side of 0 without a dimension" };
  if (a !== b) return { error: "dimension", dims: [a, b] };
  const names = read();
  const verdict: UnitCheck = { kind: "check", dimension: a, dimensionText: dimensionText(a), unit: left.unit, ...(names.length ? { names: [...names] } : {}), ms: 0 };
  if (isFormula(left) || isFormula(right)) return { ...verdict, ms: performance.now() - t0 };
  const equal = exact(left, lj) && exact(right, rj) ? compared(giac) : undefined;
  return { ...verdict, values: [left, right], ...(equal !== undefined ? { equal } : {}), ms: performance.now() - t0 };
}

/** The unit view's answer to a job (EngineHost.unitsOrFormula): by the relation at the top of `job.expr` (relationOf),
 *  an equation's verdict, or another relation's refusal; else unitEval's answer; both with R121's names (`read`). */
export function unitAnswer(giac: Giac, job: UnitJob, s: HomeSettings, reader: FormulaReader, treeOf: (text: string) => ParseNode | null | undefined, read: () => readonly string[]): Quantity | FormulaResult | UnitCheck | UnitError {
  const relation = relationOf(job.expr, treeOf);
  if (relation === "=") return unitCheck(giac, job, s, reader, treeOf, read);
  if (relation !== null) return { error: "relation" };
  return withNames(unitEval(giac, job, s, reader), read);
}
