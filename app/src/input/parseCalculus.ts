// SPDX-License-Identifier: GPL-3.0-or-later
// The calculus templates of the parser (parse.ts): derivatives, integrals, sums, limits, matrices, as functions
// that take the parser (R72 moved them out of parse.ts).
import { parseError, type ParseKey, type ParseVars } from "../i18n/enParser.ts";
import type { Json } from "./emit.ts";
import { letterName } from "./parseTables.ts";
import type { Tok } from "./tokenize.ts";
import { bind, inside, type NameApp, type NameReader } from "./parseNameSlots.ts";

/** What the calculus templates use of the parser (parse.ts Parser). */
export interface CalcParser {
  pos: number;
  noDiff: number;
  toks: Tok[];
  peek(k?: number): Tok | undefined;
  fail(key: ParseKey, vars?: ParseVars): never;
  isCh(v: string, k?: number): boolean;
  isCmd(v: string, k?: number): boolean;
  expectCh(v: string): void;
  relation(): Json;
  additive(): Json;
  term(): Json;
  implicit(): Json;
  script(): Json;
  groupText(): string;
  diffLen(): number;
  symbol(letter: string): Json;
  /** R346: the names read in units mode (parseNameSlots.ts: a script's take no slot, a bound one none). */
  readonly apps: NameApp[];
  inScript: number;
  readonly nameSlot: NameReader["nameSlot"];
}

/** R1055, R1061: an emptied box where a template reads its variable asks to fill it, never "expected … at 'placeholder'". */
function filled(pr: CalcParser): void {
  const t = pr.peek();
  if (t?.t === "cmd" && t.v === "placeholder") throw parseError("parse.emptyBox");
}

/**
 * The derivative template (Tmpl, R10): `\frac{\partial e}{\partial x}` = de/dx. Undefined (nothing consumed) when
 * the numerator does not start with \partial; a \partial fraction of any other shape is an error, never a guess.
 */
export function tryPartial(pr: CalcParser): Json | undefined {
  if (!pr.isCh("{", 1) || !pr.isCmd("partial", 2)) return undefined;
  pr.pos += 3;
  if (pr.isCh("}")) throw parseError("parse.derivativeTheExpression");
  const from = pr.apps.length;
  const body = pr.relation();
  pr.expectCh("}");
  pr.expectCh("{");
  if (!pr.isCmd("partial")) pr.fail("parse.derivativeExpectedBefore");
  pr.pos++;
  filled(pr);
  const v = pr.peek();
  if (v?.t !== "ch" || !/^[A-Za-z]$/.test(v.v)) pr.fail("parse.derivativeExpectedA");
  const name = pr.symbol((v as Tok).v);
  if (typeof name !== "string") pr.fail("parse.derivativeExpectedA");
  pr.expectCh("}");
  bind(pr, from, name); // R346: ∂/∂x binds x (no unit slot for it)
  return ["D", body, name];
}

/** \frac{d}{dx} f, \frac{d^2}{dx^2} f, with d or \mathrm{d}. Returns undefined (position restored) if not a derivative. */
export function tryDerivative(pr: CalcParser): Json | undefined {
  const save = pr.pos;
  const saveToks = pr.toks.slice();
  const restore = (): undefined => {
    pr.pos = save;
    pr.toks = saveToks;
    return undefined;
  };
  pr.pos++; // \frac
  const dsym = (): boolean => {
    if (pr.isCh("d")) {
      pr.pos++;
      return true;
    }
    if (pr.isCmd("mathrm") && pr.isCh("{", 1) && pr.isCh("d", 2) && pr.isCh("}", 3)) {
      pr.pos += 4;
      return true;
    }
    return false;
  };
  const order = (): number => {
    if (!pr.isCh("^")) return 1;
    pr.pos++;
    const t = pr.peek();
    if (pr.isCh("{") && pr.peek(1)?.t === "num" && pr.isCh("}", 2)) {
      const v = Number((pr.peek(1) as Tok).v);
      pr.pos += 3;
      return v;
    }
    if (t?.t === "num" && t.v.length === 1) {
      pr.pos++;
      return Number(t.v);
    }
    return NaN;
  };
  if (!pr.isCh("{")) return restore();
  pr.pos++;
  if (!dsym()) return restore();
  const n1 = order();
  if (!pr.isCh("}")) return restore();
  pr.pos++;
  if (!pr.isCh("{")) return restore();
  pr.pos++;
  if (!dsym()) return restore();
  filled(pr); // (d/d□, \mathrm{d} too)
  const v = pr.peek();
  if (v?.t !== "ch" || !/^[A-Za-z]$/.test(v.v)) return restore();
  pr.pos++;
  const n2 = order();
  if (!pr.isCh("}") || !(n1 >= 1) || n1 !== n2) return restore();
  pr.pos++;
  const from = pr.apps.length;
  let body = pr.implicit();
  bind(pr, from, letterName(v.v));
  for (let i = 0; i < n1; i++) body = ["D", body, letterName(v.v)];
  return body;
}

export function integral(pr: CalcParser): Json {
  pr.pos++;
  let lo: Json | undefined;
  let hi: Json | undefined;
  while (pr.isCh("_") || pr.isCh("^")) {
    const which = (pr.peek() as Tok).v;
    pr.pos++;
    const e = inside(pr, () => pr.script());
    if (which === "_") lo = e;
    else hi = e;
  }
  pr.noDiff++;
  const from = pr.apps.length;
  const body = pr.additive();
  pr.noDiff--;
  const len = pr.diffLen();
  if (len === 0) pr.fail("parse.integralNeedsDx");
  pr.pos += len; // the d marker; the variable follows
  filled(pr); // the dx box
  const v = letterName((pr.peek() as Tok).v);
  pr.pos++;
  bind(pr, from, v);
  if (lo === undefined && hi === undefined) return ["Integrate", body, v];
  if (lo === undefined || hi === undefined) throw parseError("parse.integralNeedsBoth");
  return ["Integrate", body, ["Tuple", v, lo, hi]];
}

export function bigOp(pr: CalcParser, head: "Sum" | "Product"): Json {
  pr.pos++;
  pr.expectCh("_");
  pr.expectCh("{");
  filled(pr);
  const v = pr.peek();
  if (v?.t !== "ch" || !/^[A-Za-z]$/.test(v.v)) pr.fail("parse.expectedIndexVariable");
  pr.pos++;
  pr.expectCh("=");
  const lo = inside(pr, () => pr.additive());
  pr.expectCh("}");
  pr.expectCh("^");
  const hi = inside(pr, () => pr.script());
  const from = pr.apps.length;
  const body = pr.term();
  bind(pr, from, letterName((v as Tok).v));
  return [head, body, ["Tuple", letterName((v as Tok).v), lo, hi]];
}

/** R346f1: the limit's target (tokens `start` to `end`) read by the line's own parser, in a script (as ∫'s and ∑'s bounds
 *  are): a name there is one of the line's names, so in units mode it reads its slot as every other appearance does. */
function limitTarget(pr: CalcParser, start: number, end: number): Json {
  if (end === start) throw parseError("parse.emptyInput");
  const toks = pr.toks;
  pr.toks = toks.slice(0, end); // (the parser sees the target's end as the line's)
  pr.pos = start;
  try {
    const a = inside(pr, () => pr.relation());
    if (pr.pos < end) pr.fail("parse.unexpectedToken");
    return a;
  } finally {
    pr.toks = toks;
  }
}

export function limit(pr: CalcParser): Json {
  pr.pos++;
  pr.expectCh("_");
  pr.expectCh("{");
  filled(pr);
  const v = pr.peek();
  if (v?.t !== "ch" || !/^[A-Za-z]$/.test(v.v)) pr.fail("parse.expectedLimitVariable");
  pr.pos++;
  if (!pr.isCmd("to")) pr.fail("parse.expectedTo");
  pr.pos++;
  const start = pr.pos;
  let depth = 0;
  while (pr.peek() && !(depth === 0 && pr.isCh("}"))) {
    if (pr.isCh("{")) depth++;
    if (pr.isCh("}")) depth--;
    pr.pos++;
  }
  const close = pr.pos;
  const target = pr.toks.slice(start, close);
  let dir: Json | undefined;
  let end = close; // the target's end, before its direction (a^+, a^{-})
  const sign = (tk: Tok | undefined): string | undefined => (tk?.t === "ch" && (tk.v === "+" || tk.v === "-") ? tk.v : undefined);
  const n = target.length;
  if (n >= 3 && target[n - 2]?.t === "ch" && (target[n - 2] as Tok).v === "^" && sign(target[n - 1])) {
    dir = { num: sign(target[n - 1]) === "+" ? "1" : "-1" };
    end -= 2;
  } else if (n >= 5 && (target[n - 4] as Tok).v === "^" && (target[n - 3] as Tok).v === "{" && sign(target[n - 2]) && (target[n - 1] as Tok).v === "}") {
    dir = { num: sign(target[n - 2]) === "+" ? "1" : "-1" };
    end -= 4;
  }
  const a = limitTarget(pr, start, end);
  pr.pos = close + 1; // }
  const from = pr.apps.length;
  const body = pr.term();
  bind(pr, from, letterName(v.v));
  const out: Json[] = ["Limit", ["Function", body, letterName(v.v)], a];
  if (dir !== undefined) out.push(dir);
  return out;
}

export function matrix(pr: CalcParser): Json {
  pr.pos++;
  const env = pr.groupText();
  if (!["pmatrix", "bmatrix", "matrix", "cases"].includes(env)) throw parseError("parse.unsupportedEnvironment", { env });
  const rows: Json[] = [];
  let row: Json[] = [];
  for (;;) {
    // the piecewise template (Tmpl, R10) writes "if" before each condition
    if (env === "cases" && row.length === 1 && pr.isCmd("text")) {
      pr.pos++;
      if (pr.groupText().trim() !== "if") pr.fail("parse.piecewiseExpectedIf");
    }
    // R185f1: a cell with nothing in it (an unfilled cell of a grown matrix), not a command to read
    if (pr.isCh("&") || pr.isCmd("\\") || pr.isCmd("end")) throw parseError("parse.emptyMatrixCell");
    row.push(pr.relation());
    if (pr.isCh("&")) {
      pr.pos++;
    } else if (pr.isCmd("\\")) {
      pr.pos++;
      rows.push(["List", ...row]);
      row = [];
    } else break;
  }
  rows.push(["List", ...row]);
  if (!pr.isCmd("end")) pr.fail("parse.expectedEnd");
  pr.pos++;
  if (pr.groupText() !== env) throw parseError("parse.mismatchedEnd");
  if (env === "cases") {
    // value & if condition, one row each: piecewise(condition, value, …)
    const pairs = rows.map((r) => (r as Json[]).slice(1));
    if (pairs.some((p) => p.length !== 2)) throw parseError("parse.piecewiseEachLine");
    return ["Piecewise", ...pairs.map((p) => ["Pair", p[0] as Json, p[1] as Json] as Json)];
  }
  return ["Matrix", ["List", ...rows]];
}
