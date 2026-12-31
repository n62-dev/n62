// SPDX-License-Identifier: GPL-3.0-or-later
// ⌫ and Del on the entry line: one press, `press()` (R945; sandra's model of 2026-11-28, docs/decisions.md "⌫ and Del follow one
// model"; docs/04 5.5). MathLive's own delete leaves half pairs and invisible boxes (`\left.`, `x^{}`, `\frac{3}{}`), steps into a
// structure instead of deleting, and takes a base's exponent with it, so every press is ours and every leaf goes as a one-atom
// range (MathLive's `onDelete` is not reached for the line). What a box is and every node's description (pairs, named pairs and
// powers too): boxes.ts. Public MathLive API only: offsets, `getElementInfo`, `selection`, `position`, `getValue`, `insert`.
//   1. Inside a box, ⌫ deletes the one leaf before the cursor, never a mark; a box it empties shows □, selected.
//   2. Right after a node, ⌫ acts at the end of its last box in the same press (rule 1, or rule 3 if that box is empty): it never
//      only moves. An extra box (not the main one) it leaves without a value (□ or a lone sign) takes a bare node with it.
//      A power is the one exception (R957, the G2 way; A1 to A5 of decisions.md "⌫ and Del follow one model"): ⌫ right after
//      it only goes into its exponent's end; then one character a press, and the emptied exponent on the next press.
//   3. At the start of a box, or in an empty one: a bare node goes and its main content stays (a box it filled shows □); any
//      other node is selected, and the next press deletes it. A box with no left edge has no start: that position is the line's.
//   4. A selection is deleted; one that is all of a box leaves □.
// Del is the mirror: before a node, it acts at the start of its first box; at a box's end, rule 3. A mark goes only with its node.
import type { MathfieldElement } from "mathlive";
import {
  type Box,
  type BoxTemplate,
  type BoxNode,
  type PowerNode,
  PLACEHOLDER,
  isName,
  isNumberPart,
  boxTemplate,
  nodeAt,
  nodeOwning,
  powerAfter,
  isPowerNode,
  bare,
  holdsValue,
  templateNode,
  ownerOf,
  locate,
  startsBox,
  boxEmpty,
  atomAfter,
  pairAfter,
  dmsMark,
  isDegrees,
  boxMark,
  depthAt,
  endsBox,
  isIntMark,
  fillsRange,
  latexAt,
  atomStart,
  isPair,
  isScript,
  isOperator,
  isInfixWord,
} from "./boxes.ts";
import { eNumberStart, numberRunStart } from "./numberRun.ts";
import { nextOn } from "./stops.ts";
import { level } from "./term.ts";
import { fracTimes } from "./oneTerm.ts";

type Field = Pick<
  MathfieldElement,
  "getElementInfo" | "lastOffset" | "selection" | "selectionIsCollapsed" | "position" | "getValue" | "insert" | "executeCommand"
>;

/** The box of a node that holds a position (`gap`: a position that is no box, `k` the box before it). */
interface Where {
  n: BoxNode;
  k: number;
  gap?: true;
}

/** ⌫ (dir −1) or Del (dir +1) on the line; every press is handled here. */
export function press(mf: Field, dir: -1 | 1): true {
  if (dir < 0 && keyBack(mf)) return true;
  if (digitTimes(mf, dir)) return true;
  // (F510: a Select that stopped on a big operator's atom grows to its whole template, shown: the next press deletes it)
  if (wholeOp(mf)) return true;
  if (keepSelectedBox(mf)) return true;
  if (mf.selectionIsCollapsed) {
    const s = nameGap(mf, mf.position, dir);
    if (s !== undefined) mf.position = s;
  }
  const c = cursor(mf, dir);
  const [a, b] = mf.selection.ranges[0] ?? [0, 0];
  if (c === undefined && lineBase(mf, Math.min(a, b), Math.max(a, b))) return true;
  if (c === undefined) remove(mf, dir); // rule 4: a selection
  else act(mf, c, dir);
  return true;
}

const remove = (mf: Field, dir: -1 | 1): void => void mf.executeCommand(dir < 0 ? "deleteBackward" : "deleteForward");

/**
 * R985f1 (pass 308): ⌫ right after (Del right before) a digit that is the whole number before the × it gained before a stacked fraction
 * (field.ts, oneTerm.ts fracTimes) takes that × too: 1 ÷ 2 ▶ ⇤ 3 ⌫ is ½ again, never ×½. A longer number keeps it (34×½ ⌫ is 3×½). True: handled.
 */
function digitTimes(mf: Field, dir: -1 | 1): boolean {
  if (!mf.selectionIsCollapsed) return false;
  const at = dir < 0 ? mf.position : mf.position + 1; // the digit
  const d = depthAt(mf, at);
  if (at < 1 || at > mf.lastOffset || !/^\d$/.test(latexAt(mf, at)) || depthAt(mf, at - 1) !== d) return false;
  if (numberRunStart(mf, at, d) !== at - 1 || eNumberStart(mf, at, d) !== undefined || fracTimes(mf, at) === undefined) return false;
  mf.selection = { ranges: [[at - 1, at + 1]] };
  remove(mf, -1);
  return true;
}

/**
 * R47 (F39): `c` is the gap between a function's name and its pair (`log‸(`), where ◀ ▶ never stop (stops.ts) but a set position or
 * a hardware key can still leave the cursor. ⌫ and Del there act as at the start of the body: returns the body's sentinel, or undefined.
 */
function nameGap(mf: Field, c: number, dir: -1 | 1): number | undefined {
  if (c < 1 || !isName(latexAt(mf, c))) return undefined;
  const q = pairAfter(mf, c);
  if (q === undefined) return undefined;
  // (Del: lim's and Σ's gap between their bounds and the bracket is a place of that template, where())
  if (dir > 0 && boxTemplate(mf, q)?.gaps?.has(c)) return undefined;
  return c + 1;
}

/** One press at `c` (the cursor, or the edge of a selected □ that fills a box): rule 2, rule 3 or rule 1. */
function act(mf: Field, c: number, dir: -1 | 1): void {
  const sel = !mf.selectionIsCollapsed;
  if (!sel) {
    const n = dir < 0 ? nodeBefore(mf, c) : nodeAfter(mf, c);
    if (n) return into(mf, n, dir);
    // Del at the end of a power's base: the start of its exponent (rule 3)
    const p = dir > 0 ? nodeOwning(mf, c + 1) : undefined;
    if (isPowerNode(p)) return atBoxEdge(mf, p, p.boxes.findIndex((b) => b.from === c + 1), dir);
  }
  if (!sel && dir < 0 && emptySubscript(mf, c)) return;
  if (sel && lineBase(mf, dir < 0 ? c : c - 1, dir < 0 ? c + 1 : c)) return;
  // (R958, F508: a selected □ that is a power's empty base is that power's, the innermost node, before the start of the box around
  // it: `(□^{□})^{□}` ⌫ there removes the inner power, typed last)
  const inner = sel && dir < 0 ? powerAfter(mf, c + 1) : undefined;
  if (inner?.baseKind === "empty") return atBoxEdge(mf, inner, 0, dir);
  const at = where(mf, c, dir < 0 && !sel);
  if (at && edge(mf, at, c, dir, sel)) return;
  if (sel) {
    // a selected □ that is a power's base, or on the line itself
    const p = powerAfter(mf, dir < 0 ? c + 1 : c);
    if (p?.baseKind === "empty") return atBoxEdge(mf, p, 0, dir);
    return remove(mf, dir);
  }
  if (!at && dir < 0 && baselessScript(mf, c)) return;
  leaf(mf, c, dir, at);
}

/** Rule 2: right after (Del: right before) node `n`, act at the end of its last box (the start of its first box). */
function into(mf: Field, n: BoxNode, dir: -1 | 1): void {
  const k = dir < 0 ? n.boxes.length - 1 : 0;
  const b = n.boxes[k] as Box;
  // A1 (R957; the owner, 2026-12-02, the G2 way): ⌫ right after a power only goes into its exponent's end, an empty one's □
  // selected; from there each ⌫ takes one character (rule 1) and the emptied exponent goes on the next (rule 3)
  if (dir < 0 && isPowerNode(n) && hasExponent(mf, n)) return enterEnd(mf, b);
  if (boxEmpty(mf, b)) return atBoxEdge(mf, n, k, dir);
  act(mf, dir < 0 ? b.e : b.s, dir);
  if (k === n.main) return;
  // an extra box this press left without a value: a bare node goes with it, its main content staying
  const c = cursor(mf, dir);
  const at = c === undefined ? undefined : where(mf, c, false);
  const m = at?.n;
  if (!at || !m || at.gap || at.k !== k || m.start !== n.start || m.kind !== n.kind) return;
  if (holdsValue(mf, m.boxes[k] as Box) || !bare(mf, m)) return;
  atBoxEdge(mf, m, k, dir, dir < 0 ? "after" : "before");
}

/** The caret at the end of box `b`; an empty box's □ selected, as a box rule 1 emptied shows it. */
function enterEnd(mf: Field, b: Box): void {
  if (b.e > b.s && boxEmpty(mf, b)) mf.selection = { ranges: [[b.s, b.e]] };
  else mf.position = b.e;
}

/**
 * Rule 3 at box `k` of node `n`: a bare node (no value in its other boxes, the scripts after it included: boxes.ts `bare`) goes and
 * its main box's content stays, a box it filled shows □ again; any other node is selected, and the next press deletes it: no
 * press removes a value the cursor does not stand next to, and none glues two boxes (`5‸23`, `par(520)`). The cursor goes before
 * the content from the start of the main box, and after it from any other box (the key took the content as its argument, as
 * `5 xʸ ⌫` gives 5‸: ⌫ goes on from there); `side` says it where the press does (rule 2).
 */
function atBoxEdge(mf: Field, n: BoxNode, k: number, dir: -1 | 1, side?: "before" | "after"): void {
  if (isPowerNode(n) && dropScript(mf, n, k)) return;
  const main = n.main === undefined ? undefined : (n.boxes[n.main] as Box);
  const caret = caretAfter(mf, n);
  if (caret !== undefined && main && k === n.main && bare(mf, n) && !holdsValue(mf, main)) return caretBase(mf, n.start, caret);
  mf.selection = { ranges: [[n.start, n.reach]] };
  if (!bare(mf, n)) return;
  const content = main ? mf.getValue(main.s, main.e, "latex") : "";
  if (n.kind !== "power" && n.scriptOf && (content === "" || content === PLACEHOLDER) && valueAt(mf, n.start, depthAt(mf, n.end))) {
    // R958 (F511): a node typed between a base and its exponent (`e tan(□)^□`) goes alone: the exponent closes on the value before it
    mf.selection = { ranges: [[n.start, n.end]] };
    mf.executeCommand("deleteBackward");
    return;
  }
  if (main && content !== "" && content !== PLACEHOLDER) {
    if (n.kind === "power") {
      // the base stays where it is: only the empty exponent goes, the cursor after the base
      mf.selection = { ranges: [[main.e, n.reach]] };
      mf.executeCommand("deleteBackward");
    } else {
      mf.insert(content, { format: "latex", selectionMode: side ?? (k === n.main && dir < 0 ? "before" : "after") });
    }
  } else if (holeAt(mf, n.start, n.reach)) mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  else mf.executeCommand("deleteBackward");
}

/** A power's script is an exponent: `^…`, or the second box of `_{…}^{…}` (R1057). */
const hasExponent = (mf: Field, p: PowerNode): boolean => p.boxes.length === 3 || latexAt(mf, p.end).startsWith("^");

/** A script's latex, one character without braces, as a key makes it. */
const scriptLatex = (mark: "_" | "^", x: string): string => `${mark}${x.length === 1 ? x : `{${x}}`}`;

/**
 * R1057 (F585): the emptied box `k` of `_{…}^{…}` goes and the atom stays with the other script, the cursor after it (MathLive's
 * own delete keeps an empty group, `10_{∠}^{}`). With nothing in the other one either, rule 3 as for one script. True: handled.
 */
function dropScript(mf: Field, p: PowerNode, k: number): boolean {
  if (p.boxes.length !== 3 || k === p.main || !boxEmpty(mf, p.boxes[k] as Box)) return false;
  const other = p.boxes[3 - k] as Box;
  if (boxEmpty(mf, other)) return false;
  const script = scriptLatex(k === p.script ? "_" : "^", mf.getValue(other.s, other.e, "latex"));
  // (a □ base is written with its script: MathLive drops a □ it puts a script after)
  const hole = p.baseKind === "empty";
  mf.selection = { ranges: [[hole ? p.start : p.base, p.end]] };
  mf.insert(hole ? `${PLACEHOLDER}${script}` : script, { format: "latex", selectionMode: "after" });
  return true;
}

/**
 * Where `c` stands in a box: rule 3 (the start of a box, an empty box, a gap; Del: the end) or a leaf. The innermost box of any node
 * with boxes: a fraction, root, lim, Σ, Π, ∫, table, log base, EQ, par, DMS, evaluate-at, a pair or a power's exponent.
 * True: handled.
 */
function edge(mf: Field, at: Where, c: number, dir: -1 | 1, sel: boolean): boolean {
  const { n, k } = at;
  // a position that is no box: the start of the box after it (⌫) or the end of the box before it (Del)
  if (at.gap) {
    if (sel) return false;
    atBoxEdge(mf, n, dir < 0 ? k + 1 : k, dir);
    return true;
  }
  const b = n.boxes[k] as Box;
  const empty = boxEmpty(mf, b);
  if (dir > 0 && !sel && n.open && k === n.boxes.length - 1 && c === b.e && !endsBox(mf, c)) return false;
  if (dir < 0 && (c <= b.s || (empty && c <= b.e))) {
    // (a mixed number's typed whole part: the cursor before its digits is on the line, not in a box)
    if (b.edge === false && k === 0 && !empty && !sel) return false;
    // (R958, F508, F509: an atom typed in an edge-less box's □, `P\tfrac{□}{□}`, `+°□′□″`, leaves it of no width: ⌫ takes that atom)
    if (b.edge === false && k === 0 && b.e === b.s && c === b.s && !sel && c > 0 && depthAt(mf, c) === depthAt(mf, n.end) && latexAt(mf, c) !== "") return false;
    atBoxEdge(mf, n, k, dir);
    return true;
  }
  if (dir > 0 && !sel && !empty && c < b.s) {
    // Del before a ∂ mark acts after it: the mark goes only with its node
    mf.position = b.s;
    act(mf, b.s, dir);
    return true;
  }
  if (dir > 0 && (c === b.e || empty)) {
    atBoxEdge(mf, n, k, dir);
    return true;
  }
  return false;
}

/**
 * Rule 1: the one leaf before the cursor (Del: after it), as a one-atom range. The box's only atom leaves □, selected; so does a
 * power's base (the number is the base, so a digit of a longer one goes alone). A power with an empty or a mark base goes by rule 3.
 */
function leaf(mf: Field, c: number, dir: -1 | 1, at: Where | undefined): void {
  const r1 = dir < 0 ? c : atomAfter(mf, c);
  if (r1 < 1 || r1 > mf.lastOffset || (latexAt(mf, r1) === "" && depthAt(mf, r1) > 0)) return; // (the line's edge; no atom)
  const r0 = atomStart(mf, r1);
  const d = depthAt(mf, r1);
  const p = powerAfter(mf, r1);
  if (p?.baseKind === "empty" || p?.baseKind === "mark") return atBoxEdge(mf, p, p.baseKind === "empty" ? 0 : p.script, dir);
  const b = at && !at.gap ? (at.n.boxes[at.k] as Box) : undefined;
  const sole = (b !== undefined && b.s === r0 && b.e === r1) || soleOfScript(mf, r0, r1);
  // (R958, F506: an exponent's base box closes on the atoms before it, `8D^{-1}` ⌫ is 8^{-1}; □ only where no base would be
  // left. A typed subscript is part of a name, `x_1`: its emptied base shows □)
  // (R1055: never on a big operator's bound, `\int_0^1`: the body's own start is the edge, so `∫₀¹x²dx` ⌫ after the x gives □²)
  // (R1057: beside a filled subscript the base is a name's, `x_1`, and keeps its □)
  const power = p !== undefined && hasExponent(mf, p) && !(p.boxes.length === 3 && holdsValue(mf, p.boxes[1] as Box));
  const closes = power && valueAt(mf, r0, d) && !isBigOp(mf, r0);
  const base = p?.baseKind === "typed" && !(isNumberPart(latexAt(mf, r1)) && numberRunStart(mf, r0, d) < r0) && !closes;
  mf.selection = { ranges: [[r0, r1]] };
  // (R958, F510: a big operator cut from its template, its bounds filled, `\int_{69}^{□}`, is selected first, as a filled node is)
  if (filledOp(mf, r0, r1) || lineBase(mf, r0, r1)) return;
  if (sole || base || (latexAt(mf, r1) !== PLACEHOLDER && edgeHole(mf, r0, r1))) mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  else mf.executeCommand("deleteBackward");
}

/** F510, R973: the atoms where Select stops short of a template that goes on after them: ∫ Σ Π lim (their bounds), evaluate-at's bar. */
const CUT_ATOM = /^\\(?:int|sum|prod|lim)(?![A-Za-z])|^\\left\.[\s\S]*\\right\|$/;

/**
 * R958 (F510): a selection that ends on a big operator's atom (∫ Σ Π lim with its bounds, where Select stops) grows to the rest of
 * its template, so a key that takes the selection takes all of it (log on a selected ∫ left `\,d□` behind, a template cut in two).
 * R973: so does one that ends on evaluate-at's bar (⌫ on `\left.2\right|` left `_{□=□}`), and one that holds a mark between two
 * boxes of a template on its own level (par's or EQ's comma: xʸ on par's whole body left `par((8,(□)))`, the comma in a bracket).
 * ⌫ and Del stop at the grown selection: a filled template goes only after a press that showed it selected. True: it grew.
 * R1019: a digit or a letter (`typed`) on all of one box (Σ's `□=□`, a call's `a,b`) replaces just that, never the template;
 * where the box opens with the template's mark (∂, piecewise's `if`) the selection starts after it, so the mark stays.
 */
export function wholeOp(mf: Pick<Field, "selection" | "position" | "getElementInfo" | "lastOffset">, typed = false): boolean {
  const [a, b] = mf.selection.ranges[0] ?? [mf.position, mf.position];
  const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
  if (lo === hi) return false;
  const op = CUT_ATOM.test(latexAt(mf, hi));
  if (typed && !op && allOfBox(mf, lo, hi)) {
    const s = ownerOf(mf, lo)?.boxes.find((x) => x.from === lo)?.s ?? lo;
    if (s === lo) return false;
    mf.selection = { ranges: [[s, hi]] };
    return true;
  }
  const t = op ? boxTemplate(mf, hi) : cutTemplate(mf, lo, hi);
  if (!t || (op && t.start < lo)) return false;
  const [from, to] = [Math.min(lo, t.start), Math.max(hi, t.end)];
  if (from === lo && to === hi) return false;
  mf.selection = { ranges: [[from, to]] };
  return true;
}

/** R1019: the selection `lo`‥`hi` is all that one box below the line holds. */
function allOfBox(mf: Pick<Field, "getElementInfo" | "lastOffset">, lo: number, hi: number): boolean {
  const d = depthAt(mf, hi);
  return d > 0 && latexAt(mf, lo) === "" && depthAt(mf, lo) === d && level(mf, hi).at(-1) === hi;
}

/**
 * R973: the template one of whose marks between boxes (boxMark) lies in the selection `lo`‥`hi`, on the selection's own level.
 * R989: or a mark that opens a box of it (∂'s, before the box's start: Select in ∂'s □ grows to the whole numerator, `∂□`, and eˣ
 * on it took the ∂ out of its template).
 */
function cutTemplate(mf: Pick<Field, "getElementInfo" | "lastOffset">, lo: number, hi: number): BoxTemplate | undefined {
  const d = depthAt(mf, lo + 1);
  for (let o = lo + 1; o <= hi; o++) {
    if (depthAt(mf, o) !== d || latexAt(mf, o) === "") continue;
    let q = o + 1;
    while (q <= mf.lastOffset && depthAt(mf, q) >= d) q++;
    const t = q <= mf.lastOffset ? boxTemplate(mf, q) : undefined;
    if (boxMark(mf, o) || t?.boxes.some((b) => o > b.from && o <= b.s)) return t;
  }
  return undefined;
}

// ---- R958: a ^ or _ never stands without a base ----------------------------------------------------------------------

/** The atom at `o` is the one-line mode's caret `^` (a typed character, not a script). */
const isCaret = (mf: Field, o: number): boolean => /^\\char"5E/.test(latexAt(mf, o));

/** A sign that opens a one-line exponent. */
const isSign = (l: string): boolean => /^(?:-|\+|\\pm)$/.test(l);

/** A mark of a template on the atom's own level: DMS's ° ′ ″, ∫'s d, a box mark (no value, neither a base nor an exponent). */
const isTemplateMark = (mf: Field, o: number): boolean =>
  /^\\(?:degree|prime|doubleprime|,)$/.test(latexAt(mf, o)) || isIntMark(mf, o) || boxMark(mf, o) || dmsMark(mf, o) !== undefined;

/** True if the atom at `o`, on level `d`, can be a power's base: a value, not a box's start, an operator, a script or a mark. */
function valueAt(mf: Field, o: number, d: number): boolean {
  if (o < 1 || depthAt(mf, o) !== d) return false;
  const l = latexAt(mf, o);
  if (l === "" || isOperator(l) || isInfixWord(l) || isName(l) || /^(?:[_^]|\\char"5E|\\mathbin\{\\measuredangle)/.test(l)) return false;
  return !isTemplateMark(mf, o);
}

/** F502: the one-line caret right after node `n` on its level (`(□)^`, as xʸ makes it on an empty box in line entry), or undefined. */
function caretAfter(mf: Field, n: BoxNode): number | undefined {
  const o = n.reach + 1;
  return o <= mf.lastOffset && depthAt(mf, o) === depthAt(mf, n.end) && isCaret(mf, o) ? o : undefined;
}

/**
 * F502: rule 3 at the empty base `start`‥ of a one-line caret at `caret`: the `^` never stands without its base. An exponent after
 * it (the key's 2, −1, or a typed one) makes it a node with a value, selected, the next press deleting it (as a textbook
 * power with an empty base); else the base goes with its `^` in this press, and a box it filled shows □ again.
 */
function caretBase(mf: Field, start: number, caret: number): void {
  const e = lineExponentEnd(mf, caret);
  mf.selection = { ranges: [[start, e]] };
  if (e > caret) return;
  if (holeAt(mf, start, e)) mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  else mf.executeCommand("deleteBackward");
}

/** The last atom of the one-line exponent after `caret` (a sign, then a number or one term; a further `^` of a chain), or `caret`. */
function lineExponentEnd(mf: Field, caret: number): number {
  const d = depthAt(mf, caret);
  /** The next atom of the caret's level after `o` (its boxes skipped), or 0. */
  const next = (o: number): number => {
    let q = o + 1;
    while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
    return q <= mf.lastOffset && depthAt(mf, q) === d && latexAt(mf, q) !== "" ? q : 0;
  };
  const numeric = (q: number): boolean => q > 0 && (isNumberPart(latexAt(mf, q)) || latexAt(mf, q) === "{,}");
  let e = caret;
  if (next(e) && isSign(latexAt(mf, next(e)))) e = next(e);
  let q = next(e);
  if (numeric(q)) while (numeric(next(e))) e = next(e);
  else if (q && !isOperator(latexAt(mf, q)) && !isTemplateMark(mf, q)) {
    e = q;
    q = next(e);
    if (isName(latexAt(mf, e)) && q) e = q; // (a function's name and its pair)
  }
  while (next(e) && latexAt(mf, next(e)).startsWith("^")) e = next(e); // (a script on the term, `(2)^{-1}`)
  return next(e) && isCaret(mf, next(e)) ? lineExponentEnd(mf, next(e)) : e;
}

/**
 * F596 (R958): ⌫ or Del that takes all of a one-line power's base, the atoms `a`‥`b` right before the caret: no `^` stands without
 * one. Before an exponent the base shows □, as textbook's does (a □ there already: the whole power is selected, caretBase); an empty
 * `^` goes with its base. Not where the atoms are themselves an earlier `^`'s exponent (`5^2^3`): that is no plain base. True: handled.
 */
function lineBase(mf: Field, a: number, b: number): boolean {
  const d = depthAt(mf, b);
  const caret = b + 1;
  if (caret > mf.lastOffset || depthAt(mf, caret) !== d || !isCaret(mf, caret)) return false;
  if (isTemplateMark(mf, b) || isCaret(mf, b)) return false;
  // (what stands before them is the base then, a script too, `(2)^{-1}x^2`; after a `^`, its sign with it, they are its exponent)
  const before = depthAt(mf, a) === d ? latexAt(mf, a) : "";
  const exponentOf = isSign(before) ? atomStart(mf, a) : a;
  if (valueAt(mf, a, d) || before.startsWith("^") || (before !== "" && isCaret(mf, exponentOf))) return false;
  if (lineExponentEnd(mf, caret) === caret || (b === a + 1 && latexAt(mf, b) === PLACEHOLDER)) caretBase(mf, a, caret);
  else {
    mf.selection = { ranges: [[a, b]] };
    mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  }
  return true;
}

/**
 * True if removing `start`‥`end` leaves a box without its □ (R958, F509: rule 3 never removes a box of a template it did not
 * empty): all of a box (fillsRange), or the degrees of a DMS (its ° right after `end`) or the whole part of a mixed number (its
 * fraction right after `end`) with nothing before `start` that can be one.
 */
const holeAt = (mf: Field, start: number, end: number): boolean => fillsRange(mf, start, end) || edgeHole(mf, start, end);

/** holeAt's boxes with no left edge: DMS's degrees and a mixed number's whole part. */
function edgeHole(mf: Field, start: number, end: number): boolean {
  const q = atomAfter(mf, end);
  if (q === 0 || depthAt(mf, start) > depthAt(mf, q) && latexAt(mf, start) !== "") return false;
  const l = latexAt(mf, q);
  if (l === "\\degree" && dmsMark(mf, q) !== undefined) return !valueAt(mf, start, depthAt(mf, q)) || dmsMark(mf, start) !== undefined;
  return /^\\tfrac(?![A-Za-z])/.test(l) && !/^(?:\d|\\placeholder\{\})$/.test(depthAt(mf, start) === depthAt(mf, q) ? latexAt(mf, start) : "");
}

/** The atom at `o` is a big operator's (∫ Σ Π lim with its bounds). */
const isBigOp = (mf: Field, o: number): boolean => /^\\(?:int|sum|prod|lim)(?![A-Za-z])/.test(latexAt(mf, o));

/** F510: the atom `r0`‥`r1` is a big operator (∫ Σ Π lim) on its own, a bound of it holding a value. */
function filledOp(mf: Field, r0: number, r1: number): boolean {
  if (!isBigOp(mf, r1)) return false;
  for (let o = r0 + 1; o < r1; o++) {
    const l = latexAt(mf, o);
    if (depthAt(mf, o) > depthAt(mf, r1) && l !== "" && l !== PLACEHOLDER && !/^(?:=|\\to)$/.test(l)) return true;
  }
  return false;
}

/**
 * F503: ⌫ in the empty box of a script with no base (`_` typed by Shift + Space at a box's start: `_{}`) removes the script, as an
 * emptied exponent goes (A3); a box it filled shows □. True: handled.
 */
function baselessScript(mf: Field, c: number): boolean {
  const d = depthAt(mf, c);
  const q = c + 1;
  if (d === 0 || latexAt(mf, c) !== "" || q > mf.lastOffset || depthAt(mf, q) !== d - 1 || !isScript(mf, q) || nodeAt(mf, q)) return false;
  const s = atomStart(mf, q);
  mf.selection = { ranges: [[s, q]] };
  if (fillsRange(mf, s, q)) mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  else mf.executeCommand("deleteBackward");
  return true;
}

/**
 * R1053: the atom `r0`‥`r1` is all that a script with no base holds (`_7` typed by Shift + Space at a box's start): ⌫ leaves its □, as the
 * last atom of any box does (R958), and the next ⌫ removes the script (baselessScript). MathLive's own delete took the script with the 7.
 */
function soleOfScript(mf: Field, r0: number, r1: number): boolean {
  const d = depthAt(mf, r1);
  const q = r1 + 1;
  return d > 0 && latexAt(mf, r0) === "" && depthAt(mf, r0) === d && q <= mf.lastOffset && depthAt(mf, q) === d - 1 && isScript(mf, q) && !nodeAt(mf, q);
}

// ---- R973f1, R989: ⌫ right after a key that went into a box of another node takes the key back ---------------------------

/** What ⌫ takes back right after a key (keyDone): DMS on a pair or before a script, a template in a power's □ base from `base`, a sign typed before it
 *  at `sign`, an empty template from `before` put before a one-line caret, anything a key put from `hole` to `end` into a one-line base's □,
 *  the bracket from `bracket` that a key put round a power's base `atoms` (numberBase.ts), or round a chip it raised, its
 *  power or `!` too, up to the `tail` offsets that follow, the caret then at `caret` (chipBrackets.ts). */
export type KeyBack = { dms: true } | { base: number } | { sign: number } | { before: number } | { hole: number; end: number } | { bracket: number; atoms: string; tail?: number; caret?: number };
/** The line and its selection right after a key ⌫ can take back, with what ⌫ then does, by field; any other key forgets it. */
const afterKey = new WeakMap<object, { state: string; back: KeyBack }>();
const stateOf = (mf: Field): string => `${mf.getValue()}\n${JSON.stringify(mf.selection.ranges)}`;

/**
 * After a key on the line (field.ts), the next ⌫ takes it back (keyBack) when the key left: R973f1, DMS that took an empty pair as
 * its degrees, its caret in the pair's □; R989, a template that went into a power's empty base (`□²` then Shift + 5 is `[□]²`, and ⌫
 * there selected the whole power, the ² typed before the key), or a sign typed before that base (signBeforeBase). Every other key
 * forgets the mark. Tied to the key: `tmpl:dms paren` makes the same line as `paren right tmpl:dms`, and there ⌫ takes back the
 * ( ), the key typed last (b6g).
 * R1056 (b6g): and DMS put before a power or a subscript: the script, typed before the key, is the DMS's from then on, so rule 3
 * selected the base and the power with it; ⌫ right after takes °□′□″ only.
 * R1094: and a key that bracketed a power's base: ⌫ right after gives the base back, the caret in it.
 * F596: and what a key put into a one-line base's selected □ (x² there puts `(□)^2`): ⌫ swaps all of it for the □ again.
 * R1020 (F542): and an empty template the key put right before a one-line caret that stood there (xʸ, ◀, then asin): rule 3 took
 * that `^` as the template's own (F502: the line `(□)^` that xʸ makes of an empty box), so ⌫ right after takes the key only.
 */
export function keyDone(mf: Field, key?: KeyBack): void {
  const ok =
    key !== undefined &&
    ("dms" in key
      ? dmsPair(mf) !== undefined || dmsBeforeScript(mf) !== undefined
      : "bracket" in key
        ? true
        : "base" in key
        ? baseTemplate(mf, key.base) !== undefined
        : "hole" in key
          ? key.end > key.hole
          : "sign" in key
            ? signAt(mf, key.sign)
            : beforeCaret(mf, key.before) !== undefined);
  if (ok) afterKey.set(mf, { state: stateOf(mf), back: key });
  else afterKey.delete(mf);
}

/** True if ⌫ now takes a base's bracket back (R1094): it goes before a word's last letter (field.ts). */
export function bracketBack(mf: Field): boolean {
  const k = afterKey.get(mf);
  return k !== undefined && "bracket" in k.back && k.state === stateOf(mf);
}

/**
 * R989: a sign or an operator (`text`) typed on a selected □ that is a power's empty base goes before the base, the □ staying selected
 * (MathLive's typing put it in the □'s place, `-^{-1}`: a sign as the base). Returns the sign's offset (keyDone's `sign`), or
 * undefined when the selection is no such □ (the caller types as usual).
 */
export function signBeforeBase(mf: Field, text: string): number | undefined {
  const s = emptyBase(mf) ?? lineHole(mf);
  if (s === undefined) return undefined;
  mf.insert(`${text}${PLACEHOLDER}`, { format: "latex", selectionMode: "placeholder" });
  return s;
}

/**
 * R1002 (owner, 2026-12-09): a sign (`-`, `+`) typed on a selected □ that is a power's empty base goes into it, drawn bracketed, the
 * caret after the sign: `□²` then (−) is `(−)²`, and the base's later digits join it, `(−3)²` = 9. Returns the base's offset (keyDone's
 * `base`: ⌫ right after takes the bracket back to the selected □), or undefined when the selection is no such □.
 * R1100 (F675): a one-line base's □ (`□^2`, lineHole) is one too: typed over, it left a `^` with no base, `−^2`.
 */
export function signIntoBase(mf: Field, text: string): number | undefined {
  if (text !== "-" && text !== "+") return undefined;
  const s = emptyBase(mf) ?? lineHole(mf);
  if (s === undefined) return undefined;
  mf.insert(`\\left(${text}${PLACEHOLDER}\\right)`, { format: "latex", selectionMode: "placeholder" });
  mf.executeCommand("deleteBackward"); // (the □ after the sign goes: the caret stays after it)
  return s;
}

/** R989: the atom at `s` + 1 is an operator typed right before a power's empty base, selected. */
function signAt(mf: Field, s: number): boolean {
  return isOperator(latexAt(mf, s + 1)) && latexAt(mf, s + 1) !== "" && (emptyBase(mf) ?? lineHole(mf)) === s + 1;
}

/** R989: the offset of the selected □ that is a power's empty base (a key typed now goes into it), or undefined. */
export function emptyBase(mf: Field): number | undefined {
  const r = mf.selection.ranges;
  if (mf.selectionIsCollapsed || r.length !== 1 || !r[0]) return undefined;
  const [a, b] = [Math.min(...r[0]), Math.max(...r[0])];
  return b === a + 1 && latexAt(mf, b) === PLACEHOLDER && powerAfter(mf, b)?.baseKind === "empty" ? a : undefined;
}

/**
 * R989: the power whose base, from `s`, is a template with no value in any box (a key's own, as it left it), or undefined.
 * R1056: or the bracket DMS put around its own empty boxes there (`(□°□′□″)²`).
 */
function baseTemplate(mf: Field, s: number): PowerNode | undefined {
  const d = depthAt(mf, s);
  let q = s + 1;
  while (q <= mf.lastOffset && (depthAt(mf, q) > d || (depthAt(mf, q) === d && !isScript(mf, q)))) q++;
  const p = q <= mf.lastOffset && depthAt(mf, q) === d ? nodeAt(mf, q) : undefined;
  if (!isPowerNode(p) || p.start !== s || p.baseKind === "empty" || p.baseKind === "mark") return undefined;
  const n = nodeAt(mf, p.base);
  return n && n.start === s && (n.boxes.every((b) => !holdsValue(mf, b)) || bracketedDms(mf, n)) ? p : undefined;
}

/** True if pair `n` holds one DMS with no value in any box, and nothing else. */
function bracketedDms(mf: Field, n: BoxNode): boolean {
  const b = n.boxes[0] as Box;
  const t = n.kind === "pair" && latexAt(mf, b.e) === "\\doubleprime" ? boxTemplate(mf, b.e) : undefined;
  return t !== undefined && t.start === b.s && t.boxes.every((x) => !holdsValue(mf, x));
}

/**
 * R1053: ⌫ in the empty subscript of a □ base (`□_{}²`: Shift + Space typed `_` into a power's empty base; MathLive makes one script atom
 * of the subscript and the exponent) takes the `_{}` back, the exponent staying on the □, selected as before the key (R989), never
 * selecting the whole power. True: handled.
 */
function emptySubscript(mf: Field, c: number): boolean {
  const p = c >= 2 ? powerAfter(mf, c - 1) : undefined;
  if (!p || p.baseKind !== "empty" || p.base !== c - 1 || !latexAt(mf, p.end).startsWith("_") || latexAt(mf, c) !== "") return false;
  const o = c + 1; // (the exponent's sentinel, or the script atom itself when it has none)
  if (o !== p.end && !(latexAt(mf, o) === "" && depthAt(mf, o) === depthAt(mf, c))) return false;
  const sup = o === p.end ? "" : mf.getValue(o, p.end - 1, "latex");
  mf.selection = { ranges: [[p.start, p.end]] };
  // (the line before the key is `□^2`)
  mf.insert(sup === "" ? PLACEHOLDER : `${PLACEHOLDER}${scriptLatex("^", sup)}`, { format: "latex", selectionMode: "placeholder" });
  return true;
}

/** ⌫ right after a key keyDone marked, the line as the key left it: the key goes. True: handled. */
function keyBack(mf: Field): boolean {
  const k = afterKey.get(mf);
  afterKey.delete(mf);
  if (!k || k.state !== stateOf(mf)) return false;
  if ("dms" in k.back) return dmsBack(mf);
  if ("bracket" in k.back) {
    // (R1094: the bracket, the next atom on the level after `bracket`, gives way to the base again; R1102: all a key wrote)
    const q = k.back.tail === undefined ? nextOn(mf, k.back.bracket) : mf.lastOffset - k.back.tail;
    if (q === undefined) return false;
    mf.selection = { ranges: [[k.back.bracket, q]] };
    mf.insert(k.back.atoms, { format: "latex", selectionMode: "after" });
    if (k.back.caret !== undefined) mf.position = k.back.caret; // (R1124: the key wrote before the chip)
    return true;
  }
  if ("before" in k.back) {
    // (R1020: the template's own atoms go, the ^ after them stays, the caret before it)
    const n = beforeCaret(mf, k.back.before);
    if (!n) return false;
    mf.selection = { ranges: [[n.start, n.reach]] };
    mf.executeCommand("deleteBackward");
    return true;
  }
  if ("hole" in k.back) {
    // (F596: all the key put in a one-line base's □ goes, its own `^2` too, and the □ shows again, selected)
    mf.selection = { ranges: [[k.back.hole, k.back.end]] };
    mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
    return true;
  }
  if ("sign" in k.back) {
    // (R989: the sign goes, the base's □ stays selected)
    const o = k.back.sign;
    mf.selection = { ranges: [[o, o + 1]] };
    mf.executeCommand("deleteBackward");
    mf.selection = { ranges: [[o, o + 1]] };
    return true;
  }
  // (R989: the template goes, the base shows □ again, selected, as before the key)
  const p = baseTemplate(mf, k.back.base);
  if (!p) return false;
  mf.selection = { ranges: [[p.start, p.base]] };
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
}

/** F596: the offset before the selected □ that is a one-line power's base, or undefined (a key typed now goes into it). */
export function lineHole(mf: Field): number | undefined {
  const r = mf.selection.ranges;
  if (mf.selectionIsCollapsed || r.length !== 1 || !r[0]) return undefined;
  const [a, b] = [Math.min(...r[0]), Math.max(...r[0])];
  const caret = b + 1;
  return b === a + 1 && latexAt(mf, b) === PLACEHOLDER && caret <= mf.lastOffset && isCaret(mf, caret) ? a : undefined;
}

/** R1020: the node from `s`, no value in any of its boxes, that stands right before a one-line caret on its level, or undefined. */
function beforeCaret(mf: Field, s: number): BoxNode | undefined {
  const d = depthAt(mf, s);
  let q = s + 1;
  while (q <= mf.lastOffset && (depthAt(mf, q) > d || (depthAt(mf, q) === d && !isCaret(mf, q)))) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d) return undefined;
  const n = nodeAt(mf, q - 1);
  return n && n.start === s && n.reach === q - 1 && n.boxes.every((b) => !holdsValue(mf, b)) ? n : undefined;
}

/**
 * ⌫ right after DMS, the key's ° ′ ″ and their boxes go and no script after them: R973f1, on a pair, which stays, its □ selected;
 * R1056, before a power or a subscript, the caret back before it. True: handled.
 */
function dmsBack(mf: Field): boolean {
  const p = dmsPair(mf);
  const n = p?.dms ?? dmsBeforeScript(mf);
  if (!n) return false;
  mf.selection = { ranges: [[p ? p.pair.end : (n.boxes[1] as Box).from - 1, n.end]] };
  mf.executeCommand("deleteBackward");
  enterEnd(mf, p ? p.box : (n.boxes[0] as Box)); // (an empty degrees □, a power's empty base, is selected again)
  return true;
}

/** True if DMS `n` holds no value in its minutes and seconds (its scripts, there before the key, do not count: boxes.ts `bare` does). */
const bareMarks = (mf: Field, n: BoxNode): boolean => n.boxes.every((b, i) => i === n.main || !holdsValue(mf, b));

/** The empty pair at the cursor that is the degrees of a DMS with no value in its other boxes, with that DMS, or undefined. */
function dmsPair(mf: Field): { pair: BoxNode; box: Box; dms: BoxNode } | undefined {
  const c = cursor(mf, -1);
  const at = c === undefined ? undefined : where(mf, c, false);
  const n = at?.n;
  const b = at && !at.gap ? n?.boxes[at.k] : undefined;
  if (!n || !b || n.kind !== "pair" || at?.k !== n.main || n.reach !== n.end || holdsValue(mf, b) || n.end >= mf.lastOffset) return undefined;
  const t = dmsMark(mf, n.end + 1);
  const dms = t?.start === n.start && depthAt(mf, n.end + 1) === depthAt(mf, n.end) ? templateNode(mf, t) : undefined;
  return dms && bareMarks(mf, dms) ? { pair: n, box: b, dms } : undefined;
}

/** R1056: the DMS the cursor is in, no value in its minutes and seconds, with a script after it, or undefined. */
function dmsBeforeScript(mf: Field): BoxNode | undefined {
  const c = cursor(mf, -1);
  const n = c === undefined ? undefined : where(mf, c, false)?.n;
  return n && n.scripts.length > 0 && latexAt(mf, n.end) === "\\doubleprime" && bareMarks(mf, n) ? n : undefined;
}

// ---- where the cursor is -------------------------------------------------------------------------------------------------

/** The node whose last atom is at `c` (⌫ right after it), or undefined. */
function nodeBefore(mf: Field, c: number): BoxNode | undefined {
  const n = c >= 1 ? nodeAt(mf, c) : undefined;
  return n?.end === c ? n : undefined;
}

/**
 * The node that starts at `c` (Del right before it), or undefined: a template with a left edge (a mixed number's whole part, DMS's
 * degrees and a power's base are the line's own atoms), a pair with its function name, or a power whose base is a mark (eˣ, 10ˣ).
 */
function nodeAfter(mf: Field, c: number): BoxNode | undefined {
  if (c >= mf.lastOffset) return undefined;
  const p = atomAfter(mf, c);
  const t = ownerOf(mf, c + 1) ?? (p ? boxTemplate(mf, p) : undefined);
  if (t) return t.start === c && t.boxes[0]?.edge !== false ? templateNode(mf, t) : undefined;
  if (!p) return undefined;
  if (isPair(mf, p)) return nodeAt(mf, p);
  const q = isName(latexAt(mf, p)) ? pairAfter(mf, p) : undefined;
  if (q !== undefined) return nodeAt(mf, q);
  const w = powerAfter(mf, p) ?? (latexAt(mf, p) === "1" ? powerAfter(mf, p + 1) : undefined);
  return w?.baseKind === "mark" && w.start === c ? w : undefined;
}

/**
 * The node with the box that holds `c` (the innermost), and that box's index. `onLine`: a collapsed ⌫, for which the start of DMS's
 * typed degrees is a place on the line, not in the node (boxes.ts `locate`).
 */
function where(mf: Field, c: number, onLine: boolean): Where | undefined {
  const at = locate(mf, c, onLine);
  if (at) return { n: templateNode(mf, at.t), k: at.k, ...(at.gap ? { gap: true as const } : {}) };
  const d = depthAt(mf, c);
  if (d === 0) return undefined;
  let o = c;
  while (o > 0 && !(depthAt(mf, o) === d && latexAt(mf, o) === "")) o--;
  const n = nodeOwning(mf, o);
  const k = n ? n.boxes.findIndex((b) => c >= b.from && c <= b.e) : -1;
  return n && k >= 0 ? { n, k } : undefined;
}

/** The cursor, or the edge of a selected □ that fills a box (where a template's insert leaves the selection). */
function cursor(mf: Field, dir: -1 | 1): number | undefined {
  if (mf.selectionIsCollapsed) return mf.position;
  const r = mf.selection.ranges;
  if (r.length !== 1 || !r[0]) return undefined;
  const a = Math.min(...r[0]);
  const b = Math.max(...r[0]);
  if (mf.getValue(a, b, "latex") !== PLACEHOLDER) return undefined;
  return dir < 0 ? a : b;
}

/** R958 (F510): the ∫ whose `\,` or d is at `o` lies wholly in the selection `a`‥`b` (its marks are then no cut through it). */
function intWithin(mf: Field, o: number, a: number, b: number): boolean {
  const d = depthAt(mf, o);
  let x = o - 1;
  while (x > a && !(depthAt(mf, x) === d && /^\\int(?![A-Za-z])/.test(latexAt(mf, x)))) x--;
  const t = x > a ? boxTemplate(mf, x) : undefined;
  return t !== undefined && t.start >= a && t.end <= b;
}

/**
 * A selection that is all of a box below the line (a node the first press selected inside a bracket body, an exponent or a
 * fraction's part): ⌫ and Del leave □ there, selected (rule 4). MathLive's own delete of such a selection can take the box's owner
 * with it: `\left(\left(□\right)^{-1}\right)^{-1}` with the inner power selected left `^{-1}` (R26d). True: handled.
 */
function keepSelectedBox(mf: Field): boolean {
  if (mf.selectionIsCollapsed) return false;
  const r = mf.selection.ranges;
  if (r.length !== 1 || !r[0]) return false;
  const a = Math.min(...r[0]);
  const b = Math.max(...r[0]);
  const d = depthAt(mf, a);
  if (!(startsBox(mf, a) || isDegrees(mf, a, b)) || b <= a || depthAt(mf, b) !== d) return false;
  if (!endsBox(mf, b)) return false;
  for (let o = a + 1; o < b; o++) if (depthAt(mf, o) < d) return false;
  // (one box only: no mark of lim, Σ, Π, ∫, evaluate-at or EQ inside the selection, nor one of a DMS it cuts through)
  for (let o = a + 1; o <= b; o++) {
    if (depthAt(mf, o) !== d) continue;
    if (boxMark(mf, o) || (isIntMark(mf, o) && !intWithin(mf, o, a, b))) return false;
    const m = dmsMark(mf, o);
    if (m && (m.start < a || m.end > b)) return false;
  }
  if (mf.getValue(a, b, "latex") === PLACEHOLDER) return false;
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
}
