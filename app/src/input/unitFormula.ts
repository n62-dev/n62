// SPDX-License-Identifier: GPL-3.0-or-later
// R24c: the unit view's formula (docs/04 4.3, docs/archive/r9-unit-pad.md 2.1): the entry line's LaTeX with an empty
// unit slot (a MathLive prompt, `\placeholder[u<n>]{}`) after every number and, when it is on (R349: → Check), the end
// slot "→ should be" at the end. On an empty line: the quantity 1, its slot (and the end slot). The slots' contents never come from here (R24a's model
// holds them); the parser's units mode (R28) reads the prompts as pasu<n> and the end slot. The entry's LaTeX, so it lives
// beside the parser (input/), not under units/ (P20: no text reading there). Plain TS, loaded with the unit view.
import type { Chip, ChipTable } from "./chips.ts";
import { nameKey } from "./chip-giac.ts";
import { chipUnit, sigmaChipOf, uncChipsIn, unitLatex, validSlots } from "./chipUnit.ts";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { parseLatexInfo } from "./parse.ts";
import { chipKeysIn } from "./chips.ts";
import { TEN_POWER } from "./tenPower.ts";
import { groupClose } from "./groupClose.ts";
import { isName } from "../engine/giacPrintStart.ts";
import type { UnitRequest, UnitSlot } from "../units/types.ts";
import type { Reading } from "../units/slot.ts";
import type { UnitMessageKey } from "../i18n/enUnits.ts";
import { currentNames, displayOf, type Allocation, type NamePair, type Names } from "../engine/nameRegistry.ts";
import { withNames } from "./parseNames.ts";
import type { UserName } from "../engine/defs.ts";

/** The end slot's prompt id. */
export const END = "end";

export interface SlotFormula {
  /** The formula with an empty prompt per slot (the parser's input and the field's first value). */
  latex: string;
  /** The slots' prompt ids in the order written (the end slot is not among them). R315, R346: the numbers' and \res chips'
   *  ids are u1…uN in written order, each name's after them, u(N+1)… in the order the names first appear outside a script. */
  slots: string[];
  /** R63: the slots right after a result chip, by id, with the chip's key (`res:3`; R315 `name:F`, a stored name with a
   *  unit): the units key fills such a slot with the chip's unit (input/chipUnit.ts). Absent when there is none. */
  chips?: Record<string, string>;
  /** R346: the names that took a slot (Giac names, in their slots' order: the slot of names[k] is u(N+k+1); absent: none).
   *  Those stored with a unit (a `name:` chip) go in the request's `names` (R315f1), which a unit row keeps (UnitRow.slotNames),
   *  so a reader of its input (Copy as Python, the pydiff stage) reads them as the view did (nameTable). */
  names?: string[];
  /** R346: the displays of the names a registry did not hold yet (`DeltaT: "ΔT"`), for the slot's reading; absent: none. */
  displays?: Record<string, string>;
  /** R348: the line has one top-level `=`, as the parser reads it (UnitsInfo.equation). */
  equation?: true;
  /** R1086: the line's value as written is a list, vector or matrix (isList); the unit view does not open on it. */
  list?: true;
}

/** R1086: a list or matrix itself, under any brackets and signs (not a flat vector). */
function isListOrMatrix(j: unknown): boolean {
  if (!Array.isArray(j)) return false;
  const [head, arg] = j as unknown[];
  return head === "Delimiter" || head === "Negate" ? isListOrMatrix(arg) : head === "List" || head === "Matrix";
}

/** R1086: the parsed `j` is a list, vector or matrix as written: one, a number times one, one over a number, its root, a
 *  list's or matrix's power, a sum or an equation holding one. A function of one (mean), a product of two or a flat
 *  vector's power (Giac's [3,4]^2 is the dot product, 25) may give one value: the engine's to read (units/evaluate.ts). */
function isList(j: unknown): boolean {
  if (!Array.isArray(j)) return false;
  const [head, ...args] = j as unknown[];
  if (head === "List" || head === "Vector" || head === "Matrix") return true;
  if (head === "Add" || head === "Subtract" || head === "Equal") return args.some(isList);
  if (head === "Multiply") return args.filter(isList).length === 1;
  if (head === "Divide") return isList(args[0]) && !isList(args[1]);
  if (head === "Power") return isListOrMatrix(args[0]);
  return (head === "Negate" || head === "Delimiter" || head === "Sqrt") && isList(args[0]);
}

/** Macros whose arguments are a chip's, never numbers of the formula: \res{k}{shown}, \const{id}{symbol}, \unit and
 *  \pfx (two groups each); \placeholder[id]{…}; \mathrm, \operatorname, \text (one group: a name). A \res chip is a
 *  number all the same (R63): its slot goes after it. */
const SKIP_GROUPS: Readonly<Record<string, number>> = { res: 2, const: 2, unit: 2, pfx: 2, placeholder: 1, mathrm: 1, operatorname: 1, text: 1, mathit: 1, begin: 1, end: 1 };

/** The macro at `i` (a backslash there) and the end of it with its SKIP_GROUPS groups. */
function macroEnd(s: string, i: number): [string, number] {
  const m = /^\\([A-Za-z]+|.)/.exec(s.slice(i));
  const macro = m?.[1] ?? "";
  let j = i + (m?.[0].length ?? 1);
  for (let g = SKIP_GROUPS[macro] ?? 0; g > 0; g--) {
    while (s[j] === " ") j++;
    if (macro === "placeholder" && s[j] === "[") j = groupEnd(s, j);
    j = groupEnd(s, j);
  }
  return [macro, j];
}

/** R346: the free names of `src` the parser's units mode reads outside a script (UnitsInfo.names: never a call's name, a
 *  bound one, or one only in an exponent), each with the LaTeX index right after its first such appearance, where its slot
 *  goes. Read through the session's registry (R356), the view's chips and a stand-in for any chip the table lacks (a row read
 *  without its chips: only the names' places are wanted here). A line the parser refuses has none (its request says why). */
function namesOf(src: string, table: ChipTable): { found: { name: string; at: number }[]; fresh?: Record<string, string>; equation?: true; list?: true } {
  const chips: ChipTable = {};
  for (const k of chipKeysIn(src)) chips[k] = { value: "1", exact: true };
  try {
    const r = parseLatexInfo(src, { units: true, chips: { ...chips, ...table }, registry: currentNames() });
    return { found: r.units?.names ?? [], ...(r.names ? { fresh: r.names } : {}), ...(r.units?.equation ? { equation: true as const } : {}), ...(isList(r.json) ? { list: true as const } : {}) };
  } catch {
    return { found: [] };
  }
}

/** The end of the {…} group that starts at `i` (or of the one character there), as an index after it. */
function groupEnd(s: string, i: number): number {
  while (s[i] === " ") i++;
  if (s[i] === "\\") {
    const m = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(i));
    return i + (m?.[0].length ?? 1);
  }
  if (s[i] !== "{" && s[i] !== "[") return i + 1;
  const k = groupClose(s, i, s[i] as "{" | "[");
  return k < 0 ? s.length : k + 1; // (unclosed: the rest of the line, as one group)
}

/** Where the number that starts at `i` ends: digits, the point, the decimal comma `{,}`, an ᴇ mark (`\emark` or the
 *  character) and its signed digits, or (R925) `\times10^{n}` / `\cdot10^{n}` with a whole n (tenPower.ts, as the parser
 *  reads it), and a mixed number's `\tfrac` (2½ is one quantity). Any other power is not part of it: the parser reads a
 *  slot only right after a number literal, so `5^{2}`'s slot goes before the power, (5 u)² (R28), the two in brackets (R981). */
function numberEnd(s: string, i: number): number {
  const m = /^(?:\d|\.|\{,\})+(?:(?:\\emark|ᴇ)\s*(?:\{[-−+]?\d+\}|[-−+]?\d+))?/.exec(s.slice(i));
  let j = i + (m?.[0].length ?? 0);
  const ten = m && !/ᴇ|emark/.test(m[0]) ? TEN_POWER.exec(s.slice(j)) : null;
  if (ten) return j + ten[0].length;
  const t = /^\\tfrac(?![A-Za-z])/.exec(s.slice(j));
  if (t) j = groupEnd(s, groupEnd(s, j + t[0].length));
  return j;
}

/** A power after a number: `^`, or MathLive's one-line `\char"5E` (F26). */
const POWER = /^\s*(?:\^|\\char\s*"5E)/;

/** R981, R981f1, R981f2: a quantity and its slot (`slotted`: a plain number, a result chip or a name) before a
 *  power (`rest` starts with one) go in brackets: the parser reads the power on the two (R28: (2 u)³), so it is never drawn
 *  as the slot's own (2 m³). `can`: false where the power is refused anyway (a σ's, an ᴇ number's; R365). */
const powerBracket = (slotted: string, rest: string, can = true): string => (can && POWER.test(rest) ? `\\left(${slotted}\\right)` : slotted);

/** A number followed by `\degree`, `\prime` or `\doubleprime` is part of a DMS angle, which takes no slot. */
const DMS = /^\\(?:degree|prime|doubleprime)(?![A-Za-z])/;

/** The end of a `\left` or `\right` delimiter at `i` (`.`, `(`, `[`, `|`, `\{`, `\lfloor`…). */
function delimiterEnd(s: string, i: number): number {
  while (s[i] === " ") i++;
  const m = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(i));
  return i + (m ? m[0].length : 1);
}

/** Macros whose arguments may be a bare character (`\frac12`, `\sqrt9`): how many. Such an argument is braced, so a
 *  digit there is a number of its own with its slot inside the group, as the parser reads it. */
const BARE_ARGS: Readonly<Record<string, number>> = { frac: 2, dfrac: 2, cfrac: 2, binom: 2, sqrt: 1 };

/** `src` with every bare argument of BARE_ARGS's macros put in braces (a digit: one digit, as LaTeX reads it). */
function braceArgs(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const m = src[i] === "\\" ? /^\\([A-Za-z]+|.)/.exec(src.slice(i)) : null;
    if (!m) {
      out += src[i];
      i++;
      continue;
    }
    let j = i + m[0].length;
    out += m[0];
    const n = BARE_ARGS[m[1] as string] ?? 0;
    if (n > 0 && m[1] === "sqrt" && /^\s*\[/.test(src.slice(j))) {
      const k = groupEnd(src, j);
      out += src.slice(j, k);
      j = k;
    }
    for (let g = 0; g < n; g++) {
      while (src[j] === " ") {
        out += " ";
        j++;
      }
      if (j >= src.length || src[j] === "\\") break; // a macro argument (\frac\pi2) stops the bracing
      if (src[j] === "{") {
        const k = groupClose(src, j);
        if (k < 0) break; // R1000: unclosed, kept as written, so the parser refuses it as in Home
        out += `{${braceArgs(src.slice(j + 1, k))}}`;
        j = k + 1;
      } else {
        out += `{${src[j]}}`;
        j++;
      }
    }
    i = j;
  }
  return out;
}

/** `\pm` and a number right after position `j` (spaces allowed): the σ belongs to the number before it (R28), so the
 *  slot goes after the σ, and after its `\%` (R104: `± n %`). R271: a result chip as σ, the same (its `\%` too), with its key. Returns
 *  the end of the σ, or `j`. */
function afterSigma(s: string, j: number): { end: number; chip?: string | undefined } {
  const m = /^\s*\\pm\s*/.exec(s.slice(j));
  if (!m) return { end: j };
  const k = j + m[0].length;
  const res = /^\\res\s*\{(\d+)\}/.exec(s.slice(k));
  if (!res && !/^(?:\d|\.)/.test(s.slice(k))) return { end: j };
  const e0 = res ? groupEnd(s, k + res[0].length) : numberEnd(s, k);
  // R925: ×10ⁿ after a σ chip or an ᴇ σ goes with the σ as after a plain one (numberEnd), so the parser sees it there (and refuses it)
  const e = e0 + (TEN_POWER.exec(s.slice(e0))?.[0].length ?? 0);
  // a `\%` after a chip goes with the σ too, as after a number, so the parser sees it there (and refuses it)
  const pct = /^\s*\\%/.exec(s.slice(e));
  return { end: pct ? e + pct[0].length : e, chip: res ? `res:${res[1] as string}` : undefined };
}

/** The end of a one-line exponent at `i`: a sign, then a number, a group or one character. */
function exponentEnd(s: string, i: number): number {
  const sign = /^[-−+]?\s*/.exec(s.slice(i));
  const k = i + (sign?.[0].length ?? 0);
  const num = /^(?:\d|\.)+/.exec(s.slice(k));
  return num ? k + num[0].length : groupEnd(s, k);
}

/** The formula for `latex` (the entry line, or a picked row's input); `end`: with the end slot (R349: the unit view has
 *  it only after → Check; Copy as Python and the stages read a row's request with it); `table`: the view's chips (R315: a
 *  stored name with a unit, nameChips below, is read as its chip and its slot named by it). R346: a slot after every number
 *  and \res chip (this scan), and after each free name where the parser's units mode puts it (namesOf): the parser decides
 *  which names take one, this only puts the prompts there. */
export function slotFormula(latex: string, end = true, table: ChipTable = {}): SlotFormula {
  const to = end ? `\\to\\placeholder[${END}]{}` : "";
  const src = braceArgs(latex.trim());
  if (src === "") return { latex: `1\\placeholder[u1]{}${to}`, slots: ["u1"] };
  const slots: string[] = [];
  const chips: Record<string, string> = {};
  /** R346: the names' slots, in written order; marked `\u0001<k>` until the numbers' count is known. */
  const { found, fresh, equation, list } = namesOf(src, table);
  const read = { ...(equation ? { equation } : {}), ...(list ? { list } : {}) };
  /** The names that took a slot. R346f1: a prompt goes only where the scan stands exactly at the parser's index; a name the
   *  parser places inside a chunk copied whole gets none (never one moved), so the request names it free (not `slotted`). */
  const names: string[] = [];
  let next = 0;
  let out = "";
  /** Where in `out` the last thing written that is no subscript or space began: a name's start when a name ends here. */
  let atom = 0;
  /** `out` with the slots of the names that end at `i`; R981f1, R981f2: each in brackets with its name before a power. */
  const nameSlots = (i: number): void => {
    for (; next < found.length && (found[next] as { at: number }).at <= i; next++) {
      const { name: n, at: where } = found[next] as { name: string; at: number };
      if (where !== i) continue;
      names.push(n);
      const mark = `\u0001${names.length}`;
      slots.push(mark);
      if (table[nameKey(n)]) chips[mark] = nameKey(n);
      out = out.slice(0, atom) + powerBracket(`${out.slice(atom)}\\placeholder[${mark}]{}`, src.slice(i));
    }
  };
  let i = 0;
  /** The last thing written was a name's letter (x2: the 2 is the name's, no number with a slot; R346: x's slot is before it). */
  let name = false;
  while (i < src.length) {
    nameSlots(i);
    const c = src[i] as string;
    if (c !== "_" && c !== " ") atom = out.length;
    const letter: boolean = name;
    name = /[A-Za-z]/.test(c) || (letter && /\d/.test(c)); // (x23: the digits stay the name's)
    if (c === "\\") {
      name = false;
      const [macro, end] = macroEnd(src, i);
      let j = end;
      if (macro === "sqrt" && src[j] === "[") j = groupEnd(src, j); // a root's index is no quantity
      if (macro === "left" || macro === "right") j = delimiterEnd(src, j); // (`\left.` is no number)
      if (macro === "char") {
        // MathLive's `\char"5E` is the one-line ^ (F26): its exponent, the next signed factor, holds no slot
        const hex = /^"([0-9A-Fa-f]+)\s*/.exec(src.slice(j));
        if (hex) {
          j += hex[0].length;
          if (hex[1]?.toUpperCase() === "5E") j = exponentEnd(src, j);
        }
      }
      // R63: a result chip is a number with a slot after it, which the units key fills with the chip's unit (R981f1: before
      // a power, the two in brackets)
      const res = macro === "res" ? /^\\res\s*\{(\d+)\}/.exec(src.slice(i, j)) : null;
      if (res) {
        const id = `u${slots.length - names.length + 1}`; // (R315: a name's slot comes after)
        slots.push(id);
        chips[id] = `res:${res[1] as string}`;
        out += powerBracket(`${src.slice(i, j)}\\placeholder[${id}]{}`, src.slice(j));
      } else out += src.slice(i, j);
      i = j;
    } else if (c === "^" || c === "_") {
      // an exponent or a subscript holds no slot (a unit's power is the slot's own); a name's subscript (T_{a}) is the name's
      const j = groupEnd(src, i + 1);
      out += src.slice(i, j);
      i = j;
    } else if (/\d|\./.test(c) && !letter) {
      let j = numberEnd(src, i);
      if (DMS.test(src.slice(j))) {
        // a DMS angle (30°15′36″): no slot in it; its marks are copied by the macro branch
        out += src.slice(i, j);
        i = j;
        continue;
      }
      const sigma = afterSigma(src, j);
      // R981: a power on a plain number is the number's and its slot's (R28 reads (2 u)³), so the two go in brackets and
      // the power is never drawn as the slot's own (2 m³); a σ's or an ᴇ number's (×10ⁿ's) power is refused (R365), so not there
      const can = sigma.end === j && !/ᴇ|\\emark|\\times|\\cdot/.test(src.slice(i, j));
      const rest = src.slice(sigma.end);
      j = sigma.end;
      const id = `u${slots.length - names.length + 1}`; // (R315: a name's slot comes after)
      slots.push(id);
      if (sigma.chip) chips[id] = sigma.chip;
      out += powerBracket(`${src.slice(i, j)}\\placeholder[${id}]{}`, rest, can);
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  nameSlots(i);
  if (names.length === 0) return { latex: `${out}${to}`, slots, ...(Object.keys(chips).length ? { chips } : {}), ...read };
  const n = slots.length - names.length;
  const id = (s: string): string => (s.startsWith("\u0001") ? `u${n + Number(s.slice(1))}` : s);
  const byId = Object.fromEntries(Object.entries(chips).map(([k, v]) => [id(k), v]));
  // R356: a name token the registry does not hold yet is shown as typed (ΔT), its engine name proposed (DeltaT)
  const displays = Object.fromEntries(Object.entries(fresh ?? {}).filter(([, e]) => names.includes(e)).map(([d, e]) => [e, d]));
  return { latex: out.replace(/\u0001\d+/g, id) + to, slots: slots.map(id), ...(Object.keys(byId).length ? { chips: byId } : {}), names, ...(Object.keys(displays).length ? { displays } : {}), ...read };
}

/** R346: the reading of the view's active slot (its model `m`): a name's slot names its name as the registry shows it (ΔT, not DeltaT), "m: kilogram" or
 *  "m: no unit" when `empty`; any other slot's `r` as it is. `say` is the unit view's words (i18n/enUnits.ts unitText), here
 *  in the parser's chunk, not the view's (its size pin). */
export function slotReading(v: { formula: SlotFormula; activeId: string }, m: { reading: Reading; empty: boolean }, say: (key: UnitMessageKey, vars: Record<string, string>) => string): Reading {
  const f = v.formula, r = m.reading, empty = m.empty;
  const n = f.names?.[Number(v.activeId.slice(1)) - (f.slots.length - f.names.length) - 1];
  if (n === undefined) return r;
  const name = f.displays?.[n] ?? displayOf(n);
  const text = say(empty ? "units.read.nameEmpty" : "units.read.name", { name, u: r.text });
  // (the panel joins the parts with a space)
  return empty ? { text, parts: [{ text, marked: false }], marked: false } : { ...r, text, parts: [{ text: say("units.read.name", { name, u: "" }).trimEnd(), marked: false }, ...r.parts] };
}

/** R346 (fix round 2): a picked unit row's slots (UnitRow `units`, read back checked: chipUnit.ts validSlots) by the ids of
 *  slotFormula(line, false, chips), the formula the view opens on it with. A row written from R346 on with a name slot
 *  carries `letters` (its request's, UnitRequest.letters) and has them already. An older row is R315's: its name slots were the stored names' with a unit alone,
 *  slotNames[k] at u(N+k+1), so each such unit moves to the id its name takes now (a name the line no longer slots drops
 *  it); the numbers' u1…uN and the end slot keep theirs. A unit never lands on another name's slot (C·Q saved as {u1: A}
 *  for Q gives Q's u2 the A, C's u1 none). Undefined: no slots. */
export function rowIds(units: unknown, line: string, chips: ChipTable): Record<string, UnitSlot> | undefined {
  const u = units as { slots?: unknown; slotNames?: unknown; letters?: unknown } | undefined;
  const slots = validSlots(u?.slots);
  if (!slots || u?.letters) return slots;
  const old = Array.isArray(u?.slotNames) ? u.slotNames : [];
  const f = slotFormula(line, false, chips);
  const names = f.names ?? [];
  const n = f.slots.length - names.length;
  const out: Record<string, UnitSlot> = {};
  for (const [id, s] of Object.entries(slots)) {
    const k = Number(id.slice(1)) - n - 1; // (NaN for the end slot)
    const j = k >= 0 ? names.indexOf(old[k] as string) : -1;
    if (!(k >= 0)) out[id] = s;
    else if (j >= 0) out[`u${n + j + 1}`] = s;
  }
  return out;
}

/** R315f1: a table that holds the names `names` (Giac names) as stored with a unit, for slotFormula's slot rule alone: a
 *  reader of a row's input without the session's names (Copy as Python, the pydiff stage) gives them the slots the view did. */
export const nameTable = (names: readonly string[], chip: (n: string) => Chip = (n) => ({ value: n, exact: true })): ChipTable =>
  Object.fromEntries(names.filter((n) => isName(n, true)).map((n) => [nameKey(n), chip(n)]));

/** G216: the formula as the unit view sends it (units/view.ts request), with each empty prompt dropped (an empty slot means
 *  no unit; an empty end slot drops its → too); `filled(id)` holds for a slot or the end slot that has a unit. The one rule
 *  for the view, Copy as Python (clipboard/python.ts) and the pydiff stage, so each reads the formula the row ran. */
export function filledLatex(f: SlotFormula, filled: (id: string) => boolean): string {
  let latex = f.latex;
  for (const id of [...f.slots, END]) if (!filled(id)) latex = latex.replace(id === END ? `\\to\\placeholder[${END}]{}` : `\\placeholder[${id}]{}`, "");
  return latex;
}

/** R356: the registry a request's name tokens are read through, and the displays it lacks (ParseInfo.names), set by unitRequest. */
export interface NamesFound {
  registry: Names;
  fresh?: Record<string, string>;
}

/** R356: the engine's allocation of a new display (the Calc port's, Giac's free test), the line's earlier fresh pairs taken. */
export interface Namer {
  allocate(display: string, earlier: readonly NamePair[]): Promise<Allocation>;
}

/** R356 (the unit view's Eval): `request` through the session's registry, its new displays allocated by `namer` (the
 *  engine's, with Giac's free test) or one refused with its words, then asked again; R997: `pairs`, the fresh ones, for the
 *  view to commit once the request goes. Here, in the parser's chunk, not the view's. */
export async function namedRequest<R>(request: (found: NamesFound) => R, namer: Namer): Promise<{ req: R; pairs: NamePair[] }> {
  const { r, pairs } = await withNames((registry) => {
    const found: NamesFound = { registry };
    return { req: request(found), names: found.fresh };
  }, currentNames(), (d, earlier) => namer.allocate(d, earlier));
  return { req: r.req, pairs };
}

/** G216f1: the request for Calc.units() from a formula and its slots, the pure part of units/view.ts request: the
 *  filled slots only (`slot(id)` is a slot's or the end slot's unit, undefined when empty), parsed in units mode with
 *  the chips and the stored values; each slot its UnitSlot, the constants, the σ chips (R271) and the facts of the σ
 *  chips that went in as values (R271f1). The view and the pydiff stage (scripts/pydiff.ts) both call it, so the stage
 *  tests the request the app sends. Throws the parser's error. */
export function unitRequest(f: SlotFormula, slot: (id: string) => UnitSlot | undefined, chips: ChipTable, userValues?: ReadonlySet<string>, found?: NamesFound | boolean): UnitRequest {
  const latex = filledLatex(f, (id) => slot(id) !== undefined);
  const names = found === true ? { registry: currentNames() } : found || undefined; // (R356: true, the session's registry)
  const r = latexToGiacInfo(latex, { units: true, chips, userValues, registry: names?.registry });
  if (names && r.names) names.fresh = r.names;
  const u = r.units ?? { slots: [], consts: [] };
  // R346 (finding 14): a line with a name slot, filled or not, asks for a formula result; `slotted` names the names whose slot
  // holds a unit, by their engine names (an empty slot is no unit: such a name is a pure number, and the result's note says so;
  // R346f1: so is a free name that took no slot, slotFormula's names)
  const n = f.slots.length - (f.names?.length ?? 0);
  const slotted = f.names?.length || u.names?.length ? (u.names ?? []).flatMap((x) => (x.slot !== undefined && Number(x.slot.slice(1)) > n ? [x.name] : [])) : undefined;
  const stored = f.names?.filter((x, k) => f.chips?.[`u${n + k + 1}`] === `name:${x}`);
  const at = (id: string): UnitSlot => slot(id) as UnitSlot;
  const sigmas = u.sigmas?.map((c) => sigmaChipOf(chips[c.key], c.slot));
  const uncChips = uncChipsIn(latex, chips);
  return { formula: r.giac, slots: u.slots.map(at), ...(u.consts.length ? { consts: u.consts } : {}), ...(u.end ? { end: at(u.end) } : {}), ...(sigmas ? { sigmas } : {}), ...(uncChips.length ? { uncChips } : {}), ...(stored?.length ? { names: stored } : {}),
    ...(slotted ? { letters: true as const, slotted } : {}), ...(u.lone !== undefined ? { lone: u.lone } : {}) };
}

/** R929: `latex` (the formula as the field shows it) with each constant chip's own unit after it (after its power, if any), muted and read-only
 *  (unitLatex, as after a result chip): `unit(id)` is its text (J·s for h), undefined for a pure number (α). The field's
 *  LaTeX only: never in slotFormula's text, so filledLatex and unitRequest read the same request with it or without. */
export function constLabels(latex: string, unit: (id: string) => string | undefined): string {
  const re = /\\const(?![A-Za-z])\s*\{([^{}]*)\}/g;
  let out = "";
  let i = 0;
  for (let m = re.exec(latex); m; m = re.exec(latex)) {
    let end = groupEnd(latex, re.lastIndex); // the symbol's group (k_{\mathrm{B}})
    // a power or a subscript on the constant stays on it (c², not "c m/s²"): the label goes after them
    for (let k = /^\s*[\^_]/.exec(latex.slice(end)); k; k = /^\s*[\^_]/.exec(latex.slice(end))) end = groupEnd(latex, end + k[0].length);
    const text = unit(m[1] as string);
    out += latex.slice(i, end) + (text ? unitLatex(text) : "");
    i = re.lastIndex = end;
  }
  return out + latex.slice(i);
}

/** R315 (r19 "Named values"): the unit view's chips of the stored variables with a unit (G371; checked, chipUnit), keyed
 *  `name:<name>`, each read as a result chip (R63): its value the name itself, which the engine holds, its σ (only when
 *  nonzero) one input of key `pasn_<name>` (R115). The view's parse table only (units/open.ts): Home reads the name as ever. */
export function nameChips(names: readonly UserName[]): ChipTable {
  const out: ChipTable = {};
  for (const n of names) {
    const unit = n.kind === "var" ? chipUnit({ unit: n.unit } as Chip) : undefined; // (chipUnit reads the unit alone)
    if (!unit || !isName(n.name, true)) continue;
    const f = n.facts;
    const sigma = Number(f?.uncSigma) ? f?.uncSigma : undefined; // (none, or 0: no σ input)
    out[nameKey(n.name)] = { ...f, value: n.name, exact: f === undefined, unit, ...(sigma ? { unc: sigma } : {}) };
  }
  return out;
}
