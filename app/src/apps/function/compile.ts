// SPDX-License-Identifier: GPL-3.0-or-later
// A Function-app definition, parsed once by our parser (P1) into the Giac text the engine evaluates and
// the JS evaluator Plot draws with (D7: drawing only; every number shown comes from the engine).
// The variable is x, the key on the keyboard; X (shift + alpha) means the same. R361: a stored name it reads (`A·x²`)
// is drawn at the value the engine gave for it (`values`, apps/function/stored.ts); without one there is no evaluator.
// R361f1: which names it reads is the engine's answer (`uses`, from Giac's tree of `giac`: a bound name is none).
// R504: a call to a user function is drawn from its defining line (inline.ts).
import { FN, mathJsonToGiac, type Json } from "../../input/emit.ts";
import { NAMED_FUNCS } from "../../input/parseTables.ts";
import { angleName } from "../../engine/angles.ts";
import { parseFailText } from "../../input/errors.ts";
import { numText } from "../../i18n/enNum.ts";
import { jsonToJs, type NameValues } from "../../input/emit-js.ts";
import { jsonToJsComplex, withComplexRetry } from "../../input/emit-js-complex.ts";
import { inlineCalls, type DrawNames, type Refusal } from "./inline.ts";
import { DEFAULT_USER_FUNCTIONS } from "../../input/latex-to-giac.ts";
import { parseLatex } from "../../input/parse.ts";
import { decText, parseDec } from "../decimal.ts";

/** A compile error as the slot and Plot say it. */
export const errorText = (error: string): string => (error === "not a function of x" ? numText("function.notFunction") : error);

export interface Compiled {
  /** Giac text in x, or "" when the definition does not parse. */
  giac: string;
  /** Drawing evaluator; undefined when the expression cannot be drawn (a stored name with no value given, a user function
   *  without its names or refused). */
  fn?: (x: number) => number;
  /** Why it does not parse (empty when it does). Plot problems are not errors: the engine can still tabulate. */
  error: string;
  /** The angle mode the drawing evaluator was built for. */
  angle: "rad" | "deg";
  /** R361: the stored names it reads, as the engine answered for `giac` (R361f1: host.ts plotValues); absent: none. */
  uses?: readonly string[];
  /** R948: set when a literal ≥ 2^53 would swallow x in the drawing doubles (cos(x+2ᴇ22)): no `fn`, the slot gets a ⚠ note. */
  huge?: true;
  /** R504: it calls a function by name, so what that function is now is asked of the engine on Plot open. */
  calls?: true;
  /** R504: why its call to a user function is not drawn. */
  refused?: Refusal;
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

/** `names` (R361, R504): each stored name's value to draw with, a finite real, and each user function's defining line,
 *  keyed as emit.ts writes the name; a name it reads without one: no `fn`. `uses`: the names the engine read in its Giac
 *  text (R361f1). `userFunctions` (R600): the single letters that are calls before "(", as Solve reads them
 *  (userFunctionsOf); f, g and h by default, and the functions of `names`. */
export function compileDefinition(
  latex: string,
  angle: "rad" | "deg" = "rad",
  names?: DrawNames,
  uses?: readonly string[],
  userFunctions: ReadonlySet<string> = DEFAULT_USER_FUNCTIONS,
): Compiled {
  if (latex.trim() === "") return { giac: "", error: "", angle };
  const fns = [...(names ?? [])].filter(([, n]) => n.kind === "fn").map(([n]) => n);
  if (fns.length) userFunctions = new Set([...userFunctions, ...fns]);
  let json: Json;
  let giac: string;
  try {
    json = renameX(parseLatex(latex, { userFunctions }));
    giac = mathJsonToGiac(json, { realOddRoots: true, userFunctions }); // P5 (b), R39
  } catch (e) {
    return { giac: "", error: parseFailText(e), angle };
  }
  if (Array.isArray(json) && typeof json[0] === "string" && /^(Equal|Less|Greater|LessEqual|GreaterEqual|NotEqual)$/.test(json[0]))
    return { giac: "", error: "not a function of x", angle };
  const read = { ...(uses?.length ? { uses } : {}), ...(opaqueCall(json) ? { calls: true as const } : {}) };
  if (names) {
    const inlined = inlineCalls(json, names, userFunctions);
    if ("refused" in inlined) return { giac, error: "", angle, refused: inlined.refused, ...read };
    json = inlined.json;
  }
  if (hugeAbsorbsX(json)) return { giac, error: "", angle, huge: true, ...read };
  const values: NameValues = new Map([...(names ?? [])].flatMap(([n, d]) => (d.kind === "var" ? [[n, d.value] as const] : [])));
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

/** G810f1: a Giac command by name (\operatorname{diff}(x^2)) may bind x, in its text or by default, unless it is one of
 *  the plain functions of their arguments (asinh): its x is not known to be free, so the definition takes the subst road. */
function opaqueCall(e: Json): boolean {
  if (!Array.isArray(e)) return false;
  if (e[0] === "Call" && !(typeof e[1] === "string" && PLAIN_CALLS.has(angleName(e[1])))) return true;
  return e.some((a, i) => i > 0 && opaqueCall(a as Json));
}

/** G603: the tree with the number `n` in place of every free x. A derivative or an antiderivative in x (d/dx g, ∫ g dx)
 *  is taken with x free and then evaluated at the number, `subst(diff(g,x),x=(n))` (diff((2)^3,(2)) is no derivative); a
 *  template whose own variable is x (an integral, sum or product in x, a limit in x, evaluate-at x =, a function of x)
 *  keeps x where it is bound and takes the number in its bounds or point. Every other x, a bound of ∫_{-1}^{x} or Σ_{k=1}^{x}
 *  too, is the number before Giac evaluates (Giac's closed form in a free x hides a pole and sums over non-whole k). */
function atX(e: Json, n: Json): Json {
  if (e === "x") return n;
  if (!Array.isArray(e)) return e;
  const [head, a0, a1] = e;
  const swap = (v: Json | undefined): Json => atX(v as Json, n);
  if ((head === "D" || head === "Integrate") && a1 === "x") return ["Subst", e, "x", n];
  if ((head === "Integrate" || head === "Sum" || head === "Product") && Array.isArray(a1) && a1[0] === "Tuple" && a1[1] === "x")
    return [head, a0 as Json, ["Tuple", "x", ...a1.slice(2).map((b) => swap(b as Json))], ...e.slice(3).map((b) => swap(b as Json))];
  if (head === "Subst" && a1 === "x") return [head, a0 as Json, "x", ...e.slice(3).map((b) => swap(b as Json))];
  if (head === "Function" && e.slice(2).includes("x")) return e;
  if (head === "Limit" && !(Array.isArray(a0) && a0[0] === "Function")) return [head, a0 as Json, ...e.slice(2).map((b) => swap(b as Json))]; // limit(…, x, …) by default (emit.ts)
  return e.map((a, i) => (i === 0 ? a : swap(a as Json)));
}

/** G799f2: a definition's Giac text with the number `x` (a plain decimal, "-0.5", "1.25E-5": G810f1, the trace's x after
 *  Root is the engine's E text) in place of the variable, in parentheses, as a user types it in Home: the symbol x is
 *  swapped in the parsed tree (no name regex over Giac's text, P20), where it is free (G603, atX). "" when it does not
 *  parse, when x is not a plain decimal, or when the definition calls a Giac command by name (G810f1, opaqueCall): the
 *  caller then takes `subst(f, x=x0)`. */
export function definitionAt(latex: string, x: string, userFunctions: ReadonlySet<string> = DEFAULT_USER_FUNCTIONS): string {
  const d = parseDec(x);
  if (!d) return "";
  try {
    const tree = renameX(parseLatex(latex, { userFunctions }));
    if (opaqueCall(tree)) return "";
    return mathJsonToGiac(atX(tree, ["Delimiter", { num: decText(d) }]), { realOddRoots: true, userFunctions });
  } catch {
    return "";
  }
}
