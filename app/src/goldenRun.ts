// SPDX-License-Identifier: GPL-3.0-or-later
// The golden Home and precision cases, run one at a time. Shared by the Node gate (scripts/golden.ts), the Node dump
// (scripts/golden-dump.ts) and the WebView run (goldenBench.ts, ?bench=golden, A20), so both sides run the same code.
import { EngineHost } from "./engine/host.ts";
import { defaultHomeSettings, type HomeResult, type HomeSettings } from "./engine/homeEval.ts";
import { markOf, type MarkInfo } from "./engine/format.ts";
import { precisionFacts } from "./engine/precisionFacts.ts";
import { defaultCasSettings, type CasResult } from "./engine/types.ts";
import { ANS_KEY, type ChipTable } from "./input/chips.ts";
import { chipsIn, type ChipFactsTable } from "./engine/chipFacts.ts";
import { constTable, inexactConstsIn, type ConstTable } from "./engine/constUnc.ts";
import { giacOfEntry } from "./input/entry.ts";
import { rewriteAngles } from "./engine/angles.ts";
import { applyDefChanges, type DefChange } from "./engine/defs.ts";
import { namesFlag } from "./engine/flags.ts";
import { namesAssuming, setsAssumption } from "./engine/assumed.ts";
import { chipOf } from "./state/results.ts";
import { casItem, chipFactsOf, homeItem } from "./state/resultItem.ts";

export type Expect = string | Expect[];

export interface Step {
  input?: string;
  latex?: string;
  angle?: "rad" | "deg";
  /** G49f3: "cas" runs an `input` step in the CAS view (a definition made there); its result is not checked. */
  view?: "home" | "cas";
}

export interface Case {
  id: string;
  kind?: string;
  input?: string;
  latex?: string;
  eq?: string | string[];
  var?: string | string[];
  guess?: string | string[];
  /** solve.yaml (R367): the knowns the Solve app sends, each as Home keeps it (an exact text such as `2*pi*50`, or digits). */
  knowns?: Record<string, string>;
  /** solve-units.yaml (G522): the equations with unit slots, and the unknowns with their guesses (`2.5`, or `2.5*{m}` for a row's slot),
   *  all in unit-case.ts syntax; `knowns` there may carry a slot (`3*{p:C}`). */
  eqs?: string[];
  targets?: Record<string, string>;
  f?: string | string[];
  g?: string;
  x0?: string;
  lo?: string;
  hi?: string;
  a?: string;
  b?: string;
  xs?: string[];
  /** `shown`: the digits the result is shown with when the input asks for them (CAS evalf(x,n), decisions M4-6). */
  settings?: { angle?: "rad" | "deg"; digits?: number; shown?: number };
  expect?: Expect;
  /** home.yaml, precision.yaml: the mark before the result (docs/04 2.4), checked by oracle.py; by this gate once the engine reports it. */
  mark?: "=" | "≈" | "⚠";
  /** precision.yaml (G904): with mark "⚠", the mark carries no count (never "⚠13": no digit confirmed, G90's numeric integration). */
  bare?: boolean;
  source?: string;
  g2?: number;
  status?: string;
  /** precision.yaml (G58): the case answers or is refused within this many ms (desktop wall time of its Enter). */
  budgetMs?: number;
  /** parser.yaml: input settings for this case (L6); `names` (R356): the registry's pairs, a name token read through them. */
  options?: { decimalComma?: boolean; realOddRoots?: boolean; units?: boolean; userValues?: string[]; userArrays?: string[]; names?: [display: string, engine: string][] };
  /** parser.yaml, units mode (R28): the exact UnitRequest.formula and the slots, in unit-case.ts syntax. */
  formula?: string;
  slots?: string[];
  /** parser.yaml: entries typed before this one (e.g. a function definition, L6). precision.yaml: inputs evaluated
   *  first in the same view and engine (a stored variable, decisions M4-7). */
  before?: string[];
  /** precision.yaml, kind cas: inputs run first in Home on the same engine (a value stored there, G20). */
  beforeHome?: string[];
  /** precision.yaml, Home cases: inputs run first in CAS on the same engine (a value stored there, G50f1). */
  beforeCas?: string[];
  /** precision.yaml, kind cas: inputs run in CAS after `before`, whose Ans stays the case's (G929: a name the Ans
   *  holds gets its value after the Ans was made). */
  afterAns?: string[];
  /** precision.yaml (G67): after the `before…` inputs, the definitions log they left is replayed into a fresh engine (a
   *  relaunch), and the case's input runs there. */
  relaunch?: boolean;
  /** precision.yaml (G303): the case stores a name later cases read free (a one-letter name), so it runs on its own engine;
   *  home.yaml and precision.yaml (G790): the case must not read a context an earlier case left (F478: epsilon at 1e-180). */
  own?: boolean;
  /** home.yaml, precision.yaml (G865): the number of the Giac patch the case rests on ("0068"), the first in name order with which it
   *  passes; the regression export (tools/giac-regress) files the case as patched, not as holding on stock Giac. */
  patch?: string;
  /** home.yaml (G34): a sequence of lines, each in its own angle mode; the last one is checked against expect and mark. */
  steps?: Step[];
  /** home.yaml, units.yaml (G302): the same result as an RPN sequence: a number (LaTeX in Home, the `input` syntax in the unit view),
   *  `dup`, `drop`, `swap`, or a key id with `:shift` for its Shift layer. The gate's rpn stage runs it on the stack model and
   *  composer (entry/rpn.ts, rpnCompose.ts) and must give what the case's own line gives. */
  rpn?: string[];
  /** home.yaml sequences (G49): the constants the steps hold by name (`pasc_<id>`), as G26's table. */
  consts?: ConstTable;
  /** precision.yaml, kind cas: the stored names the CAS result must list as used (G20); [] means none. */
  uses?: string[];
  /** precision.yaml, kind cas (G624): substrings the drawn LaTeX (`CasResult.latex`) must hold, and `latexNo` ones it must not. */
  latexHas?: string[];
  latexNo?: string[];
  /** units.yaml: the end slot; the exact text, the dimension key (a result 0 keeps its terms' one, G35), the SI value's exact text with
   *  an end slot (si_oracle checks it in oracle.py) and a refusal's message. */
  to?: string;
  /** units.yaml, R60: the case is a tap: `input` is evaluated without an end slot, and the alternative whose text this is
   *  (units/alternatives.ts) becomes the end slot; `target` is `units.targets` for the result's dimension (unit-case.ts
   *  slot syntax). */
  tap?: string;
  target?: string;
  /** units.yaml, G233: units of your own the case defines first (units/userUnits.ts), `of` in unit-case.ts slot syntax; a
   *  definition refused gives the case its message (validateDef against Find and the case's definitions before it). */
  define?: { name: string; factor: string; of: string }[];
  exact?: string;
  dim?: string | null;
  /** units.yaml, G25: the unit the value is shown in ("" for a pure number) and the dimension as text; solve-units.yaml (G522):
   *  the unit of each answer (a list for a system), as the plain request is solved in it. */
  unit?: string | string[];
  dimtext?: string;
  si?: string;
  si_oracle?: string;
  /** units.yaml, G18: σ at 2 significant digits ("none" for a result with no uncertainty), the value with it
   *  ("39.5 ± 1.2") and an oracle expression for σ (oracle.py checks σ against it). home.yaml (G355): `unc` and
   *  `unc_oracle` alike, for the σ of a result's facts (R40's σ line). */
  unc?: string;
  shown?: string;
  unc_oracle?: string;
  /** home.yaml (G355): the result's `uncDigits` (constUnc.ts uncDigitsOf; oracle.py derives it from oracle and unc_oracle). */
  uncDigits?: number;
  /** units.yaml, G41: the why-line of a σ shown with ⚠ (the text the user reads); a σ with one and a case without it
   *  fails, and the other way round. */
  unc_why?: string;
  /** units.yaml, G556: each input's term t of σ² (G271) at 2 significant digits in input order, then the second-order
   *  part's ("0" for an exact 0): σ 0 has every one 0, never evalf's noise. */
  unc_terms?: string[];
  /** units.yaml, G40: the note the result carries (the text the user reads); a result with a note and a case without
   *  one fails, and the other way round. */
  notice?: string;
  /** units.yaml, G387: a formula result is asked for (UnitRequest.letters, .slotted, .lone as R346's parser sets them);
   *  `expression` is Giac's text of the result (FormulaResult.expression), `expression_oracle` a sympy expression
   *  oracle.py proves equal to it (their difference simplifies to 0). */
  letters?: boolean;
  slotted?: string[];
  lone?: number;
  expression?: string;
  expression_oracle?: string;
  message?: string;
  /** units.yaml (G388): an equation's verdict, the text the user reads (units match, then the values). */
  verdict?: string;
  /** bench.yaml (G46): the CAS text in DEG, where it differs from the RAD one. */
  deg?: string;
  /** parser.yaml: the input must be rejected by the parser (docs/04 2.3 #1). */
  error?: boolean;
  /** parser.yaml: the entry's chip table (\res, \ans, \const), keyed as in app/src/input/chips.ts. */
  chips?: ChipTable;
  note?: string;
}

/**
 * G46: Giac runs in radians and the angle mode lives in the parser's text (R64, `sin(pasdeg*x)`). A case's typed Giac
 * text (`input`, `before`, `beforeHome`, `beforeCas`, step inputs, `eq`, `f`, `g`) is what the user types, so it gets
 * the parser's angle rule (engine/angles.ts `rewriteAngles`) as the keys' LaTeX would; `latex` goes through the parser.
 */
export function typed(c: Case): Case {
  const one = (t: string): string => rewriteAngles(t, "typed");
  const many = <T extends string | string[] | undefined>(x: T): T => (x === undefined ? x : Array.isArray(x) ? (x.map(one) as T) : (one(x) as T));
  const raw = c.latex === undefined;
  return {
    ...c,
    ...(c.input !== undefined ? { input: one(c.input) } : {}),
    ...(raw && c.before ? { before: c.before.map(one) } : {}),
    ...(raw && c.beforeHome ? { beforeHome: c.beforeHome.map(one) } : {}),
    ...(raw && c.beforeCas ? { beforeCas: c.beforeCas.map(one) } : {}),
    ...(raw && c.afterAns ? { afterAns: c.afterAns.map(one) } : {}),
    ...(c.steps ? { steps: c.steps.map((st) => (st.input !== undefined ? { ...st, input: one(st.input) } : st)) } : {}),
    ...(c.eq !== undefined ? { eq: many(c.eq) } : {}),
    ...(c.f !== undefined ? { f: many(c.f) } : {}),
    ...(c.g !== undefined ? { g: one(c.g) } : {}),
  };
}

/** The Giac text of a Home `latex` step or case: the one function the session calls (input/entry.ts, G98). */
export const homeLatexStep = (latex: string, chips: ChipTable = {}): ReturnType<typeof giacOfEntry> => giacOfEntry(latex, "home", { chips });

/**
 * G34: a sequence of Home lines on a fresh engine, each in its own angle mode. A `latex` step goes through our parser
 * with Home's options and an Ans chip built from the step before, by the session's rule (state/results.ts, G86). An
 * inexact chip makes an "=" a "≈" (displayMode.ts markFor, decisions M4-4); `inexactInput` carries that to markOf.
 */
export async function runSteps(fresh: () => Promise<EngineHost>, steps: Step[], digits: number, consts: ConstTable | undefined): Promise<HomeResult & { inexactInput?: boolean }> {
  const host = await fresh();
  let last: (HomeResult & { inexactInput?: boolean }) | undefined;
  let chips: ChipTable = {};
  // G49: every step's result as a chip by name (`pasr_<k>`, k from 1), with its facts, for the `input` steps.
  const named: Record<string, ChipFactsTable[string]> = {};
  for (const [k, st] of steps.entries()) {
    const s: HomeSettings = { ...defaultHomeSettings, angle: st.angle ?? "rad", digits };
    if (st.view === "cas") {
      host.cas(st.input!, { ...defaultCasSettings, angle: st.angle ?? "rad", digits });
      continue;
    }
    const p = st.latex !== undefined ? homeLatexStep(st.latex, chips) : { giac: st.input!, inexact: false, named: undefined, consts: undefined };
    // As the session sends it: a `latex` step with a named chip carries that chip's facts (state/resultItem.ts chipFactsOf)
    const lit = st.latex !== undefined && (p.named || p.consts); // R40: a `latex` step's inexact constants go by name too
    const r = (st.latex === undefined && (consts || k > 0) ? host.home(p.giac, s, consts, named) : lit ? host.home(p.giac, s, p.consts, p.named && chipFactsOf(p.named)) : host.home(p.giac, s)).result;
    last = p.inexact ? { ...r, inexactInput: true } : r;
    // The step's item and its chip by the session's own rule (state/results.ts, G86): Ans for the `latex` steps, a
    // named chip (`pasr_<k>`) for the `input` steps. An `input` step is Giac text, so what the parser would say about
    // it (an inexact constant or chip went in) is read here.
    const inexactIn = p.inexact || (consts !== undefined && inexactConstsIn(p.giac, consts).length > 0) || chipsIn(p.giac, named).some((j) => !named[j]!.exact);
    if (r.ok) {
      const chip = chipOf({ status: "done", ...homeItem(r, inexactIn) });
      chips = chip ? { [ANS_KEY]: chip } : {};
      if (chip) named[String(k + 1)] = chipFactsOf({ c: chip })["c"]!;
    }
  }
  return last!;
}

/** The mark of a sequence's last step: markOf, and never "=" after an inexact chip (displayMode.ts markFor). */
export function seqMark(r: HomeResult & { inexactInput?: boolean }, digits: number): MarkInfo | null {
  const m = markOf(precisionFacts(r), { format: "STD", digits });
  return m?.mark === "=" && r.inexactInput ? { mark: "≈" } : m;
}

/** A mark as text: "=", "≈", "⚠", or "⚠11" (eleven confirmed digits). */
export function markText(m: MarkInfo | null): string | undefined {
  return m ? `${m.mark}${m.n ?? ""}` : undefined;
}


export const RATIONAL_TEXT = /^-?\d+(\/\d+)?$/;

/**
 * The mark a CAS result is read with (the golden gate and the Find census, G110: one rule). A float result carries its numeric
 * facts; a rational text whose decision did not hold at P + 20 comes approximate (G38), so that is read first, and a true or false
 * resting on a float is approximate (R18f1); an exact rational is `=`; any other exact result has no mark. `digits`: the digits shown.
 */
export function casMark(r: CasResult, digits: number): MarkInfo | null {
  if (r.numeric) return markOf(precisionFacts(r.numeric), { format: "STD", digits });
  if (!r.ok) return null;
  if (r.approximate) return r.facts.warn ? { mark: "⚠" } : { mark: "≈" };
  return RATIONAL_TEXT.test(r.text) ? { mark: "=" } : null;
}

/** One home.yaml case on `host` (a sequence on its own engine from `fresh`). */
export async function runHomeCase(c: Case, host: EngineHost, fresh: () => Promise<EngineHost>): Promise<HomeResult & { inexactInput?: boolean }> {
  if (c.steps) return runSteps(fresh, c.steps, c.settings?.digits ?? 12, c.consts && constTable(c.consts));
  // G302: an `input` case with `consts` (a constant of Find held by name, σ with it) runs as one step with that table; an inexact
  // constant in it makes an "=" a "≈", as the `\const` chip does in the session (the line and the stack agree)
  if (c.consts && c.input !== undefined) {
    const table = constTable(c.consts);
    const r = await runSteps(fresh, [{ input: c.input, angle: c.settings?.angle ?? "rad" }], c.settings?.digits ?? 12, table);
    return inexactConstsIn(c.input, table).length > 0 ? { ...r, inexactInput: true } : r;
  }
  const s: HomeSettings = { ...defaultHomeSettings, angle: c.settings?.angle ?? "rad" };
  if (c.own) host = await fresh(); // G790: a fresh engine, so no context an earlier case left (F478) decides the result
  // A case written as `latex` goes through our parser with Home's options (no realOddRoots since R66), its `before` too
  const giacOf = (t: string): string => (c.latex !== undefined ? giacOfEntry(t, "home").giac : t);
  for (const b of c.before ?? []) host.home(giacOf(b), s);
  return host.home(c.latex !== undefined ? giacOf(c.latex) : c.input!, s).result;
}

/** What one precision.yaml case showed: the text, its mark, the Giac input, and a `uses` mismatch (kind cas). */
export interface PrecisionRun {
  shown: string;
  mark: MarkInfo | null;
  input: string;
  digits: number;
  problems: string[];
}

/** One precision.yaml case: on `shared`, or on its own engine when it stores names in the other view. */
export async function runPrecisionCase(c: Case, shared: EngineHost, fresh: () => Promise<EngineHost>): Promise<PrecisionRun> {
  const problems: string[] = [];
  let mark: MarkInfo | null;
  let shown: string;
  // G67: a case whose inputs before it set a Giac setting runs on its own engine too (were the setting kept, it would
  // reach every later case); G92: so does one that sets or may leave an assumption
  const own = c.own || c.beforeHome?.length || c.beforeCas?.length || c.relaunch || (c.before ?? []).some((b) => namesFlag(b, "typed") || setsAssumption(b) || namesAssuming(b));
  let host = own ? await fresh() : shared;
  const defs: DefChange[] = [];
  const relaunched = async (): Promise<void> => {
    if (!c.relaunch) return;
    host = await fresh();
    host.restore(applyDefChanges([], defs));
  };
  const setting = c.settings?.digits ?? 12;
  // The digits the result is shown with: the setting, or what the input asked for (CAS evalf(x,n), M4-6).
  const digits = c.settings?.shown ?? setting;
  const giacOf = (t: string): string => (c.latex !== undefined ? giacOfEntry(t, "home").giac : t);
  // G112: a CAS case with Ans parses once its `before` lines gave the chip (below)
  const casAns = c.kind === "cas" && c.latex !== undefined && /\\ans(?![A-Za-z])/.test(c.latex);
  let input = c.latex !== undefined && !casAns ? giacOfEntry(c.latex, "home").giac : (c.input ?? "");
  if (c.kind === "cas") {
    const cs = { ...defaultCasSettings, angle: c.settings?.angle ?? "rad", digits: setting };
    for (const b of c.beforeHome ?? []) defs.push(...host.home(giacOf(b), { ...defaultHomeSettings, digits: setting }).defs);
    let ans: ChipTable = {};
    for (const b of c.before ?? []) {
      const out = host.cas(giacOf(b), cs);
      defs.push(...out.defs);
      // G112: the last line's result is the CAS view's Ans, by the session's rule (state/results.ts chipOf, casItem)
      const chip = chipOf({ status: out.result.ok ? "done" : "error", ...casItem(out.result, false) });
      ans = chip ? { [ANS_KEY]: chip } : {};
    }
    for (const b of c.afterAns ?? []) defs.push(...host.cas(giacOf(b), cs).defs);
    await relaunched();
    // a `latex` input with Ans goes through the parser as the CAS view sends it, with that chip
    if (casAns) input = giacOfEntry(c.latex!, "cas", { chips: ans }).giac;
    const r = host.cas(input, cs).result;
    if (c.uses) {
      const got = (r.uses ?? []).map((u) => u.name).join(",");
      if (got !== c.uses.join(",")) problems.push(`uses [${got}], expect [${c.uses.join(",")}]`);
    }
    for (const t of c.latexHas ?? []) if (!r.latex.includes(t)) problems.push(`latex lacks ${t}`);
    for (const t of c.latexNo ?? []) if (r.latex.includes(t)) problems.push(`latex holds ${t}`);
    shown = r.ok ? r.text : `error: ${r.error ?? "engine"}`;
    mark = casMark(r, digits);
  } else {
    const s: HomeSettings = { ...defaultHomeSettings, angle: c.settings?.angle ?? "rad", digits: setting };
    for (const b of c.beforeCas ?? []) defs.push(...host.cas(giacOf(b), { ...defaultCasSettings, angle: s.angle, digits: setting }).defs);
    for (const b of c.before ?? []) defs.push(...host.home(giacOf(b), s).defs);
    await relaunched();
    const r = host.home(input, s).result;
    shown = r.ok ? r.display : `error: ${r.display}`;
    mark = markOf(precisionFacts(r), { format: "STD", digits });
  }
  return { shown, mark, input, digits, problems };
}

/** One case's outcome on one side, for the desktop/WebView comparison (A20). */
export interface GoldenRecord {
  stage: "home" | "precision";
  id: string;
  /** The input text the case ran (Giac text, or the parser's result for a latex case). */
  input: string;
  display: string;
  /** The mark with its digits ("=", "≈", "⚠", "⚠11"), "" for none. */
  mark: string;
  /** The text the result copies (home only). */
  full?: string;
  /** precision only: the case's own mismatches that are not about the value (the CAS `uses` list), joined; "" for none. */
  uses?: string;
}

/** Home and precision cases in file order, one engine round (the stages' shared hosts). */
export async function goldenRecords(
  home: Case[],
  precision: Case[],
  fresh: () => Promise<EngineHost>,
  tick: (stage: string, id: string) => Promise<void> | void = () => {},
): Promise<GoldenRecord[]> {
  const out: GoldenRecord[] = [];
  const hh = await fresh();
  for (const c of home) {
    await tick("home", c.id);
    const r = await runHomeCase(c, hh, fresh);
    out.push({ stage: "home", id: c.id, input: c.input ?? c.latex ?? c.steps?.at(-1)?.input ?? c.steps?.at(-1)?.latex ?? "", display: r.display, mark: markText(seqMark(r, c.settings?.digits ?? 12)) ?? "", full: r.full });
  }
  const ph = await fresh();
  for (const c of precision) {
    await tick("precision", c.id);
    const r = await runPrecisionCase(c, ph, fresh);
    out.push({ stage: "precision", id: c.id, input: r.input, display: r.shown, mark: markText(r.mark) ?? "", uses: r.problems.join("; ") });
  }
  return out;
}
