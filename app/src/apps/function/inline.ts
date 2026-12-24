// SPDX-License-Identifier: GPL-3.0-or-later
// R504: the Plot draws a call to a user function as its body with the parameters replaced by the call's arguments, in the
// tree our parser reads from the line that defined it (G507's `src`), before emit-js.ts. A drawing only (D7): Num, trace
// and the readouts are the engine's. What cannot be inlined is refused with words (enNum.ts plot.fn*).
import { oddIndex, type Json } from "../../input/emit.ts";
import { parseLatex } from "../../input/parse.ts";
import type { NumKey } from "../../i18n/enNum.ts";

/** What the Plot draws a name with: a stored real value (R361), or a user function and the line that defined it. */
export type DrawName = { kind: "var"; value: number } | { kind: "fn"; src?: string };
export type DrawNames = ReadonlyMap<string, DrawName>;
/** Why a slot's call is not drawn: a note's key and its values (`{slot}` is the app's). */
export interface Refusal {
  key: NumKey;
  vars: Readonly<Record<string, string>>;
}

/** The most function bodies inside one another. */
const MAX_DEPTH = 4;
/** The most nodes the inlined tree may have (an argument used k times at each of n levels grows as kⁿ). */
const MAX_NODES = 20_000;

interface Definition {
  params: readonly string[];
  body: Json;
}

class Refused extends Error {
  readonly refusal: Refusal;
  constructor(refusal: Refusal) {
    super(refusal.key);
    this.refusal = refusal;
  }
}
const refuse = (key: NumKey, name: string, vars: Record<string, string> = {}): never => {
  throw new Refused({ key, vars: { name, ...vars } });
};

/** `src` as `[name, params, body]`: the Assign of a Call to `name` with names as parameters, the only shape a function's
 *  line has (`x → body ▶ f` parses to it too, R525). A braced body is a program or a list. */
function definition(name: string, src: string | undefined, userFunctions: ReadonlySet<string>, userValues: ReadonlySet<string>): Definition {
  if (src === undefined) return refuse("plot.fnImported", name);
  let tree: Json;
  try {
    tree = parseLatex(src, { userFunctions, userValues });
  } catch {
    return refuse(src.includes("local") ? "plot.fnProgram" : "plot.fnUnread", name);
  }
  if (!Array.isArray(tree) || tree[0] !== "Assign") return refuse("plot.fnUnread", name);
  const [, head, body] = tree as [string, Json, Json];
  if (!Array.isArray(head) || head[0] !== "Call" || head[1] !== name) return refuse("plot.fnUnread", name);
  const params = head.slice(2) as Json[];
  if (!params.every((p): p is string => typeof p === "string")) return refuse("plot.fnUnread", name);
  if (Array.isArray(body) && (body[0] === "List" || body[0] === "Set")) return refuse("plot.fnProgram", name);
  return { params, body };
}

/**
 * `e` with every call to a function of `names` replaced by its body, the parameters bound to the call's arguments. A
 * body's `^` is Home's principal root (R66), not the slot's real one (R39): it becomes "PrincipalPower" (emit-js.ts),
 * and the drawing shows what the engine evaluates for f(x). So does a body's root unless its index is written as an odd
 * number: an index that is a parameter is x^(1/n) in Home, whatever the call puts in. A body's `X` is Home's name `X`, not the plot variable: only
 * the slot's own tree has X for x (compile.ts). Refused: a function without `src`, one that calls itself, more than
 * MAX_DEPTH deep, a program, another number of arguments.
 */
export function inlineCalls(
  e: Json,
  names: DrawNames,
  userFunctions: ReadonlySet<string>,
): { json: Json } | { refused: Refusal } {
  const userValues = new Set([...names].filter(([, n]) => n.kind === "var").map(([n]) => n));
  const read = new Map<string, Definition>();
  let nodes = 0;
  const count = (name: string): void => {
    if (++nodes > MAX_NODES) refuse("plot.fnDeep", name);
  };
  /** The body with the arguments in place of the parameters, in one pass: an argument is not substituted again. */
  const bind = (t: Json, args: ReadonlyMap<string, Json>, name: string): Json => {
    count(name);
    if (typeof t === "string") return args.get(t) ?? t;
    if (!Array.isArray(t)) return t;
    const [head, ...rest] = t as [string, ...Json[]];
    if (head === "Call") {
      if (args.has(rest[0] as string)) refuse("plot.fnUnread", name); // a parameter called as a function is not the function of that name
      return [head, rest[0] as Json, ...rest.slice(1).map((a) => bind(a, args, name))];
    }
    // decided on the body's own index, before a parameter in it is bound to a literal
    if (head === "Root" && !oddIndex(rest[1]))
      return ["PrincipalPower", bind(rest[0] as Json, args, name), ["Divide", { num: "1" }, bind(rest[1] as Json, args, name)]];
    return [head === "Power" ? "PrincipalPower" : head, ...rest.map((a) => bind(a, args, name))];
  };
  const walk = (t: Json, stack: readonly string[]): Json => {
    count(stack[0] ?? "");
    if (!Array.isArray(t)) return t;
    const [head, ...rest] = t as [string, ...Json[]];
    const name = head === "Call" ? (rest[0] as string) : "";
    const known = name ? names.get(name) : undefined;
    if (known?.kind !== "fn") return [head, ...rest.map((a) => walk(a, stack))];
    const args = rest.slice(1).map((a) => walk(a, stack));
    if (stack.includes(name)) return refuse("plot.fnRecursive", name);
    if (stack.length >= MAX_DEPTH) return refuse("plot.fnDeep", stack[0] as string);
    let def = read.get(name);
    if (!def) {
      def = definition(name, known.src, userFunctions, userValues);
      read.set(name, def);
    }
    const want = def.params.length;
    if (args.length !== want)
      return refuse(want === 1 ? "plot.fnOneArg" : "plot.fnArgs", name, { want: String(want), got: String(args.length) });
    const bound = new Map(def.params.map((p, i) => [p, args[i] as Json]));
    return walk(bind(def.body, bound, name), [...stack, name]);
  };
  try {
    return { json: walk(e, []) };
  } catch (err) {
    if (err instanceof Refused) return { refused: err.refusal };
    throw err;
  }
}
