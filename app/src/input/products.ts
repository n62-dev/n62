// SPDX-License-Identifier: GPL-3.0-or-later
// R354 (K7, the owner 2026-11-16): names entered apart are a product, and the line shows it. MathLive draws `ab` as one
// italic run and `F1(2.5)` as a call of F1, so a row and Copy put a dot where the parser multiplies two names, or a name
// and a digit after it. Read off the parser's own tokens (tokenize.ts) and its table of Greek names, never a second reader;
// the stored LaTeX is never changed (drawLatex is for drawing only). products.test.ts checks the parser agrees.
import { BASE_PREFIX, GREEK } from "./parseTables.ts";
import { tokenize, type Tok } from "./tokenize.ts";

/** One product of names: the left name starts at `from`, the gap is at `at` (where the left name ends), the right name or
 *  number ends at `to`; offsets into the LaTeX. */
export interface ProductGap {
  from: number;
  at: number;
  to: number;
}

/** Commands whose brace groups are no names to read: a name entered as one (`\operatorname{\Delta T}`), upright text, an
 *  environment's name, and the chips, by how many groups each skips (`\class` and `\htmlStyle` skip their first only). */
const SKIP: Readonly<Record<string, number>> = {
  operatorname: 1, mathrm: 1, mathit: 1, mathbf: 1, text: 1, textrm: 1, begin: 1, end: 1, ansv: 1, class: 1, htmlStyle: 1,
  res: 2, const: 2, unit: 2, pfx: 2,
};

/** R358: the group of a free word, `{RATE}` (MathLive may write `{\mathrm{RATE}}`): Latin letters and digits, a letter first. */
const WORD = /^\{(?:\\mathrm\{[A-Za-z][A-Za-z0-9]*\}|[A-Za-z][A-Za-z0-9]*)\}$/;
/** R358: a free word's name, as the field draws it (`\operatorname{\mathrm{RATE}}` is RATE); undefined for any other LaTeX. */
export const wordName = (s: string): string | undefined => (s.startsWith("\\operatorname") && WORD.test(s.slice(13)) ? s.slice(13).replace(/\\mathrm|[{}]/g, "") : undefined);

const isLetter = (t: Tok | undefined): boolean => t?.t === "ch" && /^[A-Za-z]$/.test(t.v);
const isCh = (t: Tok | undefined, v: string): boolean => t?.t === "ch" && t.v === v;

/** The index after the `{…}` group of tokens that opens at `k` (a `{`); `k` when there is none. */
function skipGroup(toks: readonly Tok[], k: number): number {
  if (!isCh(toks[k], "{")) return k;
  let depth = 0;
  for (let j = k; j < toks.length; j++) {
    if (isCh(toks[j], "{")) depth++;
    else if (isCh(toks[j], "}") && --depth === 0) return j + 1;
  }
  return toks.length;
}

/** The index after the number at `k`: past a base literal's prefix and digits (`0xFF`, parseValues.ts baseLiteral), whose
 *  letters are no names. */
function baseEnd(toks: readonly Tok[], k: number): number {
  const p = toks[k + 1];
  const base = toks[k]?.v === "0" && p?.t === "ch" ? BASE_PREFIX[p.v.toLowerCase()] : undefined;
  const digit = (t: Tok | undefined): boolean => t?.t === "num" || (base === 16 && t?.t === "ch" && /^[A-Fa-f]$/.test(t.v));
  if (!base || !digit(toks[k + 2])) return k + 1;
  let j = k + 2;
  while (digit(toks[j])) j++;
  return j;
}

/**
 * The places where the parser multiplies two names side by side (`ab`, `x_{1}y`, `\Delta T`, `\mu\Omega`), or a name and a
 * number after it (`F1`): letters and the Greek names, each with its subscript. A name before a bracket (`x(2)`, a call or
 * a product), a number before a name (`2x`), a function's name (`\sin x`), a name entered as one (`\operatorname{…}`; R358: a free word
 * is a name before what follows it, `\operatorname{RATE}x`), a
 * chip, a base literal's letters (`0xFF`) and the differential of an integral or derivative (`dx`) are none. A LaTeX the tokenizer refuses has none.
 */
export function productGaps(latex: string): ProductGap[] {
  const spans: [number, number][] = [];
  let toks: Tok[];
  try {
    toks = tokenize(latex, spans);
  } catch {
    return [];
  }
  const out: ProductGap[] = [];
  let left: { from: number; at: number } | null = null; // the name just read, while nothing else came after it
  let integral = false;
  for (let k = 0; k < toks.length; ) {
    const t = toks[k] as Tok;
    const [start, end] = spans[k] ?? [0, 0];
    if (t.t === "cmd" && Object.hasOwn(SKIP, t.v)) {
      const g = k + 1;
      k++;
      for (let n = 0; n < (SKIP[t.v] as number); n++) k = skipGroup(toks, k);
      // R358: a free word (`\operatorname{RATE}`, the Alpha lock's, Vars') is a name before what follows it (RATE·x); the
      // logic words never come here (tokenize.ts reads them as operators)
      left = t.v === "operatorname" && WORD.test(latex.slice(spans[g]?.[0] ?? 0, spans[k - 1]?.[1] ?? 0)) ? { from: start, at: spans[k - 1]?.[1] ?? end } : null;
      continue;
    }
    if (t.t === "cmd" && t.v === "int") integral = true;
    // the d of an integral's dx (parse.ts diffLen) or of a derivative's {dx} (parseCalculus.ts tryDerivative): no name
    if (isCh(t, "d") && isLetter(toks[k + 1]) && (integral || isCh(toks[k - 1], "{"))) {
      k += 2;
      left = null;
      continue;
    }
    if (t.t === "num") {
      if (left) out.push({ ...left, to: end });
      left = null;
      k = baseEnd(toks, k);
      continue;
    }
    if (!isLetter(t) && !(t.t === "cmd" && Object.hasOwn(GREEK, t.v))) {
      left = null;
      k++;
      continue;
    }
    // a name: its subscript goes with it (parse.ts symbol)
    k++;
    let at = end;
    if (isCh(toks[k], "_")) {
      const sub = toks[k + 1];
      if (isCh(sub, "{")) {
        const after = skipGroup(toks, k + 1);
        at = spans[after - 1]?.[1] ?? at;
        k = after;
      } else if (sub && (sub.t === "num" || sub.t === "ch")) {
        const [s0, s1] = spans[k + 1] ?? [at, at];
        k += 2;
        if (sub.t === "num" && sub.v.length > 1) {
          // `x_12` is x_1 times 2 (parse.ts shortText takes one digit)
          if (left) out.push({ ...left, to: s0 + 1 });
          out.push({ from: start, at: s0 + 1, to: s1 });
          left = null;
          continue;
        }
        at = s1;
      }
    }
    if (left) out.push({ ...left, to: at });
    left = { from: start, at };
  }
  return out;
}

/** The product's dot as a row draws it (render/macros.ts PRODUCT_MACRO). */
const PRODUCT_DOT = "\\impprod";

/** `latex` with the dot macro at each of its products of names (productGaps), for drawing only. */
export function drawLatex(latex: string, dot = `${PRODUCT_DOT} `): string {
  let out = latex;
  for (const g of productGaps(latex).reverse()) out = out.slice(0, g.at) + dot + out.slice(g.at);
  return out;
}
