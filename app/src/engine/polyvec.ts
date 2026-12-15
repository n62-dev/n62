// SPDX-License-Identifier: GPL-3.0-or-later
// G106 (backlog F78, principle 3): Giac reads a list plus or minus a number as polynomial coefficients: `[1,4]+1` is
// `poly1[1,5]` (the number added to the constant term), `[1,4]*2+1` is `poly1[2,9]`, and `L+1` for a stored list too.
// Nobody who typed that asked for a polynomial: the answer for a list is elementwise (`[1,4] .+ 1` = `[2,5]`, R78 emits
// it for typed braces). Giac marks such a value with subtype 10 (`[1,4]` is 0, a matrix 11) and prints it `poly1[`.
// A result Giac prints with `poly1[` is refused, unless the input asked for a polynomial: it calls a function that
// returns one (POLYNOMIAL_FUNCTIONS), or a name it reads holds one (`P:=symb2poly(x^2+1)` then `P*2`), or a function of
// the user's it calls has one in its body. One engine call reads the result's subtype at any depth and the names'
// values together, and only when the text holds `poly1[`. If G103 reads a value's type from bridge-3, this check moves there.
// G879 (backlog F563's family 5): Giac prints an algebraic extension it leaves in a result as `%%%{%%{poly1[-i,-1]:[1,0,-3]%%},[1]%%%}/2`
// (`simplify((acos(pi)^3)^(1/3))` did). That text is no value a user can read: it is refused, unless the input asked for an
// extension (`rootof`) or a name it reads holds one (unaskedExtension). The same text test, no engine call for the typed input.
// Runs synchronously next to the engine; only erasable TypeScript syntax.
import { type Giac } from "./numeric.ts";
import { functionsIn, namesIn, type Quoting } from "./giacPrint.ts";

/** Giac functions that create a coefficient vector of subtype 10, probed on the shared engine (2026-10-23). The ones
 *  that only pass a polynomial argument through (gcd, lcm, diff, factors) are not listed: that argument is a call of
 *  one of these, `poly1[…]`, or a name the input reads (`held` in unaskedPoly), so the check already lets it pass, and
 *  listing them would let `[1,4]+1+diff(x,x)*0` through. */
const POLYNOMIAL_FUNCTIONS: readonly string[] = [
  "poly1", "symb2poly", "e2r", "pcoeff", "pcoef", "quo", "rem", "quorem", "egcd", "pcar", "charpoly", "pmin",
];

/** Our result slots: they hold the result itself, not what the input read. */
const SLOTS = new Set(["pasans", "pcasans"]);

const POLY = new Set(POLYNOMIAL_FUNCTIONS);

/** Our Giac helper: 1 when its argument is a coefficient vector (subtype 10) or a list holding one at any depth, else 0
 *  (xcas indexing from 0). Recursive, so a list two or more levels deep is read too (G106f1). One of ENGINE_DEFINITIONS
 *  (homeEval.ts), so a library cannot define the name and the state read takes it for ours; unaskedPoly still defines
 *  it again inside its one call, so a user's `paspoly1:=5` cannot turn the check off. */
export const POLY_AT = "paspoly1";
export const POLY_AT_ANY_DEPTH =
  `${POLY_AT}(pasv_):={ local pask_; if (subtype(pasv_)==10) return 1; if (type(pasv_)!=DOM_LIST) return 0; ` +
  `for (pask_:=0;pask_<size(pasv_);pask_:=pask_+1) { if (${POLY_AT}(pasv_[pask_])==1) return 1; } return 0; }`;

/** Cheap text test: Giac printed a coefficient vector in `text` (one inside a string too; the engine call tells). */
export function printsPoly(text: string): boolean {
  return text.includes("poly1[");
}

/** The input names a function that returns a polynomial, or `poly1` itself (strings left out, as `q` writes them). */
export function asksPoly(input: string, q: Quoting): boolean {
  return [...functionsIn(input, q), ...namesIn(input, q)].some((n) => POLY.has(n));
}

/**
 * The result in `slot` (printed `output`) of `input` is a coefficient vector, or a list of them, the input did not ask
 * for. One engine call, made only when `output` prints `poly1[` and `input` names no polynomial function: whether the
 * result holds subtype 10 at any depth (POLY_AT_ANY_DEPTH; G106f1: `[[[1,4]+1]]` too) and the printed values of the
 * names the input reads and of the user's functions it calls (`userFn`). The same call defines the helper first (the
 * list's element 0), so it holds our text whatever the user stored under the name.
 */
export function unaskedPoly(giac: Giac, slot: string, input: string, output: string, userFn: (name: string) => boolean): boolean {
  if (!printsPoly(output) || asksPoly(input, "typed")) return false;
  const names = [...namesIn(input, "typed"), ...functionsIn(input, "typed").filter(userFn)].filter((n) => !SLOTS.has(n));
  const out = giac.eval(`[${POLY_AT_ANY_DEPTH},string(${POLY_AT}(${slot}))+string([${names.join(",")}])][1]`);
  if (!out.startsWith('"1[')) return false;
  // what the names hold: a polynomial there was asked for when it was stored, or a function's body asks for one
  const held = out.slice(3);
  return !printsPoly(held) && !asksPoly(held, "printed");
}

/** G879: the text Giac prints for an algebraic extension (`%%%{` opens its internal form). */
export const EXTENSION_MARK = "%%%{";

/** Giac functions that give an algebraic extension on purpose. */
const EXTENSION_FUNCTIONS = new Set(["rootof"]);

/** Cheap text test: Giac printed an extension's internal form in `text`. */
export function printsExtension(text: string): boolean {
  return text.includes(EXTENSION_MARK);
}

/**
 * The result `output` of `input` is Giac's internal form of an algebraic extension the input did not ask for: it prints
 * `%%%{`, the input names no `rootof`, and no name it reads (or user function it calls) holds one (their printed values,
 * one engine call made only then). A user's `r:=rootof(...)` then `normal(r)` is asked for; `simplify(root of a power)` is not.
 */
export function unaskedExtension(giac: Giac, input: string, output: string, userFn: (name: string) => boolean): boolean {
  if (!printsExtension(output)) return false;
  const used = [...functionsIn(input, "typed"), ...namesIn(input, "typed")];
  if (used.some((n) => EXTENSION_FUNCTIONS.has(n))) return false;
  const names = [...namesIn(input, "typed"), ...functionsIn(input, "typed").filter(userFn)].filter((n) => !SLOTS.has(n));
  if (names.length === 0) return true;
  const held = giac.eval(`string([${names.join(",")}])`);
  return !printsExtension(held) && !held.includes("rootof(");
}
