// SPDX-License-Identifier: GPL-3.0-or-later
// R26a, R941: the ⌫ grid. Every template the keys insert (read from spec/keyboard.yaml, so a new key joins by itself) and
// every form field.ts builds from it at run time (entry/runtimeForms.ts: ∥'s `par(#0,#?)`, the power and DMS keys' bracket
// `\left(#@\right)…`, `\times10^{#0}` after a digit) goes through ten scenarios of ⌫ and Del, and every line they leave is
// checked against "⌫ and Del keep a template whole" (docs/decisions.md, points 1-8) and the model's rules
// (sandra's bksp-model.md, 2026-11-28, section 2). No app code: the cases that fail today are marked test.fail() in
// bksp-grid-known.ts with the package that fixes them (R944: the start of a box; R945: right after a node), so the suite
// is green and that package removes the marks. The checks are derived from the rule, not from today's output:
//  (a) a press that leaves the line unchanged and selects no node fails, except at the line's edge (a selected lone □
//      counts as the caret);
//  (b) a press removes at most one typed digit, except right after a press that selected;
//  (c) no press puts digits of two boxes of one node side by side (`par(520)`, `5‸23`); a bare node's main content
//      meeting the box around it passes (`5 ( ) 2 ◀ ⌫` is `52`);
//  (d) the presses to the empty line are at most the typed atoms plus the templates plus 1;
//  (e) a two-box node's separator (EQ's, par's `,` or `;`) is a mark: it goes only with its node;
// beside the older checks (no half pair, no exponent without base, the 5 before the template kept, the line ends empty).
//
// How: one page for the whole file; a scenario is one page.evaluate that runs its steps through
// `window.n62.entry.run` (the same path as a key) and returns the line, the cursor and the selection after
// each step. The checks run in Node. The parser (loadParser) reads every line for the failure message.
// Env: GRID_OUT=<file> appends "id<TAB>package" of every failing case (to regenerate bksp-grid-known.ts); GRID_NOKNOWN=1
// runs with no case marked (the count of what fails today); GRID_TRACE=<file> one JSON line per press (template, scenario,
// line, cursor, selection: R943's before/after check); GRID_PROBE=1 prints the first failures of each case.
import { appendFileSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { devices, expect, test, type Page } from "@playwright/test";
import { parse } from "yaml";
import { infixForm, isDmsInsert, isPowerInsert, TEN_POW, tenPowAfterDigit, wrapForm, wrapRest } from "../src/entry/runtimeForms.ts";
import { open } from "./helpers.ts";
import { KNOWN_R944, KNOWN_R945 } from "./bksp-grid-known.ts";

const here = dirname(fileURLToPath(import.meta.url));
interface Act { insert?: string; infix?: boolean; line?: { insert?: string } }
interface Cell { id: string; insert?: string; line?: { insert?: string } }
const doc = parse(readFileSync(join(here, "../../spec/keyboard.yaml"), "utf8")) as {
  keys: Record<string, unknown>[];
  templates: { items: Cell[] };
  relations: { items: Cell[] };
};

// ---- the templates, from the yaml, and the forms field.ts builds from them at run time ------------------------------
/** key: the yaml insert as it is; infix, infixSemi: ∥ after a value (`,`, and `;` with the decimal comma); wrap: a power or DMS key on a
 *  selection, in its bracket; times: 10ˣ after a digit. */
type Form = "key" | "infix" | "infixSemi" | "wrap" | "times";
interface Tmpl {
  /** The id: the key (or cell) and layer, with `~form` after it for a run-time form. */
  name: string;
  /** What the grid inserts. */
  latex: string;
  mode: "textbook" | "line";
  bug: string;
  form: Form;
  /** The key's own action, which the scenarios with a compound base press as a key. */
  key: { latex: string; infix?: true };
  /** The insert takes the term before it (a `#@`, a selection of the 5 before it) rather than standing after it. */
  takes: boolean;
}

/** A template: an insert with a box, a bracket pair or a power. Plain symbols and operators are not. */
const isTemplate = (latex: string): boolean => /#|\\left|\^/.test(latex);

/** The bug family of a template: F17 powers, F18 fractions and roots, F19 limits, F20 matrices, F21 the rest with marks, F15 brackets. */
function bugOf(latex: string): string {
  if (/\\(lim|int|sum|prod)/.test(latex)) return "F19";
  if (/pmatrix|cases/.test(latex)) return "F20";
  if (/\\log_|EQ|\\degree|\\right\|_/.test(latex)) return "F21";
  if (/\\partial|\\sqrt|\\t?frac|\\div/.test(latex)) return "F18";
  if (/\^/.test(latex)) return "F17";
  return "F15";
}

function collect(): Tmpl[] {
  const out: Tmpl[] = [];
  const seen = new Set<string>();
  const add = (name: string, a: Act | Cell | undefined, mode: Tmpl["mode"], insert: string | undefined, infix: boolean): void => {
    if (insert === undefined || !isTemplate(insert)) return;
    const key = infix ? { latex: insert, infix: true as const } : { latex: insert };
    const one = (form: Form, latex: string, takes: boolean): void => {
      if (seen.has(`${mode}|${latex}`)) return;
      seen.add(`${mode}|${latex}`);
      out.push({ name: form === "key" ? name : `${name}~${form}`, latex, mode, bug: bugOf(latex), form, key, takes });
    };
    one("key", insert, insert.includes("#@"));
    // every run-time form field.ts builds from this insert (entry/runtimeForms.ts): a new key or form joins by itself
    if (infix) {
      one("infix", infixForm(insert, false), true);
      one("infixSemi", infixForm(insert, true), true);
    }
    if (isPowerInsert(insert) || isDmsInsert(insert)) one("wrap", wrapForm(wrapRest(insert), false), true);
    if (insert === TEN_POW) one("times", tenPowAfterDigit(insert), false);
  };
  for (const key of doc.keys) {
    for (const layer of ["primary", "shift", "alpha"]) {
      const a = key[layer] as Act | undefined;
      if (!a) continue;
      add(`${key["id"] as string}/${layer}`, a, "textbook", a.insert, a.infix === true);
      add(`${key["id"] as string}/${layer}/line`, a, "line", a.line?.insert, false);
    }
  }
  for (const c of doc.templates.items) add(`tmpl:${c.id}`, c, "textbook", c.insert, false);
  for (const c of doc.relations.items) add(`rel:${c.id}`, c, "textbook", c.insert, false);
  return out;
}
const TEMPLATES = collect();

// ---- scenarios ------------------------------------------------------------------------------------------------------
type Op =
  | { kind: "type"; text: string }
  | { kind: "insert"; latex: string; infix?: true }
  | { kind: "cmd"; name: string }
  | { kind: "select" };
type Scenario =
  | "empty" | "content" | "fromEnd" | "boxStart" | "delFromStart" | "delBeforeClose" | "nested"
  | "afterNode" | "compound" | "bracketBase";
const SCENARIOS: Scenario[] = [
  "empty", "content", "fromEnd", "boxStart", "delFromStart", "delBeforeClose", "nested", "afterNode", "compound", "bracketBase",
];
/** The scenarios that type a 5 before the template: the only ones a run-time form (it takes or follows a value) is in. */
const WITH_FIVE: Scenario[] = ["content", "fromEnd", "boxStart", "delFromStart", "afterNode"];
/** The scenarios whose first press is right after a node (R945); the others start in or at a box (R944). */
const AFTER_NODE: Scenario[] = ["fromEnd", "afterNode", "compound", "bracketBase"];
const MAX_DELETES = 16;

/** The scenarios a template is in: a run-time form only after a 5; a compound base only in the textbook, bracketBase for `#@` keys. */
function scenariosOf(t: Tmpl): Scenario[] {
  if (t.form !== "key") return WITH_FIVE;
  if (t.mode === "line") return SCENARIOS.filter((s) => s !== "compound" && s !== "bracketBase");
  return SCENARIOS.filter((s) => s !== "bracketBase" || t.latex.includes("#@"));
}
/** The package that fixes a failing case (the model, bksp-model.md section 5): R945 after a node, R944 otherwise. */
const packageOf = (s: Scenario): string => (AFTER_NODE.includes(s) ? "R945" : "R944");

const DIV = "\\frac{#@}{#?}";
/** A power inserted in a bracket round its base (the one-line x⁻¹, the wrap of a selection): that bracket is a node of its own. */
const BRACKET_POWER = /^\\left\(#@\\right\)(?:\^|\\char"5E)/;

function setup(s: Scenario, t: Tmpl): { ops: Op[]; del: "deleteBackward" | "deleteForward" } {
  const ty = (text: string): Op => ({ kind: "type", text });
  const c = (name: string): Op => ({ kind: "cmd", name });
  // a form that takes the value before it has the 5 selected first, as ∥ and the power keys do (field.ts selectOperand)
  const ins: Op[] = [...(t.form === "infix" || t.form === "infixSemi" || t.form === "wrap" ? [c("selectAll")] : []), { kind: "insert", latex: t.latex }];
  const key: Op = { kind: "insert", latex: t.key.latex, ...(t.key.infix ? { infix: true as const } : {}) };
  const frac34: Op[] = [ty("3"), { kind: "insert", latex: DIV }, ty("4")];
  switch (s) {
    case "empty": return { ops: ins, del: "deleteBackward" };
    case "content": return { ops: [ty("5"), ...ins, ty("2")], del: "deleteBackward" };
    case "fromEnd": return { ops: [ty("5"), ...ins, ty("2"), c("moveToMathfieldEnd")], del: "deleteBackward" };
    case "boxStart": return { ops: [ty("5"), ...ins, ty("23"), c("moveToPreviousChar"), c("moveToPreviousChar")], del: "deleteBackward" };
    case "delFromStart": return { ops: [ty("5"), ...ins, ty("2"), c("moveToMathfieldStart")], del: "deleteForward" };
    case "delBeforeClose": return { ops: [...ins, ty("2")], del: "deleteForward" };
    case "nested": return { ops: [...ins, ...ins], del: "deleteBackward" };
    // (Shift + 5's matrix grows a column at a tapped ▶ at its end, R185: the line's end is right after it)
    case "afterNode": return { ops: [ty("5"), ...ins, ty("2"), c(t.name === "d5/shift" ? "moveToMathfieldEnd" : "moveToNextChar")], del: "deleteBackward" };
    // 3 ÷ 4, Select twice (the fraction), then the key itself (field.ts: the power keys bracket it, ÷ divides it, …)
    case "compound": return { ops: [...frac34, { kind: "select" }, key], del: "deleteBackward" };
    // 3 ÷ 4 ▶ (the caret after the fraction), then the key itself (field.ts selectCompound)
    case "bracketBase": return { ops: [...frac34, c("moveToNextChar"), key], del: "deleteBackward" };
  }
}

interface Snap { value: string; pos: number; last: number; sel: string; selTex: string; parsed: string }
interface Run { setup: Snap; steps: Snap[] }

/** Run a scenario in the page: set up, then delete until the line is empty (at most MAX_DELETES presses). */
async function runScenario(page: Page, tmpl: Tmpl, ops: Op[], del: string): Promise<Run> {
  return page.evaluate(
    async ([mode, opsIn, delName, max]) => {
      const p = window.n62;
      const mf = p.entry.field;
      if (!mf) throw new Error("no field");
      p.session.setEntry(mode as "textbook" | "line");
      mf.value = "";
      mf.focus();
      const parser = (await (0, eval)('import("/src/input/parser.ts")')) as {
        loadParser: () => Promise<{ latexToGiac: (l: string) => string }>;
      };
      const mod = await parser.loadParser();
      const snap = (): Snap => {
        let parsed: string;
        try {
          parsed = mod.latexToGiac(mf.value);
        } catch (e) {
          parsed = `parser: ${(e as Error).message}`;
        }
        const selTex = mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
        return { value: mf.value, pos: mf.position, last: mf.lastOffset, sel: JSON.stringify(mf.selection.ranges), selTex, parsed };
      };
      for (const o of opsIn as { kind: string }[]) {
        if (o.kind === "select") {
          // the Select key until the fraction is selected (the first press takes the 4 or the denominator)
          for (let i = 0; i < 4 && !(!mf.selectionIsCollapsed && mf.getValue(mf.selection, "latex").startsWith("\\frac")); i++) p.entry.select(true);
        } else p.entry.run(o as never);
      }
      const first = snap();
      const steps: Snap[] = [];
      for (let i = 0; i < (max as number) && mf.value !== ""; i++) {
        p.entry.run({ kind: "cmd", name: delName as string });
        const now = snap();
        const before = steps.at(-1) ?? first;
        steps.push(now);
        // a press that changed nothing at all ends the run (the checks below say whether that was allowed)
        if (now.value === before.value && now.pos === before.pos && now.sel === before.sel) break;
      }
      return { setup: first, steps };
    },
    [tmpl.mode, ops, del, MAX_DELETES] as const,
  );
}

// ---- the checks -----------------------------------------------------------------------------------------------------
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
const marksOf = (line: string): Map<string, number> => {
  const m = new Map<string, number>();
  for (const t of line.match(MARK_RE) ?? []) m.set(t, (m.get(t) ?? 0) + 1);
  return m;
};
const count = (line: string, re: RegExp): number => (line.match(re) ?? []).length;

/** Point 1 and 2: what a line must never hold, whatever the template. */
function lineProblems(raw: string): string[] {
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
function markProblem(line: string, base: Map<string, number>): string | undefined {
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

// (b), (c): the digits of a line. The one-line caret `\char"5E` has a 5 that is no typed digit.
const digitsOf = (line: string): string => line.replace(/\\char"5E/g, "");
const nDigits = (line: string): number => count(digitsOf(line), /\d/g);

/** (c): a gap between two digit runs of a line puts them in sibling boxes of one node when it closes a group the first is in
 *  and opens one the second is in (`}{` of a fraction, `]{` of a root), or holds a separator (`,` `;` `&` `\\`) beside them
 *  (par's). A gap that only opens (a bare node's main content meeting the box before it: `5\sin(23)`), only closes, or holds a
 *  whole node (`\left(\right)`, `\sin\left(\right)`) is the line's own: the digits around it are not boxes of one node. */
function partialGap(raw: string): boolean {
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

/** (c): the digits of two boxes of one node put side by side by a press. */
function gluedDigits(before: string, after: string): string | undefined {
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

const LONE_BOX = "\\placeholder{}";
const loneBox = (s: Snap): boolean => s.selTex.trim() === LONE_BOX;
/** A node is selected: a selection that is not collapsed and not one □ (an emptied box shows its □ selected: the caret). */
const selectsNode = (s: Snap): boolean => s.selTex !== "" && !loneBox(s);

/** What the scenario types and builds, for (d): the typed digits, and the templates (each node a ⌫ must go through). */
function budgetOf(s: Scenario, t: Tmpl): number {
  const atoms: Record<Scenario, number> = { empty: 0, content: 2, fromEnd: 2, boxStart: 3, delFromStart: 2, delBeforeClose: 1, nested: 0, afterNode: 2, compound: 2, bracketBase: 2 };
  const withKey = s === "compound" || s === "bracketBase";
  // the nodes: the template (twice nested; with the fraction under a compound base), and the bracket a power or DMS key adds
  const wraps = t.form === "wrap" || BRACKET_POWER.test(t.latex) || (withKey && (isPowerInsert(t.key.latex) || isDmsInsert(t.key.latex)));
  const nodes = (s === "nested" ? 2 : 1) + (withKey ? 1 : 0) + (wraps ? 1 : 0);
  return atoms[s] + nodes + 1;
}

function check(s: Scenario, tmpl: Tmpl, base: Map<string, number>, baseDigits: number, run: Run, del: string): string[] {
  const fails: string[] = [];
  const note = (step: number, snap: Snap, why: string): void => {
    fails.push(`${step === 0 ? "setup" : `step ${step}`} ${snap.value || "(empty)"} [${snap.parsed}]: ${why}`);
  };
  const withKey = s === "compound" || s === "bracketBase";
  // (a compound base's fraction shares \frac with the ÷ key's own marks: that mark is the fraction's there, not the template's)
  const nBase = new Map([...base].map(([k, v]) => [k, v * (s === "nested" ? 2 : 1)]));
  if (withKey) nBase.delete("\\frac");
  // (R945: the bracket a power key puts round its base is a node of its own: it stays, holding the base, when the power goes with
  // its empty exponent, so it is no mark of the power: `(5)` after `(5)^{-1}`)
  if (BRACKET_POWER.test(tmpl.latex)) for (const m of ["\\left(", "\\right)"]) nBase.delete(m);
  // the exponent's base: the text before the first ^ right after the template went in (point 6)
  const prefixOf = (v: string): string | undefined => (v.includes("^") ? v.slice(0, v.indexOf("^")) : undefined);
  const isPower = tmpl.bug === "F17" && !withKey; // (a compound base is edited on its own: its pair, its fraction)
  const basePrefix = prefixOf(run.setup.value);
  // the base itself: the prefix without the 5 typed before the template (a template that takes the 5 has it inside).
  // Point 6 allows two changes: the base emptied to □ (its 5 replaced by □), and the text before the template deleted
  // (Del from the start); the base must still end the prefix (R26d)
  const typedFive = WITH_FIVE.includes(s);
  const before = typedFive && !tmpl.takes ? "5" : "";
  // (after a digit 10ˣ inserts ×10^□, R27a: the × stands between the 5 and the base, and is no part of it)
  const powBase = (basePrefix?.startsWith(before) ? basePrefix.slice(before.length) : basePrefix)?.replace(/^\\times/, "");
  const PH = "\\placeholder{}";
  const keepsBase = (now: string): boolean =>
    powBase === undefined || [powBase, PH, powBase.replace("5", PH)].some((b) => b !== "" && now.endsWith(b));
  // (a template that takes the 5 holds it in its own box, so it is not "before" the template)
  const startsWith5 = typedFive && s !== "delFromStart" && !tmpl.takes;
  const all = [run.setup, ...run.steps];
  const aliveIn = (v: string): boolean => [...marksOf(v).keys()].some((k) => base.has(k) && !(withKey && k === "\\frac"));
  all.forEach((snap, i) => {
    for (const p of lineProblems(snap.value)) note(i, snap, p);
    const m = markProblem(snap.value, nBase);
    if (m !== undefined) note(i, snap, m);
    const alive = aliveIn(snap.value);
    // point 3: while the cursor is in the template, ⌫ never deletes what stands before it
    if (startsWith5 && alive && !snap.value.startsWith("5")) note(i, snap, "the 5 before the template was deleted");
    // point 6: an exponent stays on its base
    if (s !== "nested" && isPower && alive && basePrefix !== undefined) {
      const now = prefixOf(snap.value);
      if (now !== undefined && !keepsBase(now)) note(i, snap, `exponent moved from base "${basePrefix}" to "${now}"`);
    }
  });
  // point 8: the line ends empty; no press was a no-op except ⌫ at the start or Del at the end
  const end = run.steps.at(-1) ?? run.setup;
  // (Del before the closing bracket dissolves the template and leaves the cursor after the 2 it kept, where Del has
  // nothing to delete: that scenario ends when no mark of the template is left and only the typed 2 remains)
  const aliveEnd = aliveIn(end.value);
  // (boxStart: ⌫ at the start of the first box dissolves the template and leaves the typed 23 after the cursor, where
  // ⌫ has nothing to delete: that scenario ends when no mark is left and only the 23 remains)
  const finished =
    s === "delBeforeClose" ? !aliveEnd && (end.value === "" || end.value === "2")
    : s === "boxStart" ? !aliveEnd && (end.value === "" || end.value === "23")
    : end.value === "";
  if (!finished) note(run.steps.length, end, `never reached the empty line in ${MAX_DELETES} presses`);
  // (d): the presses to the empty line are at most the typed atoms plus the templates plus 1
  if (end.value === "" && run.steps.length > budgetOf(s, tmpl)) {
    note(run.steps.length, end, `${run.steps.length} presses to the empty line, at most ${budgetOf(s, tmpl)} (typed atoms + templates + 1)`);
  }
  // the typed digits: a template's own digits (10ˣ's 10) are no typed digit while it stands
  const typed = (v: string): number => Math.max(0, nDigits(v) - (aliveIn(v) ? baseDigits * (s === "nested" ? 2 : 1) : 0));
  run.steps.forEach((snap, i) => {
    const prev = i === 0 ? run.setup : (run.steps[i - 1] as Snap);
    const unchanged = snap.value === prev.value;
    // (a) a press that leaves the line unchanged and selects no node did nothing but move, or nothing: only at the line's edge
    // may it do nothing (a selected lone □ counts as the caret there)
    const caret = !prev.selTex || loneBox(prev);
    const ranges = JSON.parse(prev.sel) as number[][];
    const lo = Math.min(...ranges.map((r) => Math.min(r[0] as number, r[1] as number)));
    const hi = Math.max(...ranges.map((r) => Math.max(r[0] as number, r[1] as number)));
    const atEdge = caret && (del === "deleteBackward" ? lo === 0 : hi === prev.last);
    if (unchanged && !(selectsNode(snap) && snap.sel !== prev.sel) && !atEdge) {
      note(i + 1, snap, `${del} ${snap.pos === prev.pos && snap.sel === prev.sel ? "did nothing" : "only moved the caret or the selection"}`);
    }
    // (b) at most one typed digit per press, except right after a press that selected
    if (!selectsNode(prev) && typed(prev.value) - typed(snap.value) > 1) {
      note(i + 1, snap, `${typed(prev.value) - typed(snap.value)} typed digits removed by one press`);
    }
    // (c) no digits of two boxes of one node side by side
    const glued = gluedDigits(prev.value, snap.value);
    if (glued !== undefined) note(i + 1, snap, glued);
  });
  return fails;
}

// ---- cases that fail today: "name|scenario", removed by the package that fixes them -----------------------------------
// (bksp-grid-known.ts: R944 box starts, R945 after a node; GRID_NOKNOWN=1 runs with none marked)
const KNOWN_FAIL = new Map<string, string>();
if (process.env["GRID_NOKNOWN"] === undefined) {
  for (const id of KNOWN_R944) KNOWN_FAIL.set(id, "R944");
  for (const id of KNOWN_R945) KNOWN_FAIL.set(id, "R945");
}

// ---- the suite ------------------------------------------------------------------------------------------------------
let page: Page;
/** A template's marks and its own digits (10ˣ's 10), read from the template alone before any press. */
const baseOf = new Map<string, { marks: Map<string, number>; digits: number }>();

test.beforeAll(async ({ browser }) => {
  const port = Number(process.env["PW_PORT"] ?? 5181);
  const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: `http://localhost:${port}` });
  page = await ctx.newPage();
  await open(page);
});
test.afterAll(async () => {
  await page.context().close();
});

test("the grid has the templates the keys insert and the forms field.ts builds from them (32 on 2026-10-14)", () => {
  expect(TEMPLATES.length).toBeGreaterThanOrEqual(30);
  for (const f of ["infix", "infixSemi", "wrap", "times"] as const) expect(TEMPLATES.some((t) => t.form === f), `a ${f} form`).toBe(true);
});

for (const tmpl of TEMPLATES) {
  for (const s of scenariosOf(tmpl)) {
    const id = `${tmpl.name}|${s}`;
    const title = `${KNOWN_FAIL.get(id) ?? tmpl.bug} ${tmpl.name} (${tmpl.mode}) ${s}`;
    test(title, async () => {
      // the marks of a template alone, read before any press (a wrap form's bracket is a typed pair's, not the key's: it is not one)
      const baseLatex = tmpl.form === "wrap" ? tmpl.key.latex : tmpl.latex;
      const key = `${tmpl.mode}|${baseLatex}`;
      if (!baseOf.has(key)) {
        const r = await runScenario(page, tmpl, [{ kind: "insert", latex: baseLatex }], "deleteBackward");
        baseOf.set(key, { marks: marksOf(r.setup.value), digits: nDigits(r.setup.value) });
        await page.evaluate(() => {
          if (window.n62.entry.field) window.n62.entry.field.value = "";
        });
      }
      const b = baseOf.get(key) as { marks: Map<string, number>; digits: number };
      const { ops, del } = setup(s, tmpl);
      const run = await runScenario(page, tmpl, ops, del);
      const fails = check(s, tmpl, b.marks, b.digits, run, del);
      // GRID_OUT=<file>: append the id and the package of every failing case (to regenerate bksp-grid-known.ts)
      const out = process.env["GRID_OUT"];
      if (out !== undefined && fails.length > 0) appendFileSync(out, `${id}\t${packageOf(s)}\t${(fails[0] ?? "").replace(/^.*\]: /, "").slice(0, 90)}\n`);
      // GRID_TRACE=<file>: one JSON line per press (the setup is step 0), for R943's before/after check
      const trace = process.env["GRID_TRACE"];
      if (trace !== undefined) {
        [run.setup, ...run.steps].forEach((snap, i) =>
          appendFileSync(trace, `${JSON.stringify({ id, step: i, key: i === 0 ? "setup" : del, line: snap.value, cursor: snap.pos, selection: snap.sel })}\n`),
        );
      }
      if (process.env["GRID_PROBE"] !== undefined && fails.length > 0) console.log(`FAIL ${id}\n  ${fails.slice(0, 4).join("\n  ")}`);
      // a marked case must still fail (its package removes the mark when it passes: no exception thrown, so no slow failure report)
      if (KNOWN_FAIL.has(id)) expect(fails.length > 0, `${id} passes now: remove its mark from bksp-grid-known.ts`).toBe(true);
      else if (fails.length > 0) throw new Error(fails.slice(0, 6).join("\n"));
    });
  }
}
