// SPDX-License-Identifier: GPL-3.0-or-later
// ⌫ and Del at a template (R23, bug F10; R26c, bug F15; R26d, bug F17; R26e, bug F18; decisions.md "⌫ at a bracket"
// and "⌫ and Del keep a template whole"; R26f, bug F19; R26g, bug F20; R26h, bug F21). MathLive's own delete at the start of a `\left…\right` body
// turns the opening bracket into `\left.` and is stuck there, right after a pair it turns the closing bracket into
// `\right.`, a deleted base leaves its exponent on whatever stands before it, a fraction or a root loses an emptied box
// or joins its parts, lim, Σ, Π and ∫ lose their bounds and marks, and a matrix or piecewise loses an emptied cell, is
// stuck at the start of a cell and goes whole from right after it, any ⌫ in a log base deletes the whole log, and EQ's
// comma, DMS's ° ′ ″ and the evaluate-at bar go as plain atoms (R26h, F21); this module takes those presses first.
// Public MathLive API only: offsets, `getElementInfo`, `selection`, `position`, `getValue`, `insert`. Plain TS.
// What a box is, how MathLive numbers a line, and every node's description (pairs and powers too, R943: `nodeAt`): boxes.ts.
import type { MathfieldElement } from "mathlive";
import {
  type Box,
  type BoxNode,
  type PowerNode,
  PLACEHOLDER,
  isName,
  LETTERS,
  LOG_BASE,
  isNumberPart,
  boxTemplate,
  nodeAt,
  nodeOwning,
  powerAfter,
  isPowerNode,
  isScript,
  bare,
  templateNode,
  ownerOf,
  locate,
  startsBox,
  boxEmpty,
  atomAfter,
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
} from "./boxes.ts";
import { numberRunStart } from "./numberRun.ts";

type Field = Pick<
  MathfieldElement,
  "getElementInfo" | "lastOffset" | "selection" | "selectionIsCollapsed" | "position" | "getValue" | "insert" | "executeCommand"
>;

/**
 * ⌫ and Del at a template. At a box's start (Del: its end) or in an empty box, every node follows rule 3 (atBoxEdge): a
 * node with no value in its other boxes goes and keeps its main content, any other is selected first. Right after a
 * node (Del: right before it) the cursor steps in (R945). Templates with boxes of their own (fractions, roots, lim, Σ, Π,
 * ∫, tables, the log base, EQ, DMS, evaluate-at) are deleteAtBoxes', powers deleteAtPower's, a pair's the rest of this
 * function's. The pair, its name and its scripts are a node of boxes.ts (nodeAt).
 * True: handled; false: MathLive's own delete applies.
 */
export function deleteAtTemplate(mf: Field, dir: -1 | 1): boolean {
  if (keepSelectedBox(mf)) return true;
  if (dir < 0 && mf.selectionIsCollapsed) {
    const s = nameGap(mf, mf.position);
    if (s !== undefined) mf.position = s;
  }
  const c = cursor(mf, dir);
  if (c === undefined) return false;
  if (deleteAtPower(mf, c, dir)) return true;
  if (deleteAtBoxes(mf, c, dir)) return true;
  const t = dir < 0 ? fromStart(mf, c) : fromEnd(mf, c);
  if (t) return atBoxEdge(mf, t, Math.max(0, t.boxes.findIndex((b) => c >= b.from && c <= b.e)), dir);
  if (!mf.selectionIsCollapsed) return false;
  return stepIn(mf, c, dir) || keepBox(mf, c, dir) || inLogBase(mf, c, dir);
}

/**
 * R47 (F39): `c` is the gap between a function's name and its pair (`log‸(`), where ◀ ▶ never stop (stops.ts) but a
 * set position or a hardware key can still leave the cursor. MathLive's own ⌫ there deleted the name alone, leaving
 * `(100)`. ⌫ there acts as at the start of the body (point 4): returns the body's sentinel, or undefined. Del there is
 * already point 5's step into the body (`stepIn`).
 */
function nameGap(mf: Field, c: number): number | undefined {
  if (c < 1 || !isName(latexAt(mf, c))) return undefined;
  const d = depthAt(mf, c);
  let q = c + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d || !isPair(mf, q) || atomStart(mf, q) !== c) return undefined;
  return c + 1;
}

/**
 * ⌫ inside a log base, where nothing above applied (a character of a base with more than one): MathLive's own ⌫ there
 * deletes the whole log with its base (`onDelete`, mathlive.mjs 31863). Select the one atom before the cursor and
 * delete the selection instead: that goes through `deleteRange`, which deletes only it (R26h). True: handled.
 */
function inLogBase(mf: Field, c: number, dir: -1 | 1): boolean {
  const d = depthAt(mf, c);
  if (dir > 0 || c < 1 || d === 0 || latexAt(mf, c) === "") return false;
  let q = c + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) >= d) q++;
  if (q > mf.lastOffset || depthAt(mf, q) !== d - 1 || !LOG_BASE.test(latexAt(mf, q))) return false;
  mf.selection = { ranges: [[atomStart(mf, c), c]] };
  mf.executeCommand("deleteBackward");
  return true;
}

/**
 * Rule 3 (R944; the owner's yes of 2026-11-28, one rule for every node): ⌫ at the start of box `k` of node `n`, or in an
 * empty one, and Del at its end. A bare node (no value in its other boxes, the scripts after it included: boxes.ts `bare`)
 * goes and its main box's content stays, a box it filled shows □ again; the cursor stands where the box was: before the
 * content from a box in front of the main one (or the start of the main one), after it from a box behind it (or the end of
 * the main one). Any other node is selected, and the next press deletes it: no press removes a value the cursor does not
 * stand next to, and none glues two boxes (`5‸23`, `par(520)`). The fraction is no exception. True.
 */
function atBoxEdge(mf: Field, n: BoxNode, k: number, dir: -1 | 1): true {
  mf.selection = { ranges: [[n.start, n.reach]] };
  if (!bare(mf, n)) return true;
  const main = n.main === undefined ? undefined : (n.boxes[n.main] as Box);
  const content = main ? mf.getValue(main.s, main.e, "latex") : "";
  if (main && content !== "" && content !== PLACEHOLDER) {
    if (n.kind === "power") {
      // the base stays where it is: only the empty exponent goes, the cursor after the base
      mf.selection = { ranges: [[main.e, n.reach]] };
      mf.executeCommand("deleteBackward");
    } else {
      const before = k < (n.main as number) || (k === n.main && dir < 0);
      mf.insert(content, { format: "latex", selectionMode: before ? "before" : "after" });
    }
  } else if (fillsRange(mf, n.start, n.reach)) mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  else mf.executeCommand("deleteBackward");
  return true;
}

/**
 * ⌫ right after a pair (dir −1), or Del right before a pair or the function name that owns it (dir +1): the cursor
 * steps into the body, to its end (start), and nothing is deleted (point 5, F15). A body that holds only □ gets the □
 * selected, as after the key, so the next press removes the template. A name with boxes of its own is not stepped
 * into here: lim's, Σ's and Π's bounds and a log base are deleteAtBoxes' (R26f, R26h). True: handled.
 */
function stepIn(mf: Field, c: number, dir: -1 | 1): boolean {
  let q: number;
  if (dir < 0) {
    q = c;
    if (q === 0 || !isPair(mf, q)) return false;
  } else {
    const d = depthAt(mf, c);
    let p = c + 1;
    while (p <= mf.lastOffset && depthAt(mf, p) > d) p++;
    if (p > mf.lastOffset || depthAt(mf, p) !== d || atomStart(mf, p) !== c) return false;
    if (isPair(mf, p)) q = p;
    else {
      const name = latexAt(mf, p);
      // the name must own no box: no parts, or only its letters
      if (!isName(name) || (p !== c + 1 && !LETTERS.test(name))) return false;
      q = p + 1;
      while (q <= mf.lastOffset && depthAt(mf, q) > d) q++;
      if (q > mf.lastOffset || !isPair(mf, q) || atomStart(mf, q) !== p) return false;
    }
  }
  const s = atomStart(mf, q) + 1; // the body's sentinel
  if (q - 1 === s + 1 && latexAt(mf, q - 1) === PLACEHOLDER) mf.selection = { ranges: [[s, q - 1]] };
  else mf.position = dir < 0 ? q - 1 : s;
  return true;
}

/**
 * ⌫ right after (Del right before) the only atom of a pair's body: the body shows □ again instead of going empty
 * (point 2), with the □ selected, so the next press removes the template (R23) and a digit typed now fills the box.
 * A lone □ there is the empty body itself: the press removes the template. True: handled.
 */
function keepBox(mf: Field, c: number, dir: -1 | 1): boolean {
  const a = dir < 0 ? c : c + 1; // the atom the press would delete
  if (a < 2 || a >= mf.lastOffset) return false;
  const d = depthAt(mf, a);
  const s = a - 1;
  if (d === 0 || depthAt(mf, s) !== d || latexAt(mf, s) !== "") return false; // an atom with parts, or not the first
  if (!isPair(mf, a + 1) || depthAt(mf, a + 1) !== d - 1 || atomStart(mf, a + 1) + 1 !== s) return false;
  if (latexAt(mf, a) === PLACEHOLDER) {
    const t = dir < 0 ? fromStart(mf, s) : fromEnd(mf, a);
    return t ? atBoxEdge(mf, t, 0, dir) : false;
  }
  mf.selection = { ranges: [[s, a]] };
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
}

// ---- powers (R26d, F17) --------------------------------------------------------------------------------------------------
// MathLive keeps an exponent as an atom of its own (latex `^…`) right after its base, its box one level deeper: `5^{23}` is 1
// `5`, 2 (the exponent's sentinel), 3 `2`, 4 `3`, 5 `^{23}`. Deleting the base leaves the exponent on whatever stands before
// it, and a box emptied by ⌫ disappears. A power is a node of boxes.ts (base: the main box, no left edge; the exponent), and
// rule 3 reads it as it reads every node (atBoxEdge): at the exponent's start, in an empty exponent or an empty □ base, ⌫ removes
// a power whose exponent holds no value (the base stays, the cursor after it) and selects any other first; Del is the mirror at
// the end of the base and of the exponent. A power that went with its exponent never moves it to the base before it (point 6).
// The bases of eˣ and 10ˣ are marks: the power has no main box and goes whole. A typed subscript (`x_1`, Shift + ␣ then 1; R117,
// bu-10) is kept the same way. evaluate-at's subscript is deleteAtBoxes'.

/**
 * ⌫ (dir −1) or Del (dir +1) at a power. `c` is the cursor, or the edge of a selected □ (cursor()). True: handled.
 * The atom the press would delete (or the □ it acts on) decides:
 * - the exponent's sentinel: ⌫ at the start of the exponent, Del at the end of the base: rule 3.
 * - the exponent atom: ⌫ right after the power steps into the exponent (R945); Del at the end of the exponent is rule 3.
 * - the exponent's only atom: □ shows again; a □ there is the empty exponent: rule 3.
 * - the base: an emptied base shows □ (point 6); a □ base or a mark is rule 3. A digit of a longer number goes alone, so the
 *   number is the base.
 */
function deleteAtPower(mf: Field, c: number, dir: -1 | 1): boolean {
  const sel = !mf.selectionIsCollapsed; // then a □ is selected, and `c` is its edge on the side of the press
  const t = sel ? (dir < 0 ? c + 1 : c) : dir < 0 ? c : c + 1;
  if (t < 1 || t > mf.lastOffset) return false;
  const tl = latexAt(mf, t);

  // the exponent's sentinel: ⌫ at its start, or Del at the end of the base
  if (!sel && tl === "") {
    const p = nodeOwning(mf, t);
    return isPowerNode(p) ? atBoxEdge(mf, p, p.script, dir) : false;
  }
  // the exponent atom: ⌫ right after the power, or Del at the end of its exponent
  if (!sel && isScript(mf, t)) {
    const p = nodeAt(mf, t);
    if (!isPowerNode(p)) return false;
    if (dir < 0) toExponent(mf, p, "end");
    else atBoxEdge(mf, p, p.script, dir);
    return true;
  }
  // the exponent's only atom
  const box = nodeOwning(mf, t - 1);
  if (isPowerNode(box) && box.end === t + 1 && atomStart(mf, t) === t - 1) {
    if (tl === PLACEHOLDER) return atBoxEdge(mf, box, box.script, dir);
    if (sel) return false;
    mf.selection = { ranges: [[t - 1, t]] };
    mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
    return true;
  }
  // the base, or the 1 of 10ˣ's 10
  const ten = tl === "1" ? powerAfter(mf, t + 1) : undefined;
  const p = powerAfter(mf, t) ?? (ten?.baseKind === "mark" ? ten : undefined);
  if (!p || p.baseKind === "pair") return false;
  if (p.baseKind === "empty" || p.baseKind === "mark") return atBoxEdge(mf, p, p.baseKind === "empty" ? 0 : p.script, dir);
  // (a base with parts of its own, a root or a fraction, follows its own template's rules)
  if (sel || atomStart(mf, t) !== t - 1) return false;
  if (isNumberPart(tl) && numberRunStart(mf, t - 1, depthAt(mf, t)) < t - 1) {
    // a digit of a longer number (a digit, a point or the decimal comma `{,}` before it, R256): delete it alone
    // (MathLive's Del would take the exponent with it)
    mf.selection = { ranges: [[t - 1, t]] };
    mf.executeCommand("deleteBackward");
    return true;
  }
  mf.selection = { ranges: [[t - 1, t]] };
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
}

/** The cursor at the start or the end of the exponent; an exponent that holds only □ gets it selected. */
function toExponent(mf: Field, p: PowerNode, at: "start" | "end"): void {
  const s = p.base + 1;
  if (p.end - 1 === s + 1 && latexAt(mf, p.end - 1) === PLACEHOLDER) mf.selection = { ranges: [[s, s + 1]] };
  else mf.position = at === "start" ? s : p.end - 1;
}

// ---- templates with boxes (R26e-R26h) ------------------------------------------------------------------------
// The box model (which atoms make a template, its boxes and their edges) is boxes.ts, with notes on what MathLive's
// own delete does with each template. Points 2-5 of "⌫ and Del keep a template whole" instead, through deleteAtBoxes.

/** The cursor at the end (start) of box `b`; a box that holds only □ gets it selected, as after the key. */
function toBox(mf: Field, b: Box, at: "start" | "end"): void {
  if (b.e === b.s + 1 && latexAt(mf, b.e) === PLACEHOLDER) mf.selection = { ranges: [[b.s, b.e]] };
  else mf.position = at === "start" ? b.s : b.e;
}

/**
 * ⌫ (dir −1) or Del (dir +1) at a fraction, a root or any other template with boxes. `c` is the cursor, or the edge of a
 * selected □. True: handled.
 * - right after (Del: right before) the template: into its last (first) box, nothing deleted (R945);
 * - at the start of a box (Del: its end), in an empty box, or at a gap (lim's, ∫'s, evaluate-at's: the start of the box after
 *   it, Del: the end of the box before it): rule 3, atBoxEdge. A box with no left edge (a mixed number's whole part, DMS's
 *   degrees) has no start: ⌫ before its digits is on the line;
 * - on a box's only atom: □ shows again, selected.
 * Anything else (a character inside a box with more than one) is MathLive's own delete.
 */
function deleteAtBoxes(mf: Field, c: number, dir: -1 | 1): boolean {
  const sel = !mf.selectionIsCollapsed;
  if (!sel) {
    if (dir < 0) {
      const t = boxTemplate(mf, c);
      if (t?.end === c) {
        toBox(mf, t.boxes[t.boxes.length - 1] as Box, "end");
        return true;
      }
    } else {
      // (a mixed number and DMS start with their whole part or degrees: Del there acts in that box, below)
      const t = c < mf.lastOffset ? (ownerOf(mf, c + 1) ?? boxTemplate(mf, atomAfter(mf, c))) : undefined;
      if (t?.start === c && t.boxes[0]?.edge !== false) {
        toBox(mf, t.boxes[0] as Box, "start");
        return true;
      }
    }
  }
  const at = locate(mf, c, dir < 0 && !sel);
  if (!at) return false;
  const { t, k } = at;
  if (at.gap) {
    // a position that is no box: the start of the box after it (⌫) or the end of the box before it (Del)
    return sel ? false : atBoxEdge(mf, templateNode(mf, t), dir < 0 ? k + 1 : k, dir);
  }
  const b = t.boxes[k] as Box;
  const empty = boxEmpty(mf, b);
  if (dir > 0 && !sel && t.open && k === t.boxes.length - 1 && c === b.e && !endsBox(mf, c)) return false;
  if (dir < 0 && (c <= b.s || (empty && c <= b.e))) {
    // (a mixed number's typed whole part: the cursor before its digits is on the line, not in a box)
    if (b.edge === false && k === 0 && !empty && !sel) return false;
    return atBoxEdge(mf, templateNode(mf, t), k, dir);
  }
  if (dir > 0 && !sel && !empty && c < b.s) {
    // Del before a ∂ mark acts after it: the mark goes only with its template
    mf.position = b.s;
    if (!deleteAtTemplate(mf, 1)) mf.executeCommand("deleteForward");
    return true;
  }
  if (dir > 0 && (c === b.e || empty)) return atBoxEdge(mf, templateNode(mf, t), k, dir);
  // the box's only atom: □ shows again
  if (sel || b.e !== b.s + 1 || atomStart(mf, b.e) !== b.s) return false;
  if (dir < 0 ? c !== b.e : c !== b.s) return false;
  mf.selection = { ranges: [[b.s, b.e]] };
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
}

/**
 * A selection that is all of a box below the line (a template the first press selected inside a bracket body, an
 * exponent or a fraction's part): ⌫ and Del leave □ there, selected (point 2). MathLive's own delete of such a
 * selection can take the box's owner with it: `\left(\left(□\right)^{-1}\right)^{-1}` with the inner power selected
 * left `^{-1}` (R26d). True: handled.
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
    if (boxMark(mf, o) || isIntMark(mf, o)) return false;
    const m = dmsMark(mf, o);
    if (m && (m.start < a || m.end > b)) return false;
  }
  if (mf.getValue(a, b, "latex") === PLACEHOLDER) return false;
  mf.insert(PLACEHOLDER, { format: "latex", selectionMode: "placeholder" });
  return true;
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

/** ⌫ at `c`: the start of a pair's body, or of the first box of a named pair (a log base, lim's bounds). */
function fromStart(mf: Field, c: number): BoxNode | undefined {
  const d = depthAt(mf, c);
  if (d === 0 || latexAt(mf, c) !== "") return undefined;
  let p = c + 1;
  while (p <= mf.lastOffset && depthAt(mf, p) >= d) p++;
  if (p > mf.lastOffset || atomStart(mf, p) + 1 !== c) return undefined;
  if (isPair(mf, p)) return nodeAt(mf, p);
  // the first box of the name's scripts
  const name = latexAt(mf, p);
  if (!isName(name) || LETTERS.test(name)) return undefined;
  let q = p + 1;
  while (q <= mf.lastOffset && depthAt(mf, q) > depthAt(mf, p)) q++;
  if (q > mf.lastOffset || !isPair(mf, q) || atomStart(mf, q) !== p) return undefined;
  return nodeAt(mf, q);
}

/** Del at `c`: the end of a pair's body. */
function fromEnd(mf: Field, c: number): BoxNode | undefined {
  const p = c + 1;
  if (p > mf.lastOffset || !isPair(mf, p) || depthAt(mf, c) !== depthAt(mf, p) + 1) return undefined;
  return nodeAt(mf, p);
}
