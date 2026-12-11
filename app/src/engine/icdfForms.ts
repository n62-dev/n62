// SPDX-License-Identifier: GPL-3.0-or-later
// G847: the forms of a polished call that icdf.ts does not see in the text. Giac's icdf(law(args),p) and icdf(law,args,p)
// are law_icdf(args,p) (moyal.cc _icdf: the law's own inverse, the same arguments), and a user function's body is not in
// the input that calls it. Before the run, Home and CAS write the first as the law's call and a user function whose body
// reaches a polished call as its own program, a lambda Giac applies as it calls the function; so the polish (icdf.ts)
// reads every such call as typed, and Giac's answer is the one it gave before. A user function that cannot be written so
// (recursion, a string in its body), or whose call runs once (it stores a global), is `hidden`: its result is marked ⚠,
// never =. G847f2: so is one named but not called (map([p],f), apply(f,[p]), in a body that is reached) that reaches a
// polished call: it runs where no text shows its call. Synchronous, UI-free; only erasable TypeScript syntax.
import { icdfCalls } from "./icdf.ts";
import { afterStore, callsOf, definedName, functionsIn, namesIn, renameCalls, topLevelArgs, wholeCall, type Quoting } from "./giacPrint.ts";
import { namePrint } from "./names.ts";
import type { Giac } from "./numeric.ts";

/** The laws the polish covers (moyal.cc is_distribution, with Giac's aliases): their inverse (a key of ICDF_REPLACED,
 *  icdfForms.test.ts checks both ways) and their parameter count. */
export const LAWS: Readonly<Record<string, readonly [string, number]>> = {
  normald: ["normald_icdf", 2],
  NORMALD: ["normald_icdf", 2],
  student: ["student_icdf", 1],
  studentd: ["student_icdf", 1],
  chisquare: ["chisquare_icdf", 1],
  chisquared: ["chisquare_icdf", 1],
  fisher: ["fisher_icdf", 2],
  fisherd: ["fisher_icdf", 2],
  snedecor: ["fisher_icdf", 2],
  gammad: ["gammad_icdf", 2],
  betad: ["betad_icdf", 2],
};

/** The law's call `[law_icdf, args]` of one icdf call's arguments, as Giac reads them; null for any other. */
function lawCall(args: readonly string[], q: Quoting): [string, string[]] | null {
  const [first = "", ...rest] = args.map((a) => a.trim());
  const bare = Object.hasOwn(LAWS, first) ? LAWS[first]! : null;
  if (bare) return rest.length === bare[1] + 1 ? [bare[0], rest] : null;
  for (const [law, [inverse, n]] of Object.entries(LAWS)) {
    const inner = wholeCall(first, law, q);
    if (inner && inner.length === n && rest.length === 1) return [inverse, [...inner, rest[0]!]];
  }
  return null;
}

/** The rewrites of lawForms in their order: each call's text before (`from`) and after (`to`), inner calls written. */
function lawSteps(text: string, q: Quoting): { text: string; steps: { from: string; to: string }[] } {
  let s = text;
  const steps: { from: string; to: string }[] = [];
  // from the last call back: a rewrite leaves the places before it as they were; an inner call is written first
  for (let guard = 0; guard < 100; guard++) {
    const c = callsOf(s, ["icdf"], q).reverse().find((k) => k.close > 0 && lawCall(topLevelArgs(s.slice(k.open + 1, k.close), q), q));
    if (!c) break;
    const [inverse, args] = lawCall(topLevelArgs(s.slice(c.open + 1, c.close), q), q)!;
    const to = `${inverse}(${args.join(",")})`;
    steps.push({ from: s.slice(c.at, c.close + 1), to });
    s = `${s.slice(0, c.at)}${to}${s.slice(c.close + 1)}`;
  }
  return { text: s, steps };
}

/** `text` with every icdf(law(args),p) and icdf(law,args,p) of a polished law written as law_icdf(args,p). */
export function lawForms(text: string, q: Quoting): string {
  return lawSteps(text, q).text;
}

/** Fix round 2 (run 2138): Giac's `error` for the run of lawForms(`typed`) with each written call as typed, in Giac's print
 *  of both (quote: nothing runs), the last rewrite undone first. For an input that runs once, which must not run again as
 *  typed to name its error so (a store would be done twice). */
export function typedError(giac: Giac, error: string, typed: string): string {
  const printed = (e: string): string => giac.eval(`quote(${e})`);
  let out = error;
  for (const { from, to } of lawSteps(typed, "typed").steps.reverse()) {
    const [f, t] = [printed(from), printed(to)];
    if (!f.startsWith("GIAC_ERROR") && !t.startsWith("GIAC_ERROR") && t.length > 0) out = out.split(t).join(f);
  }
  return out;
}

/** Reaching the polish through `input`'s user functions (`userFn`): the input with each of them that reaches a polished
 *  call written as its program, or `hidden` when one could not be (it recurses, or its body holds a string); with
 *  `rewrite` false (an input that runs once), the input as typed, `hidden` when one reaches a polished call. G847f2: a
 *  user function named but not called, in the input or a body that is reached (`map([p],f)`, `apply(f,[p])`), runs where
 *  no text shows its call, so one that reaches a polished call makes the input `hidden` too. */
function throughFunctions(giac: Giac, input: string, userFn: (name: string) => boolean, rewrite = true, program: (name: string) => boolean = () => true): { text: string; hidden: boolean } {
  // G847f2: a name not called is read only when the host's table may hold a program in it (no engine call for x)
  const passedFn = (f: string): boolean => program(f) && userFn(f);
  const read = new Map<string, { program: string | null; polished: boolean }>();
  let cycle = false;
  let blocked = false;
  let passed = false;
  // a program reaches the polish when its body calls a polished name, or a user function that does
  const visit = (name: string, stack: readonly string[]): { program: string | null; polished: boolean } => {
    const known = read.get(name);
    if (known) return known;
    if (stack.includes(name) || stack.length > 8) {
      cycle = true;
      return { program: null, polished: false };
    }
    // a stored program, by its tree's head (bridge-2), not its print; fix round 1 (run 2138): the tree asked only of a
    // name that prints as a program (a free name or a Giac word has none; names.ts PARSE_BARE keeps LQ from being read)
    const print = namePrint(giac, name).trim();
    if (!print.includes("->")) return { program: null, polished: false };
    const tree = giac.value(name, [], true).tree;
    if (!tree || tree[0] !== 1 || tree[1] !== "program") return { program: null, polished: false };
    let body = lawForms(print, "printed");
    const inner = functionsIn(body, "printed").filter(userFn).map((f) => [f, visit(f, [...stack, name])] as const);
    const named = namesIn(body, "printed").filter(passedFn).some((f) => visit(f, [...stack, name]).polished);
    if (named) passed = true;
    const polished = icdfCalls(body).length > 0 || inner.some(([, r]) => r.polished) || named;
    if (polished && print.includes('"')) blocked = true;
    const to = Object.fromEntries(inner.filter(([, r]) => r.program !== null).map(([f, r]) => [f, `(${r.program})`]));
    body = renameCalls(body, to, "printed");
    const out = { program: polished ? body : null, polished };
    read.set(name, out);
    return out;
  };
  const called = functionsIn(input, "typed").filter(userFn).map((f) => [f, visit(f, [])] as const);
  if (passedNames(input).filter(passedFn).some((f) => visit(f, []).polished)) passed = true;
  const polished = passed || called.some(([, r]) => r.polished);
  if (!polished) return { text: input, hidden: false };
  if (cycle || blocked || passed || !rewrite) return { text: input, hidden: true };
  return { text: renameCalls(input, Object.fromEntries(called.filter(([, r]) => r.program !== null).map(([f, r]) => [f, `(${r.program})`])), "typed"), hidden: false };
}

/** The names of `input` not called that may run (G847f2): those of a store's value (the name stored to is not run),
 *  none when that value is one bare name (`f`, `k:=f`: a program shown or stored, not run). */
function passedNames(input: string): string[] {
  const target = definedName(input);
  const value = (target !== null ? afterStore(input, target) : null) ?? input;
  const names = namesIn(value, "typed");
  return names[0] === value.trim() ? [] : names;
}

/** G847: `input` (a typed text, decimals exact) with the forms of a polished call the polish does not see written as the
 *  call itself, and whether a user function hides one. An input that runs once and has no value (a definition, a purge)
 *  is left as typed; fix round 3: one with a value (a call of a function that stores a global, `a:=h(p)`) gets its law
 *  forms written and its user functions read, not written: `hidden` when one reaches a polished call (Giac's cut 0 of
 *  h(x):={c:=c+1;gammad_icdf(2,3,x)} is ⚠). */
export function icdfForms(giac: Giac, input: string, userFn: (name: string) => boolean, once: boolean, noValue = false, program?: (name: string) => boolean): { text: string; hidden: boolean } {
  if (once) return noValue ? { text: input, hidden: false } : throughFunctions(giac, lawForms(input, "typed"), userFn, false, program);
  const text = lawForms(input, "typed");
  return throughFunctions(giac, text, userFn, true, program);
}
