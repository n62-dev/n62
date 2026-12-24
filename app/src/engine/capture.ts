// SPDX-License-Identifier: GPL-3.0-or-later
// G912 (F590, decisions.md "A callee reading its caller's parameter"): Giac binds a function's parameters for everything
// the function calls, so a free name in a callee's body takes the caller's argument: with a:=7, f(x):=a*x and
// h(a):=f(1)+a, h(3) is 6, exact and unmarked, where the definitions say 10. A definition that would do it is refused
// before it is stored, in either order (the caller's, the callee's, or one between them). The names come from Giac's trees
// (bridge-2: a sum's or a seq's index is bound, not captured), the parameters from Giac's own op() of the quoted
// definition. A body that stores the name counts as one that reads it (it would set the caller's parameter).
// Not seen: a name a `local` or an arrow inside a body binds (bridge-2 lists it with a sum's index), a function passed as
// an argument, one that a running program defines. Worker side; only erasable TypeScript syntax.
import type { GiacBridge, GiacParse } from "./bridge.ts";
import { enEngine } from "../i18n/enEngine.ts";
import type { FactsHost } from "./facts.ts";
import { isName } from "./giacPrint.ts";
import { shownName } from "./listIndex.ts";
import { valueTargets } from "./stores.ts";

/** The refusal's code (HomeResult.error, CasResult.error); its words come with it. */
export type CaptureRefusal = "captured";

export interface CaptureState {
  readonly bridge: GiacBridge;
  readonly host: Pick<FactsHost, "byName" | "stored">;
  /** Giac's tree of a stored text, parsed once per text (hostTree.ts). */
  treeFrom(text: string): GiacParse;
}

/** A name that holds a function (or a list with one): the free names of its value, and its own parameters among `of`. */
interface FnNode {
  free: ReadonlySet<string>;
  params(of: ReadonlySet<string>): readonly string[];
}

const freeOf = (tree: GiacParse): Set<string> => new Set([...tree.reads, ...valueTargets(tree)]);
const NO_PARAMS = (): readonly string[] => [];

export class Captures {
  private readonly s: CaptureState;
  private readonly paramsByText = new Map<string, readonly string[]>();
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
    const node = (n: string): FnNode | null => fresh.get(n) ?? this.stored(n);
    const all = [...new Set([...fresh.keys(), ...this.s.host.byName.keys(), ...this.s.host.stored.keys()])];
    for (const name of fresh.keys()) {
      const down = reach(name, (n) => [...(node(n)?.free ?? [])].filter((m) => node(m)));
      const free = new Set(down.flatMap((n) => [...node(n)!.free]));
      if (!free.size) continue;
      for (const outer of reach(name, (n) => all.filter((m) => node(m)?.free.has(n)))) {
        const params = node(outer)!.params(free);
        for (const inner of down) {
          const read = inner === outer ? undefined : params.find((p) => node(inner)!.free.has(p));
          if (read !== undefined) return worded(inner, read, outer);
        }
      }
    }
    return null;
  }

  /** What `input` stores under a name, when it is a function: `f(x):=…`, an arrow, or a name (or list of names) that holds
   *  one (`j:=f`). Any other line gives none, with no engine call. */
  private defined(input: string, tree: GiacParse): Map<string, FnNode> {
    const out = new Map<string, FnNode>();
    if (!tree.ok || !tree.top.length) return out;
    if (tree.program && tree.form === "name") return out.set(tree.top[0]!, this.nodeOf(input, tree, true));
    if (tree.heads.some((h) => h !== "sto") || (tree.form !== "name" && tree.form !== "list")) return out;
    for (const name of tree.top) {
      const free = new Set(tree.sides?.[name]?.reads ?? tree.reads);
      if ([...free].some((n) => this.stored(n))) out.set(name, { free, params: NO_PARAMS });
    }
    return out;
  }

  /** The function (or a list holding one) `name` holds: from its command in the log as typed, else from Giac's print. */
  private stored(name: string): FnNode | null {
    if (this.later?.has(name)) return null;
    const e = this.s.host.byName.get(name);
    const typed = e?.kind === "fn" && e.cmds.length === 1 ? e.cmds[0]! : undefined;
    const held = this.s.host.stored.get(name);
    if (typed === undefined && !held?.fn && !held?.text.includes("->")) return null;
    const text = typed ?? held!.text;
    const tree = this.s.treeFrom(text);
    if (typed !== undefined) return this.nodeOf(text, tree, tree.program);
    if (!tree.heads.includes("program")) return null;
    return tree.heads[0] === "program" ? this.nodeOf(text, tree, false) : { free: freeOf(tree), params: NO_PARAMS };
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
function reach(from: string, next: (name: string) => readonly string[]): string[] {
  const seen = new Set([from]);
  for (const n of seen) for (const m of next(n)) seen.add(m); // (a Set's loop visits what is added in it)
  return [...seen];
}

function worded(inner: string, name: string, outer: string): string {
  const say = (n: string): string => shownName(n) ?? n;
  const args: Record<string, string> = { inner: say(inner), name: say(name), outer: say(outer) };
  return enEngine["error.captured"].replace(/\{(\w+)\}/g, (_, k: string) => args[k]!);
}
