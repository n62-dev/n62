// SPDX-License-Identifier: GPL-3.0-or-later
// R953: the entry line's checks, shared by the ⌫ grid (test/bksp-grid.spec.ts, R26a, R941) and the entry sweep
// (test/entrysweep.spec.ts, scripts/entrysweep.ts). Plain functions of the line's LaTeX, caret and selection before and after a
// press, derived from the rules, not from today's output (README.md lists each check with its rule):
//   s1  no page or console error, the line's LaTeX parses in MathLive, the caret is inside the line (lineProblem);
//   s2  Enter: a row's input is the line; a line with an empty box or a parse error gives an error row and the line stays, R899 (enterProblem);
//   s3  Paste: the clipboard's number goes on as one term, never joined to a number of the line (pasteGlued);
//   b1  (the grid's (a)) no dead ⌫ or Del away from the line's edge (deadPress);
//   b2  (b) at most one typed digit per press, except right after a press that selected (digitsDropped);
//   b3  (c) no digits of two boxes of one node side by side (gluedDigits);
//   b4  (d) the presses to the empty line are bounded (drainProblem);
//   b5  (e) a two-box node's separator goes only with its node (separatorLeft; the grid: markProblem);
//   b6  one ⌫ per key press: a key that inserts, then ⌫ right after it, leaves the line and caret as before the key (oneBksp).
import { validateLatex } from "mathlive/ssr";
import { ENTRY_MACROS } from "../../src/entry/macroTable.ts";

/** The line after a press: its LaTeX, the caret, the last offset, the selection's ranges (JSON) and its LaTeX ("" when collapsed),
 *  and (the grid) the parser's reading. */
export interface Snap {
  value: string;
  pos: number;
  last: number;
  sel: string;
  selTex: string;
  parsed?: string;
}

// ---- marks (point 1, (e)) -------------------------------------------------------------------------------------------
const MARK_RE = new RegExp(
  [
    String.raw`\\left(?:[(|.]|\\\{)`,
    String.raw`\\right(?:[)|.]|\\\})`,
    String.raw`\\(?:sin|cos|tan|arcsin|arccos|arctan|ln|log|exponentialE|sqrt|frac|tfrac|partial|lim|int|sum|prod|to|degree|prime|doubleprime|div|operatorname|begin|end)(?![A-Za-z])`,
    String.raw`\\text\{if \}`,
    String.raw`\\mathrm\{d\}`,
    String.raw`\\char"5E`,
    String.raw`\\\\`,
    String.raw`[\^_&,;=]`,
  ].join("|"),
  "g",
);
/** The marks of a line (brackets, function names, template commands, ^ _ & , ; =) and how often each stands. */
export const marksOf = (line: string): Map<string, number> => {
  const m = new Map<string, number>();
  for (const t of line.match(MARK_RE) ?? []) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
};
export const count = (line: string, re: RegExp): number => (line.match(re) ?? []).length;

/** Point 1 and 2 of "⌫ and Del keep a template whole": what a line must never hold, whatever the template. */
export function lineProblems(raw: string): string[] {
  const out: string[] = [];
  const line = raw.replace(/\\placeholder\{\}/g, "□"); // an empty box is a □, not an empty group
  // no half pair: every \left has its \right; a \left. belongs only to the evaluate-at bar; a \right. to nothing
  const lefts = count(line, /\\left(?:[(|[.]|\\\{)/g);
  const rights = count(line, /\\right(?:[)|\].]|\\\})/g);
  if (lefts !== rights) out.push("half pair");
  if (count(line, /\\left\./g) > count(line, /\\right\|_/g)) out.push("\\left. without an evaluate-at bar");
  if (/\\right\./.test(line)) out.push("\\right.");
  // no exponent or subscript without a base: at the start of the line or of a group, after an operator or a bracket
  if (/(^|[{+\-=,]|\\times|\\div|\\left(?:[(|.]|\\\{)|&)\s*[\^_]/.test(line)) out.push("^ or _ without a base");
  // an emptied bracket body keeps its box: \left(\right) with nothing inside is a lost □ (point 2)
  if (/\\left(?:[(|[.]|\\\{)\s*\\right/.test(line)) out.push("an emptied box without □");
  // no box deleted: an empty group, an empty slot next to a mark, two marks side by side
  if (/\{\}/.test(line)) out.push("empty group");
  if (/[(,;]\s*[,;]|[,;]\s*\\right\)|\\left\(\s*[,;]/.test(line)) out.push("EQ without a box");
  if (/(\{|\\to|=)\s*(\\to|=|\})/.test(line.replace(/\\to\}/g, "\\to }"))) out.push("a box lost next to →, = or }");
  // (degrees lost: a ° at the start of the line or a box, or after an operator; a ″ right before a ° is a DMS that fills
  // another's degrees, as a DMS inserted on its □ leaves it)
  if (/\\(degree|prime)\s*\\(prime|doubleprime)|(^|[{+\-=,&]|\\times|\\div|\\left[(|.])\s*\\degree/.test(line)) out.push("a DMS box lost");
  if (/(\\begin\{[a-z]+\}|\\\\|&)\s*(&|\\\\|\\end)/.test(line)) out.push("a matrix or piecewise cell lost");
  if (/\\text\{if \}\s*(\\\\|\\end)/.test(line)) out.push("piecewise condition lost");
  if (/\\partial\}|\\mathrm\{d\}\s*$|\\,\s*\\mathrm\{d\}\s*\}/.test(line)) out.push("∂ or d without its box");
  return out;
}

/** Point 1, lone marks: the marks of the template are all there (in the same ratio) or all gone. (e): a two-box node's
 *  separator `,` or `;` is one of the marks, so it never stays behind (`par(5,20)` is not `5,20`). */
export function markProblem(line: string, base: Map<string, number>): string | undefined {
  if (line === "") return undefined;
  const now = marksOf(line);
  let ratio: number | undefined;
  for (const [mark, n] of base) {
    const r = (now.get(mark) ?? 0) / n;
    if (ratio === undefined) ratio = r;
    else if (Math.abs(r - ratio) > 1e-9) return `${mark === "," || mark === ";" ? "separator" : "lone mark"} ${mark}: ${now.get(mark) ?? 0} of ${n}`;
  }
  return undefined;
}

// ---- digits ((b), (c)) ----------------------------------------------------------------------------------------------
// The one-line caret `\char"5E` has a 5 that is no typed digit. MathLive writes a fraction of one-character boxes without braces
// (`\frac38`): its boxes get their braces back, so 3 and 8 stay two runs.
export const digitsOf = (line: string): string =>
  line
    .replace(/\\char"5E/g, "")
    .replace(/\\(t?frac)([0-9A-Za-z])([0-9A-Za-z])/g, "\\$1{$2}{$3}")
    .replace(/\\(t?frac)([0-9A-Za-z])\{/g, "\\$1{$2}{")
    .replace(/\\(t?frac)(\{[^{}]*\})([0-9A-Za-z])/g, "\\$1$2{$3}");
export const nDigits = (line: string): number => count(digitsOf(line), /\d/g);

/** (c): a gap between two digit runs of a line puts them in sibling boxes of one node when it closes a group the first is in
 *  and opens one the second is in (`}{` of a fraction, `]{` of a root), or holds a separator (`,` `;` `&` `\\`) beside them
 *  (par's). A gap that only opens (a bare node's main content meeting the box before it: `5\sin(23)`), only closes, or holds a
 *  whole node (`\left(\right)`, `\sin\left(\right)`) is the line's own: the digits around it are not boxes of one node. */
export function partialGap(raw: string): boolean {
  const gap = raw.replace(/\\(left|right)(?:\\[{}]|[()[\]|.])/g, "\\$1");
  let depth = 0;
  let low = 0;
  for (const m of gap.matchAll(/\\left|\\right|[{[}\]]|\\\\|[,;&]/g)) {
    const t = m[0];
    if (t === "\\left" || t === "{" || t === "[") depth++;
    else if (t === "\\right" || t === "}" || t === "]") low = Math.min(low, --depth);
    else if (depth === 0) return true;
  }
  return low < 0 && depth - low > 0;
}

/** b3, the grid's (c): the digits of two boxes of one node put side by side by a press. */
export function gluedDigits(before: string, after: string): string | undefined {
  const b = digitsOf(before);
  const a = digitsOf(after);
  const runs = [...b.matchAll(/\d+/g)];
  for (let i = 0; i + 1 < runs.length; i++) {
    const [x, y] = [runs[i] as RegExpMatchArray, runs[i + 1] as RegExpMatchArray];
    const joined = x[0] + y[0];
    const gap = b.slice((x.index as number) + x[0].length, y.index as number);
    if (partialGap(gap) && a.includes(joined) && !b.includes(joined)) return `the digits ${x[0]} and ${y[0]} of two boxes side by side (${joined})`;
  }
  return undefined;
}

// ---- the caret and the selection ------------------------------------------------------------------------------------
const LONE_BOX = "\\placeholder{}";
/** An emptied box shows its □ selected: that is the caret. */
export const loneBox = (s: Snap): boolean => s.selTex.trim() === LONE_BOX;
/** A node is selected: a selection that is not collapsed and not one □. */
export const selectsNode = (s: Snap): boolean => s.selTex !== "" && !loneBox(s);
/** The caret: no selection, or a selected lone □. */
export const caretOnly = (s: Snap): boolean => !s.selTex || loneBox(s);

export type Del = "deleteBackward" | "deleteForward";

/** b1, the grid's (a): a ⌫ or Del that leaves the line unchanged and selects no new node did nothing but move, or nothing: only
 *  at the line's edge (its start for ⌫, its end for Del) may it do nothing (a selected lone □ counts as the caret there). */
export function deadPress(prev: Snap, now: Snap, del: Del): string | undefined {
  if (now.value !== prev.value || (selectsNode(now) && now.sel !== prev.sel)) return undefined;
  const ranges = JSON.parse(prev.sel) as number[][];
  const lo = Math.min(...ranges.map((r) => Math.min(r[0] as number, r[1] as number)));
  const hi = Math.max(...ranges.map((r) => Math.max(r[0] as number, r[1] as number)));
  if (caretOnly(prev) && (del === "deleteBackward" ? lo === 0 : hi === prev.last)) return undefined;
  return `${del} ${now.pos === prev.pos && now.sel === prev.sel ? "did nothing" : "only moved the caret or the selection"}`;
}

/** b2, the grid's (b): a press removes at most one typed digit, except right after a press that selected a node. `typed` counts
 *  a line's typed digits (the grid leaves out a template's own; the sweep, sweepTyped). */
export function digitsDropped(prev: Snap, now: Snap, typed: (line: string) => number = nDigits): string | undefined {
  const n = typed(prev.value) - typed(now.value);
  return !selectsNode(prev) && n > 1 ? `${n} typed digits removed by one press` : undefined;
}
/** The sweep's typed digits: a 10ˣ's own 10 (`10^`) and the one-line caret's 5 are no typed digit. */
export const sweepTyped = (line: string): number => nDigits(line.replace(/10\^/g, "^"));
/** b2 in the sweep: the line cannot tell a 10ˣ's own 10 from a typed one (a 6 typed between the 10 and its power is `106^`), so a
 *  press fails only when it removes more than one digit counted either way. */
export const sweepDigitsDropped = (prev: Snap, now: Snap): string | undefined =>
  digitsDropped(prev, now, nDigits) && digitsDropped(prev, now, sweepTyped);

// ---- b4: the presses to the empty line -------------------------------------------------------------------------------
/** The most ⌫ presses b4 makes: the line's last offset + 3 (two past the bound, so a line that misses it shows as never empty). */
export const drainLimit = (last: number): number => last + 3;
/** b4, the grid's (d) for any line: ⌫ from the line's end reaches the empty line in at most `last + 1` presses, `last` being the
 *  line's last offset when the presses start (one press per caret place; a node's branches are caret places of their own, so
 *  the press that selects a node first is inside the bound). `ends` is false when the line never got empty. */
export function drainProblem(presses: number, last: number, ends: boolean): string | undefined {
  if (!ends) return `never reached the empty line in ${presses} presses (last offset ${last})`;
  return presses > last + 1 ? `${presses} presses to the empty line, at most ${last + 1} (the line's last offset + 1)` : undefined;
}

// ---- b5: separators -------------------------------------------------------------------------------------------------
/** The separators (`,` `;`) of a line that stand outside every two-box node's own brackets (`\operatorname{par}\left(…\right)` at
 *  its top level): typed ones, or ones a press left behind. */
export function looseSeparators(line: string): number {
  let loose = 0;
  const stack: boolean[] = []; // per open group: is it a node's own bracket (its top level holds the node's separator)
  for (let i = 0; i < line.length; ) {
    const rest = line.slice(i);
    const open = /^\\operatorname\{[A-Za-z]+\}\\left\(/.exec(rest) ?? /^\\left(?:\\\{|[([|.])/.exec(rest) ?? /^[{[]/.exec(rest);
    if (open) {
      stack.push(open[0].startsWith("\\operatorname"));
      i += open[0].length;
      continue;
    }
    const close = /^\\right(?:\\\}|[)\]|.])/.exec(rest) ?? /^[}\]]/.exec(rest);
    if (close) {
      stack.pop();
      i += close[0].length;
      continue;
    }
    if (rest.startsWith("\\")) {
      i += (/^\\(?:[A-Za-z]+|.)/.exec(rest)?.[0].length ?? 1);
      continue;
    }
    if ((rest[0] === "," || rest[0] === ";") && stack.at(-1) !== true) loose++;
    i++;
  }
  return loose;
}
/** b5, the grid's (e): a press never leaves a node's separator behind: the loose separators never grow by a ⌫ or Del. */
export function separatorLeft(prev: Snap, now: Snap): string | undefined {
  const [b, a] = [looseSeparators(prev.value), looseSeparators(now.value)];
  return a > b ? `a separator left its node (${b} loose before, ${a} after)` : undefined;
}

// ---- b6: one ⌫ per key press ----------------------------------------------------------------------------------------
/** b6 (owner, 2026-10-15; decisions.md "⌫ and Del follow one model"): a key that inserts (a typed character or a template, one
 *  that takes the term before it too), then ⌫ right after it, leaves the line and the caret as they were before the key. Not
 *  asked when a node was selected before the key (the key took the selection) or the key left the line as it was. */
/** A matrix's empty cells written alike: a grown cell holds nothing, a cell ⌫ emptied holds □ (rule 1); the field draws both as □. */
const emptyCells = (v: string): string => v.replace(/(&|\\\\|\\begin\{[a-z]*matrix\})\s*(?:\\placeholder\{\})?\s*(?=&|\\\\|\\end\{)/g, "$1");
export function oneBksp(beforeKey: Snap, afterKey: Snap, afterBksp: Snap): string | undefined {
  if (selectsNode(beforeKey)) return undefined;
  if (afterKey.value === beforeKey.value) return undefined; // (the key put nothing on the line: a space in maths only moves the caret)
  // (the line as before; the caret where it was, or on an emptied □ shown selected, rule 1)
  if (afterBksp.value === beforeKey.value && (afterBksp.pos === beforeKey.pos || loneBox(afterBksp))) return undefined;
  if (afterBksp.value !== beforeKey.value && emptyCells(afterBksp.value) === emptyCells(beforeKey.value)) return undefined; // (the cell's □)
  return `the key and ⌫ left ${afterBksp.value || "(empty)"} at ${afterBksp.pos}, not ${beforeKey.value || "(empty)"} at ${beforeKey.pos}`;
}

// ---- s1, s2 ---------------------------------------------------------------------------------------------------------
/** Commands the field knows that MathLive's SSR build (validateLatex) calls unknown (macros.test.ts). */
const FIELD_COMMANDS = new Set(["\\exponentialE", "\\imaginaryI"]);
/** s1: the line's LaTeX parses in MathLive (with the entry line's macros) and the caret is inside it. */
export function lineProblem(s: Snap): string | undefined {
  const errs = validateLatex(s.value, { macros: ENTRY_MACROS as never }).filter((e) => !(e.code === "unknown-command" && FIELD_COMMANDS.has(e.arg ?? "")));
  if (errs.length > 0) return `MathLive cannot parse the line: ${errs.map((e) => `${e.code}${e.arg ? ` ${e.arg}` : ""}`).join(", ")}`;
  if (s.pos < 0 || s.pos > s.last) return `the caret ${s.pos} is outside the line (0 to ${s.last})`;
  return undefined;
}

/** What Enter did: the line before and after, the rows before and after, the newest row's input and status. */
export interface EnterStep {
  line: string;
  /** The line holds an empty box or the parser refuses it. */
  bad: boolean;
  after: string;
  rows: number;
  rowsAfter: number;
  input?: string;
  status?: string;
}
/** s2: Enter never adds a row whose input differs from the line, nor more than one; a line with an empty box or a parse error
 *  is refused (the line stays, no row) or gives an error row and the line stays (R899; R154: the outline says the last Enter made one), never a result. */
export function enterProblem(e: EnterStep): string | undefined {
  const added = e.rowsAfter - e.rows;
  if (added === 0) return e.after === e.line || e.line === "" ? undefined : `no row, but the line changed to ${e.after || "(empty)"}`;
  if (added !== 1) return `${added} rows for one Enter`;
  if (e.input !== e.line) return `the row's input ${e.input} is not the line ${e.line}`;
  if (e.bad && e.status !== "error") return `a line with an empty box or a parse error gave a row with status ${e.status}`;
  if (e.bad && e.after !== e.line) return `a parse error gave its error row but the line changed to ${e.after || "(empty)"}, not kept (R899)`; // R899
  return undefined;
}
/** The line holds an empty box. */
export const hasEmptyBox = (line: string): boolean => line.includes(LONE_BOX);

// ---- s3: a Paste is one term ------------------------------------------------------------------------------------------
const runsOf = (line: string): string[] => digitsOf(line).match(/\d+/g) ?? [];
/** s3 (docs/04 2.6, R937: what goes on the line is one term; bug list 5: 5×5 then Paste 36 gave 5×536 = 2680): a Paste never
 *  joins digits into a number that was neither on the line nor on the clipboard. A run of digits after it passes when it stood
 *  on the line before, is a run of the clipboard's text, or is part of a run that stood before (a number the Paste split). */
export function pasteGlued(before: string, after: string, clip: string): string | undefined {
  const had = runsOf(before);
  const ok = new Set([...had, ...(clip.match(/\d+/g) ?? [])]);
  const glued = runsOf(after).find((r) => !ok.has(r) && !had.some((h) => h.includes(r)));
  return glued === undefined ? undefined : `Paste of ${clip} made the number ${glued}, on neither the line nor the clipboard`;
}
