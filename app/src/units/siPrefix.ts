// SPDX-License-Identifier: GPL-3.0-or-later
// The SI prefix of a result (docs/04 2.7), for the unit evaluator in the worker (evaluate.ts) and Solve's answers on the
// main thread (solveJob.ts, G500). Plain TS, no engine.
import { siUnit } from "./dims.ts";

const PREFIXES: Readonly<Record<number, string>> = { [-15]: "f", [-12]: "p", [-9]: "n", [-6]: "µ", [-3]: "m", 0: "", 3: "k", 6: "M", 9: "G", 12: "T", 15: "P" };

/** The SI unit of `dimension` with the SI prefix that puts the number `value` (in SI; read only for a unit that takes a
 *  prefix) from 1 to 999, and its factor to SI; mass stops at kg. */
export function siPrefix(dimension: string, value: () => number): { text: string; factor: string } {
  const si = siUnit(dimension);
  const base = { text: si.text, factor: "1" };
  if (!si.prefixable) return base;
  const v = Math.abs(value()) * 10 ** -si.prefixable.exp10;
  if (!(v > 0) || !Number.isFinite(v)) return base;
  const e = Number(v.toExponential(11).split("e")[1]);
  // Mass stops at kg (a tonne is 1000 kg, not 1 Mg).
  const k = Math.min(Math.floor(e / 3) * 3, si.prefixable.symbol === "g" ? 3 : 15);
  const pfx = PREFIXES[k];
  if (pfx === undefined) return base;
  const exp10 = k + si.prefixable.exp10;
  return { text: pfx + si.prefixable.symbol, factor: exp10 >= 0 ? `${10n ** BigInt(exp10)}` : `1/${10n ** BigInt(-exp10)}` };
}
