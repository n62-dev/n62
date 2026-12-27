// SPDX-License-Identifier: GPL-3.0-or-later
// G213: Copy as Python, the core (docs/04 2.6). Rows of the session format (G210, state/sessionLine.ts) become a sympy
// script: each row is parsed by our own parser (the tree emit.ts reads, so this sees what the app sends, never
// MathLive's text) and written through a closed allow-list, head → template. Anything not listed is not translated,
// by construction: the row becomes `# n62 NOT TRANSLATED (<reason>): <input>` and binds nothing, and a later row that
// reads what it would have bound is comment-only too (owner, 2026-11-12). Every row ends with n62's own answer as a
// comment. G214: the tier-0 Find functions with a one-to-one sympy form (FUNCTIONS), each in the row's own angle mode;
// a row that does not keep its angle mode refuses trig rather than assume radians. G216: a unit row (its slots kept by
// the session line) through pint, by pyUnits.ts's table: numbers, + − × ÷, whole powers, its slots and constants, and
// nothing else. G217: σ through uncertainties (pySigma.ts), a ufloat per typed ± and per chip with σ. Lazy: reached only
// through clipboard/impl.ts.
import { parseLatexInfo, type UnitsInfo } from "../input/parse.ts";
import { storedNames } from "../input/parseNames.ts";
import { validSlots } from "../input/chipUnit.ts";
import { END, filledLatex, nameTable, slotFormula } from "../input/unitFormula.ts";
import type { UnitSlot } from "../units/types.ts";
import { KEYWORDS } from "./pyWords.ts";
import { PY_CONSTS, PyUnitMissing, absTemp, pintAttr, pintDim, pintText } from "./pyUnits.ts";
import { affinity, floatText, isUncertain, sigmaTail } from "./pySigma.ts";
import { FN, oddIndex, type Json } from "../input/emit.ts";
import { holdsList } from "../engine/giacPrint.ts";
import { ANS_KEY, type ChipTable } from "../input/chips.ts";
import { angleInSpec, returnsAngle } from "../engine/angles.ts";
import { FUNCTIONS, PY_FUNCTIONS } from "./pyFunctions.ts";
export { FUNCTIONS, PY_FUNCTIONS };
import type { PyChip, PyOptions, PyRow } from "./pyRow.ts";
export type { PyChip, PyOptions, PyRow };

/** The sympy names a template may write; a user name equal to one is not bound either (it would shadow it). */
const SYMPY = new Set(["E", "I", "Integer", "Rational", "pi", "sqrt", "rad", "deg", "log", "root", "real_root", "cos", "sin"]);
/** G216: the names a unit row writes besides sympy's (pint's registry, its Quantity, Python's Fraction): never bound either. */
const PINT = new Set(["Fraction", "ureg", "Q_", "UnitRegistry", "ufloat"]);
for (const f of FUNCTIONS.values()) SYMPY.add(f.py);

/** Python ints stay exact under + - * and ** n; a division or a negative power of two of them would be a float. G216:
 *  `unit` is a pint Quantity (sympy cannot take it); in a unit row `sym` is a Fraction. R630: `list` and `matrix` are Python
 *  lists of sympy numbers (a matrix one of rows), read only by an index (`L[2-1]`), a store or a row of their own: Python's
 *  + and * on a list join or repeat it, so anything else refuses them (Row.ser). */
type Kind = "int" | "sym" | "unit" | "list" | "matrix";
/** Precedence as Python reads it: 1 + -, 2 * /, 3 unary minus, 4 **, 5 an atom. */
interface Out {
  s: string;
  p: number;
  k: Kind;
}

class NotTranslated extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}
const no = (reason: string): never => {
  throw new NotTranslated(reason);
};

/** What a Python name holds: the line that set it and its view, or that the line which would have set it is not here. */
/** G218: `def` when the line bound a stored name to the value it read (a sync file's stored value), not to its result. */
type Binding = { line: number; view: string; k: Kind; def?: PyChip } | { unknown: number };
/** A translated row: the name it bound and what that holds. */
interface Line {
  name: string;
  k: Kind;
}

const wrap = (o: Out, min: number): string => (o.p < min ? `(${o.s})` : o.s);
/** The kind of + − × of terms: a Quantity when one is, an int when all are, else a sympy number (a Fraction in a unit row). */
const kindOf = (outs: readonly Out[]): Kind => (outs.some((o) => o.k === "unit") ? "unit" : outs.every((o) => o.k === "int") ? "int" : "sym");
const isHead = (e: Json, h: string): e is Json[] => Array.isArray(e) && e[0] === h;
/** Row r's full value in the kind of `c` (exact text against exact, a decimal against a row without one), as a chip
 *  compares it: undefined when the row has none of that kind. */
const fullOf = (r: PyRow | undefined, c: PyChip): string | null | undefined => (c.exact ? r?.exact : r?.exact ? undefined : r?.value);
const numText = (e: Json): string | undefined => (typeof e === "object" && !Array.isArray(e) && "num" in e ? e.num : undefined);

/** A number literal: a whole number as a Python int, a decimal as sympy's exact Rational of its digits. */
function literal(text: string): Out {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.replace(/[\s_]/g, ""));
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) return no(`the number ${text} is not translated`);
  const int = (m[2] ?? "").replace(/^0+(?=\d)/, "") || "0";
  const frac = m[3] ?? "";
  const body: Out =
    frac === "" && m[4] === undefined ? { s: int, p: 5, k: "int" } : { s: `Rational('${int}${frac ? `.${frac}` : ""}${m[4] !== undefined ? `e${m[4]}` : ""}')`, p: 5, k: "sym" };
  return m[1] === "-" ? { s: `-${body.s}`, p: 3, k: body.k } : body;
}

/** The fixed symbols: MathJSON name → sympy name. A Map, closed: `in` on an object would also find `toString` and the
 *  rest of Object.prototype (G213 fix round 3). */
const CONST = new Map([["Pi", "pi"], ["ExponentialE", "E"], ["ImaginaryUnit", "I"]]);

/** The translation of one row; it collects the sympy names it uses. */
class Row {
  readonly uses = new Set<string>();
  /** A chip went in as its own value (`# an earlier result`). */
  earlier = false;
  /** G218: the stored names this row binds before its own line, to the value it read: name → its line and value. */
  readonly defs = new Map<string, { code: string; k: Kind; value: PyChip }>();
  /** G217: the row holds an uncertain input: a decimal is a float and a quotient of whole numbers true division (a
   *  Fraction times a ufloat is Python's TypeError). The lines binding its ufloats, each chip's name by its key (R115). */
  float = false;
  readonly uncLines: string[] = [];
  private readonly uncByKey = new Map<string, string>();
  private readonly t: Translator;
  private readonly i: number;
  private readonly keys: readonly string[];
  /** G216: a unit row's slots and constants (the parser's units info, the slots by prompt id); undefined in a Home row. */
  private readonly u: { info: UnitsInfo; slots: Readonly<Record<string, UnitSlot>> } | undefined;
  // plain fields, no parameter properties: Node's type stripping runs this file in G215's stage (scripts/pydiff.ts)
  constructor(t: Translator, i: number, keys: readonly string[], u?: { info: UnitsInfo; slots: Readonly<Record<string, UnitSlot>> }) {
    this.t = t;
    this.i = i;
    this.keys = keys;
    this.u = u;
  }

  private use(name: string): string {
    this.uses.add(name);
    return name;
  }

  /** A number literal, with its import. */
  private lit(text: string): Out {
    const o = literal(text);
    if (o.k === "sym") this.use("Rational");
    return o;
  }

  private div(a: Out, b: Out): Out {
    if (a.k === "int" && b.k === "int" && !this.float) return { s: `${this.use("Rational")}(${a.s}, ${b.s})`, p: 5, k: "sym" };
    return { s: `${wrap(a, 2)}/${wrap(b, 4)}`, p: 2, k: "sym" };
  }

  private pow(base: Out, ex: Out, exJson: Json): Out {
    if (base.k === "int" && ex.k === "int") {
      if (/^\d+$/.test(numText(exJson) ?? "")) return { s: `${wrap(base, 5)}**${ex.s}`, p: 4, k: "int" };
      return { s: `${this.use("Integer")}(${base.s})**${wrap(ex, 5)}`, p: 4, k: "sym" };
    }
    return { s: `${wrap(base, 5)}**${wrap(ex, 5)}`, p: 4, k: "sym" };
  }

  /** The allow-list: each head this package translates, and nothing else; a unit row's own (uSer) in a unit row. R630: a
   *  list or matrix only where `lists` allows it (an index's target, a row's whole value). */
  ser(e: Json, lists = false): Out {
    const o = this.u ? this.uSer(e) : this.core(e);
    return !lists && (o.k === "list" || o.k === "matrix") ? no("a list in arithmetic is not translated") : o;
  }

  /** R630: an element of a list or matrix literal, as a sympy number (an int would divide as a float once read out). */
  private element(e: Json): string {
    const o = this.ser(e);
    if (o.k === "unit") no("a unit in a list is not translated");
    return o.k === "int" ? `${this.use("Integer")}(${o.s})` : o.s;
  }

  /** The heads of a Home or CAS row. + − × and brackets serve a unit row too, its terms through ser. */
  private core(e: Json): Out {
    if (typeof e === "number") return Number.isSafeInteger(e) ? this.lit(String(e)) : no(`the number ${e} is not translated`);
    if (typeof e === "string") return this.name(e);
    if (!Array.isArray(e)) return "num" in e ? this.lit(e.num) : "sym" in e ? this.name(e.sym) : no("a string is not translated");
    const head = e[0] as string;
    const args = e.slice(1) as Json[];
    const one = (): Json => (args.length === 1 ? (args[0] as Json) : no(`${head} with ${args.length} arguments is not translated`));
    const two = (): [Json, Json] => (args.length === 2 ? [args[0] as Json, args[1] as Json] : no(`${head} with ${args.length} arguments is not translated`));
    switch (head) {
      case "Add": {
        // a Negate after the first term is written as a minus; a term with its own leading minus is bracketed
        const terms = args.map((a, n) => (n > 0 && isHead(a, "Negate") && a.length === 2 ? { neg: true, o: this.ser(a[1] as Json) } : { neg: false, o: this.ser(a) }));
        if (terms.length < 2) return no("Add with one term is not translated");
        const s = terms.map(({ neg, o }, n) => (n === 0 ? o.s : `${neg ? " - " : " + "}${o.p === 3 ? `(${o.s})` : wrap(o, 2)}`));
        return { s: s.join(""), p: 1, k: kindOf(terms.map(({ o }) => o)) };
      }
      case "Subtract": {
        const [a, b] = two().map((x) => this.ser(x)) as [Out, Out];
        return { s: `${a.s} - ${b.p === 3 ? `(${b.s})` : wrap(b, 2)}`, p: 1, k: kindOf([a, b]) };
      }
      case "Negate": {
        const a = this.ser(one());
        return { s: `-${wrap(a, 5)}`, p: 3, k: a.k };
      }
      case "Multiply": {
        const outs = args.map((a) => this.ser(a));
        if (outs.length < 2) return no("Multiply with one factor is not translated");
        return { s: outs.map((o, n) => wrap(o, n === 0 ? 3 : 4)).join("*"), p: 2, k: kindOf(outs) };
      }
      case "Divide":
      case "Rational": {
        const [a, b] = two();
        return this.div(this.ser(a), this.ser(b));
      }
      case "Power": {
        const [a, b] = two();
        return this.pow(this.ser(a), this.ser(b), b);
      }
      case "Square":
        return this.pow(this.ser(one()), { s: "2", p: 5, k: "int" }, { num: "2" });
      case "Sqrt":
        return { s: `${this.use("sqrt")}(${this.ser(one()).s})`, p: 5, k: "sym" };
      case "Delimiter":
        return this.ser(one());
      case "List":
      case "Vector": // R630: a list or vector of numbers, a Python list
        return { s: `[${args.map((a) => this.element(a)).join(", ")}]`, p: 5, k: "list" };
      case "Matrix": {
        const rows = isHead(args[0] as Json, "List") ? (args[0] as Json[]).slice(1) : no("a matrix is not translated");
        const row = (r: Json): string => (isHead(r, "List") ? `[${r.slice(1).map((x) => this.element(x as Json)).join(", ")}]` : no("a matrix is not translated"));
        return { s: `[${rows.map(row).join(", ")}]`, p: 5, k: "matrix" };
      }
      case "Index": {
        // R630: n62 counts from 1, Python from 0 (`L(2)` is `L[2-1]`, `M(1,2)` `M[1-1][2-1]`, `M(2)` a row)
        const [target, ...at] = args;
        const t = this.ser(target as Json, true);
        if ((t.k !== "list" && t.k !== "matrix") || at.length < 1 || at.length > (t.k === "matrix" ? 2 : 1)) return no("an index is not translated");
        return { s: `${wrap(t, 5)}${at.map((a) => `[${this.ser(a).s}-1]`).join("")}`, p: 5, k: t.k === "matrix" && at.length === 1 ? "list" : "sym" };
      }
      case "Chip":
        return this.chip(one());
      case "Call": {
        const [name, ...rest] = args;
        return typeof name === "string" ? this.fn(name, rest) : no("a call is not translated");
      }
      case "Log": {
        // \log is base 10 (emit.ts Log), \log_b base b; plain sympy has no log10
        if (args.length === 1) return this.fn("log10", args);
        const [x, b] = two();
        return { s: `${this.use("log")}(${this.ser(x).s}, ${this.ser(b).s})`, p: 5, k: "sym" };
      }
      case "Root": {
        const [x, n] = two();
        return this.root(x, n, false);
      }
      case "Degrees": {
        // u° is u in the mode's own unit (emit.ts Degrees): u itself in DEG, rad(u) in RAD
        const u = this.ser(one());
        return this.angle() === "deg" ? u : { s: `${this.use("rad")}(${u.s})`, p: 5, k: "sym" };
      }
      case "PolarComplex": {
        // r∡θ, θ in the mode's unit (emit.ts PolarComplex): r*(cos(θ) + i*sin(θ))
        const [r, th] = two();
        const t = this.angleIn(this.ser(th).s);
        const z = `${this.use("cos")}(${t}) + ${this.use("I")}*${this.use("sin")}(${t})`;
        return { s: `${wrap(this.ser(r), 3)}*(${z})`, p: 2, k: "sym" };
      }
      default: {
        // the parser's own heads (`\sin`, `\left|x\right|`, `3!`, `\binom`) by emit.ts's own FN, so this writes the
        // function the app sends Giac; a Giac name outside PY_FUNCTIONS stays not translated
        const name = Object.hasOwn(FN, head) ? FN[head] : undefined;
        return name !== undefined && PY_FUNCTIONS.has(name) ? this.fn(name, args) : no(`${head} is not translated`);
      }
    }
  }

  /** The row's angle mode; a row that does not keep it refuses rather than assume radians. */
  private angle(): "rad" | "deg" {
    const a = this.t.rows[this.i]?.angle;
    return a === "rad" || a === "deg" ? a : no("angle not known");
  }

  /** An angle as the mode reads it, in radians for sympy. */
  private angleIn(s: string): string {
    return this.angle() === "deg" ? `${this.use("rad")}(${s})` : s;
  }

  /** A call of the function table, or of the three written by their own rule. */
  private fn(name: string, args: Json[]): Out {
    const arity = (n: number): void => {
      if (args.length !== n) no(`${name} with ${args.length} argument${args.length === 1 ? "" : "s"} is not translated`);
    };
    if (name === "ln" || name === "log10") {
      arity(1);
      const x = this.ser(args[0] as Json).s;
      return { s: `${this.use("log")}(${name === "ln" ? x : `${x}, 10`})`, p: 5, k: "sym" };
    }
    if (name === "surd") {
      arity(2);
      return this.root(args[0] as Json, args[1] as Json, true);
    }
    const f = FUNCTIONS.get(name);
    if (!f) return no(`${name} is not translated`);
    arity(f.args);
    // the angle tags are angles.ts's (G214 fix round 2): its first argument an angle in the one form [0, 1] the table
    // writes, any other form refused; its result an angle when emit.ts divides it by pasdeg
    const spec = angleInSpec(name);
    if (spec && (spec[0] !== 0 || spec[1] !== 1)) no(`${name} takes its angle in a form that is not translated`);
    const outs = args.map((a) => this.ser(a).s);
    if (spec) outs[0] = this.angleIn(outs[0] as string);
    const call = `${this.use(f.py)}(${outs.join(", ")})`;
    return { s: returnsAngle(name) && this.angle() === "deg" ? `${this.use("deg")}(${call})` : call, p: 5, k: "sym" };
  }

  /** An n-th root as n62 takes it (emit.ts Root): an odd whole index is the real root (sympy's real_root; its plain
   *  root where the radicand is a number literal not below 0, the same value); any other index the principal root,
   *  x^(1/n). surd is the real root and nothing else. */
  private root(x: Json, n: Json, surd: boolean): Out {
    // emit.ts's own rule decides surd against x^(1/n), so the two never disagree on which index is odd
    const odd = oddIndex(n);
    if (surd && !odd) return no("surd with an index that is not an odd whole number is not translated");
    const xs = this.ser(x).s;
    const plain = !odd || numText(x) !== undefined;
    return { s: `${this.use(plain ? "root" : "real_root")}(${xs}, ${this.ser(n).s})`, p: 5, k: "sym" };
  }

  /** A symbol: a fixed constant, or a name an earlier line of this file bound. */
  private name(n: string): Out {
    const fixed = CONST.get(n);
    if (fixed !== undefined) return { s: this.use(fixed), p: 5, k: "sym" };
    const own = this.defs.get(n);
    if (own) return { s: n, p: 5, k: own.k };
    try {
      return this.bound(n);
    } catch (err) {
      // G218: a sync file binds what the file does not hold to the value this row read, right before the row
      const d = err instanceof NotTranslated && this.t.withDefs ? this.def(n) : undefined;
      if (d) return d;
      throw err;
    }
  }

  /** A name an earlier line of this file bound, holding the value this row read. */
  private bound(n: string): Out {
    const b = this.t.names.get(n);
    if (b && "unknown" in b) return no(`uses line ${b.unknown}`);
    const py = this.t.pyName(n);
    if (!b) return no(this.t.allUnknown ? `uses line ${this.t.allUnknown}` : `${n} is not set in this file`);
    if (b.line < this.t.cut) return no(`lines missing before line ${this.t.cut}`);
    if (b.view !== this.t.view(this.i)) return no(`${n} is set in the other view`);
    if (this.t.allUnknown > b.line) return no(`uses line ${this.t.allUnknown}`);
    // G213f1: by value, never by position alone: a store in the other view or a deleted row in between changes it
    const reads = this.t.rows[this.i]?.reads;
    if (!Array.isArray(reads)) return no("this line does not keep the values it read");
    const kept = reads.find((d) => d.name === n);
    if (!kept || typeof kept.value !== "string") return no(`the value ${n} held when this line ran is not kept`);
    const held = b.def ? (b.def.exact === kept.exact ? b.def.value : undefined) : fullOf(this.t.rows[b.line - 1], kept);
    if (held !== kept.value) return no(`${n} held another value when this line ran`);
    return { s: py, p: 5, k: b.k };
  }

  /** A chip: Ans, a result chip, or a kind with no mapping. Never by the number in `\res{k}` (one run's row number). */
  private chip(a: Json): Out {
    const key = this.keyOf(a);
    if (this.u) return no("a chip in a unit row is not translated");
    if (key === ANS_KEY) return this.ans();
    if (key?.startsWith("res:")) return this.result(key);
    if (key?.startsWith("const:")) return no("a constant is not translated");
    return no("a chip is not translated");
  }

  /** The table key of a chip marker (`(pyc<n>)`), else undefined. */
  private keyOf(a: Json): string | undefined {
    const m = typeof a === "object" && !Array.isArray(a) && "str" in a ? /^\(pyc(\d+)\)$/.exec(a.str) : null;
    return m ? this.keys[Number(m[1])] : undefined;
  }

  /** G217: an uncertain input `pasupm(value, σ[, key])` as a ufloat bound on its own line before the row's: each typed
   *  one an input of its own (G18), a result chip with its σ one input per key (R115); a chip as σ (R271) refuses. */
  private uncertain(args: Json[]): Out {
    const [v, s, key] = args;
    if (v === undefined || s === undefined || args.length > 3) return no("a ± that is not read");
    let code: string;
    if (key !== undefined) {
      if (isHead(key, "Chip") && /^pasws\d+$/.test(String((key[1] as { str?: unknown }).str))) no("a result chip as σ is not translated");
      const k = isHead(v, "Chip") ? this.keyOf(v[1] as Json) : undefined;
      const c = k?.startsWith("res:") ? this.t.rows[this.i]?.chips?.[k] : undefined;
      if (!k || !c || typeof c.value !== "string" || typeof c.unc !== "string") return no("a chip in a unit row is not translated");
      const known = this.uncByKey.get(k);
      if (known) return { s: known, p: 5, k: "sym" };
      const [cv, cs] = [c.value, c.unc].map((x) => floatText(x) ?? no(`the chip value ${x.trim()} is not translated`));
      code = `${this.use("ufloat")}(${cv}, ${cs})`;
      this.uncByKey.set(k, this.uncName());
    } else code = `${this.use("ufloat")}(${this.uSer(v).s}, ${this.uSer(s).s})`;
    const name = this.uncName();
    this.uncLines.push(`${name} = ${code}`);
    return { s: name, p: 5, k: "sym" };
  }

  /** The name of the row's next ufloat: the row's own name, `_u` and its count. */
  private uncName = (): string => `_${this.i + 1}${this.t.tag}_u${this.uncLines.length + 1}`;

  /** Ans: the last row of this view that finished with a result (session.svelte.ts lastChip), when it is in the file and
   *  holds the value Ans held at Enter (G213f1: a deleted row in between changes it); else that value itself. */
  private ans(): Out {
    const kept = this.t.rows[this.i]?.ans;
    if (!kept || typeof kept.value !== "string") return no("Ans: this line does not keep its value");
    const rows = this.t.rows;
    let j = this.i - 1;
    while (j >= 0 && !(rows[j]?.ok === true && this.t.view(j) === this.t.view(this.i))) j--;
    // G216: a unit row's line holds a Quantity; Home's Ans is its number alone ("unit dropped")
    if (j < 0 || j + 1 < this.t.cut || fullOf(rows[j], kept) !== kept.value || this.t.lines[j]?.k === "unit") return this.earlierValue(kept);
    const line = this.t.lines[j];
    if (!line || !this.t.holds(line, j)) return no(`uses line ${j + 1}`);
    return { s: line.name, p: 5, k: line.k };
  }

  /** A result chip: the name of an earlier row of this file whose full value is the chip's value, else that value. */
  private result(key: string): Out {
    const c = this.t.rows[this.i]?.chips?.[key];
    if (!c || typeof c.value !== "string") return no("an earlier result with no value kept");
    for (let j = this.i - 1; j >= 0; j--) {
      const r = this.t.rows[j] as PyRow;
      const line = this.t.lines[j];
      if (r.ok && fullOf(r, c) === c.value && line && line.k !== "unit" && this.t.holds(line, j)) return { s: line.name, p: 5, k: line.k };
    }
    return this.earlierValue(c);
  }

  /** A value n62 put in as it was (`# an earlier result`): a fraction or a decimal literal; any other text refuses. */
  private earlierValue(c: PyChip): Out {
    this.earlier = true;
    return (this.u ? this.uValueOut(c.value) : this.valueOut(c.value)) ?? no(`an earlier result ${c.value.trim()} is not translated`);
  }

  /** valueOut in a unit row, by uLit's rule (pint takes no sympy number): an int, or a Fraction. */
  private uValueOut(text: string): Out | undefined {
    const v = text.trim();
    const q = /^(-?)(\d+)\/(\d+)$/.exec(v);
    if (q) return { s: `${q[1]}${this.use("Fraction")}(${q[2]}, ${q[3]})`, p: q[1] ? 3 : 5, k: "sym" };
    return /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v) ? this.uLit(v) : undefined;
  }

  /** G218: stored name n bound to the value this row read, when that value is a number the file can write. */
  private def(n: string): Out | undefined {
    const reads = this.t.rows[this.i]?.reads;
    const kept = Array.isArray(reads) ? reads.find((d) => d.name === n) : undefined;
    if (!kept || typeof kept.value !== "string") return undefined;
    const py = this.t.pyName(n);
    const o = this.valueOut(kept.value);
    if (!o) return undefined;
    const exact = kept.exact === true;
    this.defs.set(n, { code: `${py} = ${o.s}  # n62: stored, ${exact ? "=" : "≈"} ${oneLine(kept.value)}`, k: o.k, value: { value: kept.value, exact } });
    return { s: py, p: 5, k: o.k };
  }

  /** A value n62 gave as text: a fraction or a decimal literal; undefined for any other text. */
  private valueOut(text: string): Out | undefined {
    const v = text.trim();
    const q = /^(-?)(\d+)\/(\d+)$/.exec(v);
    if (q) {
      const r: Out = { s: `${this.use("Rational")}(${q[2]}, ${q[3]})`, p: 5, k: "sym" };
      return q[1] ? { s: `-${r.s}`, p: 3, k: "sym" } : r;
    }
    return /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v) ? this.lit(v) : undefined;
  }

  /** G216, a unit row: an absolute temperature alone (`20 °C`, `-5 °C`) carries its offset, `Q_(20, 'degC')` (docs/04
   *  4.3); any other formula goes through uSer, where °C and °F are refused as n62 refuses them in arithmetic. */
  unitTop(e: Json): Out {
    const neg = isHead(e, "Negate") && e.length === 2;
    const m = neg ? (e[1] as Json) : e;
    if (isHead(m, "Multiply") && m.length === 3 && typeof m[2] === "string") {
      const slot = this.slotOf(m[2]);
      const abs = slot && absTemp(slot);
      const n = numText(m[1] as Json);
      if (abs !== undefined && n !== undefined) {
        const v = this.uLit(n);
        return { s: `${this.use("Q_")}(${neg ? `-${wrap(v, 5)}` : v.s}, '${abs}')`, p: 5, k: "unit" };
      }
    }
    return this.uSer(e);
  }

  /** The end slot: the Quantity converted with `.to('…')`. */
  toEnd(o: Out, end: UnitSlot): Out {
    if (o.k !== "unit") no("a pure number with an end slot is not translated");
    return { s: `${wrap(o, 5)}.to('${this.pint(() => pintText(end))}')`, p: 5, k: "unit" };
  }

  /** The slot `pasu<i>` names, else undefined. */
  private slotOf(name: string): UnitSlot | undefined {
    const m = /^pasu(\d+)$/.exec(name);
    const id = m ? this.u?.info.slots[Number(m[1]) - 1] : undefined;
    return id === undefined ? undefined : this.u?.slots[id];
  }

  private pint<T>(f: () => T): T {
    try {
      return f();
    } catch (err) {
      if (err instanceof PyUnitMissing) no(err.reason);
      throw err;
    }
  }

  /** A number in a unit row: a whole number as a Python int, a decimal as an exact Fraction (pint takes no sympy number). */
  private uLit(text: string): Out {
    const o = literal(text);
    if (o.k === "int") return o;
    const digits = /Rational\('([^']*)'\)/.exec(o.s)?.[1] ?? no(`the number ${text} is not translated`);
    if (this.float) return { s: `${o.p === 3 ? "-" : ""}${digits}`, p: o.p, k: "sym" };
    return { s: `${o.p === 3 ? "-" : ""}${this.use("Fraction")}('${digits}')`, p: o.p, k: "sym" };
  }

  /** The allow-list of a unit row: numbers, + − × ÷, whole powers, brackets, its slots and constants; nothing else. */
  private uSer(e: Json): Out {
    if (typeof e === "number") return Number.isSafeInteger(e) ? this.uLit(String(e)) : no(`the number ${e} is not translated`);
    if (typeof e === "string") {
      const slot = this.slotOf(e);
      if (slot) {
        if (absTemp(slot) !== undefined) no("°C or °F in arithmetic is not translated");
        const a = this.pint(() => pintAttr(slot));
        this.use("ureg");
        return { ...a, k: "unit" };
      }
      const k = /^pask(\d+)$/.exec(e);
      if (k) return this.constant(this.u?.info.consts[Number(k[1]) - 1] ?? no("a constant is not translated"));
      return no(`the name ${e} in a unit row is not translated`);
    }
    if (!Array.isArray(e)) return "num" in e ? this.uLit(e.num) : no(`${"sym" in e ? `the name ${e.sym}` : "a string"} in a unit row is not translated`);
    const head = e[0] as string;
    const args = e.slice(1) as Json[];
    switch (head) {
      case "Add":
      case "Subtract":
      case "Negate":
      case "Multiply":
      case "Delimiter":
        // the Home path writes them, each term through ser (here uSer); kindOf makes a term with a unit a Quantity
        return this.core(e);
      case "Square":
        return this.uPow(args, 2);
      case "Divide":
      case "Rational": {
        if (args.length !== 2) no(`${head} with ${args.length} arguments is not translated`);
        const [a, b] = args.map((x) => this.uSer(x)) as [Out, Out];
        if (a.k === "int" && b.k === "int" && !this.float) return { s: `${this.use("Fraction")}(${a.s}, ${b.s})`, p: 5, k: "sym" };
        return { s: `${wrap(a, 2)}/${wrap(b, 4)}`, p: 2, k: kindOf([a, b]) };
      }
      case "Power": {
        if (args.length !== 2) no(`Power with ${args.length} arguments is not translated`);
        const ex = args[1] as Json;
        const n = numText(ex) ?? (isHead(ex, "Negate") && ex.length === 2 ? numText(ex[1] as Json) : undefined);
        if (n === undefined || !/^\d+$/.test(n)) no("a power that is not a whole number in a unit row is not translated");
        return this.uPow([args[0] as Json], isHead(ex, "Negate") ? -Number(n) : Number(n));
      }
      case "Call": // any other Call: the default's refusal
        if (isUncertain(e)) return this.uncertain(args.slice(1));
      default: // R315f1: a stored name with a unit, a chip with its slot as the view reads it, says so; R963: Ans, a number (sessionLine.ts)
        if (head !== "Chip") return no(`${head} in a unit row is not translated`);
        return this.uChip(args[0] as Json);
    }
  }

  /** A chip of a unit row: its number alone, the unit is its slot's (R63). R963: Ans; R1010: a result chip, which is also how
   *  the units key carries Ans to Units' line. */
  private uChip(a: Json): Out {
    const key = this.keyOf(a);
    if (key === ANS_KEY) return this.ans();
    if (key?.startsWith("res:")) return this.result(key);
    return no(key?.startsWith("name:") ? "a stored name with a unit is not translated" : "Chip in a unit row is not translated");
  }

  private uPow(args: Json[], n: number): Out {
    if (args.length !== 1) no("a power with more than one base is not translated");
    const b = this.uSer(args[0] as Json);
    const k: Kind = b.k === "unit" ? "unit" : b.k === "int" && n >= 0 ? "int" : "sym";
    return { s: `${wrap(b, 5)}**${n < 0 ? `(${n})` : n}`, p: 4, k };
  }

  /** A constant of a unit row: n62's value (the row's chip) as a literal with its SI unit, never pint's (G216). */
  private constant(id: string): Out {
    const dim = PY_CONSTS.get(id) ?? no(`constant ${id}`);
    const c = this.t.rows[this.i]?.chips?.[`const:${id}`];
    if (!c || typeof c.value !== "string") return no(`the value of constant ${id} is not kept`);
    // G217: its σ would be an input of its own, and a G81 basis correlates two constants: not translated
    if (c.exact === false) no("a constant with an uncertainty is not translated");
    const v = c.value.trim();
    const q = /^(\d+)\/(\d+)$/.exec(v);
    const n = q ? `${this.use("Fraction")}(${q[1]}, ${q[2]})` : /^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(v) ? this.uLit(v).s : no(`the value of constant ${id} is not translated`);
    return { s: `${this.use("Q_")}(${n}, '${pintDim(dim) ?? no(`constant ${id}`)}')`, p: 5, k: "unit" };
  }
}

class Translator {
  readonly names = new Map<string, Binding>();
  readonly lines: (Line | undefined)[] = [];
  /** Lines were dropped before this line (G219 `gap`): nothing bound before it is read. */
  cut = 0;
  /** A row that may have stored to a name we cannot tell: no name bound before it is read after it. */
  allUnknown = 0;
  /** G218: `tag` ends each row's own name (`_3` + tag), so two runs in one file never bind one name; `withDefs` binds a
   *  stored name the file does not hold to the value the row read (Row.def). Copy as Python uses neither. */
  readonly rows: readonly PyRow[];
  readonly tag: string;
  readonly withDefs: boolean;
  constructor(rows: readonly PyRow[], tag = "", withDefs = false) {
    this.rows = rows;
    this.tag = tag;
    this.withDefs = withDefs;
  }

  view(i: number): string {
    return this.rows[i]?.view ?? "";
  }

  /** The Python name of an n62 name; a Python word or a sympy name is refused. */
  pyName(n: string): string {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(n)) return no(`the name ${n} is not translated`);
    if (KEYWORDS.has(n) || SYMPY.has(n) || PINT.has(n)) return no(`${n} is a Python word`);
    return n;
  }

  /** Row r's tree as the app read it (G214): `\operatorname{name}` is a stored value when the input read one (`defs`)
   *  or this file set it, so `\operatorname{name}(2)` multiplies it; any other name before a bracket is the call it was.
   *  A bare name nothing set does not parse so: read as a value, the translator then says where it is not set (G213). */
  private parse(r: PyRow, chips: ChipTable): Json {
    const read = new Set([...(r.defs ?? []), ...(Array.isArray(r.reads) ? r.reads : [])].map((d) => d.name));
    const values = { has: (n: string) => read.has(n) || this.names.has(n) } as unknown as ReadonlySet<string>;
    // R630: a name that held a list or matrix (its kept value, or this file's line) indexes, as the app read it
    const kept = Array.isArray(r.reads) ? r.reads : [];
    const arrays = { has: (n: string) => kept.some((d) => d.name === n && typeof d.value === "string" && holdsList(d.value)) || ((b) => b !== undefined && "k" in b && (b.k === "list" || b.k === "matrix"))(this.names.get(n)) } as unknown as ReadonlySet<string>;
    // R1003: a name token through the registry, as the row's Enter read it (ΔT's DeltaT_ beside a typed DeltaT)
    const tree = (userValues: ReadonlySet<string>): Json => storedNames((registry) => parseLatexInfo(r.input, { chips, userValues, userArrays: arrays, registry })).json;
    try {
      return tree(values);
    } catch {
      return tree({ has: (n: string) => values.has(n) || !PY_FUNCTIONS.has(n) } as unknown as ReadonlySet<string>);
    }
  }

  /** G216: a unit row's formula as the unit view built it (units/view.ts request): its line with a prompt per slot
   *  (input/unitFormula.ts), the empty ones dropped, read by the parser's units mode; the slots by prompt id. */
  unitParse(r: PyRow, chips: ChipTable): { json: Json; u: { info: UnitsInfo; slots: Readonly<Record<string, UnitSlot>> } } {
    const kept = r.slots;
    if (!kept || typeof kept !== "object") return no("a unit row that does not keep its slots is not translated");
    const slots = validSlots(kept) ?? {};
    const f = slotFormula(r.input, true, chips); // R315f1: the stored names with a unit take their slots (markers)
    if (Object.keys(slots).length !== Object.keys(kept).length || Object.keys(slots).some((id) => id !== END && !f.slots.includes(id))) no("a unit slot that is not read");
    const p = parseLatexInfo(filledLatex(f, (id) => slots[id] !== undefined), { units: true, chips });
    return { json: p.json, u: { info: p.units ?? { slots: [], consts: [] }, slots } };
  }

  /** The name line j bound still holds line j's value. */
  holds(line: Line, j: number): boolean {
    if (line.name.startsWith("_")) return true;
    const b = this.names.get(line.name);
    return b !== undefined && "line" in b && b.def === undefined && b.line === j + 1 && this.allUnknown <= j + 1;
  }

  /** A row not translated binds nothing: the name it may have stored to is unknown from here on. */
  private forget(r: PyRow, line: number): void {
    let tree: Json;
    try {
      tree = storedNames((registry) => parseLatexInfo(r.input, { chips: markers(r).table, userValues: ANY, registry })).json; // R1003: the name the row stored to
    } catch {
      if (/\\blacktriangleright|:=/.test(r.input)) this.allUnknown = line;
      return;
    }
    // a store binds at any depth: in brackets, braces, a list or a chain (`(7▶a)+1`, `b:=7▶a`), as the parser builds it
    const walk = (e: Json): void => {
      if (!Array.isArray(e)) return;
      if (isHead(e, "Assign")) {
        const target = e[1] as Json;
        const n = typeof target === "string" ? target : isHead(target, "Call") && typeof target[1] === "string" ? target[1] : undefined;
        if (n === undefined) this.allUnknown = line;
        else this.names.set(n, { unknown: line });
      }
      for (const x of e.slice(1)) walk(x);
    };
    walk(tree);
  }

  /** One row: its code line, or its NOT TRANSLATED comment; then n62's answer. */
  row(i: number, uses: Set<string>): string {
    const r = this.rows[i] as PyRow;
    const line = i + 1;
    if ((r.gap ?? 0) > 0) this.cut = line;
    // n62's answer as the row shows it: the value, ± σ when it has one (never dropped, principle 3), then the unit
    const sigma = typeof r.sigma === "string" && r.sigma !== "" ? ` ± ${r.sigma}` : "";
    const unit = r.ok && typeof r.unit === "string" && r.unit !== "" ? ` ${r.unit}` : "";
    // R368: an app's row gives each answer with its own mark (`X ≈ 0.6, Y ⚠ 4E-7`) and its unit (R521: `d = 600 cm`)
    const answer = oneLine(Array.isArray(r.answers) ? r.answers.map((a) => `${a.name} ${a.mark} ${a.value}${typeof a.unit === "string" && a.unit !== "" ? ` ${a.unit}` : ""}`).join(", ") : r.ok ? `${r.mark ? `${r.mark} ` : ""}${(r.mark === "=" ? (r.exact ?? r.value) : (r.value ?? r.exact)) ?? ""}${sigma}${unit}` : (r.error ?? "no result"));
    try {
      if (!r.ok) no("n62 gave no result");
      if (r.row != null) no("an app's row"); // R368: its input is the request as text (the equations and the knowns), no entry
      // G216: a unit row (any of its fields; the session line writes them only for one) reads its slots back
      const isUnit = r.unit != null || r.dim != null || r.slots != null;
      if (r.formula === true) no("a formula with letters"); // R347: letters with units and no values bind nothing
      if (r.sigma && !isUnit) no("σ is not translated");
      const { table, keys } = markers(r, isUnit);
      let tree: Json;
      let u: ReturnType<Translator["unitParse"]>["u"] | undefined;
      try {
        if (isUnit) ({ json: tree, u } = this.unitParse(r, table));
        else tree = this.parse(r, table);
      } catch (err) {
        if (err instanceof NotTranslated) throw err;
        return no(`not read: ${err instanceof Error ? err.message : String(err)}`);
      }
      const t = new Row(this, i, keys, u);
      let name = `_${line}${this.tag}`;
      let body = tree;
      if (isHead(tree, "Assign")) {
        if (u) no("a store in a unit row is not translated");
        if (typeof tree[1] !== "string") no("a definition is not translated");
        name = this.pyName(tree[1] as string);
        body = tree[2] as Json;
      }
      // G217: σ through uncertainties, its note from the tree (pySigma.ts), never from `why`
      const unc = u ? affinity(body) : 0;
      t.float = unc > 0;
      let o = u ? t.unitTop(body) : t.ser(body, true);
      const end = u?.info.end !== undefined ? u.slots[u.info.end] : undefined;
      if (end) o = t.toEnd(o, end);
      for (const u of t.uses) uses.add(u);
      // a ufloat is no number Home reads: Home's Ans and chips take n62's value of the row (unit dropped, as a Quantity)
      this.lines[i] = { name, k: unc > 0 ? "unit" : o.k };
      for (const [n, d] of t.defs) this.names.set(n, { line, view: this.view(i), k: d.k, def: d.value });
      if (!name.startsWith("_")) this.names.set(name, { line, view: this.view(i), k: o.k });
      const tail = unc > 0 ? sigmaTail(r.sigmaWhy, unc === 1) : "";
      const before = [...[...t.defs.values()].map((d) => d.code), ...t.uncLines].map((l) => `${l}\n`).join("");
      return `${before}${name} = ${o.s}${t.earlier ? "  # an earlier result" : ""}  # n62: ${answer}${tail}`;
    } catch (err) {
      if (!(err instanceof NotTranslated)) throw err;
      if (r.row == null) this.forget(r, line); // R368: an app's row stores nothing (its input is text, no entry)
      return `# n62 NOT TRANSLATED (${oneLine(err.reason)}): ${oneLine(r.input)}\n# n62: ${answer}`;
    }
  }
}

/** Every `\operatorname{name}` reads as a stored value (a store's target): whether this file set it is the translator's question. */
const ANY: ReadonlySet<string> = { has: () => true } as unknown as ReadonlySet<string>;

/** The row's chips as markers `pyc<n>` for the parser, so the tree says which chip stands where; Ans always has one.
 *  G217: in a unit row a chip with σ keeps one (`pycu<n>`), so the parser reads it as an uncertain input (R115). */
function markers(r: PyRow, unit = false): { table: ChipTable; keys: string[] } {
  // R315f1: a unit row's stored names with a unit are chips, as in the view (a marker each, so the tree names them)
  const named = unit && Array.isArray(r.slotNames) ? Object.keys(nameTable(r.slotNames.filter((n): n is string => typeof n === "string"))) : [];
  const keys = [...Object.keys(r.chips ?? {}).filter((k) => k !== ANS_KEY), ...named, ANS_KEY];
  const unc = (k: string, n: number): { unc?: string } => (unit && typeof r.chips?.[k]?.unc === "string" ? { unc: `pycu${n}` } : {});
  return { table: Object.fromEntries(keys.map((k, n) => [k, { value: `pyc${n}`, exact: true, ...unc(k, n) }])), keys };
}

const oneLine = (s: string): string => s.replace(/\s*[\r\n]+\s*/g, " ");

/** G213's first line of a file, with the app's version. */
export const pyHead = (app: string): string => `# n62 ${oneLine(app)} · Copy as Python · preview: the form of this file can change`;

/** One row's code (or its NOT TRANSLATED comment) and the sympy names it uses. */
export interface PyCell {
  code: string;
  uses: readonly string[];
}

/** Each row's cell, in order; a row's cell depends on the rows before it only. G218's sync file: `tag` ends each row's
 *  own name, `defs` binds a stored name the file does not hold to the value the row read (both off for Copy). */
export function translateCells(rows: readonly PyRow[], o: { tag?: string; defs?: boolean } = {}): PyCell[] {
  const t = new Translator(rows, o.tag ?? "", o.defs === true);
  return rows.map((_, i) => {
    const uses = new Set<string>();
    return { code: t.row(i, uses), uses: [...uses] };
  });
}

/** G216f1: the import lines a cell writes before its code, the one rule for Copy (translateRows) and the sync file
 *  (sync/files.ts filesFor). `needs`: the names the cell uses; `had`: those this process already imported in this file.
 *  Python's own Fraction first, then sympy's names (never pint's), then pint's registry once, when ureg or Q_ is first
 *  needed, then Q_ once, when Q_ is first needed (also when ureg came in an earlier cell), then G217's ufloat. */
export function pyImports(needs: Iterable<string>, had: ReadonlySet<string> = new Set()): string[] {
  const fresh = new Set([...needs].filter((u) => !had.has(u)));
  const sympy = [...fresh].filter((u) => !PINT.has(u)).sort();
  const registry = had.has("ureg") || had.has("Q_");
  // G216: a unit row's Quantity is a float registry's
  return [
    ...(fresh.has("Fraction") ? ["from fractions import Fraction"] : []),
    ...(sympy.length ? [`from sympy import ${sympy.join(", ")}`] : []),
    ...(!registry && (fresh.has("ureg") || fresh.has("Q_")) ? ["from pint import UnitRegistry", "ureg = UnitRegistry()"] : []),
    ...(fresh.has("Q_") ? ["Q_ = ureg.Quantity"] : []),
    ...(fresh.has("ufloat") ? ["from uncertainties import ufloat"] : []),
  ];
}

/** The rows (a view's history in order, or one row) as a sympy script: the n62 line, the imports it needs, one line per row. */
export function translateRows(rows: readonly PyRow[], o: PyOptions): string {
  const cells = translateCells(rows);
  const imports = pyImports(cells.flatMap((c) => c.uses));
  return `${[pyHead(o.app), ...imports, ...cells.map((c) => c.code)].join("\n")}\n`;
}
