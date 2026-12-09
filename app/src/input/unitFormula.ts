// SPDX-License-Identifier: GPL-3.0-or-later
// R24c: the unit view's formula (docs/04 4.3, docs/archive/r9-unit-pad.md 2.1): the entry line's LaTeX with an empty
// unit slot (a MathLive prompt, `\placeholder[u<n>]{}`) after every number and, when it is on (R349: → Check), the end
// slot "→ should be" at the end. On an empty line: the quantity 1, its slot (and the end slot). The slots' contents never come from here (R24a's model
// holds them); the parser's units mode (R28) reads the prompts as pasu<n> and the end slot. The entry's LaTeX, so it lives
// beside the parser (input/), not under units/ (P20: no text reading there). Plain TS, loaded with the unit view.
import type { Chip, ChipTable } from "./chips.ts";
import { nameKey } from "./chip-giac.ts";
import { chipUnit, sigmaChipOf, uncChipsIn, unitLatex } from "./chipUnit.ts";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { GREEK, letterName } from "./parseTables.ts";
import { TEN_POWER } from "./tenPower.ts";
import { isName } from "../engine/giacPrintStart.ts";
import type { NumberRequest, UnitSlot } from "../units/types.ts";
import { currentNames, type Allocation, type NamePair, type Names } from "../engine/nameRegistry.ts";
import { withNames } from "./parseNames.ts";
import type { UserName } from "../engine/defs.ts";

/** The end slot's prompt id. */
export const END = "end";

export interface SlotFormula {
  /** The formula with an empty prompt per slot (the parser's input and the field's first value). */
  latex: string;
  /** The slots' prompt ids in the order written (the end slot is not among them). R315: the numbers' and \res chips' ids
   *  are u1…uN in written order, each stored name's (with a unit) after them, u(N+1)… in the order the names first appear. */
  slots: string[];
  /** R63: the slots right after a result chip, by id, with the chip's key (`res:3`; R315 `name:F`, a stored name with a
   *  unit): the units key fills such a slot with the chip's unit (input/chipUnit.ts). Absent when there is none. */
  chips?: Record<string, string>;
  /** R315f1: the stored names with a unit that took a slot (Giac names, in the order they first appear; absent: none). A
   *  unit row keeps them (UnitRow.slotNames), so a reader of its input (Copy as Python, the pydiff stage) gives them their
   *  slots again (nameTable). */
  names?: string[];
}

/** Macros whose arguments are a chip's, never numbers of the formula: \res{k}{shown}, \const{id}{symbol}, \unit and
 *  \pfx (two groups each); \placeholder[id]{…}; \mathrm, \operatorname, \text (one group: a name). A \res chip is a
 *  number all the same (R63): its slot goes after it. */
const SKIP_GROUPS: Readonly<Record<string, number>> = { res: 2, const: 2, unit: 2, pfx: 2, placeholder: 1, mathrm: 1, operatorname: 1, text: 1, mathit: 1, begin: 1, end: 1 };

/** R315: the stored name with a unit that `src` holds at `i` (`chips`' `name:<n>` keys), as `[its Giac name, the end]`:
 *  a letter with its subscript (F, F_{1}, e as e_), a Greek letter, a stored name of several letters (`\operatorname{rate}`),
 *  read as the parser names them. Undefined: none there. */
function storedName(src: string, i: number, chips: ChipTable): [string, number] | undefined {
  const m = /^(?:\\([A-Za-z]+)(?:\s*\{([A-Za-z]\w*)\})?|([A-Za-z])(?:_(?:\{([A-Za-z0-9]+)\}|([A-Za-z0-9])))?)/.exec(src.slice(i));
  if (!m) return undefined;
  const [all, macro, text, letter, sub] = [m[0], m[1], m[2], m[3], m[4] ?? m[5]];
  const n = macro !== undefined ? (macro === "operatorname" ? text : text === undefined ? GREEK[macro] : undefined) : sub === undefined ? letterName(letter as string) : `${letter as string}_${sub}`;
  return n !== undefined && chips[nameKey(n)] ? [n, i + all.length] : undefined;
}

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

/** R315f1: the stored names with a unit (storedName) that a group slotFormula copies whole holds (an exponent, a subscript
 *  that is no name's, a root's index), in written order: the parser reads them there as chips with no slot. A letter of a
 *  macro's name or of a name group is none. */
function namesIn(s: string, chips: ChipTable): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    const stored = storedName(s, i, chips); // (a backslash or a letter at i, or none)
    if (stored) {
      out.push(stored[0]);
      i = stored[1];
    } else if (s[i] === "\\") {
      i = macroEnd(s, i)[1];
    } else i += /^[A-Za-z]_/.test(s.slice(i)) ? groupEnd(s, i + 2) - i : 1; // (x_{a}: one name, as the parser reads it)
  }
  return out;
}

/** The end of the {…} group that starts at `i` (or of the one character there), as an index after it. */
function groupEnd(s: string, i: number): number {
  while (s[i] === " ") i++;
  if (s[i] === "\\") {
    const m = /^\\(?:[A-Za-z]+|.)/.exec(s.slice(i));
    return i + (m?.[0].length ?? 1);
  }
  if (s[i] !== "{" && s[i] !== "[") return i + 1;
  const [open, close] = s[i] === "{" ? ["{", "}"] : ["[", "]"];
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === open) depth++;
    else if (s[j] === close && --depth === 0) return j + 1;
  }
  return s.length;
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
        const k = groupEnd(src, j);
        out += `{${braceArgs(src.slice(j + 1, k - 1))}}`;
        j = k;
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
 *  it only after → Check; Copy as Python and the stages read a row's request with it); `table`: the view's chips, whose
 *  stored names with a unit (R315, nameChips below) get a slot after their first appearance. */
export function slotFormula(latex: string, end = true, table: ChipTable = {}): SlotFormula {
  const to = end ? `\\to\\placeholder[${END}]{}` : "";
  const src = braceArgs(latex.trim());
  if (src === "") return { latex: `1\\placeholder[u1]{}${to}`, slots: ["u1"] };
  const slots: string[] = [];
  const chips: Record<string, string> = {};
  /** R315: the stored names with a unit met, in the order they first appear; their slots are marked `\u0001<k>` until the
   *  numbers' count is known. */
  const names: string[] = [];
  /** R315f1: the stored names met first in a group copied whole (namesIn): no slot anywhere on the line, as the parser reads
   *  them (its first appearance took none), and out of `names`, so the host's R121 note names them. */
  const bare = new Set<string>();
  const copied = (from: number, to: number): void => {
    for (const n of namesIn(src.slice(from, to), table)) if (!names.includes(n)) bare.add(n);
  };
  let out = "";
  let i = 0;
  /** The last thing written was a name's letter (x2 is a name, not a number with a slot). */
  let name = false;
  while (i < src.length) {
    const c = src[i] as string;
    const letter: boolean = name;
    name = /[A-Za-z]/.test(c) || (letter && /\d/.test(c)); // (x23: the digits stay the name's)
    // R315f1: at every letter, as the parser reads each letter as a factor of its own (ma is m·a, x2F is x·2·F)
    const stored = c === "\\" || /[A-Za-z]/.test(c) ? storedName(src, i, table) : undefined;
    if (stored) {
      // R315: read as a result chip: the slot after its first appearance; a later one reads the same slot (parse.ts nameChip)
      out += src.slice(i, stored[1]);
      if (!names.includes(stored[0]) && !bare.has(stored[0])) {
        names.push(stored[0]);
        const mark = `\u0001${names.length}`;
        slots.push(mark);
        chips[mark] = nameKey(stored[0]);
        out += `\\placeholder[${mark}]{}`;
      }
      name = c !== "\\";
      i = stored[1];
    } else if (c === "\\") {
      name = false;
      const [macro, end] = macroEnd(src, i);
      let j = end;
      if (macro === "sqrt" && src[j] === "[") copied(j, (j = groupEnd(src, j))); // a root's index is no quantity
      if (macro === "left" || macro === "right") j = delimiterEnd(src, j); // (`\left.` is no number)
      if (macro === "char") {
        // MathLive's `\char"5E` is the one-line ^ (F26): its exponent, the next signed factor, holds no slot
        const hex = /^"([0-9A-Fa-f]+)\s*/.exec(src.slice(j));
        if (hex) {
          j += hex[0].length;
          if (hex[1]?.toUpperCase() === "5E") copied(j, (j = exponentEnd(src, j)));
        }
      }
      out += src.slice(i, j);
      // R63: a result chip is a number with a slot after it, which the units key fills with the chip's unit
      const res = macro === "res" ? /^\\res\s*\{(\d+)\}/.exec(src.slice(i, j)) : null;
      if (res) {
        const id = `u${slots.length - names.length + 1}`; // (R315: a name's slot comes after)
        slots.push(id);
        chips[id] = `res:${res[1] as string}`;
        out += `\\placeholder[${id}]{}`;
      }
      i = j;
    } else if (c === "^" || c === "_") {
      // an exponent or a subscript holds no slot (a unit's power is the slot's own); a name's subscript (T_{a}) is the name's
      const j = groupEnd(src, i + 1);
      if (c === "^" || !letter) copied(i + 1, j);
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
      const bracket = sigma.end === j && !/ᴇ|\\emark|\\times|\\cdot/.test(src.slice(i, j)) && POWER.test(src.slice(j));
      j = sigma.end;
      const id = `u${slots.length - names.length + 1}`; // (R315: a name's slot comes after)
      slots.push(id);
      if (sigma.chip) chips[id] = sigma.chip;
      const slotted = `${src.slice(i, j)}\\placeholder[${id}]{}`;
      out += bracket ? `\\left(${slotted}\\right)` : slotted;
      i = j;
    } else {
      out += c;
      i++;
    }
  }
  if (names.length === 0) return { latex: `${out}${to}`, slots, ...(Object.keys(chips).length ? { chips } : {}) };
  const n = slots.length - names.length;
  const id = (s: string): string => (s.startsWith("\u0001") ? `u${n + Number(s.slice(1))}` : s);
  const byId = Object.fromEntries(Object.entries(chips).map(([k, v]) => [id(k), v]));
  return { latex: out.replace(/\u0001\d+/g, id) + to, slots: slots.map(id), chips: byId, names };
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
 *  engine's, with Giac's free test) or one refused with its words, then asked again. Here, in the parser's chunk, not the view's. */
export async function namedRequest<R>(request: (found: NamesFound) => R, namer: Namer): Promise<R> {
  const { r } = await withNames((registry) => {
    const found: NamesFound = { registry };
    return { req: request(found), names: found.fresh };
  }, currentNames(), (d, earlier) => namer.allocate(d, earlier));
  return r.req;
}

/** G216f1: the request for Calc.units() from a formula and its slots, the pure part of units/view.ts request: the
 *  filled slots only (`slot(id)` is a slot's or the end slot's unit, undefined when empty), parsed in units mode with
 *  the chips and the stored values; each slot its UnitSlot, the constants, the σ chips (R271) and the facts of the σ
 *  chips that went in as values (R271f1). The view and the pydiff stage (scripts/pydiff.ts) both call it, so the stage
 *  tests the request the app sends. Throws the parser's error. */
export function unitRequest(f: SlotFormula, slot: (id: string) => UnitSlot | undefined, chips: ChipTable, userValues?: ReadonlySet<string>, found?: NamesFound | boolean): NumberRequest {
  const latex = filledLatex(f, (id) => slot(id) !== undefined);
  const names = found === true ? { registry: currentNames() } : found || undefined; // (R356: true, the session's registry)
  const r = latexToGiacInfo(latex, { units: true, chips, userValues, registry: names?.registry });
  if (names && r.names) names.fresh = r.names;
  const u = r.units ?? { slots: [], consts: [] };
  const at = (id: string): UnitSlot => slot(id) as UnitSlot;
  const sigmas = u.sigmas?.map((c) => sigmaChipOf(chips[c.key], c.slot));
  const uncChips = uncChipsIn(latex, chips);
  return { formula: r.giac, slots: u.slots.map(at), ...(u.consts.length ? { consts: u.consts } : {}), ...(u.end ? { end: at(u.end) } : {}), ...(sigmas ? { sigmas } : {}), ...(uncChips.length ? { uncChips } : {}), ...(f.names ? { names: f.names } : {}) };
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
