// SPDX-License-Identifier: GPL-3.0-or-later
// G39: the messages the engine side gives with a refusal (engine/converge.ts; G78 engine/novalue.ts; G58 the time-out, engine/homeEval.ts; G223 engine/stats.ts) and a why-line (format.ts PrecisionWhy).
// A table of its own, so the engine worker carries these few lines and not the app's whole table; en.ts includes it.
// English only so far.
import { SUM_UNCHECKED } from "./sumWords.ts";
/** The app's part (en.ts spreads it), in the start chunk. */
export const enEngineShown = {
  "error.integralDiverges": "The integral does not converge",
  "error.seriesDiverges": "The series does not converge",
  "error.noLimit": "No limit",
  "error.timeout": "Stopped: it took too long",
  "error.divisionByZero": "Division by zero",
  "error.overflow": "Overflow: the number is too large",
  "error.underflow": "Underflow: the number is too small",
  "error.noValue": "No value found",
  "error.unknownFunction": "Unknown function",
  "error.notHere": "Not available in n62",
  "error.notSquare": "The matrix is not square",
  "error.lengthsDiffer": "The sizes do not match",
  "error.vectorsOnly": "Dot and cross take two vectors",
  "error.listPlusNumber": "A list plus a number: use .+ or add a list of the same length",
  "error.unaskedExtension": "Giac answered in an internal form: use evalf for a value",
  "error.listAsArguments": "This function reads a list as its arguments: give it one value at a time",
  "error.listInArgument": "This function answers a list wrongly: give it one value at a time",
  "error.undecided": "undecided: the value sits on a cut Giac cannot decide",
  "why.pairDiffers": "The exact and numeric answers differ",
} as const;

/** The worker's table: the app's part and the refusals of (G223) linreg and stats1, (G361) linterp (engine/stats.ts), (G229)
 *  the word operations (engine/wordOps.ts), (G924) an all-caps spelling (engine/names.ts) and (G618) a sum its terms refute (engine/sumcheck.ts), (G809) a matrix with no inverse, (G555) a matrix over a matrix, (G623) an assumption said in words. Those are not in en.ts,
 *  so the start chunk does not carry them (size-check.ts START_PIN_GZIP): their row shows the words the worker sends
 *  (state/jobRun.ts errorText falls back to them, i18n/index.ts hasMessage). */
export const enEngine = {
  ...enEngineShown,
  // R630 (engine/listIndex.ts): an index of a list or matrix, `L(4)`, `L(2.5)`
  "error.indexOutside": "{name} has {size}",
  "error.indexNotWhole": "An index is a whole number",
  "index.element": "1 element",
  "index.elements": "{n} elements",
  "index.matrix": "{r} and {c}",
  "index.row": "1 row",
  "index.rows": "{n} rows",
  "index.column": "1 column",
  "index.columns": "{n} columns",
  "index.theList": "The list",
  "index.theMatrix": "The matrix",
  "error.captured": "{inner} reads {name}, which {outer} uses as its parameter: rename one", // G912 (engine/capture.ts)
  "error.capturedBound": "{inner} reads {name}, which {outer} binds: rename one", // G922: a local, an arrow, a function passed on
  "error.capturedLine": "this line", // G922: {inner} or {outer} when it is the line entered
  "error.sumUnchecked": SUM_UNCHECKED,
  "error.upperSpelling": "Use {name}(…)", // G924 (engine/names.ts)
  "error.notInvertible": "The matrix has no inverse", // G809 (engine/converge.ts errorRefusal)
  "error.rootsLost": "Not every real solution was found", // G527 (engine/rootCount.ts)
  "error.matrixOverMatrix": "A matrix over a matrix: write A·B⁻¹ or B⁻¹·A, or ./ element by element", // G555 (engine/nonsquare.ts)
  "error.notData": "Needs lists of real numbers",
  "error.listsDiffer": "The lists have different lengths",
  "error.emptyList": "The list is empty",
  "error.fewValues": "A sample deviation needs at least two values",
  "error.xAllEqual": "The x values are all equal",
  "error.yAllEqual": "No spread in y: r² is undefined",
  "error.tableArgs": "Needs a list of x values, a list of y values and a real x",
  "error.tablePoints": "A table needs at least two points",
  "error.tableOrder": "The x values must be strictly increasing",
  "error.tableOutside": "x is outside the table",
  "error.wordArgs": "Needs a value, a count for a shift or rotation, then the word size and signed",
  "error.wordSize": "The word size is 8, 16, 32 or 64; signed is 0 or 1",
  "error.wordValue": "The value must be an integer that fits the word",
  "error.wordCount": "The count must be a whole number, 0 or more",
  // G623 (engine/assumeWords.ts): about(x) and purge(x) of an assumed name, said in words; after the name
  "assume.integer": "is an integer",
  "assume.real": "is real",
  "assume.complex": "is complex",
  "assume.rational": "is rational",
  "assume.or": "or",
  "assume.removed": "Assumption removed:",
  "assume.noValue": "has no value",
} as const;
