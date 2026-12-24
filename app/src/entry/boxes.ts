// SPDX-License-Identifier: GPL-3.0-or-later
// The box model (docs/04 5.5, one box model; R43 moved it here from delete.ts; R943): every structure on the line is
// described here, as its boxes (offsets), its marks and where a box starts and ends: fractions, roots, lim, Σ, Π, ∫,
// tables, log base, EQ, par, DMS and evaluate-at (boxTemplate), and bracket pairs, named pairs and powers (nodeAt, the
// last section). ⌫ and Del (delete.ts), the cursor's stops and ▶ (stops.ts) read "a box" from here, so it is written once. Each section notes how MathLive keeps a template and what its own delete does with
// it; delete.ts does points 2-5 of "⌫ and Del keep a template whole" instead. Loaded with MathLive, outside the start
// chunk. Public MathLive API only: offsets and `getElementInfo`. Plain TS.
//
// How MathLive numbers a line: offset o is the cursor position after atom o. An atom's parts (a pair's body, a
// script's branches) come before the atom itself, one level deeper, and each branch starts with an empty sentinel.
// So in `5\sin\left(23\right)` the offsets are 0 (line start), 1 `5`, 2 `\sin`, 3 (body start), 4 `2`, 5 `3`,
// 6 the pair.
import type { MathfieldElement } from "mathlive";
import { numberRunStart } from "./numberRun.ts";

type Field = Pick<MathfieldElement, "getElementInfo" | "lastOffset">;

export const PLACEHOLDER = "\\placeholder{}";
/**
 * A function name a key inserts together with its pair: the name goes with the brackets. The infix words (INFIX) match
 * too, so read a name with `isName`.
 */
const NAME =
  /^\\(?:operatorname\{(?:\\mathrm\{[^{}]*\}|[^{}]*)\}|(?:arc)?(?:sin|cos|tan|cot|sec|csc)h?|ln|log|lg|exp|lim|sum|prod|det|gcd|lcm|max|min|arg|Re|Im)(?![A-Za-z])/;
/** A name whose parts are letters, not boxes. */
export const LETTERS = /^\\(?:operatorname|mathrm)\{/;
/** The marks between a template's boxes (evaluate-at, lim, Σ, Π): part of the template, never content. */
export const MARK = /^(?:=|\\to)$/;
/** lim, Σ, Π and ∫: an operator whose bounds are its scripts (R26f). */
const BIGOP = /^\\(?:lim|sum|prod|int)(?![A-Za-z])/;
const INT = /^\\int(?![A-Za-z])/;
/** ∫'s marks before its variable: a thin space and an upright d. */
export const THIN = "\\,";
export const DIFF = "\\mathrm{d}";
/** A matrix, a vector or piecewise: a table whose cells are its boxes (R26g). */
const ARRAY = /^\\begin\{(?:[pbvBV]?matrix|cases)\}/;
/** Piecewise's mark at the start of each condition cell: the letters of `\text{if }`. */
const IF_MARK = ["\\text{i}", "\\text{f}", "\\text{ }"];
/** A log with a base: the name's subscript is the base box (R26h). */
export const LOG_BASE = /^\\(?:log|ln)_/;
/** EQ's name: a comma splits its bracket into two boxes (R26h). */
const EQ_NAME = /^\\operatorname\{(?:\\mathrm\{EQ\}|EQ)\}$/;
/** par's name (∥, R323): its bracket is split in two boxes by the comma, or by `;` with the decimal comma (R942). */
const PAR_NAME = /^\\operatorname\{(?:\\mathrm\{par\}|par)\}$/;
/** True if the atom's latex `l` is the name of EQ or par: a call whose bracket holds two boxes. */
const isTwoBoxName = (l: string): boolean => EQ_NAME.test(l) || PAR_NAME.test(l);
/**
 * The words of Shift + 6 that stand between their operands (R117): AND, OR and XOR. They are no function and own no pair
 * (spec/keyboard.yaml `relations` inserts them alone), so a bracket typed after one is a plain pair. NOT and EQ are calls.
 */
const INFIX = ["AND", "OR", "XOR"];
const INFIX_WORD = new RegExp(`^\\\\operatorname\\{(?:\\\\mathrm\\{(?:${INFIX.join("|")})\\}|(?:${INFIX.join("|")}))\\}$`);
/** True if the atom's latex `l` is AND, OR or XOR (R117). */
export const isInfixWord = (l: string): boolean => INFIX_WORD.test(l);
/** True if the atom's latex `l` is an operator, a relation or an argument separator, or a box's start (""): it ends a term (R277). */
export const isOperator = (l: string): boolean => /^(?:|[-+=<>,;:]|\\(?:times|div|cdot|pm|mp|lt|gt|le|leq|ge|geq|ne|neq|to))$/.test(l);
/** True if the atom's latex `l` is a function name that owns the pair after it: no infix word (R117). */
export const isName = (l: string): boolean => NAME.test(l) && !INFIX_WORD.test(l);
/** DMS's marks: degrees ° minutes ′ seconds ″ (R26h). */
const DEG = "\\degree";
const MIN = "\\prime";
const SEC = "\\doubleprime";
/** What stands before a ° without being its degrees: a box's start, an operator, a relation, another mark. */
const NOT_DEGREES = (l: string): boolean => isOperator(l) || /^\\(?:degree|prime|doubleprime)$/.test(l);

/**
 * A single digit or point atom: part of a number. A decimal comma is a group atom with parts of its own, so a walk back
 * over a number is numberRunStart's (numberRun.ts), never a loop over this.
 */
export const isNumberPart = (l: string): boolean => /^[\d.]$/.test(l);

// ---- fractions and roots (R26e, F18) -------------------------------------------------------------------------------
// MathLive keeps a fraction or a root as one atom whose boxes (branches) come before it, one level deeper, each from
// its empty sentinel: `5\frac{2}{3}` is 1 `5`, 2 (numerator), 3 `2`, 4 (denominator), 5 `3`, 6 the fraction; an index
// comes before the radicand. Its own delete removes an emptied box (`\sqrt[3]{8}` minus the 3 is `\sqrt8`), joins
// the parts at the start of a denominator, leaves a root at the start of its index, and deletes ∂ marks alone.
// Points 2-5 of "⌫ and Del keep a template whole" instead, for ÷ and a b/c, √, ⁿ√, ∂ (its ∂ marks start its boxes)
// and the mixed number (its whole part, the digits or □ right before `\tfrac`, is its first box).

/**
 * One box, as positions: `from` its sentinel (or the mark or atom it starts after: lim's →, the = of Σ and Π, ∫'s
 * operator and d), `s` where its content starts (after a ∂ mark or piecewise's `if`), `e` its last offset.
 */
export interface Box {
  from: number;
  s: number;
  e: number;
  /** False where the box has no left edge: a power's base, a mixed number's whole part, DMS's degrees (they are the line's own atoms). */
  edge?: false;
}

/** A fraction, a root, lim, Σ, Π, ∫ or a table with its boxes, as offsets. */
export interface BoxTemplate {
  /** The position before the template and the offset of its atom: the range that holds all of it. */
  start: number;
  end: number;
  boxes: Box[];
  /**
   * The main box (R944, one role): the box whose content stays when the template goes with no value in its other boxes
   * (a fraction's numerator, a mixed number's whole part, DMS's degrees, ⁿ√'s radicand, a body, EQ's and par's a, a power's
   * base); none for a table, eˣ and 10ˣ.
   */
  main?: number;
  /**
   * Positions inside the template that are no box (lim's between its scripts and its bracket, ∫'s between `\,` and
   * d), each with the index of the box before it: ⌫ there steps to the end of that box, Del to the start of the next.
   */
  gaps?: Map<number, number>;
  /**
   * ∫: its last box, the variable, ends on the line with nothing to close it. Del at its end with more on the line
   * after it acts on what follows, as after any template; at the end of the line it is the end of the last box.
   */
  open?: boolean;
}

const DIGIT = /^\d$/;

/**
 * The fraction, root, lim, Σ, Π, ∫, table, log base, EQ, DMS or evaluate-at whose atom is at `q` (for lim, Σ, Π, the
 * log base, EQ and evaluate-at, also their bracket's; for EQ its name's; for evaluate-at its subscript's; for DMS its
 * ″), or undefined.
 */
export function boxTemplate(mf: Field, q: number): BoxTemplate | undefined {
  if (q < 1 || q > mf.lastOffset) return undefined;
  const l = latexAt(mf, q);
  if (BIGOP.test(l)) return bigOp(mf, q);
  if (ARRAY.test(l)) return table(mf, q);
  if (LOG_BASE.test(l)) return logBase(mf, q);
  if (l === SEC) return dmsEndingAt(mf, q);
  if (isTwoBoxName(l)) {
    const p = pairAfter(mf, q);
    return p === undefined ? undefined : equation(mf, q, p);
  }
  if (l.startsWith("_")) {
    const p = atomStart(mf, q);
    return p > 0 && isEvalPair(mf, p) ? evalAt(mf, p) : undefined;
  }
  if (isPair(mf, q)) {
    if (isEvalPair(mf, q)) return evalAt(mf, q);
    const x = atomStart(mf, q);
    if (x < 1 || depthAt(mf, x) !== depthAt(mf, q)) return undefined;
    const xl = latexAt(mf, x);
    const t = LOG_BASE.test(xl) ? logBase(mf, x) : isTwoBoxName(xl) ? equation(mf, x, q) : bigOp(mf, x);
    return t?.end === q ? t : undefined;
  }
  if (!/^\\(?:t?frac|sqrt)(?![A-Za-z])/.test(l)) return undefined;
  const d = depthAt(mf, q);
  const a = atomStart(mf, q);
  const sentinels: number[] = [];
  for (let o = a + 1; o < q; o++) if (depthAt(mf, o) === d + 1 && latexAt(mf, o) === "") sentinels.push(o);
  if (sentinels.length === 0) return undefined;
  const boxes = sentinels.map((s, i) => ({ from: s, s, e: (sentinels[i + 1] ?? q) - 1 }));
  const t = { start: a, end: q, boxes };
  if (l.startsWith("\\sqrt")) return { ...t, main: boxes.length - 1 }; // (ⁿ√'s index comes first, the radicand is the main box)
  // ∂: both parts start with the mark, which belongs to the template
  if (boxes.length === 2 && boxes.every((b) => b.e > b.s && latexAt(mf, b.s + 1) === "\\partial")) {
    for (const b of boxes) b.s += 1;
    return { ...t, main: 0 };
  }
  if (l.startsWith("\\tfrac")) {
    // the mixed number's whole part: a □, or the digits before the fraction
    let s = a;
    if (latexAt(mf, a) === PLACEHOLDER) s = a - 1;
    else while (s > 0 && depthAt(mf, s) === d && DIGIT.test(latexAt(mf, s))) s--;
    // (no whole part at all, as when a mixed number went in on another's □: its whole box is empty, of no width)
    return { start: s, end: q, boxes: [{ from: s, s, e: a, edge: false }, ...boxes], main: 0 };
  }
  return { ...t, main: 0 };
}

/** The template owning the box sentinel at `o` (the first atom after it that sits higher up). */
export function ownerOf(mf: Field, o: number): BoxTemplate | undefined {
  const d = depthAt(mf, o);
  if (d === 0 || latexAt(mf, o) !== "") return undefined;
  let q = o + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) >= d) q++;
  const t = boxTemplate(mf, q);
  return t?.boxes.some((b) => b.from === o) ? t : undefined;
}

/**
 * The template with a box that holds position `c` (the innermost), and that box's index; `gap` when `c` is one of the
 * template's positions that are no box (`k` is then the box before it). `onLine`: a collapsed ⌫, for which the start of
 * DMS's typed degrees is a place on the line, not in the template (its first box has no left edge; as a mixed number's
 * whole part).
 */
export function locate(mf: Field, c: number, onLine: boolean): { t: BoxTemplate; k: number; gap?: true } | undefined {
  const d = depthAt(mf, c);
  // a mixed number's whole part, on the template's own level: the digits or □ after c, then the fraction
  let o = c + 1;
  while (o <= mf.lastOffset && depthAt(mf, o) === d && (DIGIT.test(latexAt(mf, o)) || latexAt(mf, o) === PLACEHOLDER)) o++;
  const m = o <= mf.lastOffset && depthAt(mf, o) === d + 1 ? ownerOf(mf, o) : undefined;
  const w = m?.boxes[0]?.edge === false ? m.boxes[0] : undefined;
  if (m && w && c >= w.from && c <= w.e) return { t: m, k: 0 };
  // a gap of lim, Σ, Π or evaluate-at, ∫'s integrand or variable, a box of DMS: on c's own level
  const op = onLevel(mf, c, onLine);
  if (op) return op;
  // the box below the line: its sentinel is the nearest offset at or before c on c's level
  if (d === 0) return undefined;
  o = c;
  while (o > 0 && !(depthAt(mf, o) === d && latexAt(mf, o) === "")) o--;
  const t = ownerOf(mf, o);
  const k = t ? t.boxes.findIndex((b) => c >= b.from && c <= b.e) : -1;
  return t && k >= 0 ? { t, k } : undefined;
}

/**
 * True if position `o` starts a box: its sentinel, the ∂ mark that opens a box of ∂, the → or = of lim, Σ, Π and
 * evaluate-at, EQ's comma, ∫'s operator and d (its integrand and its variable start right after them, on the line
 * itself), DMS's ° and ′. DMS's degrees have no mark at their start: isDegrees.
 */
export function startsBox(mf: Field, o: number): boolean {
  const d = depthAt(mf, o);
  const l = latexAt(mf, o);
  if (d > 0 && (l === "" || boxMark(mf, o))) return true;
  if (d > 0 && l === "\\partial" && latexAt(mf, o - 1) === "" && depthAt(mf, o - 1) === d) return true;
  if (d > 0 && ifMarkEnd(mf, o)) return true;
  // DMS: its ° and ′ start the minutes and the seconds (its degrees: isDegrees)
  if ((l === DEG || l === MIN) && dmsMark(mf, o)) return true;
  return INT.test(l) || l === DIFF;
}

export const boxEmpty = (mf: Field, b: Box): boolean => b.e === b.s || (b.e === b.s + 1 && latexAt(mf, b.e) === PLACEHOLDER);

// ---- matrices, vectors and piecewise (R26g, F20) ----------------------------------------------------------------------
// MathLive keeps a table as one atom whose cells are its branches, before it and one level deeper, in reading order
// (row by row), each from its empty sentinel: `5\begin{pmatrix}2 & □\\ □ & □\end{pmatrix}` is 1 `5`, 2 (cell 1), 3 `2`,
// 4 (cell 2), 5 □, 6 (cell 3), 7 □, 8 (cell 4), 9 □, 10 the table. Piecewise's condition cells start with the three
// letters of `\text{if }`, the template's mark. Its own delete removes the □ of an emptied cell (a cell with nothing in
// it, then stuck), does nothing at the start of a cell (only a multiline array's row goes, through `deleteRow`), and
// deletes a filled table whole from right after it. Points 2-5 of "⌫ and Del keep a template whole" instead, through
// deleteAtBoxes: every cell is a box, none is the main one (a filled table is selected first), and no row is removed:
// the table keeps the shape its key gave it (the brief's default; G2 item 51 to confirm).

/** The table whose atom is at `q`: one box per cell, a condition's from after its `if` mark. */
function table(mf: Field, q: number): BoxTemplate | undefined {
  const d = depthAt(mf, q);
  const a = atomStart(mf, q);
  const sentinels: number[] = [];
  for (let o = a + 1; o < q; o++) if (depthAt(mf, o) === d + 1 && latexAt(mf, o) === "") sentinels.push(o);
  if (sentinels.length === 0) return undefined;
  const boxes = sentinels.map((f, i) => {
    const e = (sentinels[i + 1] ?? q) - 1;
    const s = f + IF_MARK.length <= e && ifMarkEnd(mf, f + IF_MARK.length) ? f + IF_MARK.length : f;
    return { from: f, s, e };
  });
  return { start: a, end: q, boxes };
}

/** True if `o` is the last letter of piecewise's `if` mark, right after a cell's sentinel. */
function ifMarkEnd(mf: Field, o: number): boolean {
  const n = IF_MARK.length;
  const d = depthAt(mf, o);
  if (o - n < 0 || latexAt(mf, o - n) !== "" || depthAt(mf, o - n) !== d) return false;
  return IF_MARK.every((m, i) => latexAt(mf, o - n + 1 + i) === m && depthAt(mf, o - n + 1 + i) === d);
}

// ---- lim, Σ, Π and ∫ (R26f, F19) -----------------------------------------------------------------------------------
// MathLive keeps their bounds as the script branches of one operator atom, before it and one level deeper:
// `\lim_{x\to0}\left(2\right)` is 1 (the script's sentinel), 2 `x`, 3 `\to`, 4 `0`, 5 the operator, 6 (the body), 7 `2`,
// 8 the pair. A branch holds two boxes when a mark splits it (lim's →, the = of Σ and Π). lim, Σ and Π end with their
// bracket body, the main box. ∫'s integrand and variable are on the operator's own level: the integrand runs from the
// operator to its `\,` and d, and the variable is the one atom after the d. Its own delete removes an emptied bound,
// steps out in front of the operator at the start of a bound, and deletes the marks alone. Points 2-5 of "⌫ and Del
// keep a template whole" instead, through deleteAtBoxes, with two positions that are no box (gaps): between lim's (Σ's,
// Π's) scripts and its bracket, and between ∫'s `\,` and d, where ◀ and ▶ stop today (F23, R27b).

/** The lim, Σ, Π or ∫ whose operator atom is at `x`, or undefined (a ∫ that lost its d, a lim without its bracket). */
function bigOp(mf: Field, x: number): BoxTemplate | undefined {
  const l = latexAt(mf, x);
  if (!BIGOP.test(l)) return undefined;
  const d = depthAt(mf, x);
  const start = atomStart(mf, x);
  // the bounds: each branch from its sentinel, split at its first mark
  const froms: number[] = [];
  let marked = false;
  for (let o = start + 1; o < x; o++) {
    if (depthAt(mf, o) !== d + 1) continue;
    const lo = latexAt(mf, o);
    if (lo === "") {
      froms.push(o);
      marked = false;
    } else if (!marked && MARK.test(lo)) {
      froms.push(o);
      marked = true;
    }
  }
  const boxes: Box[] = froms.map((f, i) => ({ from: f, s: f, e: (froms[i + 1] ?? x) - 1 }));
  const gaps = new Map<number, number>();
  if (INT.test(l)) {
    const m = diffOf(mf, x);
    if (m === undefined) return undefined;
    const thin = m - 1 > x && latexAt(mf, m - 1) === THIN ? m - 1 : m;
    boxes.push({ from: x, s: x, e: thin - 1 });
    const main = boxes.length - 1;
    if (thin < m) gaps.set(thin, main);
    // the variable: the one atom after d, with no parts (□ or a letter)
    const v = m + 1;
    const e = v <= mf.lastOffset && depthAt(mf, v) === d && atomStart(mf, v) === m && !BIGOP.test(latexAt(mf, v)) ? v : m;
    boxes.push({ from: m, s: m, e });
    return { start, end: e, boxes, main, gaps, open: true };
  }
  let p = x + 1;
  while (p <= mf.lastOffset && depthAt(mf, p) > d) p++;
  if (p > mf.lastOffset || !isPair(mf, p) || atomStart(mf, p) !== x) return undefined;
  if (boxes.length > 0) gaps.set(x, boxes.length - 1);
  boxes.push({ from: x + 1, s: x + 1, e: p - 1 });
  return { start, end: p, boxes, main: boxes.length - 1, gaps };
}

/** The d of the ∫ at `x`: the first one on its level that no ∫ inside its integrand takes, within its box. */
function diffOf(mf: Field, x: number): number | undefined {
  const d = depthAt(mf, x);
  let open = 0;
  for (let o = x + 1; o <= mf.lastOffset; o++) {
    const od = depthAt(mf, o);
    if (od < d) return undefined;
    if (od > d) continue;
    const l = latexAt(mf, o);
    if (l === "") return undefined; // the next box of the template the ∫ stands in
    if (INT.test(l)) open++;
    else if (l === DIFF) {
      if (open === 0) return o;
      open--;
    }
  }
  return undefined;
}

/**
 * The innermost template on c's level with a gap at `c` or a box there that holds it: lim, Σ, Π or ∫ (∫'s integrand and
 * variable), evaluate-at (its gap between the bar and the bounds), DMS (all its boxes; see locate for `onLine`).
 */
function onLevel(mf: Field, c: number, onLine: boolean): { t: BoxTemplate; k: number; gap?: true } | undefined {
  const d = depthAt(mf, c);
  let best: { t: BoxTemplate; k: number; gap?: true } | undefined;
  const consider = (t: BoxTemplate | undefined): void => {
    if (!t || (best && best.t.end - best.t.start <= t.end - t.start)) return;
    const g = t.gaps?.get(c);
    if (g !== undefined) best = { t, k: g, gap: true };
    else {
      const k = t.boxes.findIndex((b) => c >= b.from && c <= b.e);
      const first = t.boxes[0] as Box;
      if (k < 0 || (k === 0 && onLine && first.edge === false && c === first.s && !boxEmpty(mf, first))) return;
      best = { t, k };
    }
  };
  for (let x = 1; x <= mf.lastOffset; x++) {
    if (depthAt(mf, x) !== d) continue;
    const l = latexAt(mf, x);
    if (x <= c && BIGOP.test(l)) consider(bigOp(mf, x));
    else if (x === c && isEvalPair(mf, x)) consider(evalAt(mf, x));
    else if (l === DEG) consider(dmsAt(mf, x));
  }
  return best;
}

// ---- log base, EQ, par and evaluate-at (R26h, F21, R942) ----------------------------
// A log base is the subscript of the `\log_{…}` name, before it and one level deeper: `\log_{16}\left(□\right)` is
// 1 (the base's sentinel), 2 `1`, 3 `6`, 4 the name, 5 (the bracket's body), 6 □, 7 the pair; the bracket holds the
// main box (#0). EQ's bracket holds two boxes split by its first comma, a mark; par's (∥, R942) has EQ's shape, split by
// the first comma or `;` (the decimal comma's separator, R57), and its first box is the key's argument. Evaluate-at is a pair `\left.…\right|`
// (its body the main box) and a subscript atom right after it whose = splits it into the variable and the value:
// `\left.2\right|_{x=3}` is 1 (body), 2 `2`, 3 the pair, 4 (subscript), 5 `x`, 6 `=`, 7 `3`, 8 the subscript; position 3,
// between the bar and the subscript, is no box (a gap). MathLive's own delete removes the whole log on any ⌫ in its
// base, deletes the comma and the = as plain atoms and the □ as an atom (`EQ(,□)`, `_{x=}`), and leaves the subscript
// without its bar. Points 2-5 of "⌫ and Del keep a template whole" instead, through deleteAtBoxes.

/** The log with a base whose name atom is at `x`: the base, then the bracket's body (the main box). */
function logBase(mf: Field, x: number): BoxTemplate | undefined {
  const d = depthAt(mf, x);
  const start = atomStart(mf, x);
  if (start + 1 >= x || depthAt(mf, start + 1) !== d + 1) return undefined;
  const q = pairAfter(mf, x);
  if (q === undefined) return undefined;
  const boxes = [
    { from: start + 1, s: start + 1, e: x - 1 },
    { from: x + 1, s: x + 1, e: q - 1 },
  ];
  return { start, end: q, boxes, main: 1 };
}

/**
 * EQ or par with its name at `x` and its pair at `q`: two boxes, split by the first comma of the body (par: or `;`, the
 * decimal comma's separator, R57). par's first box is the key's argument (∥ after a value, R585) and its main box, as a
 * fraction's numerator: ⌫ at the start of the second box leaves the value (R942).
 */
function equation(mf: Field, x: number, q: number): BoxTemplate | undefined {
  const d = depthAt(mf, q);
  if (atomStart(mf, q) !== x) return undefined;
  const par = PAR_NAME.test(latexAt(mf, x));
  const body = x + 1;
  let comma = -1;
  for (let o = body + 1; o < q; o++) {
    if (depthAt(mf, o) === d + 1 && (latexAt(mf, o) === "," || (par && latexAt(mf, o) === ";"))) {
      comma = o;
      break;
    }
  }
  if (comma < 0) return undefined;
  const boxes = [
    { from: body, s: body, e: comma - 1 },
    { from: comma, s: comma, e: q - 1 },
  ];
  return { start: atomStart(mf, x), end: q, boxes, main: 0 };
}

const isEvalPair = (mf: Field, o: number): boolean => {
  const l = latexAt(mf, o);
  return l.startsWith("\\left.") && l.endsWith("\\right|");
};

/** Evaluate-at with its pair at `p`: the body, then the variable and the value of the subscript after it. */
function evalAt(mf: Field, p: number): BoxTemplate | undefined {
  const d = depthAt(mf, p);
  let s = p + 1;
  while (s <= mf.lastOffset && depthAt(mf, s) > d) s++;
  if (s === p + 1 || s > mf.lastOffset || depthAt(mf, s) !== d || !latexAt(mf, s).startsWith("_")) return undefined;
  if (atomStart(mf, s) !== p) return undefined;
  let eq = -1;
  for (let o = p + 2; o < s; o++) {
    if (depthAt(mf, o) === d + 1 && latexAt(mf, o) === "=") {
      eq = o;
      break;
    }
  }
  if (eq < 0) return undefined;
  const a = atomStart(mf, p);
  const boxes = [
    { from: a + 1, s: a + 1, e: p - 1 },
    { from: p + 1, s: p + 1, e: eq - 1 },
    { from: eq, s: eq, e: s - 1 },
  ];
  return { start: a, end: s, boxes, main: 0, gaps: new Map([[p, 0]]) };
}

/** The pair right after the atom at `x` (on its level), or undefined. */
export function pairAfter(mf: Field, x: number): number | undefined {
  const d = depthAt(mf, x);
  let q = x + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
  return q <= mf.lastOffset && depthAt(mf, q) === d && isPair(mf, q) && atomStart(mf, q) === x ? q : undefined;
}

/** The atom right after position `c` on its level (its parts skipped), or 0 when there is none. */
export function atomAfter(mf: Field, c: number): number {
  const d = depthAt(mf, c);
  let p = c + 1;
  while (p <= mf.lastOffset && depthAt(mf, p) > d) p++;
  return p <= mf.lastOffset && depthAt(mf, p) === d && atomStart(mf, p) === c ? p : 0;
}

// ---- DMS (R26h, F21) ------------------------------------------------------------------------------------------------
// DMS stands on the line itself, its marks plain atoms: `23\degree4\prime6\doubleprime` is 1 `2`, 2 `3`, 3 °, 4 `4`,
// 5 ′, 6 `6`, 7 ″. The minutes and the seconds lie between the marks. The degrees have no left edge: they are the
// number (or □) right before the °. The key takes a number typed before it as its degrees (`#@`, R27a: `5 DMS 2` is
// 5°2′), the box a #@ key took, as a mixed number's whole part.
// A DMS inserted on another's □ fills that box: `□°□′□″°□′□″` is a DMS whose degrees are a DMS. MathLive's own delete
// takes each mark and each □ as an atom (`°□′□″` on an empty line). Points 2-5 of "⌫ and Del keep a template whole"
// instead, through deleteAtBoxes: no box is the main one (as a table), and the start of typed degrees is a place on
// the line, not in the template (as a mixed number's whole part): ⌫ there deletes what stands before.

/** The DMS whose ° is at `x`: ° box ′ box ″ on one level, its degrees before the °; undefined for a lone mark. */
function dmsAt(mf: Field, x: number): BoxTemplate | undefined {
  if (latexAt(mf, x) !== DEG) return undefined;
  const d = depthAt(mf, x);
  let m = -1;
  for (let o = x + 1; o <= mf.lastOffset; o++) {
    const od = depthAt(mf, o);
    if (od < d) return undefined;
    if (od > d) continue;
    const l = latexAt(mf, o);
    if (l === "") return undefined; // the next box of the template the DMS stands in
    if (l === DEG) {
      const inner = dmsAt(mf, o); // a DMS in the minutes or the seconds
      if (inner) o = inner.end;
    } else if (l === MIN) {
      if (m >= 0) return undefined;
      m = o;
    } else if (l === SEC) {
      if (m < 0) return undefined;
      const first = degreesOf(mf, x);
      const boxes = [{ ...first, edge: false as const }, { from: x, s: x, e: m - 1 }, { from: m, s: m, e: o - 1 }];
      // the degrees are the key's argument (#@, R27a) and the main box: with no value in the others, ⌫ in another box keeps them
      return { start: first.s, end: o, boxes, main: 0 };
    }
  }
  return undefined;
}

/** The degrees box of the ° at `x`: a □, the digits before it, a whole DMS, or one other atom; empty after an operator. */
function degreesOf(mf: Field, x: number): Box {
  const b = x - 1;
  const l = latexAt(mf, b);
  const inner = l === SEC ? dmsEndingAt(mf, b) : undefined;
  if (inner) return { from: inner.start, s: inner.start, e: b };
  if (b < 1 || NOT_DEGREES(l)) return { from: b, s: b, e: b };
  if (l === PLACEHOLDER) return { from: b - 1, s: b - 1, e: b };
  const d = depthAt(mf, x);
  // the digits, points and decimal commas before the ° (R256f1: 3,5° takes 3,5 whole, as 3.5°)
  const i = numberRunStart(mf, b, d);
  if (i < b) return { from: i, s: i, e: b };
  const s = atomStart(mf, b);
  return { from: s, s, e: b };
}

/** The DMS whose ″ is at `q`. */
function dmsEndingAt(mf: Field, q: number): BoxTemplate | undefined {
  if (latexAt(mf, q) !== SEC) return undefined;
  const d = depthAt(mf, q);
  for (let y = q - 1; y > 0; y--) {
    const yd = depthAt(mf, y);
    if (yd < d) break;
    if (yd > d) continue;
    const l = latexAt(mf, y);
    if (l === "") break;
    if (l === DEG) {
      const t = dmsAt(mf, y);
      if (t?.end === q) return t;
    }
  }
  return undefined;
}

/** The DMS whose ° ′ or ″ is at `o`, or undefined (a lone mark, typed by its own key). */
export function dmsMark(mf: Field, o: number): BoxTemplate | undefined {
  const l = latexAt(mf, o);
  if (l === DEG) return dmsAt(mf, o);
  if (l !== MIN && l !== SEC) return undefined;
  const d = depthAt(mf, o);
  for (let y = o - 1; y > 0; y--) {
    const yd = depthAt(mf, y);
    if (yd < d) break;
    if (yd > d) continue;
    const yl = latexAt(mf, y);
    if (yl === "") break;
    if (yl === DEG) {
      const t = dmsAt(mf, y);
      if (t && (t.end === o || t.boxes[2]?.from === o)) return t;
    }
  }
  return undefined;
}

/** True if the range from position `s` to offset `e` is all of a DMS's degrees (its ° right after `e`). */
export function isDegrees(mf: Field, s: number, e: number): boolean {
  return e < mf.lastOffset && depthAt(mf, e + 1) === depthAt(mf, s) && dmsAt(mf, e + 1)?.start === s;
}

/** True if `o` is a mark that starts a box below the line: lim's →, the = of Σ, Π and evaluate-at, the comma of EQ and par (par: also `;`). */
export function boxMark(mf: Field, o: number): boolean {
  const d = depthAt(mf, o);
  const l = latexAt(mf, o);
  if (d === 0 || !(MARK.test(l) || l === "," || l === ";")) return false;
  let q = o + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) >= d) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d - 1) return false;
  return boxTemplate(mf, q)?.boxes.some((b) => b.from === o) ?? false;
}

// ---- every node (R943): pairs, named pairs and powers beside boxTemplate's ------------------------------------------
// One description for everything on the line that has boxes, so a rule reads boxes and marks and not the kind of node.
// A pair (`( )`, `| |`, `{ }`) is one box, the main one; a named pair (`\sin(…)`, `\operatorname{…}(…)`) has its name as a
// mark; a power or a typed subscript has its base (main, one atom, no left edge) and its script box. MathLive keeps an
// exponent as an atom of its own (latex `^…`) right after its base, its box one level deeper: `5^{23}` is 1 `5`, 2 (the
// exponent's sentinel), 3 `2`, 4 `3`, 5 `^{23}`. A subscript and an exponent on one base are one atom (latex `_{…}^{…}`)
// with two boxes, the subscript first (R1057). A node that stands before a power knows it (`scriptOf`).

/** An atom range (positions) that belongs to a node without being a box: a function's name, eˣ's e, 10ˣ's 10. */
export interface NodeMark {
  from: number;
  to: number;
}

/** Any node on the line with boxes: what boxTemplate describes, a pair, a named pair or a power. */
export type BoxNode = BoxTemplate & {
  /** "template": boxTemplate's own kinds (they keep their edges); "pair"; "named": a pair after a function name; "power". */
  kind: "template" | "pair" | "named" | "power";
  marks?: NodeMark[];
  /** The offset of the last atom of the node and of the scripts (exponents, subscripts) that follow it; `end` when none. */
  reach: number;
  /** The boxes of those scripts, in order. */
  scripts: Box[];
  /** The power that has this node as its base (an exponent right after it), if any. */
  scriptOf?: PowerNode;
};

/** A power or a typed subscript: `boxes` hold the base (when it is no mark) and the script. */
export type PowerNode = BoxNode & {
  kind: "power";
  /** The base's last atom; the script atom (`^…`, `_…`) is `end`. */
  base: number;
  /** "empty": □; "mark": eˣ's e or 10ˣ's 10; "pair": a bracket pair (its own rules apply); "typed": anything else. */
  baseKind: "empty" | "mark" | "pair" | "typed";
  /** The index of the script's box in `boxes`: of `_{…}^{…}`, the exponent's (`boxes` are then base, subscript, exponent). */
  script: number;
};

type NodeField = Field & Pick<MathfieldElement, "getValue">;

/** An exponent or a typed subscript (R117: `x_1`, L1's names; MathLive keeps `_…` as it keeps `^…`). */
export const isScript = (mf: Field, o: number): boolean => /^[_^]/.test(latexAt(mf, o));

/** The node whose atom is at `q`: boxTemplate's (their kinds), a bracket pair (with its name), or a power; or undefined. */
export function nodeAt(mf: NodeField, q: number): BoxNode | undefined {
  if (q < 1 || q > mf.lastOffset) return undefined;
  const t = boxTemplate(mf, q);
  if (t) return withScripts(mf, { ...t, kind: "template", reach: t.end, scripts: [] });
  if (isScript(mf, q)) return powerNode(mf, q);
  return isPair(mf, q) ? withScripts(mf, pairNode(mf, q)) : undefined;
}

/** The power whose base ends at atom `b` (the script atom right after it), if any. */
export function powerAfter(mf: NodeField, b: number): PowerNode | undefined {
  if (b < 1 || b > mf.lastOffset) return undefined;
  const d = depthAt(mf, b);
  let q = b + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d || !isScript(mf, q) || atomStart(mf, q) !== b) return undefined;
  const p = powerNode(mf, q);
  return p?.base === b ? p : undefined;
}

/** The node that owns the box whose sentinel is at `s` (the first atom after it that sits higher up), if it has one there. */
export function nodeOwning(mf: NodeField, s: number): BoxNode | undefined {
  const d = depthAt(mf, s);
  if (d === 0 || latexAt(mf, s) !== "") return undefined;
  let q = s + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) >= d) q++;
  const n = nodeAt(mf, q);
  return n?.boxes.some((b) => b.from === s) ? n : undefined;
}

export const isPowerNode = (n: BoxNode | undefined): n is PowerNode => n?.kind === "power";

/** A lone sign: the content of a box that holds no value (R944: − + ±). */
const LONE_SIGN = /^(?:-|\+|\\pm)$/;

/** True if box `b` holds a value: anything but nothing, a lone □ or one lone sign − + ± (owner, 2026-11-28, answer 2). */
export function holdsValue(mf: NodeField, b: Box): boolean {
  if (b.e === b.s) return false;
  const x = mf.getValue(b.s, b.e, "latex");
  return x !== "" && x !== PLACEHOLDER && !LONE_SIGN.test(x);
}

/**
 * True if node `n` is bare (R944, rule 3): no box of it but its main one holds a value, the boxes of the scripts after it
 * included (a node that is a power's base counts that power's exponent as one of its extra boxes; a power's own exponent
 * is its extra box). ⌫ at a box's start then removes the node and keeps its main content, else selects the node first.
 */
export const bare = (mf: NodeField, n: BoxNode): boolean =>
  n.boxes.every((b, i) => i === n.main || !holdsValue(mf, b)) && n.scripts.every((b) => !holdsValue(mf, b));

/** The node of a template `t` that boxTemplate or locate returned, with the scripts after it. */
export const templateNode = (mf: NodeField, t: BoxTemplate): BoxNode => withScripts(mf, { ...t, kind: "template", reach: t.end, scripts: [] });

/** `n` with the scripts after it (a bracket's evaluate-at bounds, an exponent), and the power that has it as its base. */
function withScripts(mf: NodeField, n: BoxNode): BoxNode {
  if (n.open) return n; // (∫ ends on its variable, which no script of the template follows)
  const de = depthAt(mf, n.end);
  let reach = n.end;
  const scripts: Box[] = [];
  for (;;) {
    let s = reach + 1;
    while (s <= mf.lastOffset && depthAt(mf, s) > de) s++;
    if (s === reach + 1 || s > mf.lastOffset || depthAt(mf, s) !== de || !isScript(mf, s)) break;
    scripts.push({ from: reach + 1, s: reach + 1, e: s - 1 });
    reach = s;
  }
  const scriptOf = powerAfter(mf, n.end);
  return { ...n, reach, scripts, ...(scriptOf ? { scriptOf } : {}) };
}

/** The bracket pair at `q`, with the function name before it as a mark (its scripts, a log base or lim's bounds, are boxTemplate's). */
function pairNode(mf: Field, q: number): BoxNode {
  const ps = atomStart(mf, q);
  const body = ps + 1;
  const name = ps > 0 && depthAt(mf, ps) === depthAt(mf, q) ? latexAt(mf, ps) : "";
  const named = isName(name);
  const start = named ? atomStart(mf, ps) : ps;
  return {
    start,
    end: q,
    boxes: [{ from: body, s: body, e: q - 1 }],
    main: 0,
    kind: named ? "named" : "pair",
    ...(named ? { marks: [{ from: start, to: ps }] } : {}),
    reach: q,
    scripts: [],
  };
}

/** The power or typed subscript whose script atom is at `q`, or undefined when it has no base (the line or a box starts there). */
function powerNode(mf: NodeField, q: number): PowerNode | undefined {
  const d = depthAt(mf, q);
  const b = atomStart(mf, q);
  if (b === 0 || depthAt(mf, b) !== d) return undefined;
  const bl = latexAt(mf, b);
  if (bl === "" || bl.startsWith("^") || bl.startsWith("_")) return undefined; // a box's start, or a script on a script
  // a subscript on a pair is evaluate-at's bounds (boxTemplate); only an exponent has a key's own base or exponent
  const sup = latexAt(mf, q).startsWith("^");
  // R1057: the second branch of `_{…}^{…}`, its exponent (MathLive keeps the subscript first)
  const branches: number[] = [];
  for (let o = b + 1; o < q; o++) if (depthAt(mf, o) === d + 1 && latexAt(mf, o) === "") branches.push(o);
  const second = sup ? undefined : branches[1];
  if (!sup && isPair(mf, b) && (second === undefined || isEvalPair(mf, b))) return undefined;
  let start = atomStart(mf, b);
  let baseKind: PowerNode["baseKind"] = "typed";
  if (bl === PLACEHOLDER) baseKind = "empty";
  else if (isPair(mf, b)) {
    baseKind = "pair";
    start = pairNode(mf, b).start; // (a function's name belongs to the base: `\sin(2)^2` is one power)
  }
  else if (sup && bl === "\\exponentialE") baseKind = "mark";
  else if (sup && bl === "0" && start === b - 1 && b - 1 > 0 && latexAt(mf, b - 1) === "1" && depthAt(mf, b - 1) === d) {
    // 10ˣ, unless a digit stands before the 10: after one the key puts ×10^□ (R27a), so 110² is a typed power of 110,
    // and 3,10² (a digit, a point or the decimal comma before it, R256f1) one of 3,10
    const n = b - 2;
    if (numberRunStart(mf, n, d) === n) {
      baseKind = "mark";
      start = n;
    }
  }
  const box = (from: number, e: number): Box => ({ from, s: from, e });
  const scripts = second === undefined ? [box(b + 1, q - 1)] : [box(b + 1, second - 1), box(second, q - 1)];
  const mark = baseKind === "mark";
  return {
    start,
    end: q,
    boxes: mark ? scripts : [{ from: start, s: start, e: b, edge: false }, ...scripts],
    ...(mark ? { marks: [{ from: start, to: b }] } : { main: 0 }),
    kind: "power",
    reach: q,
    scripts: [],
    base: b,
    baseKind,
    script: mark ? 0 : scripts.length,
  };
}

export const depthAt = (mf: Field, o: number): number => mf.getElementInfo(o)?.depth ?? 0;

/**
 * True if offset `o` is the last of its box: the line ends, the level drops, or the next box of the same template
 * starts (its sentinel, on the same level: a numerator's last atom is followed by the denominator's sentinel; the → of
 * lim, the = of Σ, Π and evaluate-at, EQ's comma; ∫'s `\,` and d after its integrand; a mark of DMS).
 */
export function endsBox(mf: Field, o: number): boolean {
  if (o >= mf.lastOffset) return true;
  const d = depthAt(mf, o);
  const n = depthAt(mf, o + 1);
  if (n !== d) return n < d;
  return (d > 0 && (latexAt(mf, o + 1) === "" || boxMark(mf, o + 1))) || isIntMark(mf, o + 1) || dmsMark(mf, o + 1) !== undefined;
}

/** True if `o` is ∫'s `\,` or d (only ∫ inserts them). */
export function isIntMark(mf: Field, o: number): boolean {
  const l = latexAt(mf, o);
  return l === DIFF || (l === THIN && latexAt(mf, o + 1) === DIFF);
}

/** True if the range from position `start` to offset `end` is all of a box: a template there leaves □ behind. */
export function fillsRange(mf: Field, start: number, end: number): boolean {
  if (depthAt(mf, start) !== depthAt(mf, end)) return false;
  return (startsBox(mf, start) && endsBox(mf, end)) || isDegrees(mf, start, end);
}
export const latexAt = (mf: Field, o: number): string => mf.getElementInfo(o)?.latex ?? "";

/** The position before atom `o` (its parts skipped). */
export function atomStart(mf: Field, o: number): number {
  const d = depthAt(mf, o);
  let s = o - 1;
  while (s > 0 && depthAt(mf, s) > d) s--;
  return s;
}

/** A bracket pair: ( ), | |, the evaluate-at bar, and the list braces { } of Shift + 8 (R54), whose body is one box. */
export const isPair = (mf: Field, o: number): boolean => latexAt(mf, o).startsWith("\\left");
