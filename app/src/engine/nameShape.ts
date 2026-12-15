// SPDX-License-Identifier: GPL-3.0-or-later
// R818: what a stored name holds, read from the engine's answer when it is stored (defs.ts NameShape), out of host.ts.
// Engine code: no UI. Only erasable TypeScript syntax.
// A workaround, with its reason (P19): `shapeOfName` evals `subtype(name)` and compares Giac's printed text with 23, which reads
// Giac's text for a value's kind, a job P20 leaves to the bridge (bridge.ts). The bridge reports every vector that is not a matrix
// as `list`, so it cannot tell a `list[…]` from a bare vector. P20's would-change-if: a question the bridge cannot answer. A later
// bridge field for the subtype replaces the eval, and this file then reads the field alone.
import type { NameShape } from "./defs.ts";
import type { Giac } from "./numeric.ts";

/** Giac's subtype of a `list[…]` (`_LIST__VECT`, probed: `subtype(list[1,2])` is 23); a bare `[1,2]` or a matrix has 0. N62's lists
 *  are `list[…]` in Giac, so a bare vector is not a list. */
const LIST_SUBTYPE = "23";
/** The precision the imaginary parts are asked at (`at[P]`): a part that is not zero here is not zero. */
const IM_DIGITS = 15;

/** The shape `name` holds in `giac`, from its kind and subtype (never from its text): a `list[…]` is a list (even a list of lists),
 *  any other matrix a matrix, a complex number complex; a value Giac holds symbolically (`sqrt(2)+i`) or a bare vector is complex
 *  when one of its elements has an imaginary part (bridge `at`); a function is told by its entry (host.ts), a unit by its chip.
 *  Undefined: a plain real number or any other value. */
export function shapeOfName(giac: Giac, name: string): NameShape | undefined {
  const v = giac.value(name, [IM_DIGITS]);
  if (v.kind === "complex") return "complex";
  if (v.kind !== "list" && v.kind !== "matrix" && v.kind !== "symbolic") return undefined;
  if (v.kind !== "symbolic" && giac.eval(`subtype(${name})`).trim() === LIST_SUBTYPE) return "list";
  if (v.kind === "matrix") return "matrix";
  return v.at?.[String(IM_DIGITS)]?.some(([, im]) => Number(im) !== 0) ? "complex" : undefined;
}
