// SPDX-License-Identifier: GPL-3.0-or-later
// A Function-app definition, parsed once by our parser (P1) into the Giac text the engine evaluates and
// the JS evaluator Plot draws with (D7: drawing only; every number shown comes from the engine).
// The variable is x, the key on the keyboard; X (shift + alpha) means the same. R361: a stored name it reads (`A·x²`)
// is drawn at the value the engine gave for it (`values`, apps/function/stored.ts); without one there is no evaluator.
// R361f1: which names it reads is the engine's answer (`uses`, from Giac's tree of `giac`: a bound name is none).
import { FN, mathJsonToGiac, type Json } from "../../input/emit.ts";
import { NAMED_FUNCS } from "../../input/parseTables.ts";
import { angleName } from "../../engine/angles.ts";
import { parseFailText } from "../../input/errors.ts";
import { jsonToJs, type NameValues } from "../../input/emit-js.ts";
import { jsonToJsComplex, withComplexRetry } from "../../input/emit-js-complex.ts";
import { parseLatex } from "../../input/parse.ts";
import { decText, parseDec } from "../decimal.ts";

export interface Compiled {
  /** Giac text in x, or "" when the definition does not parse. */
  giac: string;
  /** Drawing evaluator; undefined when the expression cannot be drawn (a stored name with no value given, a user function). */
  fn?: (x: number) => number;
  /** Why it does not parse (empty when it does). Plot problems are not errors: the engine can still tabulate. */
  error: string;
  /** The angle mode the drawing evaluator was built for. */
  angle: "rad" | "deg";
  /** R361: the stored names it reads, as the engine answered for `giac` (R361f1: host.ts plotValues); absent: none. */
  uses?: readonly string[];
  /** R948: set when a literal ≥ 2^53 would swallow x in the drawing doubles (cos(x+2ᴇ22)): no `fn`, the slot gets a ⚠ note. */
  huge?: true;
}

const TRIG: ReadonlySet<string> = new Set(["Sin", "Cos", "Tan", "Sec", "Csc", "Cot"]);
const BIG = 2 ** 53;
const hasX = (e: Json): boolean => e === "x" || (Array.isArray(e) && e.some((a, i) => i > 0 && hasX(a as Json)));
const isBig = (e: Json): boolean => typeof e === "object" && e !== null && !Array.isArray(e) && "num" in e && Math.abs(Number(e.num)) >= BIG;
function hasBig(e: Json): boolean {
  return isBig(e) || (Array.isArray(e) && e.some((a, i) => i > 0 && hasBig(a as Json)));
}
/** a literal ≥ 2^53 on its own, in brackets or negated */
const bigLiteral = (e: Json): boolean => (Array.isArray(e) && (e[0] === "Negate" || e[0] === "Delimiter") ? bigLiteral(e[1] as Json) : isBig(e));
/** R948: x added to a literal ≥ 2^53, or a literal ≥ 2^53 anywhere in a trig argument that has x: doubles lose x there. */
function hugeAbsorbsX(e: Json): boolean {
  if (!Array.isArray(e)) return false;
  const [head, ...args] = e as [string, ...Json[]];
  if (TRIG.has(head) && args.some((a) => hasX(a) && hasBig(a))) return true;
  if ((head === "Add" || head === "Subtract") && args.some(bigLiteral) && args.some(hasX)) return true;
  return args.some(hugeAbsorbsX);
}

function renameX(e: Json): Json {
  if (e === "X") return "x";
  if (Array.isArray(e)) return e.map((a, i) => (i === 0 ? a : renameX(a)));
  return e;
}

/** `values` (R361): each stored name's value to draw with, a finite real, keyed as emit.ts writes the name; a name it
 *  reads without one: no `fn`. `uses`: the names the engine read in its Giac text (R361f1). */
export function compileDefinition(latex: string, angle: "rad" | "deg" = "rad", values?: NameValues, uses?: readonly string[]): Compiled {
  if (latex.trim() === "") return { giac: "", error: "", angle };
  let json: Json;
  let giac: string;
  try {
    json = renameX(parseLatex(latex));
    giac = mathJsonToGiac(json, { realOddRoots: true }); // P5 (b), R39
  } catch (e) {
    return { giac: "", error: parseFailText(e), angle };
  }
  if (Array.isArray(json) && typeof json[0] === "string" && /^(Equal|Less|Greater|LessEqual|GreaterEqual|NotEqual)$/.test(json[0]))
    return { giac: "", error: "not a function of x", angle };
  const read = uses?.length ? { uses } : {};
  if (hugeAbsorbsX(json)) return { giac, error: "", angle, huge: true, ...read };
  try {
    const real = jsonToJs(json, ["x"], angle === "deg", values);
    let cx: string | undefined;
    try {
      cx = jsonToJsComplex(json, ["x"], angle === "deg", values); // R949: the retry of a NaN sample
    } catch {
      cx = undefined;
    }
    const fn = withComplexRetry(real, cx);
    return { giac, fn, error: "", angle, ...read };
  } catch {
    return { giac, error: "", angle, ...read };
  }
}

/** G810f1: the named calls that are plain functions of their arguments: emit.ts's 1:1 names (any spelling, G304), the
 *  parser's named functions, and pasupm, our number with its σ (parse.ts). */
const PLAIN_CALLS: ReadonlySet<string> = new Set([...Object.values(FN), ...NAMED_FUNCS, "pasupm"]);

/** G810f1: a template that binds the variable (d/dx, an integral, a limit, a sum or product, evaluate-at) at its variable
 *  slot, which the number must not fill: diff((2)^3,(2)) is no derivative. */
function bindsX(e: Json): boolean {
  if (!Array.isArray(e)) return false;
  const [head, a0, a1] = e;
  const isX = (v: Json | undefined): boolean => v === "x";
  const tupleX = (v: Json | undefined): boolean => Array.isArray(v) && v[0] === "Tuple" && isX(v[1] as Json);
  if ((head === "D" || head === "Subst") && isX(a1 as Json)) return true;
  if ((head === "Integrate" || head === "Sum" || head === "Product") && (isX(a1 as Json) || tupleX(a1 as Json))) return true;
  if (head === "Function" && e.slice(2).some((v) => isX(v as Json))) return true;
  if (head === "Limit" && !(Array.isArray(a0) && a0[0] === "Function")) return true; // limit(…, x, …) by default (emit.ts)
  // a Giac command by name (\operatorname{diff}(x^2)) may bind x, in its text or by default: the subst road, as before
  // G810, unless it is one of the plain functions of their arguments (asinh)
  if (head === "Call" && !(typeof a0 === "string" && PLAIN_CALLS.has(angleName(a0)))) return true;
  return e.some((a, i) => i > 0 && bindsX(a as Json));
}

/** G799f2: a definition's Giac text with the number `x` (a plain decimal, "-0.5", "1.25E-5": G810f1, the trace's x after
 *  Root is the engine's E text) in place of the variable, in parentheses, as a user types it in CAS: the symbol x is
 *  swapped in the parsed tree (no name regex over Giac's text, P20). "" when it does not parse, when x is not a plain
 *  decimal, or when the definition binds x (G810f1, bindsX): the caller then takes `subst(f, x=x0)`. */
export function definitionAt(latex: string, x: string): string {
  const d = parseDec(x);
  if (!d) return "";
  try {
    const tree = renameX(parseLatex(latex));
    if (bindsX(tree)) return "";
    const n: Json = ["Delimiter", { num: decText(d) }];
    const swap = (e: Json): Json => (e === "x" ? n : Array.isArray(e) ? e.map((a, i) => (i === 0 ? a : swap(a))) : e);
    return mathJsonToGiac(swap(tree), { realOddRoots: true });
  } catch {
    return "";
  }
}
