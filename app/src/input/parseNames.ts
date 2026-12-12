// SPDX-License-Identifier: GPL-3.0-or-later
// R356 (docs/archive/name-rules.md): a name token, `\operatorname{…}` with its subscript, read through G393's registry. The
// parser stays pure: the registry comes in as an option (ParseOptions.registry), and a display it does not hold yet is read
// under its proposed engine name and listed in ParseInfo.names; withNames has the caller's allocation (Giac's free test)
// give each one its engine name, or refuse it ("PI is Giac's own name", T1), before the Giac text is final.
import { parseError } from "../i18n/enParser.ts";
import { currentNames, displayOf, displayOfGroup, engineOf, isName, NameTable, spell, typedName, type Allocation, type NamePair, type Names } from "../engine/nameRegistry.ts";
import type { Tok } from "./tokenize.ts";
import { CAS_ANS, isOurName } from "../engine/ourNames.ts";
import { refuseStore } from "./parseTables.ts";

/** What a name token reads of the parser (parse.ts Parser). */
export interface NameParser {
  pos: number;
  readonly toks: Tok[];
  readonly registry: Names | undefined;
  readonly values: ReadonlySet<string> | undefined;
  /** The displays the registry does not hold yet, under their proposed engine names (ParseInfo.names). */
  readonly fresh: Record<string, string>;
  isCh(v: string, k?: number): boolean;
  isCmd(v: string, k?: number): boolean;
  groupText(): string;
}

/** G341: a typed name that is N62's own (`pas…`, CAS's answer slot) is refused with the reason. */
export function refuseOurs(text: string): void {
  if (isOurName(text)) throw text === CAS_ANS ? parseError("parse.ourName", { name: text }) : parseError("parse.reservedName", { name: text });
}

const NONE = new NameTable();

/** The display a group's tokens spell (`toks` from its `{` to its `}`): Greek commands as their letters, `\_` as `_`
 *  (`\operatorname{beam\_w}`, values-03); undefined for a token that is no part of a name. */
export const groupDisplay = (toks: readonly Tok[]): string | undefined =>
  displayOfGroup(toks.map((t) => (t.t === "cmd" && t.v === "_" ? { t: "ch", v: "_" } : t)));

/** The engine name of a display the registry, the built-in letters, a single Latin letter or the stored values hold; undefined
 *  for a new display. A stored plain name that is another display's engine name (`sigmamax` beside σmax) is that display's,
 *  never this one's. */
export function knownEngine(display: string, reg: Names, values: ReadonlySet<string> | undefined): string | undefined {
  const pair = reg.byDisplay.get(display);
  if (pair !== undefined) return pair;
  const own = engineOf(display, NONE); // a built-in letter's engine name, else the display itself (or undefined)
  if (own !== undefined && own !== display) return own;
  if (display.length === 1 && own === display) return display;
  return values?.has(display) && engineOf(display, reg) === display ? display : undefined;
}

/** The engine name a new display is read under until it is allocated: the first of its spelling, then with `_`, `__`, …,
 *  that is no pair's, no stored name's, no built-in letter's and no other new display's of the line (`fresh`; nameRegistry.ts
 *  allocate, without Giac's free test). */
function proposed(display: string, reg: Names, values: ReadonlySet<string> | undefined, fresh: Readonly<Record<string, string>>): string {
  const base = spell(display);
  const line = new Set(Object.values(fresh));
  for (let k = 0; ; k++) {
    const c = base + "_".repeat(k);
    if (!reg.byEngine.has(c) && !values?.has(c) && !line.has(c) && displayOf(c, NONE) === c) return c;
  }
}

/** The stored value a `\operatorname{…}` group names (R258), read through the registry when there is one; `text` is the
 *  group's joined text, `display` its display. */
export function storedValue(pr: NameParser, text: string, display: string | undefined): string | undefined {
  if (!pr.registry) return pr.values?.has(text) ? text : undefined;
  const e = display === undefined ? undefined : knownEngine(display, pr.registry, pr.values);
  return e !== undefined && pr.values?.has(e) ? e : undefined;
}

/** `display` (the group just read) with the subscript after it, if any (`\operatorname{\Delta T}_{1}` ΔT_1; the `_` and its
 *  group are read); a subscripted one that is no name is refused. Unchanged, nothing read, without a registry. */
export function withSubscript(pr: NameParser, display: string | undefined): string | undefined {
  if (!pr.registry || display === undefined || !pr.isCh("_")) return display;
  pr.pos++;
  const from = pr.pos;
  if (pr.isCh("{")) pr.groupText();
  else pr.pos++;
  const d = `${display}_${groupDisplay(pr.toks.slice(from, pr.pos)) ?? "?"}`;
  if (!isName(d)) throw parseError("parse.notAName", { name: d });
  return d;
}

/** A name token: `display` (the group just read, withSubscript) as its engine name; a new display is listed in `fresh` under
 *  its proposed one. Undefined: no registry, or a group that is no name (the caller's own message). */
export function nameToken(pr: NameParser, display: string | undefined): string | undefined {
  const reg = pr.registry;
  const d = withSubscript(pr, display);
  if (!reg || d === undefined || !isName(d)) return undefined;
  const known = knownEngine(d, reg, pr.values);
  if (known !== undefined) return known;
  return (pr.fresh[d] ??= proposed(d, reg, pr.values, pr.fresh));
}

/** R997 (decisions.md, R356: a Greek letter with a subscript is a name token): `own`, the parser's reading of Greek letter
 *  `g` (its engine name, `beta_`) with a subscript (`omega_n`, `beta_2`), read through the registry as the display ω_n: its
 *  pair's engine name; `own` where a plain pair or a stored value holds it (an ω_n stored before keeps its value, drawn as
 *  stored); else a new display under its proposed name, as nameToken's. Without a registry: `own`, as before. */
export function greekToken(pr: NameParser, own: string, g: string): string {
  const reg = pr.registry;
  const display = typedName(g) + own.slice(g.replace(/_$/, "").length);
  if (!reg || !isName(display)) return own;
  const known = reg.byDisplay.get(display);
  if (known !== undefined) return known;
  if (reg.byEngine.get(own) === own || pr.values?.has(own)) return own;
  return (pr.fresh[display] ??= proposed(display, reg, pr.values, pr.fresh));
}

/** R281: after ▶, the store sheet types a name of more than one letter as `\operatorname{rate}` (MathLive writes it back
 *  as `\operatorname{\mathrm{rate}}`): that name, a new one too (`A1`); R356: with the registry, the name token (ΔT is
 *  DeltaT, a subscript after the group). Undefined, nothing read, for anything else. */
export function storeName(pr: NameParser): string | undefined {
  const at = pr.pos;
  if (!pr.isCmd("operatorname")) return undefined;
  pr.pos++;
  const wrapped = pr.isCh("{") && pr.isCmd("mathrm", 1) && pr.isCh("{", 2);
  if (wrapped) pr.pos += 2;
  const from = pr.pos;
  const text = pr.isCh("{") ? pr.groupText() : "";
  refuseOurs(text); // G341: a name the sheet or Vars put after ▶ is read here, not in atom()
  if (text && (!wrapped || pr.isCh("}"))) {
    const display = groupDisplay(pr.toks.slice(from, pr.pos));
    pr.pos += wrapped ? 1 : 0;
    if (!pr.registry && /^[A-Za-z][A-Za-z0-9_]*$/.test(text)) return refuseStore(text), text;
    if (pr.registry && display !== undefined) refuseStore(display);
    const e = nameToken(pr, display);
    if (e !== undefined) return e;
  }
  pr.pos = at;
  return undefined;
}

/** `reg` with the allocated pairs it lacks (a pair the store's table held already, or a fresh one). */
function withPairs(reg: Names, pairs: readonly NamePair[]): Names {
  const add = pairs.filter((p) => !reg.byDisplay.has(p.display) && knownEngine(p.display, NONE, undefined) === undefined);
  return add.length ? new NameTable([...reg.pairs, ...add]) : reg;
}

/** The engine's allocation of a new display (nameRegistry.ts allocate, Giac's free test), against the registry and `earlier`:
 *  the fresh pairs already given to the same line's displays (one line's ΔT and DeltaT are two names, never one). */
export type Allocate = (display: string, earlier: readonly NamePair[]) => Allocation | Promise<Allocation>;

/** R356: a parse whose new displays are allocated first: `parse` with `reg`; each display it lists in `names` gets its engine
 *  name from `allocate` (the engine's, with Giac's free test; the line's earlier fresh pairs taken) or is refused with its
 *  words (a SerializeError); then `parse` again with those pairs. `pairs`: the fresh ones, for the caller to commit. */
export async function withNames<R extends { names?: Readonly<Record<string, string>> }>(
  parse: (reg: Names) => R,
  reg: Names,
  allocate: Allocate,
): Promise<{ r: R; pairs: NamePair[] }> {
  const first = parse(reg);
  if (!first.names) return { r: first, pairs: [] };
  const got: { pair: NamePair; fresh: boolean }[] = [];
  for (const display of Object.keys(first.names)) {
    const a = await allocate(display, got.filter((g) => g.fresh).map((g) => g.pair));
    if ("refused" in a) {
      const { key, name } = a.refused;
      throw parseError(key, { name });
    }
    got.push(a);
  }
  const r = parse(withPairs(reg, got.map((a) => a.pair)));
  const left = r.names && Object.keys(r.names)[0];
  if (left !== undefined) throw parseError("parse.notAName", { name: left }); // (allocate gave no pair for it: never read unchecked)
  return { r, pairs: got.filter((a) => a.fresh).map((a) => a.pair) };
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
