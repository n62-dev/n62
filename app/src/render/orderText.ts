// SPDX-License-Identifier: GPL-3.0-or-later
// R580: Giac's series remainder `x^7*order_size(x)` is the term O(x⁷). tidy.ts draws it so; this is the same rule for the
// text Copy as shown gives (Ans and a tapped result keep Giac's text, which Giac reads back).

/** `[coeff*](x|(x-4))^n*order_size(arg)` → `O(x^n)` / `O((x-4)^n)`: a coefficient is absorbed. Other text is left as it is. */
export function orderText(s: string): string {
  return s
    .replace(/(?:\d+(?:[./]\d+)?\*)?\((?<a>[^()]+)\)(?:\^(?<n>\d+))?\*order_size\(\k<a>\)/g, (_m, ...r: unknown[]) => {
      const g = r[r.length - 1] as { a: string; n?: string };
      return `O((${g.a})${g.n ? `^${g.n}` : ""})`;
    })
    .replace(/(?<![\w.)])(?:\d+(?:[./]\d+)?\*)?(?<a>[A-Za-z]\w*)(?:\^(?<n>\d+))?\*order_size\(\k<a>\)/g, (_m, ...r: unknown[]) => {
      const g = r[r.length - 1] as { a: string; n?: string };
      return `O(${g.a}${g.n ? `^${g.n}` : ""})`;
    });
}
