// SPDX-License-Identifier: GPL-3.0-or-later
// R99: why the Num entry of Solve and Function refused a value, and the words the apps' views draw (moved out of en.ts by R145f1;
// the apps' menus, readouts and messages by R53). A table of its own, loaded with the apps' chunks, so the
// start chunk does not carry it (R91's pin, docs/04 section 8.3). English only so far.
export const enNum = {
  "num.notNumber": "Not a number",
  /** R1073: a Num cell or the trace y whose answer is no number, and under the table the name that gives none, once */
  "num.cellNotNumber": "not a number",
  "num.nameNot": "{name}: not a number, {why}",
  "num.zeroStep": "The step cannot be 0",
  /** R367f2: Function's Start or Step from a value Home marks ⚠: its x cells would carry digits nobody confirmed */
  "num.warned": "Not every digit of this value is confirmed (⚠): type the number",
  /** R747: said once, when a constant from Find or a free key goes on an app's line */
  "app.constValue": "In an app a constant goes in as its value",
  "solve.empty": "Enter an equation in Symb (e.g. X²+Y²=4) to see its unknowns here.",
  "solve.warnTitle": "Substituting the answer back leaves a large residual: check it.",
  "symb.label": "Definitions",
  "symb.toggle": "Show or hide",
  "num.empty": "Switch on a function in Symb to see its table.",
  "plot.empty": "Define a function in Symb to draw it.",
  "plot.loading": "Loading the graph…",
  "plot.label": "Graph",
  /** R361: a slot on that reads a stored name, under the board: drawn at the engine's value (σ and unit named), or not */
  "plot.storedNot": "{slot} uses {name}: not drawn, {why}",
  "plot.slotRefused": "{slot} is not drawn: {why}", // R1088: why is the engine's refusal (G912)
  /** R948: a literal ≥ 2^53 next to x: JS doubles would draw a false curve, so none is drawn (Num and Trace use the engine) */
  "plot.huge": "⚠ {slot}: x is lost next to a number this large",
  "plot.whyNotReal": "its value is not a real number",
  "plot.whyNoValue": "it holds no value",
  "plot.fnImported": "{slot}: {name} was imported; define it on a line to draw it",
  "plot.fnRecursive": "{slot}: {name} calls itself: not drawn",
  "plot.fnDeep": "{slot}: {name} calls functions more than 4 deep: not drawn",
  "plot.fnProgram": "{slot}: {name} is a program or a list: not drawn",
  "plot.fnUnread": "{slot}: the definition of {name} cannot be read: not drawn",
  "plot.fnOneArg": "{slot}: {name} takes 1 argument, not {got}: not drawn",
  "plot.fnArgs": "{slot}: {name} takes {want} arguments, not {got}: not drawn",
  "plot.storedSigma": "{slot} uses {name} = {shown}: drawn at {value}",
  "plot.storedUnit": "{slot} uses {name} in {unit}: unit dropped, drawn at {value}",
  "plot.storedSigmaUnit": "{slot} uses {name} = {shown} {unit}: unit dropped, drawn at {value}",
  // the apps' menus, readouts and messages (moved out of en.ts by R53, to make room in the start chunk)
  "solve.solve": "Solve",
  "solve.polyRoots": "Polynomial roots",
  "solve.noRoot": "No root found from this guess.",
  "solve.badInput": "Cannot solve this",
  "solve.syntax": "An equation does not make sense to the engine.",
  "solve.failed": "The calculation failed.",
  "solve.tooFewUnknowns": "More equations are on than there are unknowns.",
  "why.noFunction": "Define a function first",
  "why.noEquation": "Enter an equation and pick an unknown first",
  "why.oneEquation": "Needs exactly one equation",
  /** R262: the Menu row that takes the answer to Home's line as a chip, and why it is greyed (Solve, then Plot) */
  "app.toHome": "To Home",
  "why.noAnswerSolve": "No answer yet: solve first",
  /** R261: Symb's Menu row that empties the selected slot (Undo brings it back), and why it is greyed */
  "slot.clear": "Clear",
  "solve.unitsNext": "Units in Solve come with the next step",
  "why.emptySlot": "This one is empty",
  "function.undefined": "undefined",
  "function.nan": "NaN",
  "function.notFunction": "Enter an expression in x, not an equation",
  "num.start": "Start:",
  "num.step": "Step:",
  "num.setStart": "Start value",
  "num.setStep": "Step",
  "plot.window": "Window",
  "plot.xRange": "x range",
  "plot.yRange": "y range",
  "plot.fitY": "Fit y",
  "plot.goTo": "Go to x",
  "plot.defaultWindow": "Default",
  "plot.xmin": "x min:",
  "plot.xmax": "x max:",
  "plot.ymin": "y min:",
  "plot.ymax": "y max:",
  "plot.goToLabel": "Go to x:",
  "plot.notAbove": "The max must be above the min",
  "plot.tooBig": "That number is too large for the plot",
  "plot.noValues": "No values to fit y to",
  "fcn.root": "Root",
  "fcn.extremum": "Extremum",
  "fcn.intersection": "Intersection",
  "fcn.intersectionOf": "Intersection of {f} and",
  "fcn.xAxis": "x-axis",
  "fcn.slope": "Slope",
  "fcn.area": "Signed area",
  "fcn.areaFrom": "From x",
  "fcn.areaHint": "Move the trace to the end and press Enter.",
  "fcn.areaRange": "x",
  "fcn.kind": "Kind",
  "fcn.min": "minimum",
  "fcn.max": "maximum",
  "fcn.flat": "flat point",
  "fcn.noResult": "Nothing found near the trace position.",
  "fcn.failed": "The calculation failed.",
} as const;

export type NumKey = keyof typeof enNum;

/** The text of `key`, each `{name}` replaced by its value. */
export const numText = (key: NumKey, vars: Readonly<Record<string, string>> = {}): string =>
  enNum[key].replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
