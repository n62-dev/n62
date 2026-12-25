// SPDX-License-Identifier: GPL-3.0-or-later
// G912 (F590, decisions.md "A callee reading its caller's parameter"): Giac binds a function's parameters, and its locals,
// for everything the function calls, so a free name in a callee's body takes the caller's: with a:=7, f(x):=a*x and
// h(a):=f(1)+a, h(3) is 6, exact and unmarked, where the definitions say 10. A definition that would do it is refused
// before it is stored, in either order (the caller's, the callee's, or one between them), and so is a line that would run
// it (G922, F630): an arrow or a local in it, a function it hands to another one, a stored function that already does it.
// The names, the binders and the calls come from Giac's trees (bridge-2; a sum's or a seq's index is no binder);
// captureFlow.ts follows them. A body that stores the name counts as one that reads it (it would set the caller's
// parameter). A value that makes functions (unapply, a list of arrows, a when) is read as Giac would store it: unapply
// puts stored values in. int, limit and diff keep Giac's answer: the name is the operator's variable (decisions.md).
// Not seen: a function that a running program defines, one that any other call or an operation gives (`g:=f@@2`,
// `g:=f+1`), a store inside another's value (h of `g:=h:=x->x`). Worker side; only erasable TypeScript syntax.
import type { GiacBridge, GiacParse } from "./bridge.ts";
import { passed, under, type Conflict, type FnNode, type Held, type Reach } from "./captureFlow.ts";
import type { FactsHost } from "./facts.ts";
import { isError, wordsOf } from "./giacPrint.ts";
import { shownName } from "./listIndex.ts";
import { mayStore, valueTargets } from "./stores.ts";

/** The refusal's code (HomeResult.error, CasResult.error); its words come with it. */
export type CaptureRefusal = "captured";

export interface CaptureState {
  readonly bridge: GiacBridge;
  eval(text: string): string;
  readonly host: Pick<FactsHost, "byName" | "stored">;
  /** The refusal's sentences, with {inner}, {name} and {outer} (i18n error.captured: a definition's own parameter;
   *  error.capturedBound: any other), and what stands for the line itself in them. */
  readonly words: { readonly own: string; readonly bound: string; readonly line: string };
  /** Giac's tree of a stored text, parsed once per text (hostTree.ts). */
  treeFrom(text: string): GiacParse;
  /** Whether evaluating a text may store (hostTree.ts): it must not run once more than the line itself runs it. */
  storesIn(text: string): boolean;
}

const NONE: Held = [];
const freeOf = (tree: GiacParse): Set<string> => new Set([...tree.reads, ...valueTargets(tree)]);
const hasFn = (tree: GiacParse): boolean => tree.heads.some((h) => h === "program" || h === "unapply");
/** What a tree holds; `top`: the binder with its parameters (0 for a program or a store of one), -1 for none. */
const nodeOf = (tree: GiacParse, top: number): FnNode => ({ free: freeOf(tree), binders: tree.binders, calls: tree.calls, top });
/** A function whose parameters are `names`, not from a program's tree. */
const fnWith = (free: ReadonlySet<string>, names: readonly string[], uses: readonly string[]): FnNode => ({ free, binders: [{ local: false, in: -1, names: [...names], uses: [...uses] }], calls: [], top: 0 });
/** Names that lead to functions, no function itself. */
const alias = (names: readonly string[]): FnNode => ({ free: new Set(names), binders: [], calls: [], top: -1 });
/** A line with these heads alone runs no function: a name shown, copied or put in a list. */
const STILL: ReadonlySet<string> = new Set(["sto", "copy"]);

/** The heads under a store whose value may be a function: an arrow, unapply, a literal list (`copy`), a choice. Under any
 *  other (`makelist(k->k^2,1,5)`) the arrow is an argument. */
const MAKES_FN: ReadonlySet<string> = new Set(["program", "unapply", "copy", "when", "ifte", "piecewise", "quote"]);
/** Where bridge-3 cuts an element's text (api.cc, 2 kB). */
const CUT = 2048;

export class Captures {
  private readonly s: CaptureState;
  private readonly byText = new Map<string, Held[]>();
  /** The names a library file defines again after the definition being run (host.ts cas() sets them for its run): their
   *  stored definition is on its way out, and each is checked at its own turn. */
  later: ReadonlySet<string> | undefined;

  constructor(state: CaptureState) {
    this.s = state;
  }

  /** Whether `input` may need the check, told with no engine call (its tree would be one): it may store, writes an arrow,
   *  or names something that holds a function. Over-reads only. */
  mayRefuse(input: string): boolean {
    const { byName, stored } = this.s.host;
    const holds = (n: string): boolean => byName.get(n)?.kind === "fn" || (stored.get(n)?.fn ?? false) || (stored.get(n)?.text.includes("->") ?? false);
    return mayStore(input) || input.includes("->") || wordsOf(input).some(holds);
  }

  /** The words that refuse `input` (its tree `tree`), or null: for what it stores, then for what it runs. */
  refusal(input: string, tree: GiacParse): string | null {
    const c = this.defining(input, tree) ?? this.running(tree);
    if (!c) return null;
    const { own, bound, line } = this.s.words;
    const said = (n: string | null): string => (n === null ? line : say(n));
    return (c.own ? own : bound).replace("{inner}", said(c.inner)).replace("{name}", say(c.name)).replace("{outer}", said(c.outer));
  }

  /** A function that `input` stores and that would be one end of a capture, or on the way of one. */
  private defining(input: string, tree: GiacParse): Conflict | null {
    const fresh = this.defined(input, tree);
    if (!fresh.size) return null;
    const r = this.reachOf(fresh);
    const all = [...new Set([...fresh.keys(), ...this.s.host.byName.keys(), ...this.s.host.stored.keys()])];
    for (const name of fresh.keys()) {
      const down = r.from([name]);
      const free = new Set(down.flatMap((n) => r.held(n).flatMap((f) => [...f.free])));
      for (const outer of reach([name], (n) => all.filter((m) => r.held(m).some((f) => f.free.has(n))))) {
        for (const f of r.held(outer)) {
          // a pair apart from the new definition is left as it is
          for (const c of under(outer, f, r, free, outer === name ? undefined : down)) if (outer === name || c.via.has(name)) return c;
          for (const c of passed(outer, f, r)) if (c.via.has(name)) return c;
        }
      }
    }
    return null;
  }

  /** G922: a capture that running the line would meet: in it, or in a function it reaches. */
  private running(tree: GiacParse): Conflict | null {
    // a definition's body does not run, and a name alone is shown
    if (!tree.ok || (tree.program && tree.form === "name") || tree.heads.every((h) => STILL.has(h))) return null;
    const r = this.reachOf(new Map());
    const named = tree.reads.filter((n) => r.held(n).length);
    if (!named.length && !tree.calls.length) return null;
    const reached = r.from(named);
    const free = new Set(reached.flatMap((n) => r.held(n).flatMap((f) => [...f.free])));
    const at = (outer: string | null, f: FnNode): Conflict | null => first(under(outer, f, r, free)) ?? first(passed(outer, f, r));
    const line = at(null, nodeOf(tree, -1));
    if (line) return line;
    for (const n of reached) {
      for (const f of r.held(n)) {
        const c = at(n, f);
        if (c) return c;
      }
    }
    return null;
  }

  /** What names hold, `fresh` before the stored ones, each read once. */
  private reachOf(fresh: ReadonlyMap<string, Held>): Reach {
    const seen = new Map<string, Held>(fresh);
    const held = (n: string): Held => {
      let h = seen.get(n);
      if (!h) seen.set(n, (h = this.stored(n)));
      return h;
    };
    const callees = (f: FnNode): string[] => [...f.free].filter((m) => held(m).length);
    return { held, from: (start) => reach(start, (n) => held(n).flatMap(callees)) };
  }

  /** What `input` stores under a name, when it is a function or a list with one: `f(x):=…`, an arrow, unapply, an element
   *  `L[0]:=x->…`, or a name that holds one (`j:=f`). Any other line gives none, with no engine call. */
  private defined(input: string, tree: GiacParse): Map<string, Held> {
    const out = new Map<string, Held>();
    if (!tree.ok || !tree.top.length) return out;
    const [first] = tree.top;
    if (tree.program && tree.form === "name") return out.set(first!, [nodeOf(tree, 0)]);
    if (tree.form !== "name" && tree.form !== "list" && tree.form !== "indexed") return out;
    // an element's store leaves the list's other functions
    const kept = tree.form === "indexed" ? this.stored(first!) : [];
    if (!hasFn(tree)) {
      const named = this.namesHeld(input, tree);
      for (const name of tree.top) {
        const fns = (tree.sides?.[name]?.reads ?? tree.reads).filter((n) => named.has(n));
        // a name the line sets too gives its old function (`[f,g]:=[g,f]`); any other is reached by its name
        const others = fns.filter((n) => !tree.top.includes(n));
        if (!others.length && (tree.form === "indexed" || !fns.length)) continue;
        out.set(name, [...kept, ...fns.filter((n) => tree.top.includes(n)).flatMap((n) => this.stored(n)), alias(others)]);
      }
      return out;
    }
    if (!MAKES_FN.has(tree.heads[1] ?? "")) return out;
    const parts = this.made(input, tree);
    // a list of targets takes the elements in order; when the counts differ, each name counts for all of them
    const each = tree.form === "list" && parts.length === tree.top.length;
    tree.top.forEach((name, k) => {
      const fns = [...kept, ...(each ? parts[k]! : parts.flat())];
      if (fns.length) out.set(name, fns);
    });
    return out;
  }

  /** The names of functions that the value of `input` is, or has as elements of its list: `j:=f`, `L:=[f,sin(1)]`, not
   *  `y:=f(1)`. A list with a call in it costs one engine call, when it reads a function. */
  private namesHeld(input: string, tree: GiacParse): ReadonlySet<string> {
    const plain = tree.heads.every((h) => h === "sto" || h === "copy");
    if (!plain && tree.heads[1] !== "copy") return new Set();
    const fns = new Set(tree.reads.filter((n) => this.stored(n).length));
    if (plain || !fns.size) return fns;
    const parts = this.s.bridge.value(`[op(op(quote(${input}))[0])]`, []).elements;
    return parts ? new Set(parts.map((p) => p.trim()).filter((p) => fns.has(p))) : fns;
  }

  /** The functions in the value `input` stores, by element: read from the value Giac gives (unapply evaluates its body, so
   *  a name that holds a number is not free in it), or from the value as typed when running it may store. */
  private made(input: string, tree: GiacParse): Held[] {
    const typed = this.s.eval(`op(quote(${input}))[0]`);
    // a line that does not stand inside quote(): one function with every name it reads or binds
    if (!hasFn(this.s.treeFrom(typed))) return [[fnWith(freeOf(tree), [...tree.bound, ...tree.reads], tree.reads)]];
    const given = this.s.storesIn(typed) ? typed : this.s.eval(`eval(${typed})`);
    return this.elements(isError(given) ? typed : given);
  }

  /** The functions in a value's text, by element (a list in a list opened too; one value: one element). */
  private elements(text: string): Held[] {
    let out = this.byText.get(text);
    if (!out) this.byText.set(text, (out = this.split(text)));
    return out;
  }

  private split(text: string): Held[] {
    const whole = this.s.treeFrom(text);
    if (!hasFn(whole)) return [];
    const list = whole.heads[0] === "copy" ? `[op(quote(${text}))]` : `quote([${text}])`;
    const parts = this.s.bridge.value(list, []).elements;
    // an element cut short, or a list too long to be given: one function with every binder of the text
    if (!parts || parts.some((p) => p.length >= CUT)) return [[nodeOf(whole, -1)]];
    return parts.map((p) => {
      const tree = this.s.treeFrom(p);
      if (tree.heads[0] === "program") return [nodeOf(tree, 0)];
      if (tree.heads[0] === "unapply") return [this.unapplied(p, tree)];
      return tree.heads.includes("program") ? [nodeOf(tree, -1)] : [];
    });
  }

  /** `unapply(body, names…)` as typed: its parameters are the names after the body, bound in it. */
  private unapplied(text: string, tree: GiacParse): FnNode {
    const arg = (k: string): GiacParse => this.s.treeFrom(this.s.eval(`${k}(op(quote(${text})))`));
    const names = new Set(arg("tail").reads);
    const free = new Set([...arg("head").reads, ...valueTargets(tree)].filter((n) => !names.has(n)));
    return fnWith(free, [...names], [...free]);
  }

  /** The functions `name` holds: from its command in the log as typed, else from Giac's print. */
  private stored(name: string): Held {
    if (this.later?.has(name)) return NONE;
    const e = this.s.host.byName.get(name);
    const typed = e?.kind === "fn" && e.cmds.length === 1 ? this.s.treeFrom(e.cmds[0]!) : null;
    if (typed?.program) return [nodeOf(typed, 0)];
    const held = this.s.host.stored.get(name);
    // a restored `f:=unapply(…)` that Giac does not hold yet
    if (!held) return typed && hasFn(typed) ? this.made(e!.cmds[0]!, typed).flat() : NONE;
    if (!held.fn && !held.text.includes("->")) return NONE;
    if (held.fn) return [nodeOf(this.s.treeFrom(held.text), 0)];
    return this.elements(held.text).flat();
  }
}

/** `from` and every name `next` leads to, `from` first. */
function reach(from: readonly string[], next: (name: string) => readonly string[]): string[] {
  const seen = new Set(from);
  for (const n of seen) for (const m of next(n)) seen.add(m); // (a Set's loop visits what is added in it)
  return [...seen];
}

const first = (of: Iterable<Conflict>): Conflict | null => {
  for (const c of of) return c;
  return null;
};

/** A name as the user typed it, where the worker knows it (listIndex.ts), else the engine's. */
const say = (n: string): string => shownName(n) ?? n;
