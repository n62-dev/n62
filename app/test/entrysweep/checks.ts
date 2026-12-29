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
//   b6g ⌫ after a key, the G2 way (R957): repeated ⌫ brings the line back to before the key within the key's atoms + 2 presses, never
//       through an orphan and never deleting what stood before the key (g2Walk);
//   b7  (R958) a ⌫ or Del never leaves a stray the line before it did not have: a half template, a ^ or _ without its base, a □
//       base beside a filled one (strayLeft);
//   b8  (R1059, R1059f1) a key that inserts leaves every bracket's, matrix's, root's and fraction's power on it (powerTaken).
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
  /** The caret (or a selected lone □) stands at the end of an exponent: where A1 puts it (R957). */
  expEnd?: boolean;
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
  // (R1050: only inside EQ's and ∥'s own bracket: a typed comma in `tan(3,)` or a list is no box mark, R973)
  if (separatorNodes(line).some((n) => /[(,;]\s*[,;]|[,;]\s*\\right\)|\\left\(\s*[,;]/.test(n))) out.push("EQ without a box");
  // (R973: a template's = and → stand in a subscript, Σ's, Π's, evaluate-at's and lim's; a typed = at a box's edge, Solve's `0=` in
  // a numerator, is the user's own line)
  if (/(\\to|=)\s*(\\to|=)/.test(line) || subscriptsOf(line).some((c) => /^\s*(\\to|=)|(\\to|=)\s*$/.test(c))) out.push("a box lost next to →, = or }");
  // (degrees lost: a ° at the start of the line or a box, or after an operator; a ″ right before a ° is a DMS that fills
  // another's degrees, as a DMS inserted on its □ leaves it)
  if (/\\(degree|prime)\s*\\(prime|doubleprime)|(^|[{+\-=,&]|\\times|\\div|\\left[(|.])\s*\\degree/.test(line)) out.push("a DMS box lost");
  if (/(\\begin\{[a-z]+\}|\\\\|&)\s*(&|\\\\|\\end)/.test(line)) out.push("a matrix or piecewise cell lost");
  if (/\\text\{if \}\s*(\\\\|\\end)/.test(line)) out.push("piecewise condition lost");
  // (∫'s d follows its thin space; a d alone is the unit day, R973: the unit line's `1\mathrm{d}`)
  if (/\\partial\}|\\,\s*\\mathrm\{d\}\s*(?:$|\})/.test(line)) out.push("∂ or d without its box");
  return out;
}

/** The contents of the line's subscripts (`_{…}`, nested braces kept), each without its braces. */
function subscriptsOf(line: string): string[] {
  const out: string[] = [];
  for (const m of line.matchAll(/_\{/g)) {
    const s = (m.index as number) + 2;
    let depth = 1;
    let e = s;
    for (; e < line.length && depth > 0; e++) depth += line[e] === "{" ? 1 : line[e] === "}" ? -1 : 0;
    out.push(line.slice(s, e - 1));
  }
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
  // (R973: ∫'s `\,d` splits its integrand from its variable, as a separator; ∫ itself opens a node that never closes on the line,
  // its variable box ending with it; a thin or thick space alone is no separator: `0∫□d□4` holds a whole ∫ between 0 and 4.
  // R989: a table opens at its `\begin` and closes at its `\end`, so its `&` and `\\` are its own: `3(□;□)3` holds a whole vector)
  const gap = raw
    .replace(/\\begin\{[a-z*]*\}/g, "\\left")
    .replace(/\\end\{[a-z*]*\}/g, "\\right")
    .replace(/\\(left|right)(?:\\[{}]|[()[\]|.])/g, "\\$1")
    .replace(/\\,\s*\\mathrm\{d\}/g, "&")
    .replace(/(?<!\\)\\[,;:!]/g, " ")
    .replace(/\\int(?![A-Za-z])/g, "\\left");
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

/** R989: `gap` is a lone `,` or `;` in a list's braces (Shift + 8, R54: one box; the user typed the separator, and ⌫ right after it
 *  deletes it as any leaf, rule 1: `{1,16}` ⌫ after the comma is `{116}`). `at`: where the gap's first digit run starts in `line`. */
function listComma(line: string, at: number, gap: string): boolean {
  if (!/^\s*[,;]\s*$/.test(gap)) return false;
  const open: string[] = [];
  for (const m of line.slice(0, at).matchAll(/\\left(?:\\[{}]|[()[\]|.])|\\right(?:\\[{}]|[()[\]|.])|\\begin\{[a-z*]*\}|\\end\{[a-z*]*\}|\\[{}]|[{}]/g)) {
    const t = m[0];
    if (t.startsWith("\\left") || t.startsWith("\\begin") || t === "{") open.push(t);
    else if (t.startsWith("\\right") || t.startsWith("\\end") || t === "}") open.pop();
  }
  return open.at(-1) === "\\left\\{";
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
    if (partialGap(gap) && !listComma(b, x.index as number, gap) && a.includes(joined) && !b.includes(joined)) return `the digits ${x[0]} and ${y[0]} of two boxes side by side (${joined})`;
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
 *  at the line's edge (its start for ⌫, its end for Del) may it do nothing (a selected lone □ counts as the caret there). The one
 *  press that only moves is A1's (R957, the G2 way): ⌫ right after a power goes back into its exponent's end. */
export function deadPress(prev: Snap, now: Snap, del: Del): string | undefined {
  if (now.value !== prev.value || (selectsNode(now) && now.sel !== prev.sel)) return undefined;
  if (del === "deleteBackward" && now.expEnd === true && caretOnly(now) && now.pos < prev.pos) return undefined;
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
/** One walk over a line's groups (a bracket, a brace, a bracket `[`): `open` gets each group's start offset and, for a
 *  node's own bracket (`\operatorname{NAME}\left(`), the node's name; `close` the offset after its closing token (so the
 *  node's text is `line.slice(start, close)`); `sep` each `,` or `;` and whether it stands at a node's own top level. */
function walkGroups(
  line: string,
  on: { open?: (start: number, name: string | undefined) => void; close?: (end: number) => void; sep?: (inNode: boolean) => void },
): void {
  const stack: (string | undefined)[] = []; // per open group: the node's name when it is a node's own bracket (its top level holds the node's separator)
  for (let i = 0; i < line.length; ) {
    const rest = line.slice(i);
    const node = /^\\operatorname\{([A-Za-z]+)\}\\left\(/.exec(rest);
    const open = node ?? /^\\left(?:\\\{|[([|.])/.exec(rest) ?? /^[{[]/.exec(rest);
    if (open) {
      stack.push(node?.[1]);
      on.open?.(i, node?.[1]);
      i += open[0].length;
      continue;
    }
    const close = /^\\right(?:\\\}|[)\]|.])/.exec(rest) ?? /^[}\]]/.exec(rest);
    if (close) {
      stack.pop();
      i += close[0].length;
      on.close?.(i);
      continue;
    }
    if (rest.startsWith("\\")) {
      i += (/^\\(?:[A-Za-z]+|.)/.exec(rest)?.[0].length ?? 1);
      continue;
    }
    if (rest[0] === "," || rest[0] === ";") on.sep?.(stack.at(-1) !== undefined);
    i++;
  }
}
/** The separators (`,` `;`) of a line that stand outside every two-box node's own brackets (`\operatorname{par}\left(…\right)` at
 *  its top level): typed ones, or ones a press left behind. */
export function looseSeparators(line: string): number {
  let loose = 0;
  walkGroups(line, { sep: (inNode) => { if (!inNode) loose++; } });
  return loose;
}
/** R1050: the texts of the line's EQ and ∥ nodes (`\operatorname{EQ}\left(…\right)`, `par`, nested ones too): the only place a
 *  `,` or `;` next to a bracket is a node's mark. A typed comma in a plain bracket or a list's braces is no box mark (R973). */
function separatorNodes(line: string): string[] {
  const out: string[] = [];
  const starts: { at: number; node: boolean }[] = [];
  walkGroups(line, {
    open: (at, name) => starts.push({ at, node: name === "EQ" || name === "par" }),
    close: (end) => {
      const o = starts.pop();
      if (o?.node) out.push(line.slice(o.at, end));
    },
  });
  return out;
}
/** b5, the grid's (e): a press never leaves a node's separator behind: the loose separators never grow by a ⌫ or Del. */
export function separatorLeft(prev: Snap, now: Snap): string | undefined {
  const [b, a] = [looseSeparators(prev.value), looseSeparators(now.value)];
  return a > b ? `a separator left its node (${b} loose before, ${a} after)` : undefined;
}

// ---- b8: a box keeps its power ---------------------------------------------------------------------------------------
/** A script right after a closing bracket (`\right)^`, `\right|^`, evaluate-at's `\right|_`), or a power right after a matrix's
 *  or piecewise's `\end`. */
const CLOSED_SCRIPT = /\\right(?:[)|\]]|\\\})\s*[\^_]|\\end\{(?:[pbvBV]?matrix|cases)\}\s*\^/g;
/** The offset after the LaTeX argument at `i`: a group `{…}` (or `[…]`), a command or one character. */
function argEnd(line: string, i: number): number {
  while (line[i] === " ") i++;
  if (line[i] !== "{" && line[i] !== "[") return i + (/^\\(?:[A-Za-z]+|.)/.exec(line.slice(i))?.[0].length ?? 1);
  let depth = 0;
  for (const m of line.slice(i).matchAll(/\\.|[{}[\]]/g)) {
    if (m[0] === "{" || m[0] === "[") depth++;
    else if (m[0] === "}" || m[0] === "]") depth--;
    if (depth === 0) return i + m.index + 1;
  }
  return line.length;
}
/** The roots and fractions of a line that carry a power (their arguments may be nested, so no one pattern finds their end). */
function rootAndFractionPowers(line: string): number {
  let n = 0;
  for (const m of line.matchAll(/\\(sqrt|t?frac)(?![A-Za-z])/g)) {
    let i = m.index + m[0].length;
    if (m[1] !== "sqrt") i = argEnd(line, argEnd(line, i));
    else i = argEnd(line, /^ *\[/.test(line.slice(i)) ? argEnd(line, i) : i);
    if (/^ *(?:_(?:\{[^{}]*\}|.) *)?\^/.test(line.slice(i))) n++;
  }
  return n;
}
/** b8 (R1059, F591; R1059f1): a key that inserts, no node selected before it, leaves every bracket's, matrix's, root's and
 *  fraction's power on it. A key typed where the caret stood between `)` and its exponent made itself the exponent's base:
 *  `(−3)‸²` then + 1 is `(−3)+1²`. */
export function powerTaken(prev: Snap, now: Snap): string | undefined {
  if (selectsNode(prev)) return undefined;
  const powers = (line: string): number => count(line, CLOSED_SCRIPT) + rootAndFractionPowers(line);
  return powers(now.value) < powers(prev.value) ? `a box lost its power: ${prev.value} → ${now.value}` : undefined;
}

// ---- b9: one exponent, on a base (R1094) ------------------------------------------------------------------------------
/** A power with nothing before it that could be its base: at the start of the line, a box or a cell, or after an operator, a
 *  relation, a separator or an opening bracket. A □ base is one. */
const NO_BASE = /(?:^|[{+\-=<>,;:&]|\\\\|\\(?:times|div|cdot|pm|lbrace)(?![A-Za-z])|\\left(?:[(|.[]|\\\{))\s*\^/g;
/** The powers of a line that stand right after another's exponent (`3^2^2`). */
function doubleScripts(line: string): number {
  let n = 0;
  for (const m of line.matchAll(/\^/g)) if (/^\s*\^/.test(line.slice(argEnd(line, m.index + 1)))) n++;
  return n;
}
/** A one-line caret with nothing before it that could be its base: NO_BASE's places, another caret, `→` or `▶` (R1100). */
const BARE_CARET = /(?<=(?:^|[{+\-=<>,;:&([]|\\\\|\\char"5E|\\(?:times|div|cdot|pm|mp|lt|gt|le|leq|ge|geq|ne|neq|to|rightarrow|lbrack|lbrace|\{|blacktriangleright|measuredangle)(?![A-Za-z])|\\mathbin\{[^{}]*\}|\\left(?:[(|.[]|\\\{))\s*)\\char"5E/g;
/** b9 (R1094, F668): a key that inserts, no node selected before it, leaves no two exponents in a row and no exponent without
 *  a base. A key typed where the caret stood between a digit and its exponent did both: `3‸²` then + was `3+^2`, then x² `3^2^2`.
 *  R1100 (F675): nor a one-line caret without one (x² after − was `2-^2`). */
export function badScript(prev: Snap, now: Snap): string | undefined {
  if (selectsNode(prev)) return undefined;
  if (doubleScripts(now.value) > doubleScripts(prev.value)) return `two exponents in a row: ${prev.value} → ${now.value}`;
  const bare = (line: string): number => count(line, NO_BASE) + count(line, BARE_CARET);
  return bare(now.value) > bare(prev.value) ? `an exponent without a base: ${prev.value} → ${now.value}` : undefined;
}

// ---- b6g: ⌫ after a key, the G2 way (R957) --------------------------------------------------------------------------
/** A matrix's empty cells written alike: a grown cell holds nothing, a cell ⌫ emptied holds □ (rule 1); the field draws both as □. */
const emptyCells = (v: string): string =>
  v.replace(/(&|\\\\|\\begin\{[a-z]*matrix\})\s*(?:\\placeholder\{\})?\s*(?=&|\\\\|\\end\{)/g, "$1")
    // (R1053: a script's empty box, `_{}` as Shift + Space types it with no base, `_{□}` as ⌫ shows an emptied one)
    .replace(/_\{(?:\\placeholder\{\})?\}/g, "_{}");
/** A4: `line` is `before` with one bracket pair added round a part of it (the bracket a power key put round its base, which stays as a
 *  typed one does: the code cannot tell them apart, and stripping one could change the value, `3×(1+2)²`). */
export function bracketKept(before: string, line: string): boolean {
  const opens: number[] = [];
  for (const m of line.matchAll(/\\left\(|\\right\)/g)) {
    if (m[0] === "\\left(") opens.push(m.index as number);
    else {
      const o = opens.pop();
      if (o === undefined) return false;
      const c = m.index as number;
      if (line.slice(0, o) + line.slice(o + 6, c) + line.slice(c + 7) === before) return true;
    }
  }
  return false;
}
/** F596: the one-line `^` that stood with no base before the key (xʸ after +) got one by it; ⌫ of that base leaves the base's □
 *  before the exponent, and an empty `^` goes with it (R958). */
const caretRebased = (before: string, now: string): boolean =>
  straysOf(before).includes("a caret ^ without a base") &&
  (now.replace(`${String.raw`\placeholder{}\char"5E`}`, String.raw`\char"5E`) === before || before.replace(String.raw`\char"5E `, "") === now);
/** b6g: the walk is back: the line as before the key (a matrix's □ cell as an empty one), with the key's bracket kept (A4), or
 *  with the base-less `^` given its □ or gone (F596). */
export const walkBack = (beforeKey: Snap, now: Snap): boolean =>
  emptyCells(now.value) === emptyCells(beforeKey.value) || bracketKept(beforeKey.value, now.value) || caretRebased(beforeKey.value, now.value);
/** b6g's bound: the atoms the key put on the line (its last offset's growth, at least 1) + 2: the press into an exponent (A1)
 *  and the press that removes the emptied exponent (A3). */
export const walkLimit = (beforeKey: Snap, afterKey: Snap): number => Math.max(1, afterKey.last - beforeKey.last) + 2;
/** b6g asks after this key: a key that inserts, with no node selected before it (a key that took a selection replaces it), and
 *  that changed the line (a space in maths only moves the caret). */
export const walkAsked = (beforeKey: Snap, afterKey: Snap): boolean => !selectsNode(beforeKey) && afterKey.value !== beforeKey.value;
/** R958 (F506): a □ base right after a filled one (`8□^{-1}`, `10□^{□}`): the base box closes on its atoms, no □ stands beside them. */
const BESIDE_BASE = /(?:(?<!\\[A-Za-z]*)[0-9A-Za-z]|\\right[)|]|(?<!\\placeholder\{|\\begin\{[a-z]*)\}|\\(?:ans|exponentialE|imaginaryI|pi)(?![A-Za-z]))\s*\\placeholder\{\}\s*(?:\^|\\char"5E)/;
/** What no line a ⌫ or Del leaves may hold, as words: lineProblems, a one-line caret ^ with no base (F502), a □ base beside a filled one. */
export function straysOf(line: string): string[] {
  const out = lineProblems(line);
  if (/(^|[{+\-=,;:]|\\times|\\div|\\pm|\\left(?:[(|.]|\\\{)|&)\s*\\char"5E/.test(line)) out.push("a caret ^ without a base");
  // (F596: the caret written ^, or the E of `\char"5E` reads as a filled base before an exponent's own □)
  if (BESIDE_BASE.test(line.replace(/\\char"5E ?/g, "^"))) out.push("a □ base beside a filled one");
  return out;
}
/** b7 (R958): a ⌫ or Del never leaves a stray (straysOf) that the line before it did not have. R1020: nor is one counted where the
 *  ⌫ brought back the line as it stood before the key (`beforeKey`): a ^ alone, typed before asin took it as its own. */
export function strayLeft(prev: Snap, now: Snap, beforeKey?: Snap): string | undefined {
  if (beforeKey && walkBack(beforeKey, now)) return undefined;
  const had = straysOf(prev.value);
  const s = straysOf(now.value).find((o) => !had.includes(o));
  return s === undefined ? undefined : `the press left ${s}: ${now.value || "(empty)"}`;
}
/** What a line must never hold, as words: straysOf, and each □ base under an exponent. */
export function orphansOf(line: string): string[] {
  const out = straysOf(line);
  for (let i = count(line, /\\placeholder\{\}\s*(?:\^|\\char"5E)/g); i > 0; i--) out.push(`an exponent on a □ base (${i})`);
  return out;
}
/** The line's content as a list of tokens (digits, letters, operators, commands, a bracket's delimiters, a script's ^ or _, the
 *  one-line caret as ^), without its boxes' □ and braces: what a ⌫ deletes. */
const tokensOf = (v: string): string[] =>
  emptyCells(v).replace(/\\placeholder\{\}/g, "").replace(/\\char"5E/g, "^").replace(/\\(?:left|right)(?![A-Za-z])/g, "").match(/\\[A-Za-z]+|\\.|[^\s{}]/g) ?? [];
/** The tokens of `a` that `b` lacks (a multiset difference). */
function lacks(a: string[], b: string[]): string[] {
  const have = new Map<string, number>();
  for (const t of b) have.set(t, (have.get(t) ?? 0) + 1);
  return a.filter((t) => {
    const n = have.get(t) ?? 0;
    have.set(t, n - 1);
    return n <= 0;
  });
}
/** b6g (owner, 2026-12-02, the G2 way; decisions.md "⌫ and Del follow one model", A1 to A5; it replaces R953's b6, "one ⌫ per key
 *  press"): after a key, repeated ⌫ brings the line back to its state before the key (walkBack) within walkLimit presses, never
 *  through a line with an orphan the key's line did not have (orphansOf), and never deleting what stood on the line before the key
 *  and stayed through it. `steps`: the line after each ⌫ since the key, the last one checked. Undefined while the walk is on its
 *  way and once it is back. */
export function g2Walk(beforeKey: Snap, afterKey: Snap, steps: readonly Snap[]): string | undefined {
  const now = steps.at(-1);
  if (!now || !walkAsked(beforeKey, afterKey) || walkBack(beforeKey, now)) return undefined;
  const had = orphansOf(afterKey.value);
  const orphan = orphansOf(now.value).find((o) => !had.includes(o));
  if (orphan !== undefined) return `⌫ ${steps.length} after the key left ${now.value || "(empty)"}: ${orphan}`;
  const before = tokensOf(beforeKey.value);
  const kept = lacks(before, lacks(before, tokensOf(afterKey.value))); // (what stood before the key and is still on its line)
  const lost = lacks(kept, tokensOf(now.value));
  if (lost.length > 0) return `⌫ ${steps.length} after the key deleted ${lost.join(" ")}, which stood before the key: ${now.value || "(empty)"}`;
  const limit = walkLimit(beforeKey, afterKey);
  if (steps.length >= limit) return `${steps.length} ⌫ after the key left ${now.value || "(empty)"} at ${now.pos}, not back to ${beforeKey.value || "(empty)"} (at most ${limit} presses)`;
  return undefined;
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
