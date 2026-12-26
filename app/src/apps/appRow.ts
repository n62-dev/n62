// SPDX-License-Identifier: GPL-3.0-or-later
// R368: an app's row in Home's history (docs/04 4.3 "The way back"), beside the unit view's (units/row.ts): HistoryItem.app.
// Two cases: `solve` (a Solve answer: the equations that were on, the knowns with their values, the answers with their marks)
// and `readout` (a Function readout taken To Home: the function, its slot, the readout's name, x, the value with its mark;
// written by the Plot's To Home, R369). The row is a muted note: never picked, never Ans; one tap puts its (first) answer on the line as To Home
// does (the stored chip). Its drawing and its export text come from here (rowParts); its check is the stored rows' reader's
// (state/appRowCheck.ts validAppRow: the start's reader drops a row that fails it, the backup check refuses one). Pure, no runes; never in the start chunk (the draw chunk,
// the stored rows' reader, the clipboard chunk and the apps import it).
import type { Chip } from "../input/chips.ts";
import { typedName } from "../engine/nameRegistryStart.ts";
import { nameLatex as homeNameLatex } from "../render/home.ts";
import { commaResult } from "../state/fmtModes.ts";
import { numText } from "../i18n/enNum.ts";

/** A value's mark as the app showed it when the row was written (docs/04 2.4); kept, never worked out again. */
export type RowMark = "=" | "≈" | "⚠";

/** A value the row keeps: `value` a plain decimal as the app showed it (point, `E` exponent), `chip` what a tap inserts. */
export interface RowValue {
  value: string;
  mark: RowMark;
  chip: Chip;
}

export interface SolveRow {
  kind: "solve";
  /** The LaTeX of each equation that was on, in slot order (as typed in Symb). */
  equations: string[];
  /** The unknowns the solve did not move, each with the value it went in with (as shown) and its mark there (R368f1: `=` a
   *  typed or exact value, `≈` an inexact one, `⚠` one Num showed with ⚠). */
  knowns: { name: string; value: string; mark: RowMark; unit?: string }[];
  /** What the solve answered, the selected unknown first (the one a tap inserts). R521: `unit`, a row's unit as written
   *  (`cm`, `m/s`), on a known and an answer whose row has one; a row written before R521 has none. */
  answers: (RowValue & { name: string; unit?: string })[];
}

export interface ReadoutRow {
  kind: "readout";
  /** The function's LaTeX and its slot (`F1`). */
  fn: string;
  slot: string;
  /** The readout's name as the app shows it (Root, Extremum, …). */
  name: string;
  /** x as shown (a plain decimal), and the number To Home took with its mark: x itself (a root, an extremum, an
   *  intersection), the slope at x, the signed area ending at x (its `name` holds the range), else the value at x. */
  x: string;
  answer: RowValue;
}

export type AppRow = SolveRow | ReadoutRow;

/** The count name of a row (`screen:<it>` for a tap on it, `event:<it>` for a row written: R368's removal test). */
export const rowCount = (r: Pick<AppRow, "kind">): string => (r.kind === "readout" ? "plot-row" : "solve-row");

// ---- the drawing and the export text
/** R997 (ca-4): a Giac name as Home's rows draw it (render/home.ts nameLatex): a registry pair as its display's LaTeX
 *  (`DeltaT` \operatorname{\Delta T}), a Greek letter as its command, `x_1` with its index lowered, `e_` e; any other name upright as
 *  one atom, as the registry draws a display (`rate` \operatorname{rate}, `rate_1` its index lowered), and one outside the
 *  grammar as stored (`Deltax_`, decisions.md: G394's seed). */
function nameLatex(n: string): string {
  const home = homeNameLatex({ name: n });
  if (home !== null) return home.trimEnd();
  if (typedName(n) !== n) return typedName(n); // (the letter stand-ins e_ and i_: e, i)
  const atom = (s: string): string => ([...s].length > 1 ? `\\operatorname{${s}}` : s);
  const [base = "", ...rest] = n.split("_");
  if (rest.length === 0) return atom(n);
  return rest.length === 1 && rest[0] !== "" ? `${atom(base)}_{${rest[0]}}` : `\\operatorname{${[base, ...rest].join("\\_")}}`;
}
const MARK_LATEX: Record<RowMark, string> = { "=": "=", "≈": "\\approx ", "⚠": "\\mathrel{\\text{⚠}}" };
/** A plain decimal as LaTeX: `E-7` as ×10⁻⁷, with the decimal comma when that is the mark. */
const valueLatex = (v: string, comma: boolean): string => {
  const [m = "", e] = v.split("E"); // our own plain decimal (the check's form), read by its parts
  const l = e === undefined ? m : `${m}\\times10^{${e.startsWith("+") ? e.slice(1) : e}}`;
  return comma ? commaResult(l, true) : l;
};
const valueText = (v: string, comma: boolean): string => (comma ? commaResult(v, false) : v);
const SPECIAL = "\\&%$#_{}~^";
/** Text inside `\text{}`: each character LaTeX reads as a command escaped. */
const latexText = (s: string): string => [...s].map((c) => (!SPECIAL.includes(c) ? c : c === "\\" ? "\\backslash " : `\\${c}`)).join("");

/** One answer as the row draws it and an export writes it. */
export interface RowAnswer {
  /** `V`, `F1(2.5)`: LaTeX and text. */
  nameLatex: string;
  name: string;
  mark: RowMark;
  /** The value: LaTeX, and text in the decimal mark (`9400`, `1,5E-7`). */
  latex: string;
  text: string;
  /** The plain decimal (point), for a CSV's number cell before its own comma rule. */
  value: string;
  /** R521: its row's unit as written (`cm`), which `latex` and `text` hold too and `value` never does. */
  unit?: string;
  chip: Chip;
}

/** The readouts To Home takes x itself from: told by the readout, never by comparing x with the answer (To Home formats the number
 *  later than the analysis formatted x, with the digits and format of then). */
const X_READOUTS = ["fcn.root", "fcn.extremum", "fcn.intersection"] as const;
const isArea = (r: ReadoutRow): boolean => r.name.startsWith(numText("fcn.area"));
/** R1065: the slot's name as one atom (`F1` bare draws as F·1). */
const slotLatex = (r: ReadoutRow): string => `\\operatorname{${r.slot}}`;
/** R369: what a readout's answer is, as LaTeX and as text: never `F1(x)` for a number that is not F1's value at x. */
function readoutName(r: ReadoutRow, comma: boolean): [string, string] {
  const x = valueLatex(r.x, comma);
  const xt = valueText(r.x, comma);
  if (r.name === numText("fcn.slope")) return [`${slotLatex(r)}^{\\prime}(${x})`, `${r.slot}′(${xt})`];
  if (isArea(r)) return [`\\text{${latexText(numText("fcn.area"))}}`, numText("fcn.area")];
  if (X_READOUTS.some((k) => r.name === numText(k))) return ["x", "x"];
  return [`${slotLatex(r)}(${x})`, `${r.slot}(${xt})`];
}

/** The row's parts: `request` the LaTeX of what was asked (the equations and the knowns; the function, the readout and x),
 *  `answers` what came back. The one source of the drawing (rowShown, appRowItem) and of every export (rowText). */
export function rowParts(r: AppRow, comma: boolean): { request: string; answers: RowAnswer[] } {
  const sep = comma ? ";\\ " : ",\\ ";
  const answer = (name: string, nameText: string, v: RowValue): RowAnswer => ({
    nameLatex: name,
    name: nameText,
    mark: v.mark,
    latex: valueLatex(v.value, comma),
    text: valueText(v.value, comma),
    value: v.value,
    chip: v.chip,
  });
  if (r.kind === "readout") {
    return {
      request: `${slotLatex(r)}(x)=${r.fn}\\quad\\text{${latexText(valueText(r.name, comma))}}`, // (an area's range in the name)
      answers: [answer(...readoutName(r, comma), r.answer)],
    };
  }
  const unit = (u: string | undefined): string => (u ? `\\,\\text{${latexText(u)}}` : "");
  const knowns = r.knowns.map((k) => `${nameLatex(k.name)}${MARK_LATEX[k.mark]}${valueLatex(k.value, comma)}${unit(k.unit)}`).join(sep);
  return {
    request: r.equations.join(sep) + (knowns ? `\\quad\\mid\\quad ${knowns}` : ""),
    answers: r.answers.map((a) => {
      const v = answer(nameLatex(a.name), typedName(a.name), a);
      return a.unit ? { ...v, unit: a.unit, latex: v.latex + unit(a.unit), text: `${v.text} ${a.unit}` } : v;
    }),
  };
}

/** The answers as LaTeX, each with its mark as the relation (`V=9400`, `X\approx 1.5`). */
const answersLatex = (answers: readonly RowAnswer[], comma: boolean): string =>
  answers.map((a) => `${a.nameLatex}${MARK_LATEX[a.mark]}${a.latex}`).join(comma ? ";\\ " : ",\\ ");

/** The answers as text (`V = 9400`, `X ≈ 1.5; Y = 2` with the decimal comma): the row's shown text, and an export's value. */
export const answersText = (answers: readonly RowAnswer[], comma: boolean): string => answers.map((a) => `${a.name} ${a.mark} ${a.text}`).join(comma ? "; " : ", ");

/** The row's result as History draws it (Session.display through the draw chunk, state/displayMode.ts) and Copy as shown
 *  writes it: the answers with their marks, in the decimal mark of `comma`; its input is rowRequest. */
export function rowShown(r: AppRow, comma: boolean): { text: string; latex: string } {
  const { answers } = rowParts(r, comma);
  return { text: answersText(answers, comma), latex: answersLatex(answers, comma) };
}

/** R368f1: the row's input as History draws it (Session.input through the draw chunk), in the decimal mark of `comma`. */
export const rowRequest = (r: AppRow, comma: boolean): string => rowParts(r, comma).request;

/** The row as an export writes it: the request as text (each equation or the function through `plain`, the clipboard's
 *  LaTeX-to-text, plaintext.ts entryText; the knowns with their marks and units, `I = 2 A`, `X ≈ 1.41421356237`, the readout's name and x as words) and the answers. */
export function rowText(r: AppRow, comma: boolean, plain: (latex: string) => string): { input: string; answers: RowAnswer[]; result: string } {
  const { answers } = rowParts(r, comma);
  const sep = comma ? "; " : ", ";
  const input =
    r.kind === "readout"
      ? `${r.slot}(x) = ${plain(r.fn)} | ${valueText(r.name, comma)}${isArea(r) ? "" : `, x = ${valueText(r.x, comma)}`}`
      : r.equations.map(plain).join(sep) + (r.knowns.length ? ` | ${r.knowns.map((k) => `${typedName(k.name)} ${k.mark} ${valueText(k.value, comma)}${k.unit ? ` ${k.unit}` : ""}`).join(sep)}` : "");
  return { input, answers, result: answersText(answers, comma) };
}

/** The rest of the history row: Home's fields as a stored row needs them (a finished Home row: `latex` the request as its
 *  input, `text` and `resultLatex` the answers, as rowShown draws them with the point; a reader that does not know `appRow`
 *  draws these as they are). No value, facts or chip of Home's own: the row
 *  is never Ans (state/pickRows.ts). */
export function appRowItem(r: AppRow): { view: "home"; latex: string; status: "done"; resultLatex: string; text: string; approximate: boolean; app: AppRow; startedAt: number } {
  const { request, answers } = rowParts(r, false);
  return {
    view: "home",
    latex: request,
    status: "done",
    resultLatex: answersLatex(answers, false),
    text: answersText(answers, false),
    approximate: answers.some((a) => a.mark !== "="),
    app: r,
    startedAt: performance.now(),
  };
}
