// SPDX-License-Identifier: GPL-3.0-or-later
// G929: a cases value read from a name. Synchronous, UI-free. Only erasable TypeScript syntax.
import type { GiacValue, ParseNode } from "./bridge.ts";
import type { Giac } from "./numeric.ts";

const TEST_HEADS: ReadonlySet<string> = new Set(["==", "!="]);
const LOGIC_HEADS: ReadonlySet<string> = new Set(["and", "or", "not"]);

/** A condition is a test, or an and, or or not that holds one at any depth (patch 0118's rule). */
function isTest(c: ParseNode): boolean {
  return c[0] === 1 && (TEST_HEADS.has(c[1]) || (LOGIC_HEADS.has(c[1]) && c[3].some(isTest)));
}

/** A piecewise somewhere in bridge-3's tree has a test among its arguments. */
function holdsOpenCase(t: ParseNode): boolean {
  if (t[0] === 0) return false;
  if (t[0] === 1 && t[1] === "piecewise" && t[3].some(isTest)) return true;
  return (t[0] === 1 ? t[3] : t[1]).some(holdsOpenCase);
}

/**
 * `v`, the value `slot` holds, evaluated once more when it is a piecewise that still has an == or ≠ test (patch 0110
 * keeps such a test open). Giac reads a stored name at level 1, so `t:=g(w)`, w:=2, `t` came back as stored, in Home
 * (which takes no further pass over a result with a test in it) as in CAS. With the names still free it comes back the same.
 */
export function decidedCases(giac: Giac, slot: string, v: GiacValue, at: readonly number[]): GiacValue {
  return v.tree && holdsOpenCase(v.tree) ? giac.value(`${slot}:=eval(${slot})`, at, true) : v;
}

/** decidedCases for a slot whose run gave its text alone (the CAS view): the tree is asked for a piecewise only. */
export function decidedCasesText(giac: Giac, slot: string, text: string): string {
  if (!text.includes("piecewise(")) return text;
  const v = giac.value(slot, [], true);
  const d = decidedCases(giac, slot, v, []);
  if (d === v) return text;
  return d.cut ? giac.eval(slot) : d.text;
}
