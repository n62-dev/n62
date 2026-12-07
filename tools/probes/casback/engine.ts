// SPDX-License-Identifier: GPL-3.0-or-later
// G805: casback's readers of Giac (app/scripts/casback.ts uses them; casback-engine.test.ts runs them on the real engine).
// `realAt`: the number an expression has at x, Giac's evalf at 12 digits (bridge-3), null when it is not a real number there.
// `phaseReader`: the largest |argument| of sin, cos, tan, sec, csc or cot in an expression at x, for check.ts's rule (header): the value's
// tree (bridge-3, treeOf) finds each such node, and its argument is read as Giac's own part of the expression, `(expr)[i]…[j][1]`. The
// two must index alike: a tree child i (from 0) is Giac's part i+1, as op() splits it; the engine test checks it on sums, products, a
// quotient (inv), a negation (neg) and a nested call.
// G831: `rangeReader`: why an expression leaves the double's range at x, for the same rule: its value is past 1.8E308 (an exact one: Giac
// holds it, a double does not), a step of it overflows (Giac's infinity from finite arguments, in an operation with no pole there), or a
// negative base has an integer exponent past 2^53. The steps are those of the tree Giac does not evaluate, `quote(expr)`, each part
// read as its own text.
import type { GiacBridge, ParseNode } from "../../../app/src/engine/bridge.ts";
import type { At, Phase, Range } from "./check.ts";

const REAL: ReadonlySet<string> = new Set(["integer", "rational", "float", "symbolic"]);
const PERIODIC: ReadonlySet<string> = new Set(["sin", "cos", "tan", "sec", "csc", "cot"]);

export function realAt(bridge: GiacBridge): At {
  return (expr, x) => {
    const v = bridge.value(`subs(${expr},x=${x})`, [12]);
    const p = v.at?.["12"];
    if (!REAL.has(v.kind) || !p || p.length !== 1) return null;
    const [re, im] = p[0]!;
    const r = Number(re);
    return Number(im) === 0 && Number.isFinite(r) ? r : null;
  };
}

/** 0 when the expression holds no periodic function (or none with a real argument at x); null when its tree is not readable. */
export function phaseReader(bridge: GiacBridge, at: At): Phase {
  return (expr, x) => {
    const tree = bridge.value(expr, [], true).tree;
    if (!tree) return null;
    let top = 0;
    const walk = (n: ParseNode, path: string): void => {
      if (n[0] !== 1) return;
      if (PERIODIC.has(n[1]) && n[3].length === 1) {
        const v = at(`(${expr})${path}[1]`, x);
        if (v !== null) top = Math.max(top, Math.abs(v));
      }
      n[3].forEach((k, i) => walk(k, `${path}[${i + 1}]`));
    };
    walk(tree, "");
    return top;
  };
}

/** Operations with no pole at any finite argument: Giac's infinity from one is an overflow. */
const ENTIRE: ReadonlySet<string> = new Set(["exp", "sinh", "cosh", "+", "*"]);
/** The operations with a pole, each with the test that its arguments are away from it. */
const AWAY: Readonly<Record<string, (args: Num[]) => boolean>> = {
  "^": ([base]) => nonzero(base!),
  "/": ([, den]) => nonzero(den!),
  inv: ([den]) => nonzero(den!),
  factorial: ([n]) => n!.im === 0 && n!.re > 0,
};

/** A part's value at x: its parts read at 12 digits (past 1.8E308 a part reads as infinite). */
interface Num {
  kind: string;
  re: number;
  im: number;
}
const nonzero = (n: Num): boolean => n.re !== 0 || n.im !== 0;

export function rangeReader(bridge: GiacBridge): Range {
  return (expr, x) => {
    /** null: no number (Giac's infinity or undef, an unbound name, an error). */
    const numberOf = (text: string): Num | null => {
      const v = bridge.value(`subs(${text},x=${x})`, [12]);
      const p = v.at?.["12"];
      return p && p.length === 1 ? { kind: v.kind, re: Number(p[0]![0]), im: Number(p[0]![1]) } : null;
    };
    const whole = numberOf(expr);
    if (whole && !(Number.isFinite(whole.re) && Number.isFinite(whole.im))) return `${expr} is past the double's range`;
    const tree = bridge.value(`quote(${expr})`, [], true).tree;
    if (!tree) return null;
    const textAt = (path: string): string => bridge.value(`(quote(${expr}))${path}`, []).text;
    const step = (head: string, path: string, arity: number): string | null => {
      const away = AWAY[head];
      if (!away && !ENTIRE.has(head)) return null;
      const args: Num[] = [];
      for (let i = 1; i <= arity; i++) {
        const n = numberOf(textAt(`${path}[${i}]`));
        if (!n) return null;
        args.push(n);
      }
      const [base, exp] = args;
      if (head === "^" && base!.im === 0 && base!.re < 0 && exp!.im === 0 && (exp!.kind === "integer" || exp!.kind === "float") && Number.isInteger(exp!.re) && Math.abs(exp!.re) > 2 ** 53) {
        return `a negative base to an integer past 2^53 (${exp!.re.toPrecision(3)})`;
      }
      if (away && !away(args)) return null;
      const text = textAt(path);
      return bridge.value(`subs(${text},x=${x})`, []).kind === "infinity" ? `${text} overflows the double` : null;
    };
    // the innermost step first: it is the one that left the range
    const walk = (n: ParseNode, path: string): string | null => {
      if (n[0] === 0) return null;
      const kids = n[0] === 1 ? n[3] : n[1];
      for (let i = 0; i < kids.length; i++) {
        const why = walk(kids[i]!, `${path}[${i + 1}]`);
        if (why) return why;
      }
      return n[0] === 1 ? step(n[1], path, kids.length) : null;
    };
    return walk(tree, "");
  };
}
