// SPDX-License-Identifier: GPL-3.0-or-later
// R315 (r19 "Named values", R28 default 3): in the unit view a stored name whose definitions-log entry holds a unit (G371)
// reads as a result chip does (R63): a slot after its first appearance filled with its unit (input/unitFormula.ts), and
// its σ one input of key `pasn_<name>` (R115). Its chip's value is the name itself, which the engine holds. The unit
// view's parse table only (units/open.ts): Home has no units and reads the name as it always did. Plain TS.
import { chipUnit } from "./chipUnit.ts";
import { nameKey, type Chip, type ChipTable } from "./chips.ts";
import type { UserName } from "../engine/defs.ts";

/** The chips of the stored variables with a unit (checked, chipUnit), keyed `name:<name>`; σ only when nonzero. */
export function nameChips(names: readonly UserName[]): ChipTable {
  const out: ChipTable = {};
  for (const n of names) {
    const unit = n.kind === "var" && n.unit ? chipUnit({ value: n.name, exact: true, unit: n.unit as Chip["unit"] }) : undefined;
    if (!unit || !/^[A-Za-z]\w*$/.test(n.name)) continue;
    const f = n.facts;
    const sigma = f?.uncSigma !== undefined && Number(f.uncSigma) !== 0 ? f.uncSigma : undefined;
    out[nameKey(n.name)] = { ...(f ?? {}), value: n.name, exact: f === undefined, unit, ...(sigma ? { unc: sigma } : {}) };
  }
  return out;
}
