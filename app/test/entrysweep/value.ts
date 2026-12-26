// SPDX-License-Identifier: GPL-3.0-or-later
// R954: the values the entry sweep compares (README.md, v1 v2 p1), on a Giac of the test's own in Node (engine/nodeGiac.ts),
// never the page's: each text at 30 digits, in RAD and in DEG.
//   the reading (independent.ts): Giac's own angle mode (angle_radian 1 or 0), so sin(30) in DEG is ½ and arcsin gives degrees
//   (R1058: asin and acos take their argument evaluated first, DEG_INVERSE);
//   the app's text (as Enter sends it): Giac in radians with `pasdeg` set as the engine host sets it (π/180 in DEG, 1 in RAD; R64),
//   the engine's own definitions loaded (homeEval.ts) and the line's chips by name (`pasr_<k>`, Home) given their values.
// Two values agree when both are errors (or undef), or both are numbers within 1e-12 relative (|a−b| ≤ 1e-12·max(|a|,|b|)) or
// the same text; a number and an error, or a number and no number, differ: kind d, a silent wrong answer.
import { ENGINE_DEFINITIONS } from "../../src/engine/homeEval.ts";
import { loadNodeGiac } from "../../src/engine/nodeGiac.ts";
import { giacOfAscii, readLatex, type Reading } from "./independent.ts";

export type Angle = "rad" | "deg";
export const ANGLES: readonly Angle[] = ["rad", "deg"];
/** A value: a number (complex, ±infinity too), an error (a syntax error, an Error, undef), or other (a name, a list). */
export type Value = { kind: "value" | "error" | "other"; text: string };
/** The engine calls the values need (nodeGiac's GiacApi). */
export interface Evaluator {
  eval(s: string): string;
  messages(): string;
  clearMessages(): void;
}
/** Names and their Giac values: the line's chips as Enter sends them by name. */
export type Names = Readonly<Record<string, string>>;

const RELATIVE = "1e-12";
const NUMBER = /\d+\.?\d*(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?|infinity|\bi\b/g;

/** R1058: in DEG, Giac takes an inner tan(1) in radians when the asin or acos of an unevaluated argument is complex (nightly 352);
 *  with the argument evaluated first it is right. The reading calls these instead, in DEG. */
const DEG_INVERSE = ["asin", "acos"].map((f) => `sweep_${f}(x):=${f}(evalf(x,30))`);
const INVERSE = /\b(asin|acos)\(/g;

/** What a result text is. */
export function kindOf(text: string, messages = ""): Value["kind"] {
  if (/syntax error/i.test(messages) || /error|undef/i.test(text)) return "error";
  return text !== "" && text.replace(NUMBER, "").replace(/[-+*/(). ]/g, "") === "" ? "value" : "other";
}

export class Values {
  private readonly g: Evaluator;
  constructor(g: Evaluator) {
    this.g = g;
  }
  /** A Giac of its own in Node ($GIAC_OUT), with the engine's definitions. */
  static async load(): Promise<Values> {
    const L = await loadNodeGiac();
    const g = { eval: L.giac.eval, messages: L.giac.messages, clearMessages: L.giac.clearMessages };
    for (const def of [...Object.values(ENGINE_DEFINITIONS), ...DEG_INVERSE]) g.eval(def);
    g.eval("Digits:=30");
    return new Values(g);
  }
  private run(text: string): Value {
    this.g.clearMessages();
    const r = this.g.eval(`evalf((${text}),30)`);
    return { kind: kindOf(r, this.g.messages()), text: r };
  }
  /** The reading's value: Giac's own angle mode. */
  reading(giac: string, angle: Angle): Value {
    this.g.eval(`angle_radian:=${angle === "rad" ? 1 : 0}`);
    try {
      return this.run(angle === "deg" ? giac.replace(INVERSE, "sweep_$1(") : giac);
    } finally {
      this.g.eval("angle_radian:=1");
    }
  }
  /** The app's text: radians, `pasdeg` as the host sets it, the chips' names given their values (and purged after). */
  app(giac: string, angle: Angle, names: Names = {}): Value {
    this.g.eval("angle_radian:=1");
    this.g.eval(`pasdeg:=${angle === "rad" ? "1" : "pi/180"}`);
    const ns = Object.entries(names);
    for (const [n, v] of ns) this.g.eval(`${n}:=(${v})`);
    try {
      return this.run(giac);
    } finally {
      for (const [n] of ns) this.g.eval(`purge(${n})`);
    }
  }
  /** Whether two values agree (the header's rule). */
  same(a: Value, b: Value): boolean {
    if (a.kind === "error" && b.kind === "error") return true;
    if (a.kind !== "value" || b.kind !== "value") return false;
    if (a.text === b.text) return true;
    const d = this.g.eval(`evalf(abs((${a.text})-(${b.text}))-${RELATIVE}*max(abs(${a.text}),abs(${b.text})),30)`);
    return kindOf(d) === "value" && !d.includes("i") && Number(d) <= 0;
  }
}

/** A value as a problem names it: a real number as JavaScript prints it (2680, not 0.268…e4), else its text. */
const shown = (v: Value): string => (v.kind !== "value" ? `${v.kind} ${v.text}` : Number.isFinite(Number(v.text)) ? String(Number(v.text)) : v.text);

/** The line as the app sends it: its Giac text and the chips it names. */
export interface AppText {
  giac: string;
  names?: Names;
}
/** The app's text's value in both modes. */
export type AppValues = Record<Angle, Value>;
export const appValues = (v: Values, a: AppText): AppValues => ({ rad: v.app(a.giac, "rad", a.names), deg: v.app(a.giac, "deg", a.names) });

/** The outcome of a value check: not read (why), passed, or the problem (`kind d: …`). */
export type Outcome = { skip: string } | { ok: true } | { problem: string };

/** A reading against the app's values, mode by mode; `what` names the read text in the problem. */
function against(v: Values, r: Reading, app: AppValues, what: string): Outcome {
  if ("skip" in r) return r;
  for (const angle of ANGLES) {
    const mine = v.reading(r.giac, angle);
    if (mine.kind === "other") return { skip: `no number: ${r.giac} gives ${mine.text}` };
    const theirs = app[angle];
    if (!v.same(mine, theirs)) return { problem: `kind d: ${what} reads ${r.giac} = ${shown(mine)} (${angle.toUpperCase()}), the app sent ${what === "the line" ? "" : "the line as "}${shown(theirs)}` };
  }
  return { ok: true };
}

/** v1: the line's ascii-math (independent.ts) against the app's text, as Enter sends it; `latex`: the line's (independent.ts LETTER_EI);
 *  `comma`: the decimal comma is on (R955). */
export function lineValue(v: Values, ascii: string, app: AppText, latex = "", comma = false): Outcome & { app?: AppValues } {
  const vals = appValues(v, app);
  const o = against(v, giacOfAscii(ascii, latex, comma), vals, "the line");
  return "problem" in o ? { problem: `${o.problem} (${app.giac})` } : { ...o, app: vals };
}

/** v2: the history row's drawn input (its MathPrint LaTeX) read the same way gives the line's value as the app sent it. */
export const rowValue = (v: Values, drawn: string, app: AppValues, comma = false): Outcome => against(v, readLatex(drawn, comma), app, "the row's input");

/** p1 (R937, the one-term rule): after a pick, the line's value is the frame's (the line with `#` at the caret, in the app's Giac
 *  with `pasdeg`) with the item's value put in bracketed. `item`: the picked row as the app sent it. */
export function pickValue(v: Values, frame: string, item: AppText, after: AppText): Outcome {
  for (const angle of ANGLES) {
    const it = v.app(item.giac, angle, item.names);
    if (it.kind !== "value") return { skip: `the row has no number (${shown(it)})` };
    const want = v.app(frame.replaceAll("#", `(${it.text})`), angle);
    const got = v.app(after.giac, angle, after.names);
    if (!v.same(want, got)) return { problem: `kind d: the line should be ${frame.replaceAll("#", `(${item.giac})`)} = ${shown(want)} (${angle.toUpperCase()}), the app sent ${after.giac} = ${shown(got)}` };
  }
  return { ok: true };
}
