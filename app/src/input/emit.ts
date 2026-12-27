// SPDX-License-Identifier: GPL-3.0-or-later
// MathJSON (Compute Engine's shape, also produced by our own parser) -> Giac input string.
import { parseError } from "../i18n/enParser.ts";
import { SerializeError } from "./errors.ts";
import { assertLogArity } from "./logArity.ts";
import { CALL_NAME, equalityBlock, TEST_REL } from "../engine/ourNames.ts";
import { DEGREE, PASDEG, POLAR, POLAR_OUT, RECT, RECT_IN, angleInSpec, angleName, numericLiteral, rectArg, returnsAngle, withFactor } from "../engine/angles.ts";
import { gcd } from "../engine/intMath.ts";

export { SerializeError };

export type Json = number | string | { num: string } | { sym: string } | { str: string } | Json[];

export interface SerializeOptions {
  /** Single-letter names treated as functions when followed by (...), e.g. f(x). Others multiply. */
  userFunctions?: ReadonlySet<string>;
  /**
   * L6 and P5 (b), R39. The root template: an n-th root with odd whole n is the real root (∛(-8) = -2) unless this is
   * false. The power form only when this is true (Solve and Function set it; Home and CAS do not, R66): a power whose
   * exponent is a literal fraction p/q (reduced) with q odd is the real root, (-8)^(1/3) = -2, so a plot of x^(1/3)
   * keeps its left half (S12 rows 2b, 2c). An even q, or any other exponent, keeps the principal root.
   */
  realOddRoots?: boolean;
  /**
   * R64 (route R): every command that takes an angle gets it times `pasdeg`, every one that returns an angle gets its
   * result over `pasdeg` (angles.ts). On unless this is false (the kept text of an open `==` test in RAD).
   */
  angleFactor?: boolean;
}

function wholeText(e: Json | undefined): string | undefined {
  const v = typeof e === "object" && e !== null && !Array.isArray(e) && "num" in e ? e.num : undefined;
  return v !== undefined && /^\d+$/.test(v) ? v : undefined;
}

/**
 * The exponent is a literal fraction of whole numbers (`1/3`, `-2/3`, `\frac{-1}{5}`, in brackets or not) whose
 * reduced denominator is odd and above 1: its reduced p and q, as text. Otherwise undefined.
 */
export function oddRootExponent(e: Json | undefined): { p: string; q: string } | undefined {
  let neg = false;
  let x = e;
  for (;;) {
    if (Array.isArray(x) && x[0] === "Delimiter" && x.length === 2) x = x[1] as Json;
    else if (Array.isArray(x) && x[0] === "Negate" && x.length === 2) [neg, x] = [!neg, x[1] as Json];
    else break;
  }
  if (!Array.isArray(x) || (x[0] !== "Divide" && x[0] !== "Rational") || x.length !== 3) return undefined;
  let num = x[1] as Json;
  if (Array.isArray(num) && num[0] === "Negate" && num.length === 2) [neg, num] = [!neg, num[1] as Json];
  const [a, b] = [wholeText(num), wholeText(x[2] as Json)];
  if (a === undefined || b === undefined) return undefined;
  let [p, q] = [BigInt(a), BigInt(b)];
  if (q === 0n || p === 0n) return undefined;
  const g = gcd(p, q);
  [p, q] = [p / g, q / g];
  if (q === 1n || q % 2n === 0n) return undefined;
  return { p: (neg ? "-" : "") + String(p), q: String(q) };
}

/** The root index is an odd whole number literal (3, 5, ...). */
export function oddIndex(n: Json | undefined): boolean {
  const v = typeof n === "number" ? String(n) : typeof n === "object" && n !== null && !Array.isArray(n) && "num" in n ? n.num : "";
  return /^\d+$/.test(v) && Number(v) % 2 === 1;
}

/** Fixed names: MathJSON head -> Giac function name (plain 1:1 calls). */
export const FN: Record<string, string> = {
  Sin: "sin", Cos: "cos", Tan: "tan", Cot: "cot", Sec: "sec", Csc: "csc",
  Arcsin: "asin", Arccos: "acos", Arctan: "atan",
  Sinh: "sinh", Cosh: "cosh", Tanh: "tanh", Arsinh: "asinh", Arcosh: "acosh", Artanh: "atanh",
  Arcsinh: "asinh", Arccosh: "acosh", Arctanh: "atanh",
  Exp: "exp", Ln: "ln", Lg: "log10", Abs: "abs", Floor: "floor", Ceil: "ceil", Round: "round",
  Sqrt: "sqrt", Sign: "sign", Max: "max", Min: "min", Gcd: "gcd", Lcm: "lcm", GCD: "gcd", LCM: "lcm",
  Binomial: "comb", Factorial: "factorial", Re: "re", Im: "im", Conjugate: "conj", Arg: "arg",
  Determinant: "det", Transpose: "tran", Inverse: "inv", Gamma: "Gamma", Mod: "pasmod", Rem: "pasmod",
};
const INVERSE: Record<string, string> = {
  Sin: "asin", Cos: "acos", Tan: "atan", Sinh: "asinh", Cosh: "acosh", Tanh: "atanh",
};
const CONST: Record<string, string> = {
  Pi: "pi", ExponentialE: "exp(1)", ImaginaryUnit: "i",
  PositiveInfinity: "inf", NegativeInfinity: "(-inf)", ComplexInfinity: "infinity",
};
const REL: Record<string, string> = {
  Equal: "=", Less: "<", LessEqual: "<=", Greater: ">", GreaterEqual: ">=",
};

/**
 * R18f1: `a == b` and `a ≠ b` as value tests (decisions "2026-10-14 R18 defaults" point 6). Giac's own `==` compares
 * the expressions, so `x==2` (x free) and `sin(1)^2+cos(1)^2==1` both gave an exact-looking false. Here the test is
 * true when the difference simplifies to exact 0; false when the difference has no free names and is an exact rational,
 * or its 30-digit value is clearly not 0 against the sides (an evaluation at 30 digits is off by about 10^-30 of the
 * sides, so 10^-20 leaves a wide margin); otherwise it stays as typed, like `x>0`. ≠ is the exact negation. A side
 * with a float in it (`evalf(pi)`, a romberg value) sets EQ_INEXACT_FLAG, stores the difference in EQ_DIFF and takes
 * its answer from EQ_VERDICT (R18f2): a float can only be compared to its own digits, so the engine host runs the test
 * at two precisions and sets the verdict (engine/numeric.ts decideFloatTest). Without a verdict (a test inside a
 * stored function) a float side stays as typed.
 */
export function equalityTest(a: Out, b: Out, negate: boolean, shown: { a: Out; b: Out } = { a, b }): Out {
  // R64: the kept text is shown, so RAD keeps the sides without the angle factor (`shown`) and DEG those with it
  // (G927); G377: the block's text is engine/ourNames.ts equalityBlock, which the library import writes and the export
  // reads back too
  const kept = (x: Out, y: Out): string => `${wrap(x, 1)}${negate ? TEST_REL.ne : TEST_REL.eq}${wrap(y, 1)}`;
  const [typed, factored] = [kept(shown.a, shown.b), kept(a, b)];
  // a wrapper's lambda is not applied in a quoted text and would be drawn whole: those keep the typed sides (G927)
  const wrapped = factored.includes(POLAR_OUT) || factored.includes(RECT_IN);
  return { s: equalityBlock(a.s, b.s, negate, typed, wrapped ? typed : factored), p: 5 };
}

const LOGIC: Record<string, string> = { And: "and", Or: "or" };

type Prec = 0 | 1 | 2 | 3 | 4 | 5; // 0 relation, 1 add, 2 mul, 3 unary minus, 4 power, 5 atom
interface Out { s: string; p: Prec }
const wrap = (o: Out, min: Prec): string => (o.p < min ? `(${o.s})` : o.s);

function isHead(e: Json, h: string): e is Json[] {
  return Array.isArray(e) && e[0] === h;
}

function numberText(e: Json): string | undefined {
  if (typeof e === "number") {
    if (!Number.isFinite(e)) throw parseError("parse.nonFiniteNumber");
    return String(e).replace("e+", "e");
  }
  if (typeof e === "object" && !Array.isArray(e) && "num" in e) {
    const n = e.num.replace(/[\s_]/g, "");
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(n) || /^[+-]?(Infinity|NaN)$/.test(n)) return n;
    throw parseError("parse.unsupportedNumberLiteral", { num: e.num });
  }
  if (typeof e === "string" && /^[+-]?\d+(\.\d+)?$/.test(e)) return e;
  return undefined;
}

function symbolText(e: Json): string | undefined {
  let s: string | undefined;
  if (typeof e === "string") s = e;
  else if (typeof e === "object" && !Array.isArray(e) && "sym" in e) s = e.sym;
  if (s === undefined) return undefined;
  if (s.startsWith("'") && s.endsWith("'")) return undefined; // MathJSON string literal
  return s;
}

function call(name: string, args: Json[], o: SerializeOptions): Out {
  const outs = args.map((a) => ser(a, o));
  // G304: Giac's other spellings of an angle command (arcsin, SIN, …) are written by their canonical name, so every
  // later reader of the text (the unit view's inverses, the audited list) meets that one
  const head = angleName(CALL_NAME[name] ?? name);
  const spec = o.angleFactor === false ? undefined : angleInSpec(head);
  const texts = outs.map((a) => a.s);
  if (spec && outs.length > spec[0] && (spec[1] === 0 || outs.length === spec[1])) {
    const a = outs[spec[0]]!;
    texts[spec[0]] = withFactor(a.s, a.p === 5);
  } else if (o.angleFactor !== false && head === RECT && outs.length === 1) {
    // R64f1: the one-list form; a point [r,t] of two numeric literals takes the factor in its text, anything else
    // (a name or call may hold a point: A:=[2,30]) goes through RECT_IN, which reads the shape when evaluated
    const pt = args[0] as Json;
    const els = isHead(pt, "List") && pt.length === 3 ? [ser(pt[1] as Json, o), ser(pt[2] as Json, o)] : undefined;
    const point = els && els.every((e) => numericLiteral(e.s, "typed")) ? els : undefined;
    // R80: typed braces stay Giac's list type, the literal point too
    texts[0] = point ? `list${rectArg("", [point[0]!.s, withFactor(point[1]!.s, point[1]!.p === 5)])}` : rectArg(texts[0]!);
  }
  const text = `${head}(${texts.join(",")})`;
  if (o.angleFactor !== false && returnsAngle(head)) return { s: `${text}/${PASDEG}`, p: 2 };
  if (o.angleFactor !== false && head === POLAR) return { s: `${POLAR_OUT}(${text})`, p: 5 };
  return { s: text, p: 5 };
}

function lambdaBody(f: Json, o: SerializeOptions): { body: Json; v?: string } {
  if (isHead(f, "Function")) {
    const body = f[1] as Json;
    return { body: isHead(body, "Block") ? (body[1] as Json) : body, v: symbolText(f[2] as Json) };
  }
  return { body: f };
}

/** Fold an implicit-multiplication sequence: f(x) is a call only for known/multi-letter names. */
function invisible(raw: Json[], o: SerializeOptions): Out {
  const args = raw.filter((a) => !isHead(a, "HorizontalSpacing")); // \, \; \quad are layout only
  const user = o.userFunctions ?? new Set(["f", "g", "h"]);
  const parts: Out[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] as Json;
    const next = args[i + 1];
    const name = symbolText(a);
    if (name !== undefined && next !== undefined && isHead(next, "Delimiter") && (name.length > 1 || user.has(name))) {
      const inner = (next[1] ?? []) as Json;
      const list = isHead(inner, "Sequence") ? (inner.slice(1) as Json[]) : [inner];
      parts.push(call(name, list, o));
      i++;
    } else if (
      name !== undefined && next !== undefined && isHead(next, "Power") && isHead(next[1] as Json, "Delimiter") &&
      (name.length > 1 || user.has(name))
    ) {
      // f(x)^2 parses as f * (x)^2; a call to f raised to the power is what the user meant
      const inner = ((next[1] as Json[])[1] ?? []) as Json;
      const list = isHead(inner, "Sequence") ? (inner.slice(1) as Json[]) : [inner];
      parts.push({ s: `${wrap(call(name, list, o), 5)}^${wrap(ser(next[2] as Json, o), 5)}`, p: 4 });
      i++;
    } else {
      parts.push(ser(a, o));
    }
  }
  return mulOuts(parts);
}

/** A product of its factors (R80: a `{ }` list is Giac's list type, so `*` is elementwise on it and no `.*` is needed). */
function mulOuts(parts: Out[]): Out {
  if (parts.length === 1) return parts[0] as Out;
  return { s: parts.map((p) => wrap(p, 3)).join("*"), p: 2 };
}

function ser(e: Json, o: SerializeOptions): Out {
  const n = numberText(e);
  if (n !== undefined) return { s: n, p: n.startsWith("-") ? 3 : 5 };
  const sym = symbolText(e);
  if (sym !== undefined) {
    if (sym === "Nothing") throw parseError("parse.emptyInput");
    if (sym in CONST) return { s: CONST[sym] as string, p: 5 };
    return { s: sym, p: 5 };
  }
  if (!Array.isArray(e)) throw parseError("parse.unsupportedNode", { json: JSON.stringify(e) });
  const head = e[0] as string;
  const args = e.slice(1) as Json[];
  const a0 = args[0] as Json;
  const a1 = args[1] as Json;
  switch (head) {
    case "Chip": // our own parser: a chip's value, already Giac text in brackets (input/chips.ts)
      if (typeof a0 === "object" && a0 !== null && !Array.isArray(a0) && "str" in a0) return { s: a0.str, p: 5 };
      throw parseError("parse.badChip");
    case "Call": // our own parser: ["Call", name, ...args]
      return call(a0 as string, args.slice(1), o);
    case "Index": // R630: a list or matrix and its index from 1, Giac's `of` (`L(2)`, `M(1,2)`, `([3/2,9/4,3])(2)`)
      return { s: `${wrap(ser(a0, o), 5)}(${args.slice(1).map((a) => ser(a, o).s).join(",")})`, p: 5 };
    case "Error":
      throw parseError("parse.parseError", { json: JSON.stringify(e) });
    case "Add": {
      let s = "";
      args.forEach((a, i) => {
        const o1 = ser(a, o);
        if (i === 0) s = wrap(o1, 1);
        else if (isHead(a, "Negate")) s += `-${wrap(ser(a[1] as Json, o), 2)}`;
        else s += `+${wrap(o1, 1)}`;
      });
      return { s, p: 1 };
    }
    case "Subtract":
      return { s: `${wrap(ser(a0, o), 1)}-${wrap(ser(a1, o), 2)}`, p: 1 };
    case "Negate":
      return { s: `-${wrap(ser(a0, o), 2)}`, p: 1 };
    case "Multiply":
      return mulOuts(args.map((a) => ser(a, o)));
    case "InvisibleOperator":
      return invisible(args, o);
    case "Divide":
      return { s: `${wrap(ser(a0, o), 2)}/${wrap(ser(a1, o), 4)}`, p: 2 };
    case "Rational":
      return { s: `(${ser(a0, o).s})/(${ser(a1, o).s})`, p: 2 };
    case "Square":
      return { s: `${wrap(ser(a0, o), 5)}^2`, p: 4 };
    case "Power": {
      if (a0 === "ExponentialE") return call("exp", [a1], o); // e^x -> exp(x), not exp(1)^x
      const base = ser(a0, o);
      // P5 (b), R39: (-8)^(1/3) = -2 in Solve and Function; surd(b,q)^p is the real q-th root to the power p
      const odd = o.realOddRoots === true ? oddRootExponent(a1) : undefined;
      if (odd) {
        const root = `surd(${base.s},${odd.q})`;
        return odd.p === "1" ? { s: root, p: 5 } : { s: `${root}^${odd.p.startsWith("-") ? `(${odd.p})` : odd.p}`, p: 4 };
      }
      const ex = ser(a1, o);
      return { s: `${wrap(base, 5)}^${wrap(ex, 5)}`, p: 4 };
    }
    case "Root": {
      // L6 default: an odd whole-number index gives the real root, so ∛(-8) = -2 (Giac surd); the power form follows
      // only with realOddRoots on (P5 (b), above). Otherwise, or with realOddRoots false, the principal root x^(1/n).
      if (o.realOddRoots !== false && oddIndex(a1)) return call("surd", [a0, a1], o);
      return { s: `${wrap(ser(a0, o), 5)}^(1/${wrap(ser(a1, o), 5)})`, p: 4 };
    }
    case "Log": {
      assertLogArity(args.length); // R996
      if (args.length === 1) return call("log10", args, o);
      return { s: `ln(${ser(a0, o).s})/ln(${ser(a1, o).s})`, p: 2 };
    }
    case "Lb":
      return { s: `ln(${ser(a0, o).s})/ln(2)`, p: 2 };
    case "Delimiter": {
      const inner = args.length ? ser(a0, o) : undefined;
      if (!inner) throw parseError("parse.emptyParentheses");
      return { s: `(${inner.s})`, p: 5 };
    }
    case "Sequence":
      return { s: args.map((a) => ser(a, o).s).join(","), p: 0 };
    case "Tuple":
      return { s: `(${args.map((a) => ser(a, o).s).join(",")})`, p: 5 };
    case "List":
      // R80: a `{ }` list (typed braces, the list key) is Giac's list type, which keeps its type through :=, ▶ and Ans
      // and is elementwise in ^, *, + and / (G109); a `[ ]` vector keeps the dot product
      return { s: `list[${args.map((a) => ser(a, o).s).join(",")}]`, p: 5 };
    case "Vector": // R746: Giac's vector `[a,b]` (dot product in ^ and *; a number plus it is refused, G106)
      return { s: `[${args.map((a) => ser(a, o).s).join(",")}]`, p: 5 };
    case "Matrix": {
      // a matrix's rows are List nodes too, but it stays Giac's matrix of vectors (G97 reads it)
      if (!isHead(a0, "List")) return ser(a0, o);
      const vec = (r: Json): string => (isHead(r, "List") ? `[${r.slice(1).map((x) => ser(x as Json, o).s).join(",")}]` : ser(r, o).s);
      return { s: `[${a0.slice(1).map((r) => vec(r as Json)).join(",")}]`, p: 5 };
    }
    case "Complex": {
      const re = ser(a0, o);
      const im = ser(a1, o);
      return { s: `(${re.s}+${wrap(im, 3)}*i)`, p: 5 };
    }
    case "Degrees":
      // degrees in every angle mode (R10): u° is u in the mode's own unit, read when evaluated, so a stored definition
      // stays right after the mode changes. Giac always runs in radians (G46), so u*pi/180 over pasdeg (R64f1)
      return { s: `${wrap(ser(a0, o), 3)}*${o.angleFactor === false ? "pi/180" : DEGREE}`, p: 2 };
    case "Subst": // the evaluate-at template (R10): e at x = a
      return { s: `subst(${ser(a0, o).s},${ser(a1, o).s}=${wrap(ser(args[2] as Json, o), 1)})`, p: 5 };
    case "Piecewise": {
      // the piecewise template (R10): piecewise(condition, value, …); an equation as a condition is a test (==)
      const cond = (c: Json): string =>
        isHead(c, "Equal") ? `${wrap(ser(c[1] as Json, o), 1)}==${wrap(ser(c[2] as Json, o), 1)}` : ser(c, o).s;
      const parts = args.flatMap((p) => (isHead(p, "Pair") ? [cond(p[2] as Json), ser(p[1] as Json, o).s] : []));
      return { s: `piecewise(${parts.join(",")})`, p: 5 };
    }
    case "Apply": {
      const f = a0;
      if (isHead(f, "InverseFunction")) {
        const inv = INVERSE[f[1] as string];
        if (inv) return call(inv, args.slice(1), o);
      }
      throw parseError("parse.unsupportedApply", { json: JSON.stringify(e) });
    }
    case "Sum":
    case "Product": {
      const lim = a1;
      if (!isHead(lim, "Tuple")) throw parseError("parse.needsLimits", { head });
      const v = symbolText(lim[1] as Json);
      return {
        s: `${head === "Sum" ? "sum" : "product"}(${ser(lambdaBody(a0, o).body, o).s},${v},${ser(lim[2] as Json, o).s},${ser(lim[3] as Json, o).s})`,
        p: 5,
      };
    }
    case "Integrate": {
      const { body } = lambdaBody(a0, o);
      if (isHead(a1, "Tuple")) {
        const v = symbolText(a1[1] as Json);
        return { s: `integrate(${ser(body, o).s},${v},${ser(a1[2] as Json, o).s},${ser(a1[3] as Json, o).s})`, p: 5 };
      }
      return { s: `integrate(${ser(body, o).s},${ser(a1, o).s})`, p: 5 };
    }
    case "D":
      return { s: `diff(${ser(a0, o).s},${ser(a1, o).s})`, p: 5 };
    case "Limit": {
      const { body, v } = lambdaBody(a0, o);
      const dir = args[2] === undefined ? "" : `,${ser(args[2] as Json, o).s}`;
      return { s: `limit(${ser(body, o).s},${v ?? "x"},${ser(a1, o).s}${dir})`, p: 5 };
    }
    default:
  }
  // P4: polar entry r∡θ. The angle is in the mode's unit: cos and sin take it with the factor (R64)
  if (head === "PolarComplex") {
    const th = ser(a1, o);
    const t = o.angleFactor === false ? th.s : withFactor(th.s, th.p === 5);
    return { s: `${wrap(ser(a0, o), 2)}*(cos(${t})+i*sin(${t}))`, p: 2 };
  }
  if (head === "Assign") return { s: `${wrap(ser(a0, o), 1)}:=${wrap(ser(a1, o), 0)}`, p: 0 };
  // R18, the Shift + 6 palette: == tests equality (true/false), unlike = which makes an equation; ≠ is its negation
  // (R18f1: by value, never Giac's structural ==). The logic words bracket every operand that is not an atom, so
  // Giac's precedence never decides
  if (head === "EqualTest" || head === "NotEqual") {
    const plain = { ...o, angleFactor: false };
    return equalityTest(ser(a0, o), ser(a1, o), head === "NotEqual", { a: ser(a0, plain), b: ser(a1, plain) });
  }
  if (head in LOGIC) return { s: args.map((a) => wrap(ser(a, o), 5)).join(` ${LOGIC[head] as string} `), p: 0 };
  if (head === "Xor") {
    // not Giac's xor: it gives 0 when an operand is symbolic, so (x>0) xor (x<1) would be a silent wrong answer
    // (true at x = 2); (a or b) and not(a and b) stays an expression until both sides are known (probe 2026-10-14)
    const [a, b] = [wrap(ser(a0, o), 5), wrap(ser(a1, o), 5)];
    return { s: `(${a} or ${b}) and not(${a} and ${b})`, p: 0 };
  }
  if (head === "Not") return call("not", args, o);
  // R18, Shift + 9: x → body, Giac's function arrow
  if (head === "Lambda" && isHead(a0, "Tuple")) {
    const vars = a0.slice(1).map((v) => symbolText(v as Json) ?? "");
    if (vars.some((v) => v === "")) throw parseError("parse.needsVariableNames");
    return { s: `(${vars.join(",")})->${ser(a1, o).s}`, p: 0 };
  }
  if (head in REL) return { s: `${wrap(ser(a0, o), 1)}${REL[head]}${wrap(ser(a1, o), 1)}`, p: 0 };
  if (head in FN) return call(FN[head] as string, args, o);
  throw parseError("parse.unsupportedHead", { head });
}

export function mathJsonToGiac(e: Json, o: SerializeOptions = {}): string {
  return ser(e, o).s;
}

