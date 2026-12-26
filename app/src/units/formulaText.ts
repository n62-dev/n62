// SPDX-License-Identifier: GPL-3.0-or-later
// A unit formula's Giac text read at its top level, for the builder (build.ts): its terms and factors, and G916's
// power of the whole quantity. Plain TS. Only erasable TypeScript syntax (the golden gate).
import { closing, topLevelArgs, walk } from "../engine/giacPrint.ts";
import { holdsPlaceholder } from "./placeholders.ts";

/** The places in `text` where it splits at depth 0: `+`, `-` (binary, not E notation) and `,` for terms; `*` and `/`
 *  for factors. Each piece keeps the operator before it. */
export function splitTop(text: string, ops: "terms" | "factors"): string[] {
  const out: string[] = [];
  let start = 0;
  walk(text, 0, (i, depth, c) => {
    if (depth === 0 && !"()[]{}".includes(c)) {
      const before = text.slice(0, i);
      const split =
        ops === "factors"
          ? c === "*" || c === "/"
          : c === "," || ((c === "+" || c === "-") && before.trim() !== "" && !/[*/^(,[+-]\s*$/.test(before) && !/(^|[^A-Za-z_\d.])[\d.]+[eE]$/.test(before));
      if (split) {
        out.push(text.slice(start, i));
        start = i;
      }
    }
  }, "typed");
  out.push(text.slice(start));
  return out;
}

/** G916: the largest |p| and q of a power that raises the unit. The unit's factor to SI is raised to it as a BigInt on
 *  the main thread, out of Cancel's reach (1000^100000000 froze it). */
const MAX_POWER = 999n;

/** G916: the exponent p/q of a formula that is a power or a root of one quantity, pure numbers beside it: 2·(3 km)² is
 *  2, √(9 km²) and surd(…,3) are 1/2 and 1/3, nested ones multiplied. null when it is none: a sum, two factors with a
 *  slot or a constant, a division by the power, an exponent that is no whole number or fraction, a power of 1 or 0, or one past MAX_POWER at any step. */
export function powerOf(formula: string): { p: bigint; q: bigint } | null {
  let text = formula;
  let p = 1n;
  let q = 1n;
  for (;;) {
    const terms = splitTop(text, "terms");
    const held = terms.length === 1 ? splitTop(terms[0]!.trim().replace(/^[+-]/, ""), "factors").filter(holdsPlaceholder) : [];
    // the one factor that holds a slot or a constant, not below a ÷
    const step = held.length === 1 && !held[0]!.startsWith("/") ? unwrap(held[0]!.replace(/^\*/, "").trim()) : null;
    if (!step) break;
    [text, p, q] = [step.inner, p * step.p, q * step.q];
    if (p > MAX_POWER || p < -MAX_POWER || q > MAX_POWER) return null;
  }
  return p === 0n || p === q ? null : { p, q };
}

/** A factor without its outer power, bracket, sqrt or surd, and that step's exponent. */
function unwrap(f: string): { inner: string; p: bigint; q: bigint } | null {
  const hat = walk(f, 0, (_k, depth, c) => depth === 0 && c === "^", "typed");
  if (hat >= 0) {
    const e = /^(?:(-?\d+)|\(\s*(-?\d+)\s*(?:\/\s*([1-9]\d*)\s*)?\))$/.exec(f.slice(hat + 1).trim());
    return e ? { inner: f.slice(0, hat), p: BigInt(e[1] ?? e[2]!), q: BigInt(e[3] ?? "1") } : null;
  }
  const open = f.indexOf("(");
  if (open < 0 || closing(f, open, "typed") !== f.length - 1) return null;
  const head = f.slice(0, open);
  const body = f.slice(open + 1, -1);
  if (head === "") return { inner: body, p: 1n, q: 1n };
  if (head === "sqrt") return { inner: body, p: 1n, q: 2n };
  const [x, n] = head === "surd" ? topLevelArgs(body, "typed") : [];
  return x !== undefined && /^[1-9]\d*$/.test(n?.trim() ?? "") ? { inner: x, p: 1n, q: BigInt(n!.trim()) } : null;
}
