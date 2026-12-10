// SPDX-License-Identifier: GPL-3.0-or-later
// The one place that holds the per-view options of an entry's LaTeX → Giac step (G98, hind-2): the session and the
// golden runner both call it, so the gate checks the input the app sends.
import { latexToGiacInfo, userArraysOf, userFunctionsOf, userValuesOf, type LatexToGiacOptions } from "./latex-to-giac.ts";
import type { ChipTable } from "./chips.ts";
import type { ConstEntry, ConstTable } from "../engine/constUnc.ts";
import type { UserName } from "../engine/defs.ts";
import { currentNames, type Allocation, type NamePair, type Names } from "../engine/nameRegistry.ts";
import { withNames } from "./parseNames.ts";
import { parseError } from "../i18n/enParser.ts";

export type EntryView = "home" | "cas";

/** `consts` (R40): the constants it holds by name, as the engine takes them (constTableOf). */
type EntryResult = Omit<ReturnType<typeof latexToGiacInfo>, "consts"> & { consts?: ConstTable };

/** The Giac text of an entry in `view`. Home sends a chip that is not exact by name (`pasr_<k>`, R65/G49), and an
 *  inexact constant (`pasc_<id>`, R40); a power keeps Giac's principal root in both views (R66). `o` carries what is not
 *  per view: the entry's chips and the user's names, as the session holds them: its functions are calls (R56), its
 *  values of more than one letter are read as `\operatorname{name}` (R258); with `registry` (Home and CAS, R356) every name
 *  token is read through it, a new display listed in `names`. */
export function giacOfEntry(latex: string, view: EntryView, o: { chips?: ChipTable; names?: readonly (Pick<UserName, "name" | "kind"> & Partial<Pick<UserName, "shape" | "preview">>)[]; registry?: Names } = {}): EntryResult {
  const { names, ...rest } = o;
  const user = names ? { userFunctions: userFunctionsOf(names), userValues: userValuesOf(names), userArrays: userArraysOf(names) } : {};
  const r = latexToGiacInfo(latex, { ...rest, ...user, ...(view === "home" ? { chipNames: true } : {}) });
  return r.consts ? { ...r, consts: constTableOf(r.consts) } : (r as EntryResult);
}

type EntryOptions = { chips?: ChipTable; names?: readonly (Pick<UserName, "name" | "kind"> & Partial<Pick<UserName, "shape" | "preview">>)[] };
/** R356 (the session's Enter, Home and CAS): giacOfEntry through the session's registry. A line with no new name token is
 *  done at once (a refusal is thrown before this returns, R899); one with new ones is parsed again once `allocate` (the
 *  engine's `calc.allocate`, with Giac's free test) gave them engine names, or refused one with its words. `pairs`: the fresh ones. */
export function namedEntry(latex: string, view: EntryView, o: EntryOptions, calc: { allocate(display: string, earlier: readonly NamePair[]): Promise<Allocation> }): (EntryResult & { pairs?: NamePair[] }) | Promise<EntryResult & { pairs?: NamePair[] }> {
  const parse = (registry: Names): EntryResult => giacOfEntry(latex, view, { ...o, registry });
  const p = parse(currentNames());
  return p.names ? withNames(parse, currentNames(), (d, earlier) => calc.allocate(d, earlier)).then(({ r, pairs }) => ({ ...r, pairs })) : p;
}

/** R1003: Home's grammar with the user's names, allocating none (a Num value line, the matrix grid's checks, Copy as Python,
 *  the budget's typed inputs): `parse` through the session's registry, so a name token reads the value Home's Enter reads
 *  (R356: ΔT's `DeltaT_` beside a typed DeltaT); a display the registry lacks is refused ("Δx is not a stored name"). */
export function storedNames<R extends { names?: Readonly<Record<string, string>> }>(parse: (registry: Names) => R): R {
  const r = parse(currentNames());
  const fresh = r.names && Object.keys(r.names)[0];
  if (fresh !== undefined) throw parseError("parse.notStored", { text: fresh });
  return r;
}

/** R1003: giacOfEntry through storedNames (a Num line, the matrix grid). */
export const storedEntry = (latex: string, view: EntryView, o: EntryOptions): EntryResult =>
  storedNames((registry) => giacOfEntry(latex, view, { ...o, registry }));

/** R40: the constants an input holds by name (`pasc_<id>`), as the engine takes them (G26): the value and σ, and G81's
 *  basis and leaves (constants that share a leaf enter through their basis; without the two, each is an input of its
 *  own again). A stored basis is passed unchecked: the engine checks it before any use (constBasis.ts basisOf). */
function constTableOf(consts: ChipTable): ConstTable {
  const out: Record<string, ConstEntry> = {};
  for (const [id, c] of Object.entries(consts)) {
    const { value, unc, basis, basisLeaves } = c;
    out[id] = { value, ...(unc !== undefined ? { unc } : {}), ...(basis !== undefined ? { basis } : {}), ...(basisLeaves !== undefined ? { basisLeaves } : {}) };
  }
  return out;
}
