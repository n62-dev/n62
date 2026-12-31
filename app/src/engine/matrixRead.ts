// SPDX-License-Identifier: GPL-3.0-or-later
// R188 (docs/04 5.3): the matrix sheet's reads, through bridge-3 (giac_value: kind, shape, elements, kinds and the
// exact num/den of each element), never from Giac's printed text: which of the user's names hold a matrix and their
// sizes, and a matrix's elements for its grid. An element that is a number comes with its value and the facts Home
// gives it, so the grid draws it with the Home formatter and its mark (views/matrixGrid.svelte.ts): an integer or a
// rational is exact, a float or a complex with a float is unchecked (⚠, as Home marks a float in a non-number, G27).
// Any other element keeps Giac's text, its floats at the display digits as Home shows them (G38), ⚠ when it holds one.
// R189: for the grid's write-back, each element as the definitions log types a stored value (host.ts snapshot) and as
// LaTeX the entry line reads back (ElementTex), and the check of the store the grid built from them (checkStore): a
// matrix of the same size, no other store, every element but the edited one as it was.
// G937: what is drawn is drawn as Home's row draws it (shownText.ts: in DEG, `tan(x)` for the stored `tan(pi/180*x)`);
// the stored text stays radian (`typed`), and the grid stores an untouched element by it, never by what is drawn.
// Runs in the worker in Home's mode (host.ts matrices); the client is calc/matrices.ts.
import { dropAngleFactor } from "./angles.ts";
import type { GiacParse, GiacValue } from "./bridge.ts";
import { ZERO_VALUE, type ComplexValue } from "./format.ts";
import { floatsAsEvalf } from "./homeEval.ts";
import { lostNumber, type NoValue } from "./novalue.ts";
import { shownOf } from "./shownText.ts";
import { mapNumbers, typedFromPrinted, unquote } from "./giacPrint.ts";
import { DECIMAL_EMARK, decimalLatex } from "./decimalLatex.ts";
import { DOUBLE_DIGITS, floatsAtDigits, floatsShown, hasFloat, partValue, valuePrecision, withDigits, type Giac } from "./numeric.ts";
import type { ValueFacts } from "./types.ts";
import { exactFacts, unchecked } from "./trust.ts";

/** A cell of the grid: a number with its facts, or Giac's text of an element that is not one (`unchecked`: it holds a
 *  float). */
export type MatrixCell = { readonly value: ComplexValue; readonly facts: ValueFacts } | { readonly text: string; readonly unchecked?: true };

/** A name that holds a matrix, its size, and (when asked for) its elements row by row. */
export interface MatrixRead {
  readonly name: string;
  readonly rows: number;
  readonly cols: number;
  readonly cells?: readonly MatrixCell[];
  /** R189 (asked for as `cells: "typed"`): its elements row by row as typed Giac text, as the log keeps a value. */
  readonly typed?: readonly string[];
  /** R189 (with `typed`): each element as LaTeX for the entry line. */
  readonly latex?: readonly ElementTex[];
  /** R189 (with `typed`, when a store was given to check): what checkStore found. */
  readonly candidate?: Candidate;
}

/** R189: an element as LaTeX: `tex` our own (a number) or Giac's latex() (`giac`: for the tidy path, render/tidy.ts);
 *  `float`: it holds a float, which the line writes in approx() (the parser reads a typed decimal exactly). */
export interface ElementTex {
  readonly tex: string;
  readonly giac?: true;
  readonly float?: true;
}

/** R189: the grid's store checked before it is sent. `ok`: its value's size and elements as typed text (as `typed`; R190:
 *  the grid compares the size with the one it meant, as a new row or column changes it); else why not: "store" it stores
 *  into another name or purges one (a cell `a:=5`), "shape" its value is not a matrix (a cell `M` or `[1,2]` makes a
 *  ragged list), "value" an element is Giac's undef (a cell `0^0`), `words` Home's for it (G937). */
export type Candidate = { readonly ok: true; readonly rows: number; readonly cols: number; readonly typed: readonly string[] } | { readonly ok: false; readonly why: "store" | "shape" } | { readonly ok: false; readonly why: "value"; readonly words: string };

/** R189: the store to check (`name:=[[…]]`, the parser's text of the grid's line), bridge-2's parse and Home's words for
 *  no value (G937; passed in: they are the i18n table's). */
export interface StoreCheck {
  readonly store: string;
  readonly parse: (text: string) => GiacParse;
  readonly words: (why: NoValue) => string;
}

const EXACT: ValueFacts = exactFacts();
const UNCHECKED: ValueFacts = unchecked();

/** The names of `names` (the definitions log's variables) that hold a matrix, in that order, with their sizes; `cells`:
 *  with their elements too (`"typed"`: as typed text, R189). `giac` in Home's mode, its Digits the display digits `digits`,
 *  drawn in the angle mode `angle`. */
export function readMatrices(giac: Giac, names: readonly string[], digits: number, angle: "rad" | "deg", cells: boolean | "typed", check?: StoreCheck): MatrixRead[] {
  const P = valuePrecision(digits);
  return names.flatMap((name) => {
    // the elements printed at P, so a float keeps its digits for its value
    const v = withDigits(giac, P, digits, () => giac.value(name, []));
    const [rows, cols] = v.kind === "matrix" ? (v.shape ?? []) : [];
    if (!rows || !cols) return [];
    if (!cells) return [{ name, rows, cols }];
    if (cells === "typed") {
      const pv = withDigits(giac, DOUBLE_DIGITS, digits, () => giac.value(name, []));
      const p = pv.elements;
      if (!p || p.length !== rows * cols) return [];
      const latex = withDigits(giac, DOUBLE_DIGITS, digits, () => p.map((_, k) => elementTex(giac, pv, k, angle)));
      const candidate = check ? checkStore(giac, check, name, digits) : undefined;
      return [{ name, rows, cols, typed: p.map(typedText), latex, ...(candidate ? { candidate } : {}) }];
    }
    const read = cellsOf(giac, v, P, digits, angle);
    return read && read.length === rows * cols ? [{ name, rows, cols, cells: read }] : [];
  });
}

/** R189: a printed element as host.ts snapshot types it: each float as `evalf(<exact>,k)` (floatsAsEvalf), a string as
 *  typed text (typedFromPrinted). */
function typedText(t: string): string {
  return typedFromPrinted(hasFloat(t) ? floatsAsEvalf(t) : t);
}

/** R189: element `k` of `v` (bridge-3's value, printed at DOUBLE_DIGITS as host.ts snapshot prints a stored value) as
 *  the entry line types it, its kind from the bridge (R189f1, P20: never read from the printed text): an integer or a
 *  rational from its exact pair (a frac with its sign before it), a float as its decimal with the exponent after the
 *  mark ᴇ (engine/decimalLatex.ts, the Solve app's rule; Giac's latex() writes `\mathrm{-3}` and `1.5e-20`, which the
 *  parser does not read), any other element through Giac's latex() with the degree factor dropped (as homeEval.ts latexShown draws it),
 *  in DEG as a DEG engine prints it (G937, shownText.ts: `cos(40)` for the stored `cos(2*pi/9)`, so the line reads it back),
 *  and each float literal's exponent after the mark (R308: `1.5e-20+2.0\cdot i`, which the parser read as the letter e
 *  minus 20, is `1.5\emark-20+2.0\cdot i`). */
export function elementTex(giac: Giac, v: GiacValue, k: number, angle: "rad" | "deg" = "rad"): ElementTex {
  const text = v.elements?.[k] ?? "";
  const q = v.exact?.[k];
  if (q) {
    const [num, den] = q;
    const neg = num.startsWith("-") ? "-" : "";
    return { tex: den === "1" ? num : `${neg}\\frac{${num.slice(neg.length)}}{${den}}` };
  }
  if (v.kinds?.[k] === "float") return { tex: decimalLatex(text), float: true };
  const plain = dropAngleFactor(text, "printed");
  const tex = unquote(giac.eval(`latex(quote(${shownOf(giac, plain, angle).deg ?? plain}))`));
  return hasFloat(text) ? { tex: exponentsMarked(tex), giac: true, float: true } : { tex, giac: true };
}

/** R308: every number literal of Giac's LaTeX `tex` that has an exponent (`1.5e-20`, `1.5e+20`, `3e-05`) with the
 *  exponent after the mark ᴇ as the exponent key types it (`1.5\emark-20`, `1.5\emark20`, `3\emark-5`); the rest as it is
 *  (the names, a \command, are not number literals: mapNumbers skips them). */
function exponentsMarked(tex: string): string {
  return mapNumbers(tex, (mant, exp) => (exp ? `${mant}${DECIMAL_EMARK}${parseInt(exp.slice(1), 10)}` : null), "printed");
}

/** R189: the grid's store `check.store` for `name`: no store but into `name` and no purge (bridge-2, not evaluated),
 *  then its value (not stored) a matrix with no undef element, its size and elements as typed text. */
function checkStore(giac: Giac, check: StoreCheck, name: string, digits: number): Candidate {
  const head = `${name}:=`;
  const p = check.parse(check.store);
  if (!check.store.startsWith(head) || !p.ok || p.top.join(",") !== name || p.targets.some((t) => t !== name) || p.heads.includes("purge")) return { ok: false, why: "store" };
  const rhs = check.store.slice(head.length);
  const v = withDigits(giac, DOUBLE_DIGITS, digits, () => giac.value(rhs, []));
  // G937: Home's words for no value (an undef element, which may collapse the whole to [undef])
  if (v.kind === "undef" || v.elements?.includes("undef")) {
    const why = lostNumber(giac, "pasfl", rhs, v.text, () => false, 0, () => false) ?? "noValue";
    return { ok: false, why: "value", words: check.words(why) };
  }
  const [r, c] = v.kind === "matrix" ? (v.shape ?? []) : [];
  if (!r || !c || v.elements?.length !== r * c) return { ok: false, why: "shape" };
  return { ok: true, rows: r, cols: c, typed: v.elements.map(typedText) };
}

function cellsOf(giac: Giac, v: GiacValue, P: number, digits: number, angle: "rad" | "deg"): MatrixCell[] | null {
  const { elements, kinds } = v;
  if (!elements || !kinds || kinds.length !== elements.length) return null;
  return elements.map((text, k) => {
    const q = v.exact?.[k];
    if (q) return { value: { re: partValue(`${q[0]}/${q[1]}`, P) ?? ZERO_VALUE, im: ZERO_VALUE }, facts: EXACT };
    const kind = kinds[k];
    if (kind === "float" || kind === "complex") {
      const at = withDigits(giac, P, digits, () => giac.value(text, [P])).at?.[String(P)]?.[0];
      const re = at && partValue(at[0], P);
      const im = at && partValue(at[1], P);
      if (re && im) return { value: { re, im }, facts: hasFloat(text) ? UNCHECKED : EXACT };
    }
    if (!hasFloat(text)) return { text: shownOf(giac, text, angle).shown };
    // as Home's symbolic path (homeEval.ts): its floats at the display digits, in Giac's order of them (x+1.414)
    const shown = floatsShown(giac, text, digits, "pasfl") ?? floatsAtDigits(giac, text, digits);
    giac.eval("purge(pasfl)");
    return { text: shownOf(giac, shown, angle).shown, unchecked: true };
  });
}
