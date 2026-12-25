// SPDX-License-Identifier: GPL-3.0-or-later
// G85 (structured bridge spike, docs/archive/structure-hindsight.md 2.1): typed wrappers for the four JSON exports of
// engine/giac/wasm/api.cc. G99: the host reads names through them, so a module without the exports fails at load
// (bridgeOf throws NO_BRIDGE); each export is wrapped on its first call.
// Plain TypeScript with only erasable syntax, so Node runs this file directly (G85's probe, deleted in G144, is described in docs/archive/structure-hindsight.md 2.1).

/** bridge-1: caseval's context. angle_mode: 0 rad, 1 deg, 2 grad (angle_radian is its rad flag). */
export interface GiacContext {
  angle_mode: number;
  angle_radian: boolean;
  approx_mode: boolean;
  complex_mode: boolean;
  complex_variables: boolean;
  integer_format: number;
  scientific_format: number;
  decimal_digits: number;
  epsilon: number;
  increasing_power: boolean;
  all_trig_sol: boolean;
  xcas_mode: number;
  calc_mode: number;
  // The other fields today's settings check reads (flags.ts CONTEXT_FIELDS "read").
  python_compat: number;
  integer_mode: boolean;
  withsqrt: boolean;
  keep_algext: boolean;
  auto_assume: boolean;
  parse_e: boolean;
  convert_rootof: boolean;
  ntl_on: boolean;
  step_infolevel: number;
  proba_epsilon: number;
  eval_level: number;
  prog_eval_level: number;
  autosimplify: string;
}

/** bridge-2: Giac's tree of a text, not evaluated. `reads`: the free names (a bound name read outside its binding
 *  counts); `bound`: every name bound somewhere (parameters, locals, a quoting command's variable, `x=a..b` too);
 *  `top`: the targets of the top-level store alone; `program`: that store's value is a program (G99). G100: `value`:
 *  the targets of that store's value alone (a body storing into its own name keeps it here); `form`: how its target is
 *  written ("name", which `f(x):=…` is too, "indexed" `L[k]:=`, "list" `[a,b]:=`, "call" `Beta(x):=` on a built-in,
 *  whose head is `callee`, "other"; "" when the text is not one store). */
export interface GiacParse {
  ok: boolean;
  heads: string[];
  reads: string[];
  targets: string[];
  bound: string[];
  top: string[];
  program: boolean;
  value: string[];
  form: "" | "name" | "indexed" | "list" | "call" | "other";
  callee: string;
  float: boolean;
  string: boolean;
  nodes: number;
  /** G328: by name a store sets, the heads on the way from the root to that store and the heads and free names of the
   *  value it stores (a list target's element at its place). Absent on an engine before G328. */
  sides?: Record<string, { heads: string[]; reads: string[] }>;
  binders: GiacBinder[];
  calls: GiacCall[];
}

/** G922: a program (its parameters) or a `local`: what Giac binds for everything its body calls (dynamic scope); a sum's,
 *  a seq's or an int's variable is none. `uses`: the names its body reads, its own and those of the binders around it too,
 *  but none that is bound inside it or by such a command; `in`: the index of the binder around it, or -1. A program's
 *  index is before those of the binders in it. */
export interface GiacBinder {
  local: boolean;
  in: number;
  names: string[];
  uses: string[];
}
/** G922: the functions an expression may give: names as they stand (`f`, `[f,g]`, `L[0]`, `f@g`) and programs (indices
 *  in `binders`). An inner call gives none. */
export interface GiacGiven {
  names: string[];
  fns: number[];
}
/** G922: a call of a user function with an argument that may be a function; `in`: the binder it stands in, or -1. */
export interface GiacCall {
  in: number;
  fn: GiacGiven;
  args: GiacGiven[];
}

/** G103: a node of a value's tree (bridge-3, api.cc treeOf): [1, head, source, children] a call or operator (source 0: a power whose exponent
 *  is a positive integer literal), [2, children] a vector, [0, number] anything else (number 1: an integer or float
 *  literal). Children as Giac's op() splits the part. */
export type ParseNode = [1, string, 0 | 1, ParseNode[]] | [2, ParseNode[]] | [0, 0 | 1];

/** Every kind `kindOf` in engine/giac/wasm/api.cc returns (bridge.test.ts checks the two lists agree). */
export const GIAC_KINDS = [
  "integer",
  "rational",
  "float",
  "complex",
  "boolean",
  "infinity",
  "list",
  "matrix",
  "sequence",
  "set",
  "symbolic",
  "string",
  "function",
  "undef",
  "error",
  "other",
] as const;
export type GiacKind = (typeof GIAC_KINDS)[number];

/** bridge-3: one evaluation. `at[P]`: [re, im] printed for every element of evalf(value, P), null when not a number. */
export interface GiacValue {
  kind: GiacKind;
  text: string;
  cut?: boolean;
  num?: string;
  den?: string;
  shape?: number[];
  elements?: string[];
  /** G103: each element's kind, and its [num, den] in base 10 when it is an integer or a rational (null otherwise). */
  kinds?: GiacKind[];
  exact?: ([string, string] | null)[];
  at?: Record<string, [string, string][] | null>;
  /** G103: for each precision of `at`, per element: 1 its real part is a C double, 2 its imaginary part, 3 both. */
  doubles?: Record<string, number[] | null>;
  /** G103: the value's tree, when asked for (`tree`); null past 2000 nodes. */
  tree?: ParseNode | null;
}

/** G365: the kinds of a value with no number. */
export type NoValueKind = Extract<GiacKind, "undef" | "infinity">;
/** `{ kind }` for the bridge's undef or infinity of a value that is not a vector, else `{}`: kindOf calls a vector whose
 *  first element is undef undef too (Giac's is_undef: [undef,1], set[undef]), which its shape or its tree ([2, …]) tells
 *  apart (probed). */
export const noValueOf = (v: GiacValue): { kind?: NoValueKind } =>
  (v.kind === "undef" || v.kind === "infinity") && v.shape === undefined && !(Array.isArray(v.tree) && v.tree[0] === 2) ? { kind: v.kind } : {};

export interface GiacBridge {
  ctxGet(): GiacContext;
  /** Sets the given fields; the context after, or an error (nothing set after the bad key). */
  ctxSet(fields: Partial<GiacContext>): GiacContext | { error: string };
  parse(text: string): GiacParse;
  /** `tree`: with the value's tree (G103). */
  value(text: string, precisions: readonly number[], tree?: boolean): GiacValue;
}

export const NO_BRIDGE = "no bridge exports";

/** The parts of an Emscripten module the wrappers use. */
export interface BridgeModule {
  cwrap(name: string, ret: "string", args: string[]): (...a: string[]) => string;
}

const EXPORTS = ["giac_ctx_get", "giac_ctx_set", "giac_parse", "giac_value"] as const;

/** Wrappers over `M`; throws NO_BRIDGE when `M` lacks an export, and wraps each export on its first call. */
export function bridgeOf(M: BridgeModule): GiacBridge {
  const missing = EXPORTS.filter((name) => typeof (M as unknown as Record<string, unknown>)[`_${name}`] !== "function");
  if (missing.length) throw new Error(`${NO_BRIDGE}: ${missing.join(", ")}`);
  const fns = new Map<string, (...a: string[]) => string>();
  const call = (name: string, ...args: string[]): string => {
    let f = fns.get(name);
    if (!f) {
      f = M.cwrap(name, "string", args.map(() => "string"));
      fns.set(name, f);
    }
    return f(...args);
  };
  return {
    ctxGet: () => JSON.parse(call("giac_ctx_get")) as GiacContext,
    ctxSet: (fields) => JSON.parse(call("giac_ctx_set", JSON.stringify(fields))) as GiacContext | { error: string },
    parse: (text) => JSON.parse(call("giac_parse", text)) as GiacParse,
    value: (text, precisions, tree) => JSON.parse(call("giac_value", text, [...precisions, ...(tree ? ["tree"] : [])].join(","))) as GiacValue,
  };
}
