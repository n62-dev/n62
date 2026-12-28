// SPDX-License-Identifier: GPL-3.0-or-later
// G929: a cases value read from a name. Synchronous, UI-free. Only erasable TypeScript syntax.
import type { GiacValue } from "./bridge.ts";
import type { Giac } from "./numeric.ts";

/**
 * `v`, the value `slot` holds, evaluated once more when it is a piecewise that still has an == or ≠ test (patch 0110
 * keeps such a test open). Giac reads a stored name at level 1, so `t:=g(w)`, w:=2, `t` came back as stored, and Home
 * takes no further pass over a result with a test in it. With the names still free the text comes back the same.
 */
export function decidedCases(giac: Giac, slot: string, v: GiacValue, at: readonly number[]): GiacValue {
  if (!v.text.includes("piecewise(") || !/==|<>/.test(v.text)) return v;
  return giac.value(`${slot}:=eval(${slot})`, at, true);
}
