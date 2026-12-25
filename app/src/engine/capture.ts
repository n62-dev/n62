// SPDX-License-Identifier: GPL-3.0-or-later
// G912 (F590, decisions.md "A callee reading its caller's parameter"): Giac binds a function's parameters for everything
// the function calls, so a free name in a callee's body takes the caller's argument: with a:=7, f(x):=a*x and
// h(a):=f(1)+a, h(3) is 6, exact and unmarked, where the definitions say 10. A definition that would do it is refused
// before it is stored, in either order (the caller's, the callee's, or one between them). The names come from Giac's trees
// (bridge-2: a sum's or a seq's index is bound, not captured), the parameters from Giac's own op() of the quoted
// definition. A body that stores the name counts as one that reads it (it would set the caller's parameter). A value that
// makes functions (unapply, a list of arrows, a when) is read as Giac would store it: unapply puts stored values in.
// Not seen: a name a `local` or an arrow inside a body binds (bridge-2 lists it with a sum's index), a function passed as
// an argument, one that a running program defines, one that any other call or an operation gives (`g:=f@@2`, `g:=f+1`), a
// store inside another's value (h of `g:=h:=x->x`). Worker side; only erasable TypeScript syntax.
import type { GiacBridge, GiacParse } from "./bridge.ts";
import type { FactsHost } from "./facts.ts";
import { isError, isName } from "./giacPrint.ts";
import { shownName } from "./listIndex.ts";
import { valueTargets } from "./stores.ts";

/** The refusal's code (HomeResult.error, CasResult.error); its words come with it. */
export type CaptureRefusal = "captured";

export interface CaptureState {
  readonly bridge: GiacBridge;
  eval(text: string): string;
  readonly host: Pick<FactsHost, "byName" | "stored">;
  /** The refusal's sentence, with {inner}, {name} and {outer} (i18n error.captured). */
  readonly words: string;
  /** Giac's tree of a stored text, parsed once per text (hostTree.ts). */
  treeFrom(text: string): GiacParse;
  /** Whether evaluating a text may store (hostTree.ts): it must not run once more than the line itself runs it. */
  storesIn(text: string): boolean;
}

/** One function: its free names, and its own parameters among `of`. */
interface FnNode {
  free: ReadonlySet<string>;
  params(of: ReadonlySet<string>): readonly string[];
}
/** The functions a name holds: one, or each one in a list; none for any other value. */
type Held = readonly FnNode[];

const NONE: Held = [];
const freeOf = (tree: GiacParse): Set<string> => new Set([...tree.reads, ...valueTargets(tree)]);
const hasFn = (tree: GiacParse): boolean => tree.heads.some((h) => h === "program" || h === "unapply");
const NO_PARAMS = (): readonly string[] => [];
const boundIn = (tree: GiacParse) => (of: ReadonlySet<string>): readonly string[] => tree.bound.filter((b) => of.has(b));

/** The heads under a store whose value may be a function: an arrow, unapply, a literal list (`copy`), a choice. Under any
 *  other (`makelist(k->k^2,1,5)`) the arrow is an argument. */
const MAKES_FN: ReadonlySet<string> = new Set(["program", "unapply", "copy", "when", "ifte", "piecewise", "quote"]);
/** Where bridge-3 cuts an element's text (api.cc, 2 kB). */
const CUT = 2048;

export class Captures {
  private readonly s: CaptureState;
  private readonly paramsByText = new Map<string, readonly string[]>();
  private readonly byText = new Map<string, Held[]>();
  /** The names a library file defines again after the definition being run (host.ts cas() sets them for its run): their
   *  stored definition is on its way out, and each is checked at its own turn. */
  later: ReadonlySet<string> | undefined;

  constructor(state: CaptureState) {
    this.s = state;
  }

  /** The words that refuse `input` (its tree `tree`), or null. */
  refusal(input: string, tree: GiacParse): string | null {
    const fresh = this.defined(input, tree);
    if (!fresh.size) return null;
    const seen = new Map<string, Held>(fresh);
    const held = (n: string): Held => {
      let h = seen.get(n);
      if (!h) seen.set(n, (h = this.stored(n)));
      return h;
    };
    const all = [...new Set([...fresh.keys(), ...this.s.host.byName.keys(), ...this.s.host.stored.keys()])];
    const callees = (f: FnNode): string[] => [...f.free].filter((m) => held(m).length);
    const from = (start: readonly string[]): string[] => reach(start, (n) => held(n).flatMap(callees));
    for (const name of fresh.keys()) {
      const down = from([name]);
      const free = new Set(down.flatMap((n) => held(n).flatMap((f) => [...f.free])));
      if (!free.size) continue;
      for (const outer of reach([name], (n) => all.filter((m) => held(m).some((f) => f.free.has(n))))) {
        for (const f of held(outer)) {
          const params = f.params(free);
          if (!params.length) continue;
          const called = from(callees(f));
          // a pair apart from the new definition is left as it is
          if (outer !== name && !called.includes(name)) continue;
          for (const inner of outer === name ? called : down) {
            const read = params.find((p) => held(inner).some((g) => g !== f && g.free.has(p)));
            if (read !== undefined) return this.s.words.replace("{inner}", say(inner)).replace("{name}", say(read)).replace("{outer}", say(outer));
          }
        }
      }
    }
    return null;
  }

  /** What `input` stores under a name, when it is a function or a list with one: `f(x):=…`, an arrow, unapply, an element
   *  `L[0]:=x->…`, or a name that holds one (`j:=f`). Any other line gives none, with no engine call. */
  private defined(input: string, tree: GiacParse): Map<string, Held> {
    const out = new Map<string, Held>();
    if (!tree.ok || !tree.top.length) return out;
    const [first] = tree.top;
    if (tree.program && tree.form === "name") return out.set(first!, [this.nodeOf(input, tree, true)]);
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
        out.set(name, [...kept, ...fns.filter((n) => tree.top.includes(n)).flatMap((n) => this.stored(n)), { free: new Set(others), params: NO_PARAMS }]);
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
    if (!hasFn(this.s.treeFrom(typed))) return [[{ free: freeOf(tree), params: (of) => [...tree.bound, ...tree.reads].filter((n) => of.has(n)) }]];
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
    // an element cut short, or a list too long to be given: one function with every name the text binds
    if (!parts || parts.some((p) => p.length >= CUT)) return [[{ free: freeOf(whole), params: boundIn(whole) }]];
    return parts.map((p) => {
      const tree = this.s.treeFrom(p);
      if (tree.heads[0] === "program") return [this.nodeOf(p, tree, false)];
      if (tree.heads[0] === "unapply") return [this.unapplied(p, tree)];
      return tree.heads.includes("program") ? [{ free: freeOf(tree), params: boundIn(tree) }] : [];
    });
  }

  /** `unapply(body, names…)` as typed: its parameters are the names after the body, bound in it. */
  private unapplied(text: string, tree: GiacParse): FnNode {
    const arg = (k: string): GiacParse => this.s.treeFrom(this.s.eval(`${k}(op(quote(${text})))`));
    const names = new Set(arg("tail").reads);
    const free = new Set([...arg("head").reads, ...valueTargets(tree)].filter((n) => !names.has(n)));
    return { free, params: (of) => [...names].filter((n) => of.has(n)) };
  }

  /** The functions `name` holds: from its command in the log as typed, else from Giac's print. */
  private stored(name: string): Held {
    if (this.later?.has(name)) return NONE;
    const e = this.s.host.byName.get(name);
    if (e?.kind === "fn" && e.cmds.length === 1) {
      const tree = this.s.treeFrom(e.cmds[0]!);
      return [this.nodeOf(e.cmds[0]!, tree, tree.program)];
    }
    const held = this.s.host.stored.get(name);
    if (!held?.fn && !held?.text.includes("->")) return NONE;
    if (held.fn) return [this.nodeOf(held.text, this.s.treeFrom(held.text), false)];
    return this.elements(held.text).flat();
  }

  private nodeOf(text: string, tree: GiacParse, store: boolean): FnNode {
    // a parameter is a name the tree binds, so most definitions are told apart with no call
    return { free: freeOf(tree), params: (of) => (tree.bound.some((b) => of.has(b)) ? this.paramsOf(text, tree, store) : []) };
  }

  /** The parameters of the program in `text` (`store`: a store of it), as Giac's op() gives them, nothing evaluated. */
  private paramsOf(text: string, tree: GiacParse, store: boolean): readonly string[] {
    let p = this.paramsByText.get(text);
    if (!p) {
      const quoted = `quote(${text})`;
      const listed = this.s.bridge.value(`[op(${store ? `op(${quoted})[0]` : quoted})[0]]`, []).elements;
      // `b=2` (a default) is no name: Giac's tree of the same list binds the names; a list that did not come: every bound name
      p = !listed ? tree.bound : listed.every((n) => isName(n)) ? listed : this.s.bridge.parse(`(${listed.join(",")})->0`).bound;
      this.paramsByText.set(text, p);
    }
    return p;
  }
}

/** `from` and every name `next` leads to, `from` first. */
function reach(from: readonly string[], next: (name: string) => readonly string[]): string[] {
  const seen = new Set(from);
  for (const n of seen) for (const m of next(n)) seen.add(m); // (a Set's loop visits what is added in it)
  return [...seen];
}

/** A name as the user typed it, where the worker knows it (listIndex.ts), else the engine's. */
const say = (n: string): string => shownName(n) ?? n;
