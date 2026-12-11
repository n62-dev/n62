// SPDX-License-Identifier: GPL-3.0-or-later
// G388 (docs/04 4.3): an equation in the unit view, main thread. The formula's top-level `=` splits it into two sides,
// and each side becomes a request of its own slots and constants (renumbered from 1), which build.ts makes a job as any
// formula; an end slot is refused. Whether the job is an equation is the host's to read from the bridge's tree
// (units/equation.ts); this split only finds the text of the two sides. Plain TS, no engine.
import { unbracket, walk } from "../engine/giacPrint.ts";
import { withPlaceholders } from "./placeholders.ts";
import type { UnitError, UnitJob, UnitRequest } from "./types.ts";

/** The two sides of a formula with exactly one `=` outside brackets (not part of <=, >=, !=, ==, :=, =>); "many" with
 *  two or more (a = b = c: no equation of two sides, refused); null with none, or a side empty. Brackets that hold the
 *  whole formula are taken off first (G388f1: `(1 m = 1 m)` is the equation, as the bridge's tree reads it). */
export function equationSides(typed: string): [string, string] | "many" | null {
  const formula = unbracket(typed, "typed");
  const at: number[] = [];
  walk(formula, 0, (k, depth, ch) => {
    if (depth === 0 && ch === "=" && !"<>!=:".includes(formula.charAt(k - 1)) && !"=>".includes(formula.charAt(k + 1))) at.push(k);
  }, "typed");
  if (at.length > 1) return "many";
  if (at.length !== 1) return null;
  const [left, right] = [formula.slice(0, at[0]).trim(), formula.slice(at[0]! + 1).trim()];
  return left && right ? [left, right] : null;
}

/** A σ chip's slot index on its side (null: its value is on the other side, where the chip is not read). */
const sideSlot = (n: number | undefined): number | null => (n === undefined ? null : n - 1);

/** The request of one side: its own slots and constants, in the request's order, renumbered from 1; no end slot. A σ
 *  chip (R271) keeps its index and gets its value's slot as renumbered. */
export function sideRequest(req: UnitRequest, side: string): UnitRequest {
  const used = { u: new Set<number>(), k: new Set<number>() };
  // the placeholders, read as build.ts reads them
  withPlaceholders(side, (kind, n, all) => {
    used[kind].add(n);
    return all;
  });
  const order = (s: Set<number>): number[] => [...s].sort((a, b) => a - b);
  const renumber = { u: new Map(order(used.u).map((n, i) => [n, i + 1])), k: new Map(order(used.k).map((n, i) => [n, i + 1])) };
  const formula = withPlaceholders(side, (kind, n, all) => {
    const to = renumber[kind].get(n);
    return to === undefined ? all : `pas${kind}${to}`;
  });
  const { end: _end, lone: _lone, ...rest } = req;
  return {
    ...rest,
    formula,
    slots: order(used.u).map((n) => req.slots[n - 1]!).filter((s) => s !== undefined),
    ...(req.consts ? { consts: order(used.k).map((n) => req.consts![n - 1]!).filter((c) => c !== undefined) } : {}),
    ...(req.sigmas ? { sigmas: req.sigmas.map((c) => ({ ...c, slot: c.slot === null ? null : sideSlot(renumber.u.get(c.slot + 1)) })) } : {}),
  };
}

/** The job of an equation: each side's job (`build`, build.ts buildJob of sideRequest) with both sides' typed units, the
 *  left's first, so the two show in one unit; `expr` and `number` are `(left)=(right)`; R121's `names` and `slotted` as
 *  the request's (the host's note on the names read as pure numbers leaves them out). An end slot is refused: both sides
 *  are shown in one unit already. */
export function equationJob(req: UnitRequest, [l, r]: [string, string], build: (side: UnitRequest) => UnitJob | UnitError): UnitJob | UnitError {
  if (req.end) return { error: "equationEnd" };
  const [a, b] = [build(sideRequest(req, l)), build(sideRequest(req, r))];
  if ("error" in a) return a;
  if ("error" in b) return b;
  const shows = [...(a.shows ?? []), ...(b.shows ?? [])];
  const both = (j: UnitJob): UnitJob => (shows.length ? { ...j, shows } : j);
  return { expr: `(${a.expr})=(${b.expr})`, number: `(${a.number})=(${b.number})`, inexact: a.inexact || b.inexact, names: req.names, slotted: req.slotted, sides: [both(a), both(b)] };
}
