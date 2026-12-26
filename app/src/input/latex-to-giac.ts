// SPDX-License-Identifier: GPL-3.0-or-later
// LaTeX -> Giac with our own parser (no Compute Engine). Same output stage as serialize.ts.
import { parseError } from "../i18n/enParser.ts";
import { mathJsonToGiac, type Json, type SerializeOptions } from "./emit.ts";
import type { ChipTable } from "./chips.ts";
import { LETTER_NAMES, parseLatexInfo, type UnitsInfo } from "./parse.ts";
import type { UserName } from "../engine/defs.ts";
import { CHIP_PREFIX, CONST_PREFIX } from "../engine/ourNames.ts";
import type { Names } from "../engine/nameRegistry.ts";

export interface LatexToGiacOptions extends SerializeOptions {
  /** Not read (R57f1: parsing never depends on the decimal mark); kept for the golden rows' options. */
  decimalComma?: boolean;
  /** The entry's chip table (\res, \ans, \const); without it a chip is an error. */
  chips?: ChipTable;
  /** R65 (Home): a result chip that is not exact goes in as `pasr_<k>`, listed in the answer's `named` (G49); R40: a
   *  constant that is not exact as `pasc_<id>`, listed in `consts` (G26). */
  chipNames?: boolean;
  /** R258: the stored values, read from `\operatorname{name}` (userValuesOf); without it such a name is refused, as in
   *  Function and Solve. */
  userValues?: ReadonlySet<string> | undefined;
  /** R630: the stored values that hold a list or matrix (userArraysOf): a bracket after one indexes it. */
  userArrays?: ReadonlySet<string> | undefined;
  /** R356: the name registry; a display it lacks comes back in `names` (ParseOptions.registry). */
  registry?: Names | undefined;
  /** R28: units mode (docs/04 4.3). The Giac text is then G16's `UnitRequest.formula`: `72*pasu1` per unit slot,
   *  `pask1` per constant, `pasupm(value,sigma)` per ± (G18); `units` names the slots, the constants and the end slot. */
  units?: boolean;
}

export type { UnitsInfo };

/** f, g and h are always functions; other single letters once the user defines them (L6). The set is used by Home, CAS,
 *  Solve and the Function definitions (R600). */
export const DEFAULT_USER_FUNCTIONS: ReadonlySet<string> = new Set(["f", "g", "h"]);

/** A function name of one typed letter, as the engine has it: the letter, or its stand-in (`e_`, `i_`, R67, R260). */
const isLetterName = (name: string): boolean => /^[A-Za-z]$/.test(name) || Object.values(LETTER_NAMES).includes(name);

/** The single letters that are calls before "(" (R56): f, g, h and the user's functions, as the definitions log has
 *  them (by the engine's name: `e_` for e, R260). The parser keeps no state of its own, so a relaunch, a redefinition as
 *  a value or a delete in Memory counts at once. Longer names are always calls and need no listing (parse.ts). */
export function userFunctionsOf(names: readonly Pick<UserName, "name" | "kind">[]): ReadonlySet<string> {
  const out = new Set(DEFAULT_USER_FUNCTIONS);
  for (const u of names) if (u.kind === "fn" && isLetterName(u.name)) out.add(u.name);
  return out;
}

/** R258: the stored values, which `\operatorname{name}` reads as the name (Vars writes a value of more than one letter
 *  so, find/names.svelte.ts), as the definitions log has them: a name deleted since is refused, never loose letters. */
export function userValuesOf(names: readonly Pick<UserName, "name" | "kind">[]): ReadonlySet<string> {
  return new Set(names.filter((u) => u.kind === "var").map((u) => u.name));
}

/** R630: the stored values that hold a list or matrix, which a bracket after indexes (`L(2)`): R818's shape (Giac's list type,
 *  a matrix), or a value shown in brackets (a bare vector, which `shape` leaves out; defsCheck.ts shapeOfEntry reads a
 *  preview so too). An old log's entry has its shape from its preview as it is read. */
export function userArraysOf(names: readonly (Pick<UserName, "name" | "kind"> & Partial<Pick<UserName, "shape" | "preview">>)[]): ReadonlySet<string> {
  return new Set(names.filter((u) => u.kind === "var" && (u.shape === "list" || u.shape === "matrix" || (u.preview ?? "").trimStart().startsWith("["))).map((u) => u.name));
}

/** The single letter an input defines as a function (`p(x):=...`), if any. */
function definedFunction(e: Json): string | undefined {
  if (!Array.isArray(e) || e[0] !== "Assign") return undefined;
  const lhs = e[1];
  return Array.isArray(lhs) && lhs[0] === "Call" && typeof lhs[1] === "string" && isLetterName(lhs[1]) ? lhs[1] : undefined;
}

export function latexToGiac(latex: string, o: LatexToGiacOptions = {}): string {
  return latexToGiacInfo(latex, o).giac;
}

/** R40: the chips that went in by name, by kind: result chips keyed by the k of `pasr_<k>` (`named`), inexact constants
 *  by the id of `pasc_<id>` (`consts`). */
function byKind(names: ChipTable): { named?: ChipTable; consts?: ChipTable } {
  const out: { named?: ChipTable; consts?: ChipTable } = {};
  for (const [name, c] of Object.entries(names)) {
    const [kind, key] = name.startsWith(CONST_PREFIX) ? (["consts", name.slice(CONST_PREFIX.length)] as const) : (["named", name.slice(CHIP_PREFIX.length)] as const);
    (out[kind] ??= {})[key] = c;
  }
  return out;
}

/** The Giac text; whether an inexact chip went into it (then the result is never marked "=", docs/04 2.4); the chips
 *  and constants it holds by name (Home); in CAS, as `named` too, the inexact ones it holds by value, keyed `pasr_<k>` /
 *  `pasc_<id>` (G914: the engine takes their facts, casLent.ts); and the single letter it defines as a function, so the caller can count it
 *  before its names are read again. */
export function latexToGiacInfo(
  latex: string,
  o: LatexToGiacOptions = {},
): { giac: string; inexact: boolean; unitDropped?: true; unitStored?: true; named?: ChipTable; consts?: ChipTable; defines?: string; units?: UnitsInfo; names?: Record<string, string> } {
  if (latex.trim() === "") throw parseError("parse.emptyInput");
  const user = o.userFunctions ?? DEFAULT_USER_FUNCTIONS;
  const { json, inexact, unitDropped, unitStored, named, loose, units, names } = parseLatexInfo(latex, {
    userFunctions: user,
    ...(o.userValues ? { userValues: o.userValues } : {}),
    ...(o.userArrays ? { userArrays: o.userArrays } : {}),
    ...(o.registry ? { registry: o.registry } : {}),
    ...(o.chips ? { chips: o.chips } : {}),
    ...(o.chipNames ? { chipNames: true } : {}),
    ...(o.units ? { units: true } : {}),
  });
  const giac = mathJsonToGiac(json, { ...o, userFunctions: user });
  const defines = definedFunction(json);
  return { giac, inexact, ...(unitDropped ? { unitDropped } : {}), ...(unitStored ? { unitStored } : {}), ...(named ? byKind(named) : {}), ...(loose ? { named: loose } : {}), ...(defines ? { defines } : {}), ...(units ? { units } : {}), ...(names ? { names } : {}) };
}
