// SPDX-License-Identifier: GPL-3.0-or-later
// A204: the plot's drawing function without `new Function`, which the page's Content-Security-Policy refuses. It reads
// only what emit-js.ts and emit-js-complex.ts write (numbers, the variable, + - * /, a unary sign, brackets, calls and
// one member read) and builds closures that do the same operations in the same order, so the doubles are the same.
// Only the names of `scope` and their own members can be reached.

type Node = (v: unknown) => unknown;
type Fn = (...a: unknown[]) => unknown;

/** One token: a number, a name or a single sign. */
const TOKEN = /(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_$\p{L}][\w$\p{L}]*)|([-+*/(),.])/uy;

interface Token {
  num?: number;
  name?: string;
  sign?: string;
}

function tokens(src: string): Token[] {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const m = TOKEN.exec(src);
    if (!m) throw new Error(`plot source: cannot read ${src}`);
    out.push(m[1] !== undefined ? { num: Number(m[1]) } : m[2] !== undefined ? { name: m[2] } : { sign: m[3] as string });
  }
  return out;
}

const own = (o: unknown, k: string): unknown => {
  if ((typeof o !== "object" && typeof o !== "function") || o === null || !Object.hasOwn(o, k)) throw new Error(`plot source: no member ${k}`);
  return (o as Record<string, unknown>)[k];
};

function call(f: Node, args: Node[]): Node {
  const [a, b] = args;
  if (args.length === 1 && a) return (v) => (f(v) as Fn)(a(v));
  if (args.length === 2 && a && b) return (v) => (f(v) as Fn)(a(v), b(v));
  return (v) => (f(v) as Fn)(...args.map((x) => x(v)));
}

/** The function of `param` that `src`, an expression, computes; `scope`: the other names it may read. */
export function closureOf(src: string, param: string, scope: Readonly<Record<string, unknown>> = {}): (v: unknown) => unknown {
  const t = tokens(src);
  let i = 0;
  const eat = (sign: string): boolean => (t[i]?.sign === sign ? (i++, true) : false);
  const need = (sign: string): void => {
    if (!eat(sign)) throw new Error(`plot source: ${sign} expected in ${src}`);
  };
  const constant = (value: unknown): Node => () => value;

  const sum = (): Node => {
    let left = product();
    for (;;) {
      const a = left;
      if (eat("+")) {
        const b = product();
        left = (v) => (a(v) as number) + (b(v) as number);
      } else if (eat("-")) {
        const b = product();
        left = (v) => (a(v) as number) - (b(v) as number);
      } else return left;
    }
  };
  const product = (): Node => {
    let left = unary();
    for (;;) {
      const a = left;
      if (eat("*")) {
        const b = unary();
        left = (v) => (a(v) as number) * (b(v) as number);
      } else if (eat("/")) {
        const b = unary();
        left = (v) => (a(v) as number) / (b(v) as number);
      } else return left;
    }
  };
  const unary = (): Node => {
    if (eat("+")) return unary();
    if (!eat("-")) return postfix();
    const a = unary();
    return (v) => -(a(v) as number);
  };
  const postfix = (): Node => {
    const k = t[i++];
    let node: Node;
    if (k?.num !== undefined) node = constant(k.num);
    else if (k?.sign === "(") {
      node = sum();
      need(")");
    } else if (k?.name === param) node = (v) => v;
    else if (k?.name !== undefined && Object.hasOwn(scope, k.name)) {
      let value = scope[k.name];
      while (eat(".")) value = own(value, t[i++]?.name ?? ""); // Math.sin: looked up once, here
      node = constant(value);
    } else throw new Error(`plot source: unknown name in ${src}`);
    for (;;) {
      if (eat("(")) {
        const args: Node[] = [];
        if (!eat(")")) {
          do args.push(sum());
          while (eat(","));
          need(")");
        }
        node = call(node, args);
      } else if (eat(".")) {
        if (t[i++]?.name !== "re") throw new Error(`plot source: no such member in ${src}`); // C.real(…).re
        const of = node;
        node = (v) => (of(v) as { re: number }).re;
      } else return node;
    }
  };

  const root = sum();
  if (i !== t.length) throw new Error(`plot source: cannot read all of ${src}`);
  return root;
}
