// SPDX-License-Identifier: GPL-3.0-or-later
// Hand-written parser for the LaTeX subset MathLive produces from our keyboard (and Giac's latex() style).
// It yields the same MathJSON shapes as Compute Engine's raw parse, so emit.ts serves both parsers.
// Unknown or ambiguous input throws SerializeError instead of guessing.
import { parseError, parseText, type ParseKey, type ParseVars } from "../i18n/enParser.ts";
import { ANS_KEY, constKey, type ChipTable } from "./chips.ts";
import type { Json } from "./emit.ts";
import { bigOp, integral, limit, matrix, tryDerivative, tryPartial, type CalcParser } from "./parseCalculus.ts";
import { ABS_LIKE, CONSTS, FACTOR_CMDS, FUNCS, GREEK, INVERSE, LOGIC_FUNCS, NAMED_FUNCS, RELATION, letterName, refuseConstTarget,
  type ParseInfo, type ParseOptions, type UnitsInfo } from "./parseTables.ts";
import { negateUncertain } from "./pmPercent.ts";
import { baseLiteral, chip, chipIndex, eNumber, indexAfter, nameChip, resChipKey, resultChip, signedInside, skipGroup, unitsAfter, type NameApp, type ValueParser } from "./parseValues.ts";
import { APPROX, ARING, CARET, EMARK, LOGIC, MICRO, PERMILLE, promptId, tokenize, type Tok } from "./tokenize.ts";
import { eLiteral, tenPowerAt } from "./tenPower.ts";
import { groupDisplay, nameToken, refuseOurs, storedValue, storeName, withSubscript, type NameParser } from "./parseNames.ts";
import type { Names } from "../engine/nameRegistry.ts";

export { FUNCS, GREEK, INVERSE, LETTER_NAMES, type ParseInfo, type ParseOptions, type UnitsInfo } from "./parseTables.ts";

/** R575: an operator as the line draws it, keyed by its token's value (a value missing after it, or before it). */
const SIGN: Readonly<Record<string, string>> = { "+": "+", "-": "−", "*": "×", "/": "/", "^": "^", [CARET]: "^", times: "×", div: "÷", cdot: "·" };
/** R702: the infix and postfix commands that need a value before them, as their keys draw them (none is a name the user typed). */
const NEEDS_LEFT: Readonly<Record<string, string>> = { [`${LOGIC}and`]: "AND", [`${LOGIC}or`]: "OR", [`${LOGIC}xor`]: "XOR", measuredangle: "∡", bmod: "mod", degree: "°", circ: "°", "%": "%", [PERMILLE]: "‰" };
const signOf = (t: Tok | undefined): string | undefined => (t && (t.t === "ch" || t.t === "cmd") && Object.hasOwn(SIGN, t.v) ? SIGN[t.v] : undefined);

class Parser implements CalcParser, ValueParser, NameParser {
  pos = 0;
  noDiff = 0;
  user: ReadonlySet<string>;
  readonly values: ReadonlySet<string> | undefined; // R258: the session's stored values (ParseOptions)
  readonly arrays: ReadonlySet<string> | undefined; // R630: those that hold a list or matrix
  readonly registry: Names | undefined; // R356: the name registry (ParseOptions), and the displays it lacks (ParseInfo.names)
  readonly fresh: Record<string, string> = {};
  toks: Tok[];
  readonly chips: ChipTable;
  /** R28: units mode and what it found (null outside units mode). */
  readonly units: UnitsInfo | null;
  /** Set when a chip with an inexact value is used; unitDropped (R63) when a chip's unit was dropped, not a ratio's (G782). */
  inexact = false;
  unitDropped = false;
  /** R65: the chips put in by name (chipNames), keyed by that name (`pasr_<k>`, R40 `pasc_<id>`); null when names are off. */
  readonly named: ChipTable | null;
  /** F25 (R29): the token index right after the last number literal, and right after the last result chip. */
  private numEnd = -1;
  resEnd = -1;
  /** R346: the names read in units mode, each name's slot, the second pass's plan and the script depth (parseValues.ts nameChip). */
  readonly apps: NameApp[] = [];
  readonly nameSlot = new Map<string, { pasu: string; id: string }>();
  plan: readonly (string | undefined)[] | undefined;
  inScript = 0;
  /** R365: the tokens' places in the LaTeX (tokenize's spans), and the typed ± entries by their call (parseValues.ts typedAt). */
  readonly typedBy = new WeakMap<object, NonNullable<UnitsInfo["typed"]>[number]>();
  readonly spans: readonly (readonly [number, number])[];
  constructor(toks: Tok[], o: ParseOptions, spans: readonly (readonly [number, number])[] = []) {
    this.toks = toks;
    this.spans = spans;
    this.user = o.userFunctions ?? new Set(["f", "g", "h"]);
    this.values = o.userValues;
    this.arrays = o.userArrays;
    this.registry = o.registry;
    this.chips = o.chips ?? {};
    this.named = o.chipNames ? {} : null;
    this.units = o.units ? { slots: [], consts: [] } : null;
  }

  subParse(toks: Tok[]): Json {
    const p = new Parser(toks, { userFunctions: this.user, ...(this.values ? { userValues: this.values } : {}), ...(this.arrays ? { userArrays: this.arrays } : {}), ...(this.registry ? { registry: this.registry } : {}) });
    const e = p.parseAll();
    Object.assign(this.fresh, p.fresh);
    return e;
  }
  peek(k = 0): Tok | undefined {
    return this.toks[this.pos + k];
  }
  fail(key: ParseKey, vars?: ParseVars): never {
    const t = this.peek();
    throw parseError(t ? "parse.atToken" : "parse.atEnd", { msg: parseText(key, vars), tok: t ? t.v : "" });
  }
  isCh(v: string, k = 0): boolean {
    const t = this.peek(k);
    return t?.t === "ch" && t.v === v;
  }
  isCmd(v: string, k = 0): boolean {
    const t = this.peek(k);
    return t?.t === "cmd" && t.v === v;
  }
  expectCh(v: string): void {
    if (!this.isCh(v)) this.fail("parse.expected", { v });
    this.pos++;
  }
  private expectClose(kind: string): void {
    const t = this.peek();
    if (t?.t !== "close" || t.v !== kind) this.fail("parse.expectedClosing", { kind });
    this.pos++;
  }

  /** R346: `read` with the names it reads in a script (an exponent, a root's index, a log's base, a bound): no slot there. */
  inside<T>(read: () => T): T {
    this.inScript++;
    try {
      return read();
    } finally {
      this.inScript--;
    }
  }
  /** R346: the appearances of `name` read since `from` (an index into `apps`) are bound by the construct just read. */
  bind(from: number, name: unknown): void {
    for (const a of this.apps.slice(from)) if (a.name === name) a.bound = true;
  }

  /** R346: the free names with a place outside a script (UnitsInfo.names), in written order, each at its first such place. */
  freeNames(): NonNullable<UnitsInfo["names"]> {
    const out = new Map<string, { name: string; at: number; slot?: string }>();
    for (const a of this.apps) {
      if (a.bound || a.script || out.has(a.name)) continue;
      const id = this.nameSlot.get(a.name)?.id;
      out.set(a.name, { name: a.name, at: a.at, ...(id !== undefined ? { slot: id } : {}) });
    }
    return [...out.values()].sort((a, b) => a.at - b.at);
  }

  parseAll(): Json {
    if (this.toks.length === 0) throw parseError("parse.emptyInput");
    const e = this.relation();
    if (this.units && this.isCmd("to")) {
      // R28: → and the end slot close the line
      this.pos++;
      const end = promptId(this.peek());
      if (end === undefined) throw parseError("parse.toNeedsEndSlot");
      this.units.end = end;
      this.pos++;
    }
    if (this.pos < this.toks.length) this.fail("parse.unexpectedToken");
    return e;
  }

  /** L6: `p(x):=...` (one letter, parentheses, then :=) defines a function p, whatever the letter (R260: e is e_, R58b). */
  private definitionName(): string | undefined {
    const a = this.peek();
    const b = this.peek(1);
    if (!a || a.t !== "ch" || !/^[A-Za-z]$/.test(a.v) || !b || b.t !== "open" || b.v !== "(") return undefined;
    let depth = 0;
    for (let k = this.pos + 1; k < this.toks.length; k++) {
      const t = this.toks[k] as Tok;
      if (t.t === "open") depth++;
      else if (t.t === "close" && --depth === 0) {
        const c1 = this.toks[k + 1];
        const c2 = this.toks[k + 2];
        return c1?.t === "ch" && c1.v === ":" && c2?.t === "ch" && c2.v === "=" ? letterName(a.v) : undefined;
      }
    }
    return undefined;
  }

  // ---- levels ----
  /** The lowest level: definitions and stores, then the function arrow, then logic, then one comparison. `noStore`: an
   *  arrow's body stops before ▶, which belongs to the whole arrow (R525). */
  relation(noStore = false): Json {
    const def = this.definitionName();
    if (def) this.user = new Set([...this.user, def]);
    const from = this.apps.length;
    const left = this.logicOr();
    // R18: x → body (Shift + 9) is a function of x, Giac's ->; (x, y) → body takes two
    if (this.isCmd("rightarrow") || (!this.units && this.isCmd("to"))) {
      this.pos++;
      const vars = Array.isArray(left) && left[0] === "Tuple" ? left.slice(1) : [left];
      if (!vars.every((v) => typeof v === "string")) throw parseError("parse.needsAVariable");
      const body = this.relation(true);
      for (const v of vars) this.bind(from, v); // R346: the arrow's variables are bound
      // R525: x → body ▶ f defines the function f(x), as f(x):= does (the host logs it as a function)
      if (noStore || !this.isCmd("blacktriangleright")) return ["Lambda", ["Tuple", ...vars], body];
      return ["Assign", ["Call", this.storedName(), ...vars], body];
    }
    // P4: store, value ▶ name (shift of the exponent key); the same as name := value.
    if (!noStore && this.isCmd("blacktriangleright")) return ["Assign", this.storedName(), left];
    if (this.isCh(":") && this.isCh("=", 1)) {
      this.pos += 2;
      const right = this.relation();
      // R346: the name stored, a function's own variables, are no free names (no unit slot)
      for (const v of Array.isArray(left) && left[0] === "Call" ? left.slice(2) : [left]) this.bind(from, v);
      return ["Assign", refuseConstTarget(left), right];
    }
    return left;
  }

  /** The name after ▶ (the ▶ is the current token); R550: π, i, e and ∞ are our atoms, Giac keeps them. */
  private storedName(): string {
    this.pos++;
    const from = this.apps.length;
    const name = refuseConstTarget(storeName(this) ?? this.additive());
    this.bind(from, name); // R346: the name stored is no free name
    if (typeof name !== "string") this.fail("parse.expectedAName");
    return name;
  }

  /** R18: a OR b, a XOR b (the Shift + 6 palette), left to right; AND binds tighter, as in Giac. */
  private logicOr(): Json {
    let left = this.logicAnd();
    for (;;) {
      if (this.isCmd(`${LOGIC}or`)) {
        this.pos++;
        left = ["Or", left, this.logicAnd()];
      } else if (this.isCmd(`${LOGIC}xor`)) {
        this.pos++;
        left = ["Xor", left, this.logicAnd()];
      } else return left;
    }
  }

  private logicAnd(): Json {
    let left = this.compare();
    while (this.isCmd(`${LOGIC}and`)) {
      this.pos++;
      left = ["And", left, this.compare()];
    }
    return left;
  }

  /** One comparison: a < b, a ≤ b, a = b (an equation), a == b (a test, R18), a ≠ b. */
  private compare(): Json {
    const left = this.additive();
    if (this.isCh("=") && this.isCh("=", 1)) {
      this.pos += 2;
      return ["EqualTest", left, this.additive()];
    }
    const t = this.peek();
    if (t && (t.t === "ch" || t.t === "cmd") && t.v in RELATION) {
      this.pos++;
      return [RELATION[t.v] as string, left, this.additive()];
    }
    return left;
  }

  additive(): Json {
    let acc = this.term();
    for (;;) {
      if (this.isCh("+")) {
        this.pos++;
        acc = ["Add", acc, this.term()];
      } else if (this.isCh("-")) {
        this.pos++;
        acc = ["Subtract", acc, this.term()];
      } else return acc;
    }
  }

  term(): Json {
    if (this.isCh("-")) {
      this.pos++;
      return this.negate(this.term());
    }
    if (this.isCh("+")) {
      this.pos++;
      return this.term();
    }
    let left = this.implicit();
    for (;;) {
      if (this.isCmd("times") || this.isCmd("cdot") || this.isCh("*")) {
        this.pos++;
        left = ["Multiply", left, this.signedImplicit()];
      } else if (this.isCmd("div") || this.isCh("/")) {
        // F26 (R30): ÷ and / only appear in a flat line (in textbook entry ÷ makes a stacked fraction). There they take
        // one factor on their right (a number, a name, a power, a function call or a bracket), and the product then goes
        // on left to right, as with ×: 1/2x = (1/2)·x and 6÷2(1+2) = 9, the G2's one-line rule (G2 item 6).
        this.pos++;
        const parts: Json[] = [["Divide", left, this.signedFactor()]];
        while (this.startsFactor()) {
          this.besideResult();
          parts.push(this.postfix());
        }
        if (this.isCmd("measuredangle")) this.fail("parse.angleBrackets"); // R180: 1/2∡30 reads two ways
        left = parts.length === 1 ? (parts[0] as Json) : ["Multiply", ...parts];
      } else if (this.isCmd("bmod")) {
        this.pos++;
        left = ["Mod", left, this.implicit()];
      } else return left;
    }
  }

  /** Unary minus. In units mode a sign before a ± value goes inside its pasupm call (-20±0.5 u is pasupm(-20,0.5)·u,
   *  decisions Opus pass 2), and a double minus cancels; elsewhere it is Negate. */
  private negate(x: Json): Json {
    const u = this.units ? negateUncertain(x) : null;
    if (u) signedInside(this, x, u); // R365: the sheet's label of a typed ± takes the sign
    return u ?? ["Negate", x];
  }

  private signedImplicit(): Json {
    if (this.isCh("-")) {
      this.pos++;
      return this.negate(this.signedImplicit());
    }
    return this.implicit();
  }

  /** One factor after ÷ or / (F26), with its signs: 1÷-2x = (1/(-2))·x. */
  private signedFactor(): Json {
    if (this.isCh("-")) {
      this.pos++;
      return this.negate(this.signedFactor());
    }
    return this.postfix();
  }

  /** Differential marker (d x or \mathrm{d}x) at the current position: tokens it spans, else 0. */
  diffLen(): number {
    if (this.isCh("d") && this.peek(1)?.t === "ch" && /[A-Za-z]/.test((this.peek(1) as Tok).v)) return 1;
    if (this.isCmd("mathrm") && this.isCh("{", 1) && this.isCh("d", 2) && this.isCh("}", 3)) {
      return this.peek(4)?.t === "ch" ? 4 : 0;
    }
    return 0;
  }

  private startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    switch (t.t) {
      case "num":
      case "open":
        return true;
      case "ch":
        if (t.v === "{") return true;
        if (!/^[A-Za-z]$/.test(t.v)) return false;
        return !(this.noDiff > 0 && this.diffLen() > 0);
      case "cmd":
        if (t.v === "mathrm" && this.noDiff > 0 && this.diffLen() > 0) return false;
        // R28: in units mode a prompt or ± with no number before it reaches atom(), which says why it is refused;
        // R71f1: outside units mode ± reaches atom() too, which sends the user to the unit view
        if (t.v === "pm" || (this.units && t.id !== undefined)) return true;
        // R575: an empty template box after a value (2□) reaches atom(), which asks to fill it
        if (t.v === "placeholder" && t.id === undefined) return true;
        // the exponent mark after something that is not a number: atom() refuses it with a message
        // Å and & (R18) too, so that 5Å reaches the message that says why it is refused
        return FACTOR_CMDS.has(t.v) || t.v in FUNCS || t.v in CONSTS || t.v in GREEK || t.v === EMARK || t.v === ARING || t.v === "&" || t.v === APPROX || t.v === MICRO;
      default:
        return false;
    }
  }

  implicit(): Json {
    const parts: Json[] = [this.polar()];
    while (this.startsFactor()) {
      this.besideResult();
      parts.push(this.polar());
    }
    return parts.length === 1 ? (parts[0] as Json) : ["Multiply", ...parts];
  }

  /**
   * One factor, or r∡θ (P4, shift ×; R180): ∡ binds tighter than + × ÷ and looser than a power, as in Giac's own parse.
   * The radius is one factor, the angle one signed factor. A bare ÷ or another factor after the angle would divide or
   * multiply the phasor, not the angle (2∡π/6 is (2∡π)/6 to Giac): refused, not guessed.
   */
  private polar(): Json {
    const radius = this.postfix();
    if (!this.isCmd("measuredangle")) return radius;
    this.pos++;
    if (this.isCh("+")) this.pos++;
    const z: Json = ["PolarComplex", radius, this.signedFactor()];
    if (this.isCmd("measuredangle") || this.isCmd("div") || this.isCh("/") || this.startsFactor()) this.fail("parse.angleBrackets");
    return z;
  }

  /**
   * F25 (R29): a result chip draws its digits, so [0.5]3, 3[0.5] and [0.5][0.25] read as one number (on the G2 an
   * inserted result is text, and a digit typed after it extends it). A number directly beside a result chip, or two
   * result chips side by side, is refused rather than multiplied. Ans and a constant draw a name and multiply as 2x.
   */
  private besideResult(): void {
    const t = this.peek();
    const res = t?.t === "cmd" && t.v === "res";
    if (this.pos === this.resEnd && res) throw parseError("parse.timesBetweenResults");
    if ((this.pos === this.resEnd && t?.t === "num") || (this.pos === this.numEnd && res))
      throw parseError("parse.timesResultNumber");
  }

  private postfix(): Json {
    let base = this.atom();
    for (;;) {
      if (this.isCh("^")) {
        this.pos++;
        if (this.isCmd("circ") || (this.isCh("{") && this.isCmd("circ", 1) && this.isCh("}", 2))) {
          this.pos += this.isCmd("circ") ? 1 : 3;
          base = this.dms(base);
        } else {
          base = ["Power", base, this.inside(() => this.script())];
          if (this.isCh("^")) this.fail("parse.ambiguousDoubleSuperscript");
        }
      } else if (this.isCmd(CARET)) {
        // a^b typed literally: the exponent is the next signed factor (2^34 = 2^(34); 2^-1; right-associative)
        this.pos++;
        if (this.isCh("-")) {
          this.pos++;
          base = ["Power", base, ["Negate", this.inside(() => this.postfix())]];
        } else base = ["Power", base, this.inside(() => this.postfix())];
      } else if (this.isCmd("degree")) {
        this.pos++;
        base = this.dms(base);
      } else if (this.isCh("!")) {
        this.pos++;
        base = ["Factorial", base];
        this.markThen("!");
      } else if (this.isCmd("%")) {
        this.pos++;
        base = ["Divide", base, { num: "100" }];
        this.markThen("%");
      } else if (this.isCmd(PERMILLE)) {
        this.pos++; // R725: per mille, read as % is
        base = ["Divide", base, { num: "1000" }];
        this.markThen("‰");
      } else return base;
    }
  }

  /** R376 (be-7): a number right after a mark (30°15, 2%3, 5!3) is refused, naming the mark it lacks; never a product
   *  with no × on the line (the G2 reads 30°15 as 30°15′, G2 checklist row 76). A result chip draws its digits (F25),
   *  so 5![3] reads 5!3 and is refused as a chip beside a number is (R376f1); Ans draws a name and multiplies. */
  private markThen(mark: string): void {
    const t = this.peek();
    if (t?.t === "cmd" && t.v === "res") throw parseError("parse.timesResultNumber");
    if (t?.t !== "num") return;
    // ° and ′ name the mark that may follow them; after ″, %, ‰ and ! only × is left (one key with {mark}: start chunk, R91)
    throw mark === "°" ? parseError("parse.numberAfterDegree") : mark === "′" ? parseError("parse.numberAfterPrime") : parseError("parse.numberAfterMark", { mark });
  }

  /**
   * After a degree sign: the minutes and seconds of the DMS template (Tmpl, R10), `30\degree15\prime36\doubleprime`
   * = 30 + 15/60 + 36/3600 degrees. A prime anywhere else is not ours and stays an error. A number after the last
   * mark (30°15, 30°15′36″2) is refused (R376).
   */
  private dms(deg: Json): Json {
    const parts: Json[] = [deg];
    let last = "°";
    for (const [mark, per, key] of [["prime", "60", "′"], ["doubleprime", "3600", "″"]] as const) {
      const t = this.peek();
      if (t?.t === "num" && this.isCmd(mark, 1)) {
        this.pos += 2;
        parts.push(["Divide", { num: t.v }, { num: per }]);
        last = key;
      }
    }
    this.markThen(last);
    return ["Degrees", parts.length === 1 ? deg : ["Add", ...parts]];
  }

  /** `\left. e \right|_{x=a}`: e evaluated at x = a (the evaluate-at template, R10). The `\left.` is consumed. */
  private evaluateAt(): Json {
    // a \left. closed by a real bracket is half a pair (MathLive's ⌫ at a bracket, F10), not a missing bar
    const unmatched = (u: Tok | undefined): boolean => u?.t === "close" && u.v !== "|" && u.v !== ".";
    if (unmatched(this.peek())) throw parseError("parse.unmatchedBracket");
    const from = this.apps.length;
    const e = this.relation();
    const t = this.peek();
    if (t?.t === "close" && t.v === ".") {
      this.pos++;
      return ["Delimiter", e];
    }
    if (unmatched(t)) throw parseError("parse.unmatchedBracket");
    if (t?.t !== "close" || t.v !== "|" || !this.isCh("_", 1)) this.fail("parse.expectedTheEvaluate");
    this.pos += 2;
    const at = this.arg();
    if (!Array.isArray(at) || at[0] !== "Equal" || typeof at[1] !== "string")
      throw parseError("parse.evaluateAtWrite");
    this.bind(from, at[1]); // R346: x of |ₓ₌ₐ is bound
    return ["Subst", e, at[1], at[2] as Json];
  }

  // ---- arguments ----
  /** `{...}` group, or one short token (one digit / letter / command) as in \frac12, x^2, \sqrt9. */
  private arg(): Json {
    if (this.isCh("{")) {
      this.pos++;
      const e = this.relation();
      this.expectCh("}");
      return e;
    }
    const t = this.peek();
    if (t?.t === "num") {
      const d = t.v.slice(0, 1);
      if (t.v.length > 1) this.toks[this.pos] = { t: "num", v: t.v.slice(1) };
      else this.pos++;
      return { num: d };
    }
    return this.atom();
  }
  script(): Json {
    return this.arg();
  }

  groupText(): string {
    this.expectCh("{");
    let s = "";
    while (!this.isCh("}")) {
      const t = this.peek();
      if (!t) this.fail("parse.unterminatedGroup");
      s += (t as Tok).v;
      this.pos++;
    }
    this.pos++;
    return s;
  }

  list(close: string): Json[] {
    const items: Json[] = [this.relation()];
    while (this.isCh(",") || this.isCh(";")) {
      this.pos++;
      items.push(this.relation());
    }
    this.expectClose(close);
    return items;
  }

  // ---- atoms ----
  private atom(): Json {
    const t = this.peek();
    if (!t) {
      // R575: the message says where itself, so it is not wrapped in "at end of input"
      const sign = signOf(this.toks[this.pos - 1]);
      throw sign ? parseError("parse.endsAfter", { sign }) : parseError("parse.endsEarly");
    }
    const tok = t;
    switch (tok.t) {
      case "num": {
        // F43 (R51): the line shows two numbers with a gap and no ×; checked here, so a chip's drawn digits are skipped
        if (tok.gap) throw parseError("parse.timesBetweenNumbers");
        const from = this.pos, lit = baseLiteral(this, tok);
        if (lit) {
          const e = unitsAfter(this, lit, from);
          this.numEnd = this.pos;
          return e;
        }
        this.pos++;
        // R925: in the unit view ×10ⁿ after a number is part of it, its slot after the power (unitFormula.ts numberEnd)
        const ten = this.units && /^[\d.]+$/.test(tok.v) ? tenPowerAt(this.toks, this.pos) : null;
        if (this.isCmd(EMARK) || ten) {
          const e = unitsAfter(this, ten ? ((this.pos += ten.len), eLiteral(tok.v, ten.exp)) : eNumber(this, tok.v), from, true);
          this.numEnd = this.pos;
          return e;
        }
        const num = { num: tok.v.replace(/^0+(?=\d)/, "") };
        // a whole number directly before \tfrac is a mixed number (the Tmpl mixed-number template, R10): 2\tfrac12 = 2+1/2
        if (/^\d+$/.test(tok.v) && this.isCmd("tfrac")) {
          this.pos++;
          const a = this.arg();
          const b = this.arg();
          return unitsAfter(this, ["Delimiter", ["Add", num, ["Divide", a, b]]], from);
        }
        const e = unitsAfter(this, num, from);
        this.numEnd = this.pos;
        return e;
      }
      case "open": {
        this.pos++;
        if (tok.v === "(") {
          const items = this.list(")");
          return items.length === 1 ? ["Delimiter", items[0] as Json] : ["Tuple", ...items];
        }
        if (tok.v === ".") return this.evaluateAt();
        if (tok.v === "|") {
          const e = this.relation();
          this.expectClose("|");
          return ["Abs", e];
        }
        if (tok.v === "{") {
          // L6: braces make a list, as the list key (Shift + 8, R54) does (Giac input has no other use for them here); an
          // empty one is refused, as empty parentheses are: Giac's [] is no answer to a list the user did not fill
          if (this.peek()?.t === "close" && (this.peek() as Tok).v === "}") throw parseError("parse.emptyList");
          return ["List", ...this.list("}")];
        }
        if (tok.v === "[") return ["Vector", ...this.list("]")]; // R746: `\left[…\right]`, an exact vector tapped from history (its `[a,b]`); a typed bare `[` stays refused
        if (tok.v === "floor" || tok.v === "ceil") {
          const e = this.relation();
          this.expectClose(tok.v);
          return [tok.v === "floor" ? "Floor" : "Ceil", e];
        }
        throw parseError("parse.unsupportedDelimiter", { v: tok.v });
      }
      case "close":
        return this.fail("parse.unexpectedClosingDelimiter");
      case "ch": {
        if (tok.v === "{") return this.arg();
        if (/^[A-Za-z]$/.test(tok.v)) return this.symbol(tok.v);
        const sign = signOf(tok);
        if (sign) throw parseError("parse.operatorNeedsValue", { sign }); // R575: 2×+3, 2+^3
        return this.fail("parse.unexpectedToken");
      }
      case "cmd":
        return this.command(tok.v);
    }
  }

  symbol(letter: string): Json {
    this.pos++;
    const name = this.isCh("_") ? this.subscripted(letter) : letter;
    if (this.peek()?.t === "open" && (this.peek() as Tok).v === "(" && this.user.has(letterName(letter)) && name === letter) {
      this.pos++;
      return ["Call", letterName(letter), ...this.list(")")];
    }
    const own = name === letter ? letterName(letter) : name;
    return indexAfter(this, nameChip(this, own), this.arrays?.has(own) === true); // R630: a list's bracket indexes
  }
  /** `base` with the subscript after it (the `_` is the current token): `T_{1}`, and R356 a Greek letter's, `\omega_{n}`. */
  private subscripted(base: string): string {
    this.pos++;
    const sub = this.isCh("{") ? this.groupText() : this.shortText();
    if (!/^[A-Za-z0-9]+$/.test(sub)) throw parseError("parse.unsupportedSubscript", { sub });
    return `${base}_${sub}`;
  }
  private shortText(): string {
    const t = this.peek();
    if (!t || (t.t !== "num" && t.t !== "ch")) this.fail("parse.expectedSubscript");
    const tok = t as Tok;
    const s = tok.v.slice(0, 1);
    if (tok.t === "num" && tok.v.length > 1) this.toks[this.pos] = { t: "num", v: tok.v.slice(1) };
    else this.pos++;
    return s;
  }

  private command(name: string): Json {
    if (name === EMARK) throw parseError("parse.typeTheNumber");
    if (this.units && promptId(this.peek()) !== undefined) throw parseError("parse.slotNeedsNumber");
    if (this.units && name === "pm") throw parseError("parse.pmNeedsNumber");
    if (name === "pm") throw parseError("parse.pmUnitView");
    if (name in CONSTS) {
      this.pos++;
      return CONSTS[name] as string;
    }
    if (name in GREEK) {
      this.pos++;
      const g = GREEK[name] as string;
      const own = this.isCh("_") ? this.subscripted(g.replace(/_$/, "")) : g; // R356: ω_n is omega_n, as T_1 is T_1
      return indexAfter(this, nameChip(this, own), this.arrays?.has(own) === true); // R630: a list in ω indexes, as in L
    }
    if (name in FUNCS) return this.func(name);
    switch (name) {
      case "res":
        return chipIndex(this, resultChip, resChipKey(this));
      case "ans":
        this.pos++;
        if (this.units && this.chips[ANS_KEY]?.unit) throw parseError("parse.ansHasUnit"); // R259: no slot (unitFormula.ts) to keep its unit
        if (this.units && this.chips[ANS_KEY]?.unc) throw parseError("parse.ansHasSigma"); // nor its σ (a dimensionless unit row: σ, no unit)
        return chipIndex(this, (pr, k) => chip(pr, k, "Ans"), ANS_KEY);
      case "const": {
        // \const{ID}{symbol}: a constant inserted from Find (docs/04 3.6)
        this.pos++;
        const id = this.groupText();
        skipGroup(this);
        if (this.units) {
          // R28: the unit view takes the constant with its dimension from the Find index (G16), as `pask<j>`
          if (!/^[A-Za-z0-9_]+$/.test(id)) throw parseError("parse.valueMissing", { what: `constant ${id}` });
          if (!this.units.consts.includes(id)) this.units.consts.push(id);
          return `pask${this.units.consts.indexOf(id) + 1}`;
        }
        return chip(this, constKey(id), `constant ${id}`);
      }
      case "tfrac":
        // the mixed-number template (Tmpl, R10) makes \tfrac only after a whole number (read in atom); anything else
        // before it would silently multiply (x\tfrac12 = x/2), so it is refused
        throw parseError("parse.aMixedNumber");
      case "frac":
      case "dfrac": {
        const d = tryPartial(this) ?? tryDerivative(this);
        if (d) return d;
        this.pos++;
        const a = this.arg();
        const b = this.arg();
        return ["Divide", a, b];
      }
      case "sqrt": {
        this.pos++;
        if (this.isCh("[")) {
          this.pos++;
          const n = this.inside(() => this.relation());
          this.expectCh("]");
          return ["Root", this.arg(), n];
        }
        return ["Sqrt", this.arg()];
      }
      case "binom": {
        this.pos++;
        const a = this.arg();
        return ["Binomial", a, this.arg()];
      }
      case "overline":
        this.pos++;
        return ["Conjugate", this.arg()];
      case "int":
        return integral(this);
      case "sum":
      case "prod":
        return bigOp(this, name === "sum" ? "Sum" : "Product");
      case "lim":
        return limit(this);
      case "begin":
        return matrix(this);
      case "operatorname":
      case "mathrm":
      case "mathit": {
        this.pos++;
        let text: string;
        const from = this.pos;
        if (name === "operatorname" && this.isCh("{") && this.isCmd("mathrm", 1) && this.isCh("{", 2)) {
          // MathLive writes an inserted \operatorname{approx} as \operatorname{\mathrm{approx}}
          this.pos += 2;
          text = this.groupText();
          this.expectCh("}");
        } else text = this.groupText();
        refuseOurs(text); // G341: where a typed name is read
        const group = name === "operatorname" ? groupDisplay(this.toks.slice(from, this.pos)) : undefined;
        const display = withSubscript(this, group); // R356: a subscript read here is the name's, never a call's (rate_1(2) multiplies)
        const subscripted = display !== group;
        if (name === "mathrm" && text === "e") return "ExponentialE";
        if (name === "mathrm" && text === "i") return "ImaginaryUnit";
        const stored = name === "operatorname" ? storedValue(this, text, display) : undefined;
        if (stored !== undefined) return indexAfter(this, nameChip(this, stored), this.arrays?.has(stored) === true); // R258: a stored value; a bracket after a number multiplies, R630: after a list indexes
        const logic = subscripted ? undefined : LOGIC_FUNCS[text];
        if (logic) {
          // R18: NOT(a) and EQ(a, b) from the Shift + 6 palette
          if (!(this.peek()?.t === "open" && (this.peek() as Tok).v === "(")) throw parseError("parse.needsBrackets", { text });
          this.pos++;
          const args = this.list(")");
          if (args.length !== logic.args) throw parseError("parse.logicTakes", { text, count: logic.args === 1 ? "one argument" : `${logic.args} arguments` });
          return [logic.head, ...args];
        }
        // a name of one letter too: Vars inserts a user function as `\operatorname{p}\left(…\right)`, the call form
        // whatever its length (R117); R260f1: a stored function e_ goes in as `\operatorname{e}`, read back as e_'s call
        if (!subscripted && (text in ABS_LIKE || NAMED_FUNCS.has(text) || text.length > 0)) {
          if (this.peek()?.t === "open" && (this.peek() as Tok).v === "(") {
            this.pos++;
            const args = this.list(")");
            const head = ABS_LIKE[text];
            return head ? [head, ...args] : ["Call", this.user.has(letterName(text)) ? letterName(text) : text, ...args];
          }
        }
        const token = nameToken(this, display); // R356: a free name, through the registry (Home, CAS and the unit view)
        if (token !== undefined) return nameChip(this, token);
        if (name === "operatorname" && /^[A-Za-z]\w*$/.test(text)) throw this.values ? parseError("parse.notStored", { text }) : parseError("parse.storedHomeOnly", { text });
        throw parseError("parse.unsupportedNameUnits", { name, text });
      }
      case "&":
        // R18: the Shift + 9 palette has & as the G2's does; what it means there is not known yet (G2 checklist)
        throw parseError("parse.hasNoMeaning");
      case "unit":
      case "pfx":
        // R4a: a unit or prefix from Find goes on the line as a chip; Home is unit-free (P8), the unit view takes it
        this.pos++;
        throw parseError("parse.unitChip", { name: this.groupText() });
      case APPROX:
        // R725: ≈ of the Chars sheet; Shift + Enter is the approximation (approx())
        throw parseError("parse.approxNoMeaning");
      case MICRO:
        // R725: µ, the micro sign of the Chars sheet: the unit view reads it as the prefix, a maths line has no use for it
        throw parseError("parse.microNoMeaning");
      case ARING:
        // R18: Å is the ångström, a unit; Home is unit-free (P8), so it is refused, never read as a name
        throw parseError("parse.isAUnit");
      case "placeholder":
        // R575: MathLive's empty template box (a unit slot has an id, R28, and keeps its own messages)
        if (promptId(this.peek()) === undefined) throw parseError("parse.emptyBox");
        throw parseError("parse.unsupportedCommand", { name });
      case "times":
      case "div":
      case "cdot":
      case CARET:
        // R575: an operator where a value belongs (2××3, 2+×3, ×3), named as the line draws it
        throw parseError("parse.operatorNeedsValue", { sign: SIGN[name] as string });
      default:
        // R702 (F382): a store arrow, a function arrow or another command of NEEDS_LEFT with nothing before it says
        // what it needs; only a command the user typed is named
        if (name === "blacktriangleright") throw parseError("parse.storeNeedsValue");
        if (name === "rightarrow" || name === "to") throw parseError("parse.needsAVariable");
        if (Object.hasOwn(NEEDS_LEFT, name)) throw parseError("parse.operatorNeedsValue", { sign: NEEDS_LEFT[name] as string });
        throw parseError("parse.unsupportedCommand", { name });
    }
  }

  private func(name: string): Json {
    this.pos++;
    const head = FUNCS[name] as string;
    let power: Json | undefined;
    let inverse = false;
    let base: Json | undefined;
    for (;;) {
      if (this.isCh("^") && power === undefined && !inverse) {
        this.pos++;
        const e = this.inside(() => this.script());
        if (Array.isArray(e) && e[0] === "Negate" && typeof e[1] === "object" && !Array.isArray(e[1]) && "num" in e[1] && e[1].num === "1" && head in INVERSE) inverse = true;
        else power = e;
      } else if (this.isCh("_") && head === "Log" && base === undefined) {
        this.pos++;
        base = this.inside(() => this.arg());
      } else break;
    }
    const callHead = inverse ? (INVERSE[head] as string) : head;
    let args: Json[];
    if (this.peek()?.t === "open" && (this.peek() as Tok).v === "(") {
      this.pos++;
      args = this.list(")");
    } else {
      // no parentheses: \sin x, \sin 2x, \ln x; stops before the next function
      const parts: Json[] = [];
      if (!this.startsFactor()) this.fail("parse.needsAnArgument", { name });
      parts.push(this.postfix());
      while (this.startsFactor() && !(this.peek() as Tok).v.startsWith("\\") && !((this.peek() as Tok).t === "cmd" && (this.peek() as Tok).v in FUNCS)) {
        // R27b (F23, G2 item 50): sin 7(2) reads as sin 14 or sin(7)·2, so a bracket after the term is refused
        if ((this.peek() as Tok).t === "open") this.fail("parse.putItsWhole", { name });
        // F25 (R29): the bare argument is an implicit product too, so \sin2[0.5] is refused as 2[0.5] is
        this.besideResult();
        parts.push(this.postfix());
      }
      args = [parts.length === 1 ? (parts[0] as Json) : ["Multiply", ...parts]];
    }
    if (base !== undefined) args.push(base);
    const call: Json = [callHead, ...args];
    return power === undefined ? call : ["Power", call, power];
  }
}

export function parseLatex(latex: string, o: ParseOptions = {}): Json {
  return parseLatexInfo(latex, o).json;
}

/** R346: in units mode a name with a slot multiplies every appearance by it, ones read before the slot too (2^x·x, ∫'s body
 *  before its dx): a second pass over the same tokens with the first's plan, one factor per appearance in the order read. */
export function parseLatexInfo(latex: string, o: ParseOptions = {}): ParseInfo {
  const read = (plan?: Parser["plan"]): [Parser, Json] => {
    const spans: [number, number][] = [];
    const q = new Parser(tokenize(latex, spans), o, spans);
    q.plan = plan;
    return [q, q.parseAll()];
  };
  let [p, json] = read();
  if (p.units && p.nameSlot.size > 0) [p, json] = read(p.apps.map((a) => (a.bound ? undefined : p.nameSlot.get(a.name)?.pasu)));
  if (p.units && p.apps.length > 0) {
    p.units.names = p.freeNames();
    const lone = Array.isArray(json) && json.length === 3 && json[0] === "Multiply" && p.apps.length === 1 && json[2] === p.plan?.[0] ? p.units.slots.indexOf(p.nameSlot.get(p.apps[0]!.name)!.id) : -1;
    if (lone >= 0) p.units.lone = lone;
  }
  return { json, inexact: p.inexact, ...(p.unitDropped ? { unitDropped: true } : {}), ...(p.named && Object.keys(p.named).length ? { named: p.named } : {}), ...(p.units ? { units: p.units } : {}), ...(Object.keys(p.fresh).length ? { names: p.fresh } : {}) };
}
