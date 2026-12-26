// SPDX-License-Identifier: GPL-3.0-or-later
// Paste a number (docs/04 section 2.6): the clipboard is read as one number, a list of numbers in braces (G109), or a matrix
// or vector in brackets (R983), and it
// enters as the LaTeX our own keys would have typed, so the parser sees nothing it does not already know. A unit row's
// Copy text (`39.488 ± 1.2 m²`) is pasteUnit.ts's, read with these numbers (R325); anything else is refused.
import { EMARK } from "../entry/macros.ts";
import { EXACT_PASTE_MAX } from "./exact.ts";
import type { TextOptions } from "./text.ts";

export interface PastedNumber {
  /** What goes on the entry line (`1.5\emark-3`, drawn 1.5ᴇ-3; `1+2\imaginaryI`). */
  latex: string;
}

const MAX_LENGTH = 400;

export interface Real {
  neg: boolean;
  int: string;
  frac: string;
  exp: number;
}

/** A real: digits with an optional point, then `e±k`, `ᴇ±k` or `×10^k` (also `*10^k`, `x10^k`, `·10^k`). */
export function realPattern(point: string): RegExp {
  const num = String.raw`(\d+)(?:${point}(\d*))?|${point}(\d+)`;
  const exp = String.raw`(?:[eE\u1D07]([+-]?\d+)|\s*[×x*·]\s*10\s*\^\s*(?:\(\s*([+-]?\d+)\s*\)|([+-]?\d+)))`;
  return new RegExp(String.raw`^([+-]?)\s*(?:${num})(?:${exp})?$`);
}

export function parseReal(s: string, re: RegExp): Real | null {
  const m = re.exec(s.trim());
  if (!m) return null;
  const [, sign = "", i1, f1, f2, e1, e2, e3] = m;
  const exp = e1 ?? e2 ?? e3;
  return {
    neg: sign === "-",
    int: i1 ?? "0",
    frac: f1 ?? f2 ?? "",
    exp: exp === undefined ? 0 : parseInt(exp, 10),
  };
}

/** The clipboard text with its minus signs and spaces made plain, trimmed; null when empty, on several lines, over 400 characters, or over 2 kB for a bare integer (R950) or fraction (R1075). */
export function pasteText(clip: string): string | null {
  const s = clip.replace(/[−‒–]/g, "-").replace(/[   ]/g, " ").trim();
  if (s === "" || /[\r\n]/.test(s)) return null;
  return s.length <= MAX_LENGTH || (s.length <= EXACT_PASTE_MAX && /^-?\d+(\/\d+)?$/.test(s)) ? s : null;
}

/**
 * R581 (F361): a number from a spreadsheet or a datasheet with its digit groups (`1,234.5`, `12’345.6`, `1 234 567.89`) as the plain
 * number, when it can mean nothing else: a first group of one to three digits (no leading 0), every later group exactly three, one
 * group mark all through, the decimal mark of the setting after them. A group mark that is the other setting's decimal mark
 * (`1,234` with the point, `1.234` with the comma) needs that decimal mark to be read, an apostrophe never does, and a plain
 * space grouping an integer (`1 000`) is left to the reader's refusal as before. Anything else comes back unchanged.
 */
function degroup(s: string, comma: boolean): string {
  const other = comma ? "." : ",";
  const marks = String.raw`[${comma ? String.raw`\.` : ","}'’ ]`;
  const m = new RegExp(String.raw`^([+-]?\s*)([1-9]\d{0,2})((${marks})\d{3}(?:\4\d{3})*)(${comma ? "," : String.raw`\.`}\d*)?(\s*[eEᴇ×x*·].*)?$`).exec(s);
  if (!m) return s;
  const [, sign = "", head = "", groups = "", mark = "", frac, exp = ""] = m;
  if (frac === undefined && (mark === other || mark === " ")) return s;
  return `${sign}${head}${groups.replaceAll(mark, "")}${frac ?? ""}${exp}`;
}

const isZeroReal = (r: Real): boolean => !/[1-9]/.test(r.int + r.frac);

/** The number as the keys type it: the decimal comma is MathLive's `{,}` (R57), never a bare comma, which is an argument comma. */
export function latexOf(r: Real, comma: boolean): string {
  const body = `${r.int}${r.frac ? `${comma ? "{,}" : "."}${r.frac}` : ""}`;
  // the exponent as the exponent key types it (R14): 1.5ᴇ-3
  const exp = r.exp !== 0 && !isZeroReal(r) ? `${EMARK}${r.exp}` : "";
  return `${r.neg ? "-" : ""}${body}${exp}`;
}

/** The index of the + or − that separates the real part from the imaginary part, or -1. */
function splitAt(s: string): number {
  for (let k = s.length - 1; k > 0; k--) {
    const c = s[k];
    if (c !== "+" && c !== "-") continue;
    const before = s.slice(0, k).trimEnd().slice(-1);
    if (before === "" || /[eEᴇ^(*×·]/.test(before)) continue; // the sign of an exponent or of a factor
    return k;
  }
  return -1;
}

/**
 * G109: a list of numbers as Copy writes one (`{1,16}`, `{}`), braces with commas between the elements and no brackets
 * inside, onto the entry line as the list key types it. With the decimal comma (R100) the elements are separated by `;`
 * as Copy writes them (`{1,5;2,25}`), and a list with a comma but no `;` is refused: `{1,5}` could be 1.5 or 1 and 5.
 */
function pastedList(s: string, o: TextOptions): PastedNumber | null {
  if (!s.startsWith("{") || !s.endsWith("}")) return null;
  const inner = s.slice(1, -1).trim();
  if (/[{}[\]()]/.test(inner)) return null;
  const comma = o.decimalComma === true;
  if (comma && inner.includes(",") && !inner.includes(";")) return null;
  const sep = comma ? ";" : ",";
  const parts = inner === "" ? [] : inner.split(sep).map((e) => parsePastedElement(e, o));
  return parts.every((e) => e !== null) ? { latex: `\\left\\{${parts.map((e) => e!.latex).join(sep)}\\right\\}` } : null;
}

/**
 * R983: a matrix or a vector as Copy writes it (format.ts itemsText: `[[1,2],[3,4]]`, `[1,2]`), onto the entry line as the
 * [ ] key and the Tmpl matrices type it (`\begin{pmatrix}1 & 2\\ 3 & 4\end{pmatrix}`; a vector as one row), each cell through
 * the number reader. With the decimal comma Copy writes `;` between the cells and between the rows (`[[1,5;2];[3;4]]`), and
 * one with a comma but no `;` is refused, as a list is. Ragged rows, an empty cell or one that is no number: refused.
 */
function pastedMatrix(s: string, o: TextOptions): PastedNumber | null {
  if (!s.startsWith("[") || !s.endsWith("]")) return null;
  const inner = s.slice(1, -1).trim();
  const comma = o.decimalComma === true;
  if (comma && inner.includes(",") && !inner.includes(";")) return null;
  const sep = comma ? ";" : ",";
  let rows: string[];
  if (inner.startsWith("[") && inner.endsWith("]")) rows = inner.slice(1, -1).split(new RegExp(String.raw`\]\s*${sep}\s*\[`));
  else rows = [inner];
  if (rows.some((r) => r.trim() === "" || /[{}[\]()]/.test(r))) return null;
  const cells = rows.map((r) => r.split(sep).map((e) => parsePastedElement(e, o)?.latex ?? null));
  const width = cells[0]?.length ?? 0;
  if (cells.some((r) => r.length !== width || r.some((e) => e === null))) return null;
  return { latex: `\\begin{pmatrix}${cells.map((r) => r.join(" & ")).join("\\\\ ")}\\end{pmatrix}` };
}

/** R1075 (F609): `p/q` as Copy writes an exact rational, onto the entry line as the stacked fraction: exact, as copied. */
function pastedFraction(s: string): PastedNumber | null {
  const [, sign = "", n, d] = /^([+-]?)\s*(\d+)\/(0*[1-9]\d*)$/.exec(s) ?? []; // no zero denominator
  return n === undefined || d === undefined ? null : { latex: `${sign === "-" ? "-" : ""}\\frac{${n}}{${d}}` };
}

/** The clipboard text as one number (parsePastedElement), or the fraction Copy writes (not an element of a list or matrix). */
export function parsePastedNumber(clip: string, o: TextOptions = {}): PastedNumber | null {
  const s = pasteText(clip);
  return (s === null ? null : pastedFraction(s)) ?? parsePastedElement(clip, o);
}

/**
 * The clipboard text as one number, or null when it is something else. Accepts `-1.5`, `1.5e-3`, `1.5E-3`,
 * `1.5×10^-3`, `1,5` with the decimal comma (and then no `.`), and complex `a+b*i`, `a-bi`, `2i`, `-i`; a list of them
 * in braces (pastedList, `;` between them with the decimal comma), and a matrix or vector of them in brackets (pastedMatrix).
 */
function parsePastedElement(clip: string, o: TextOptions): PastedNumber | null {
  const comma = o.decimalComma === true;
  const s = pasteText(clip);
  if (s === null) return null;
  const re = realPattern(comma ? "," : String.raw`\.`);
  if (s.startsWith("{")) return pastedList(s, o);
  if (s.startsWith("[")) return pastedMatrix(s, o);

  const real = parseReal(s, re) ?? parseReal(degroup(s, comma), re);
  if (real) return { latex: latexOf(real, comma) };

  if (!/i$/.test(s)) return null;
  const body = s.slice(0, -1).replace(/\s*\*\s*$/, "").trimEnd(); // "2*i" → "2", "i" → ""
  const k = splitAt(body);
  const head = k < 0 ? "" : body.slice(0, k);
  const tail = k < 0 ? body : body.slice(k);
  const re1 = head === "" ? undefined : parseReal(head, re);
  if (head !== "" && !re1) return null;
  const sign = tail.trimStart()[0];
  const mag = tail.replace(/^\s*[+-]?\s*/, "");
  const im = mag === "" ? ({ neg: false, int: "1", frac: "", exp: 0 } satisfies Real) : parseReal(mag, re);
  if (!im || /^\s*[+-]\s*[+-]/.test(tail)) return null;
  im.neg = sign === "-";
  const sgn = im.neg ? "-" : "+";
  const imLatex = (mag === "" ? "" : latexOf({ ...im, neg: false }, comma)) + "\\imaginaryI";
  if (!re1) return { latex: `${im.neg ? "-" : ""}${imLatex}` };
  return { latex: `${latexOf(re1, comma)}${sgn}${imLatex}` };
}
