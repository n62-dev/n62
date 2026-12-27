// SPDX-License-Identifier: GPL-3.0-or-later
// G922 (F630): where a function would read a name that its caller binds. Giac binds a program's parameters and a `local`
// for everything called while the body runs, so a function that reads such a name from outside takes the bound value.
// Two ways lead there: a name in the binder's body calls the function (`under`), or the function is handed to a call and
// used there under a binder (`passed`: ap(f,3) with ap(q,a):=q(1)+a), followed through every call it is handed on to.
// Read from bridge-2's binders and calls; nothing is evaluated. Not followed: a function that a body keeps in a variable
// or gets out of a list it was handed inside another call. Worker side; only erasable TypeScript syntax.
import type { GiacBinder, GiacCall, GiacGiven } from "./bridge.ts";

/** One function, or a line (`top` -1): the names free in it (read or stored), its binders and calls. */
export interface FnNode {
  readonly free: ReadonlySet<string>;
  readonly binders: readonly GiacBinder[];
  readonly calls: readonly GiacCall[];
  /** The binder that holds its parameters; -1: none. */
  readonly top: number;
}
/** The functions a name holds: one, or each one in a list; none for any other value. */
export type Held = readonly FnNode[];

/** `inner` reads `name`, which `outer` binds (null: the line itself); `own`: as a parameter of `outer`'s own. `via`:
 *  every name on the way. */
export interface Conflict {
  readonly inner: string | null;
  readonly name: string;
  readonly outer: string | null;
  readonly own: boolean;
  readonly via: ReadonlySet<string>;
}

/** The names a check asks about: what each holds, and every name reached from some through their functions. */
export interface Reach {
  held(name: string): Held;
  from(names: readonly string[]): readonly string[];
}

/** A function as a value: the program `at` of `node` (named `owner`, or written inside it), with the functions that the
 *  parameters around it hold, by binder and name. */
interface Fn {
  readonly node: FnNode;
  readonly at: number;
  readonly owner: string | null;
  readonly env: Env;
}
type Env = ReadonlyMap<string, readonly Fn[]>;
const NO_ENV: Env = new Map();
const slot = (binder: number, name: string): string => `${binder} ${name}`;

/** The binder of `f` that binds `name` where binder `at` stands, or -1. */
function binderOf(f: FnNode, at: number, name: string): number {
  for (let k = at; k >= 0; k = f.binders[k]!.in) if (f.binders[k]!.names.includes(name)) return k;
  return -1;
}
/** Whether binder `at` is `top` or stands in it. */
function within(f: FnNode, at: number, top: number): boolean {
  for (let k = at; k >= 0; k = f.binders[k]!.in) if (k === top) return true;
  return false;
}
/** The names read in binder `at` of `f` that no binder of `f` binds. */
const outside = (f: FnNode, at: number): string[] => f.binders[at]!.uses.filter((n) => binderOf(f, at, n) < 0);

/** The names in the bodies of `f` that call a function which reads what the body binds. `may`: the names worth a look;
 *  `inners`: the functions that may be the reader (undefined: any that is called). */
export function* under(outer: string | null, f: FnNode, r: Reach, may: ReadonlySet<string>, inners?: readonly string[]): Generator<Conflict> {
  for (const [k, b] of f.binders.entries()) {
    const names = b.names.filter((n) => may.has(n));
    if (!names.length) continue;
    const called = r.from(outside(f, k).filter((n) => r.held(n).length));
    const via = new Set(called);
    for (const inner of inners ?? called) {
      if (!via.has(inner)) continue;
      const own = k === f.top;
      const name = names.find((n) => r.held(inner).some((g) => !(own && g === f) && g.free.has(n)));
      if (name !== undefined) yield { inner, name, outer, own, via };
    }
  }
}

/** The calls in `f` that hand over a function which reads a name bound where the called one uses it. */
export function* passed(outer: string | null, f: FnNode, r: Reach): Generator<Conflict> {
  const ids = new Map<FnNode, number>();
  const id = (v: Fn): string => {
    if (!ids.has(v.node)) ids.set(v.node, ids.size);
    return `${ids.get(v.node)}.${v.at}`;
  };
  const gives = (g: GiacGiven, node: FnNode, at: number, env: Env, owner: string | null): Fn[] => [
    ...g.names.flatMap((n): readonly Fn[] => {
      const b = binderOf(node, at, n);
      return b < 0 ? r.held(n).map((h) => ({ node: h, at: h.top, owner: n, env: NO_ENV })) : (env.get(slot(b, n)) ?? []);
    }),
    ...g.fns.map((k) => ({ node, at: k, owner, env })),
  ];
  /** Every function that a call of `v` runs, with its free names. */
  function* readers(v: Fn, seen: Set<string>): Generator<{ owner: string | null; free: ReadonlySet<string>; via: readonly string[] }> {
    if (seen.has(id(v))) return;
    seen.add(id(v));
    const named = v.at === v.node.top;
    const free = named ? v.node.free : new Set(outside(v.node, v.at));
    const called = r.from([...free].filter((n) => r.held(n).length));
    const via = v.owner === null ? called : [v.owner, ...called];
    yield { owner: v.owner, free, via };
    for (const n of called) for (const g of r.held(n)) yield { owner: n, free: g.free, via };
    if (named) return;
    for (const n of v.node.binders[v.at]!.uses) for (const w of v.env.get(slot(binderOf(v.node, v.at, n), n)) ?? []) yield* readers(w, seen);
  }
  const done = new Set<string>();
  /** The call of `p` with `args`: what each parameter that holds a function meets in p's body. */
  function* run(p: Fn, args: readonly (readonly Fn[])[], via: ReadonlySet<string>): Generator<Conflict> {
    const { node } = p;
    const key = `${id(p)}|${args.map((a) => a.map(id).join(",")).join("|")}`;
    if (p.at < 0 || done.has(key)) return;
    done.add(key);
    const env = new Map(p.env);
    const params = node.binders[p.at]!.names;
    // arguments that do not pair with the parameters: each parameter may hold any of them
    params.forEach((n, k) => env.set(slot(p.at, n), args.length === params.length ? args[k]! : args.flat()));
    const here = new Set(p.owner === null ? via : [...via, p.owner]);
    for (const [k, b] of node.binders.entries()) {
      if (!within(node, k, p.at)) continue;
      for (const v of b.uses.flatMap((n) => env.get(slot(binderOf(node, k, n), n)) ?? [])) {
        for (const g of readers(v, new Set())) {
          const name = b.names.find((n) => g.free.has(n));
          if (name !== undefined) yield { inner: g.owner, name, outer: p.owner, own: false, via: new Set([...here, ...g.via]) };
        }
      }
    }
    for (const c of node.calls) if (within(node, c.in, p.at)) yield* call(c, node, env, p.owner, here);
  }
  function* call(c: GiacCall, node: FnNode, env: Env, owner: string | null, via: ReadonlySet<string>): Generator<Conflict> {
    const args = c.args.map((a) => gives(a, node, c.in, env, owner));
    if (!args.some((a) => a.length)) return;
    for (const p of gives(c.fn, node, c.in, env, owner)) yield* run(p, args, via);
  }
  for (const c of f.calls) yield* call(c, f, NO_ENV, outer, new Set(outer === null ? [] : [outer]));
}
