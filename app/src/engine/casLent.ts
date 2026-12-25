// SPDX-License-Identifier: GPL-3.0-or-later
// G914: a CAS line takes an inexact constant or result chip by value, so the text Giac runs says nothing of it. The app
// names them beside the line (`lent`, keyed `pasr_<k>` / `pasc_<id>`), and here their facts weaken the result and the
// names it stored (docs/04 2.4, 2.8). CAS carries no σ: one that went in is why.sigmaLost and ⚠. Worker side only.
import { chipNameFacts, type ChipFactsTable } from "./chipFacts.ts";
import type { DefChange, NameFacts } from "./defs.ts";
import type { CasResult, ValueFacts } from "./types.ts";
import { exactFacts, unchecked, weaken } from "./trust.ts";

/** The facts each lent value passes on. */
export const lentFactsOf = (lent: ChipFactsTable = {}): NameFacts[] => Object.values(lent).map(chipNameFacts);

/** The run `out` with the facts of `lent`: on the result, its number's elements, and each variable it set (in this host's
 *  `log` too). A function's `definition` shows no value, so its row is left as it is (its facts are the stored
 *  function's, host.ts defsOf). */
export function casLent<R extends CasResult>(out: { result: R; defs: DefChange[] }, log: { record(changes: DefChange[]): void }, lent: ChipFactsTable = {}, definition = false): { result: R; defs: DefChange[] } {
  const facts = lentFactsOf(lent);
  if (!facts.length || !out.result.ok || definition) return out;
  const lost = Object.keys(lent).filter((k) => lent[k]!.unc !== undefined);
  const warned = lost.length ? [...facts, unchecked()] : facts;
  const row = lost.length ? [...facts, unchecked({ sigmaLost: lost })] : facts;
  const add = (f: ValueFacts, more: readonly ValueFacts[]): ValueFacts => more.reduce(weaken, f);
  const n = out.result.numeric;
  const numeric = n && { ...n, facts: add(n.facts, row), ...(n.items ? { items: n.items.map((it) => ({ ...it, facts: add(it.facts, warned) })) } : {}) };
  // a name set from a row whose σ is lost is ⚠ when read (as nameSigma.ts withSigmaLost, Home's)
  const defs = !lost.length ? out.defs : out.defs.map((c) => ("set" in c && c.set.kind === "var" ? { set: { ...c.set, facts: add(c.set.facts ?? exactFacts(), warned) } } : c));
  if (lost.length) log.record(defs.filter((c) => "set" in c));
  return { result: { ...out.result, facts: add(out.result.facts, row), ...(numeric ? { numeric } : {}) }, defs };
}
