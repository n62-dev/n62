// SPDX-License-Identifier: GPL-3.0-or-later
// G63: the engine half of the view sweep: expressions in x (G61's generator) are asked the same value from Home (x stored), CAS evalf,
// Num, the plot evaluator (against Home's value at that x), Solve (the residual at a root, by the engine), Slope (against Home's diff) and
// Area (against Home's int); views.ts compares them. G812: Home is the plot's reference (Giac's evalf(subst(f,x=x0),20) kept typed decimals
// as doubles and simplified with x free: 1 for x/x at 0, -3.55e-15 for x^5+(10×0.1) at -1, and Giac's double cos past about 1e22: raw
// cos(1e22) gives 0.8367, the right value 0.5232; Giac's cos of a double is std::cos, usual.cc, so the build's libm: a backlog line); no comparison where Home refuses, is complex or claims no
// digit, nor at an isolated real point (Home not real at x·(1 ± 10⁻⁶) on both sides: no curve shows it; `skipped`, with the reason). The
// root's residual is Home's f and f' at the root as shown (12 digits), not the plot evaluator's (doubles: cos(x+2ᴇ22) is flat there). G188: the engine runs in a worker thread (viewhost.ts, viewworker.ts) with a deadline
// per call; a call that traps the engine is a `crash` finding, one past its deadline a `hang` finding, and the sweep goes on with a fresh
// engine (the stored x set again). Each engine's Giac calls go to a call log (calllog.ts); a crashed one's is kept for replay.ts.
// G799: the rows Home and CAS keep of the same input carry the same kind of mark, and Copy of each keeps its word (agree.ts): at each
// point Home (x stored) against CAS as typed (the number in place of x), and Home's `approx(…)` of that text against CAS's (Shift+Enter;
// the value check reads CAS's: it was `evalf(subst(…))`, a bare ⚠ that claimed no digit); the same on lists (one expression at LIST_XS)
// and on G797's matrix trees.
import { compileDefinition, definitionAt } from "../../../app/src/apps/function/compile.ts";
import { latexToGiac } from "../../../app/src/input/latex-to-giac.ts";
import type { DisplayContext } from "../../../app/src/state/displayMode.ts";
import { casRow, compareMarks, copyCheck, homeRow, type Row } from "./agree.ts";
import { markOf, type ComplexValue } from "../../../app/src/engine/format.ts";
import { defaultHomeSettings, precisionFacts, type HomeResult, type HomeSettings } from "../../../app/src/engine/homeEval.ts";
import { defaultCasSettings } from "../../../app/src/engine/types.ts";
import { generate, generateMatrices, MATRIX_PINNED, type Case } from "./gen.ts";
import { ViewEngine, type Failed } from "./viewhost.ts";
import { compareViews, comparePlot, numView, type View } from "./views.ts";
import type { ViewHost, ViewMethod } from "./viewworker.ts";

export const XS = ["-2.7", "-1", "-0.5", "0", "0.3", "1", "2", "4.5"];
const SLOPE_XS = ["0.3", "1"];
const AREAS: [string, string][] = [["0", "1"], ["-1", "0.5"]];
const DIGITS = 12;
/** G799: the points of a list input, `[f(-0.5),f(0.3),f(1)]`. */
export const LIST_XS = ["-0.5", "0.3", "1"];

/** Inputs that were found wrong and stay in every run: F56 (Area refused ∫₀¹ ln x, hunt N6; G70). */
export const PINNED_X: Case[] = [
  { latex: "\\ln\\left(x\\right)", mp: "", angle: false },
  { latex: "x\\times \\ln\\left(x\\right)", mp: "", angle: false },
  { latex: "\\frac{1-\\cos\\left(x\\right)}{x^{2}}", mp: "", angle: true },
  { latex: "\\frac{1}{x}", mp: "", angle: false },
];

export interface ViewFailure {
  id: string;
  check: string;
  detail: string;
}
export interface ViewSweepResult {
  failures: ViewFailure[];
  /** G812: the points not compared, each with its reason (an isolated real point of the plot). */
  skipped: ViewFailure[];
  compared: number;
  cases: number;
  /** Engines ended by a crash or a hang (each is a finding), the largest heap an engine reported (bytes), the Giac calls of all engines. */
  restarts: number;
  maxHeap: number;
  calls: number;
}

/** The view of a Home-style result at the digits it ran at. A failed result is a refusal (a timeout is not compared). */
export function viewOfResult(r: HomeResult): View {
  if (!r.ok) return r.error === "timeout" ? { kind: "other" } : { kind: "refused" };
  if (!r.value || r.items) return { kind: "other" };
  const m = markOf(precisionFacts(r), { format: "STD", digits: DIGITS });
  const claim = m === null ? DIGITS : m.mark === "⚠" ? (m.n === undefined || m.n < 1 ? null : m.n) : DIGITS;
  return numView(r.value as ComplexValue, claim);
}

/** Cases with no fixed x in them are not interesting for a function; the generator's depth 2 keeps the engine's work small. */
export function viewCases(seed: number, count: number): Case[] {
  const seen = new Set<string>();
  return [...PINNED_X, ...generate(seed, count, { x: true, depth: 2 })].filter((c) => {
    if (!c.latex.includes("x") || seen.has(c.latex)) return false;
    seen.add(c.latex);
    return true;
  });
}

export interface Limits {
  roots: number;
  slopes: number;
  areas: number;
  /** G799: the expressions also asked as a list at LIST_XS, and G797's matrix trees asked (MATRIX_PINNED's first); absent: none
   *  (AGREE_PINNED is asked in every run). */
  lists?: number;
  matrices?: number;
}

/** G799: inputs found with a false mark or copy, in every run (id x `pinned`): G794's CAS list drawn with no mark, G796's fsolve row
 *  copying 13 digits where 12 are shown and none is confirmed (owner-style hunt 2026-11-23). */
export const AGREE_PINNED: Case[] = [
  { latex: "\\operatorname{approx}\\left(\\left[\\frac{1}{3},\\frac{2}{3}\\right]\\right)", mp: "", angle: false },
  { latex: "\\operatorname{fsolve}\\left(x^{3}-2=0,x\\right)", mp: "", angle: false },
];

/** G799: the fixed inputs of a run (id x `pinned` or `matrix`): AGREE_PINNED, then MATRIX_PINNED and G797's trees of the seed, `count` of these. */
export const agreeCases = (seed: number, count: number): { at: string; c: Case }[] => [
  ...AGREE_PINNED.map((c) => ({ at: "pinned", c })),
  ...(count > 0 ? [...MATRIX_PINNED, ...generateMatrices(seed, count)].slice(0, count) : []).map((c) => ({ at: "matrix", c })),
];

export interface ViewSweepOptions {
  /** The call logs' folder (emptied first); null: none. */
  logDir: string | null;
  /** A stand-in host module and its argument (tests; viewworker.ts). */
  host?: string;
  hostArg?: unknown;
  /** Per-call deadline, ms, by method (default deadlineOf). */
  deadlineMs?: (method: ViewMethod) => number;
  /** The i-th of n contiguous slices of the expressions only (a nightly run in pieces; each piece starts a fresh engine). */
  part?: { i: number; n: number };
  /** Called at once with each crash or hang finding (a long run says so before its end). */
  onFailed?: (f: ViewFailure) => void;
  /** These expressions instead of the seed's (tests). */
  cases?: Case[];
}

/** A call's deadline: Home and a raw call a few of Home's 2 s deadlines, the CAS view more, a table one Home call per x, Solve and the analyses
 *  past Solve's 30 s clock. Past it the engine is ended and the call is a `hang` finding. */
export const deadlineOf = (m: ViewMethod): number => ({ eval: 10_000, home: 10_000, cas: 20_000, table: 10_000 * XS.length, analyze: 45_000, solve: 45_000 })[m];

/** A double at 12 significant digits as a plain decimal (definitionAt reads no exponent). */
export const plainDecimal = (v: number): string => {
  const t = Number(v.toPrecision(DIGITS));
  return t === 0 || Math.abs(t) >= 1e-6 ? String(t) : t.toFixed(Math.min(100, DIGITS - 1 - Math.floor(Math.log10(Math.abs(t)))));
};

const mb = (bytes: number): string => `${(bytes / 2 ** 20).toFixed(0)} MB`;

/** The text of a crash or hang finding: what happened, on which engine call, the heap then and the kept call log. */
export const failedDetail = (f: Failed): string => `${f.detail}; ${f.calls} Giac calls on that engine, heap ${mb(f.heap)}${f.log ? `; call log ${f.log}` : ""}`;

export async function viewSweep(seed: number, count: number, lim: Limits, opts: ViewSweepOptions = { logDir: null }): Promise<ViewSweepResult> {
  const engine = new ViewEngine({ logDir: opts.logDir, host: opts.host, hostArg: opts.hostArg, deadlineMs: opts.deadlineMs ?? deadlineOf });
  try {
    const p = opts.part;
    const slice = <T>(all: T[]): T[] => (p ? all.slice(Math.floor(((p.i - 1) * all.length) / p.n), Math.floor((p.i * all.length) / p.n)) : all);
    return await sweepWith(engine, slice(opts.cases ?? viewCases(seed, count)), slice(agreeCases(seed, lim.matrices ?? 0)), lim, opts.onFailed ?? (() => {}));
  } finally {
    await engine.close();
  }
}

async function sweepWith(engine: ViewEngine, cases: Case[], fixed: { at: string; c: Case }[], lim: Limits, onFailed: (f: ViewFailure) => void): Promise<ViewSweepResult> {
  const failures: ViewFailure[] = [];
  const skipped: ViewFailure[] = [];
  let compared = 0;
  /** One host call for `latex` at `where`; null when the engine crashed or hung, which is a finding of that kind. */
  const ask = async <M extends ViewMethod>(angle: string, where: string, latex: string, method: M, ...args: Parameters<ViewHost[M]>): Promise<ReturnType<ViewHost[M]> | null> => {
    const r = await engine.call(method, ...args);
    if (r.ok) return r.value;
    const f = { id: `${angle} ${where} ${latex}`, check: r.failed, detail: failedDetail(r) };
    failures.push(f);
    onFailed(f);
    return null;
  };
  const diff = (angle: string, check: string, x: string, latex: string, d: string | null): void => {
    compared++;
    if (d !== null) failures.push({ id: `${angle} ${x} ${latex}`, check, detail: d });
  };
  /** Giac keeps an assumption on x after some calls (F64: Home's int of tanh(√x)); it would change every later case, so it is a finding and is cleared. */
  const leak = async (angle: string, latex: string, where: string): Promise<void> => {
    const about = (await ask(angle, `${where} about`, latex, "eval", "about(x)"))?.output.trim() ?? "x";
    if (about === "x") return;
    failures.push({ id: `${angle} ${where} ${latex}`, check: "leak", detail: `x holds ${about}` });
    await ask(angle, `${where} purge`, latex, "eval", "purge(x)");
  };
  const other: View = { kind: "other" };
  /** G799: Home's row against CAS's of the same text, as typed (check `mark`) and inside approx (`markapprox`); then the four rows'
   *  copies (check `copy`, one finding per input naming each row that broke its word: home, cas, homeapprox, casapprox). */
  type Rows = { home: Row | null; cas: Row | null; homeapprox: Row | null; casapprox: Row | null };
  const agree = (angle: string, ctx: DisplayContext, at: string, latex: string, r: Rows): void => {
    if (r.home && r.cas) diff(angle, "mark", at, latex, compareMarks(r.home, r.cas, ctx));
    if (r.homeapprox && r.casapprox) diff(angle, "markapprox", at, latex, compareMarks(r.homeapprox, r.casapprox, ctx));
    const broke = Object.entries(r).flatMap(([view, row]) => {
      const d = row ? copyCheck(row, ctx) : null;
      return d ? [`${view}: ${d}`] : [];
    });
    diff(angle, "copy", at, latex, broke.length ? broke.join("; ") : null);
  };
  for (const angle of ["rad", "deg"] as const) {
    const s: HomeSettings = { ...defaultHomeSettings, angle, digits: DIGITS, workDigits: 30 };
    const cass = { ...defaultCasSettings, angle, digits: DIGITS };
    const ctx: DisplayContext = { format: "std", digits: DIGITS, fixDecimals: 4, angle };
    /** The Home and CAS rows of `giac` (null: an error, a crash or a hang). */
    const homeOf = async (where: string, latex: string, giac: string): Promise<Row | null> => {
      const r = (await ask(angle, `home ${where}`, latex, "home", giac, s))?.result;
      return r ? homeRow(r) : null;
    };
    const casOf = async (where: string, latex: string, giac: string): Promise<Row | null> => {
      const r = (await ask(angle, `cas ${where}`, latex, "cas", giac, cass))?.result;
      return r ? casRow(r) : null;
    };
    const cs = cases
      .filter((c) => angle === "rad" || c.angle)
      .map((c) => ({ c, k: compileDefinition(c.latex, angle) }))
      .filter((e) => e.k.giac !== "" && e.k.error === "");
    // Num: one table call per expression (a crash names its expression), each cell with the number in place of x as the app asks it (G810)
    const table: (HomeResult[] | null)[] = [];
    for (const e of cs) {
      const req = { fns: [e.k.giac], xs: XS, cells: XS.map((x) => [definitionAt(e.c.latex, x)]) };
      table.push((await ask(angle, "num", e.c.latex, "table", req, s))?.map((row) => row[0]!) ?? null);
    }
    await leak(angle, "(Num table)", "num");
    // Home with x stored: a fresh engine after a crash stores x again
    const home: View[][] = [];
    const homeRows: (Row | null)[][] = [];
    for (const x of XS) {
      // the context first: if x:= itself crashes, the next call's fresh engine stores x before it (G188 fix round 1)
      engine.context = [{ method: "home", args: [`x:=${x}`, s] }];
      await ask(angle, `home ${x}`, "(x:=)", "home", `x:=${x}`, s);
      const row: View[] = [];
      const rows: (Row | null)[] = [];
      for (const e of cs) {
        const r = await ask(angle, `home ${x}`, e.c.latex, "home", e.k.giac, s);
        row.push(r ? viewOfResult(r.result) : other);
        rows.push(r ? homeRow(r.result) : null);
      }
      home.push(row);
      homeRows.push(rows);
      engine.context = [];
      await ask(angle, `home ${x}`, "(purge(x))", "home", "purge(x)", s);
      await leak(angle, "(Home with x stored)", x);
    }
    for (const [fi, e] of cs.entries()) {
      for (const [xi, x] of XS.entries()) {
        const h = home[xi]![fi]!;
        const t = table[fi]?.[xi];
        diff(angle, "num", x, e.c.latex, compareViews(h, t ? viewOfResult(t) : other));
        // CAS as Shift+Enter asks (approx), and as typed (G799)
        const cas = (await ask(angle, `cas ${x}`, e.c.latex, "cas", `approx(${definitionAt(e.c.latex, x)})`, cass))?.result;
        const typed = await casOf(x, e.c.latex, definitionAt(e.c.latex, x));
        const homeapprox = await homeOf(x, e.c.latex, `approx(${definitionAt(e.c.latex, x)})`);
        await leak(angle, e.c.latex, `cas ${x}`);
        diff(angle, "cas", x, e.c.latex, compareViews(h, !cas ? other : cas.ok ? (cas.numeric ? viewOfResult(cas.numeric) : other) : { kind: "refused" }));
        agree(angle, ctx, x, e.c.latex, { home: homeRows[xi]![fi]!, cas: typed, homeapprox, casapprox: cas ? casRow(cas) : null });
      }
    }
    // G799: lists of one expression at LIST_XS and the fixed inputs, each asked of Home and CAS, as typed and inside approx
    const listAt = `[${LIST_XS.join(",")}]`;
    const inputs = [
      ...cs.slice(0, lim.lists ?? 0).map((e) => ({ at: listAt, latex: e.c.latex, giac: `[${LIST_XS.map((x) => definitionAt(e.c.latex, x)).join(",")}]` })),
      ...fixed.filter((f) => angle === "rad" || f.c.angle).flatMap(({ at, c }) => {
        try {
          return [{ at, latex: c.latex, giac: latexToGiac(c.latex) }];
        } catch {
          return [];
        }
      }),
    ];
    for (const i of inputs) {
      const rows = {
        home: await homeOf(i.at, i.latex, i.giac),
        cas: await casOf(i.at, i.latex, i.giac),
        homeapprox: await homeOf(i.at, i.latex, `approx(${i.giac})`),
        casapprox: await casOf(i.at, i.latex, `approx(${i.giac})`),
      };
      await leak(angle, i.latex, `cas ${i.at}`);
      agree(angle, ctx, i.at, i.latex, rows);
    }
    /** Home's view of f with the number `x` in place of x (as a Num cell asks it; subst where the definition binds x). */
    const homeAt = async (where: string, e: (typeof cs)[number], x: string, giac = e.k.giac): Promise<View> => {
      const typed = (giac === e.k.giac ? definitionAt(e.c.latex, x) : "") || `subst(${giac},x=(${x}))`;
      const r = (await ask(angle, where, e.c.latex, "home", typed, s))?.result;
      return r ? viewOfResult(r) : other;
    };
    // G812: the plot evaluator against Home's value at that x (Home with x stored, above); a NaN where Home is real is skipped when Home is
    // not real on both sides either (an isolated real point: a curve cannot show it)
    for (const [fi, e] of cs.entries()) {
      if (!e.k.fn) continue;
      for (const [xi, x] of XS.entries()) {
        const h = home[xi]![fi]!;
        const y = e.k.fn(Number(x));
        const d = comparePlot(y, h);
        if (d !== null && !Number.isFinite(y) && h.kind === "num" && Number(x) !== 0) {
          const sides = [1 - 1e-6, 1 + 1e-6].map((k) => String(Number((Number(x) * k).toPrecision(12))));
          const views = [await homeAt(`plot ${sides[0]}`, e, sides[0]!), await homeAt(`plot ${sides[1]}`, e, sides[1]!)];
          if (views.every((v) => v.kind !== "num")) {
            skipped.push({ id: `${angle} ${x} ${e.c.latex}`, check: "plot", detail: `an isolated real point (${h.v}): Home is not real at ${sides.join(" and ")}, so no curve shows it` });
            continue;
          }
        }
        diff(angle, "plot", x, e.c.latex, d);
      }
    }
    for (const e of cs.slice(0, lim.slopes)) {
      for (const x of SLOPE_XS) {
        const a = await ask(angle, `slope ${x}`, e.c.latex, "analyze", { kind: "slope", f: e.k.giac, x0: x }, s);
        const h = (await ask(angle, `slope ${x}`, e.c.latex, "home", `subst(diff(${e.k.giac},x),x=(${x}))`, s))?.result;
        await leak(angle, e.c.latex, `slope ${x}`);
        diff(angle, "slope", x, e.c.latex, compareViews(h ? viewOfResult(h) : other, !a ? other : a.ok && a.value ? viewOfResult(a.value) : { kind: "refused" }));
      }
    }
    for (const e of cs.slice(0, lim.areas)) {
      for (const [lo, hi] of AREAS) {
        const a = await ask(angle, `area ${lo}..${hi}`, e.c.latex, "analyze", { kind: "area", f: e.k.giac, a: lo, b: hi }, s);
        const h = (await ask(angle, `area ${lo}..${hi}`, e.c.latex, "home", `int(${e.k.giac},x,${lo},${hi})`, s))?.result;
        await leak(angle, e.c.latex, `area ${lo}..${hi}`);
        diff(angle, "area", `${lo}..${hi}`, e.c.latex, compareViews(h ? viewOfResult(h) : other, !a ? other : a.ok && a.value ? viewOfResult(a.value) : { kind: "refused" }));
      }
    }
    for (const e of cs.slice(0, lim.roots)) {
      if (!e.k.fn) continue;
      const r = await ask(angle, "root", e.c.latex, "analyze", { kind: "root", f: e.k.giac, x0: "1", lo: "-10", hi: "10" }, s);
      await leak(angle, e.c.latex, "root");
      // The residual of the root each app shows: the Function app's Root and the Solve app's answer for f(x)=0 (same settings, same guess),
      // by the engine (G812): Home's f and f' at the root as shown, 12 digits. A refusal there is a finding, unless f's limit there is 0
      // (G907, G838's decision in decisions.md: exp(ln x) at 0, 3.7/ln x: a point where f has no value and its limit is exactly 0 is a root);
      // a timeout or a complex f' is not compared (f' then counts as 1).
      const residual = async (check: string, ok: boolean, warn: boolean, xv: ComplexValue | undefined, display: string): Promise<void> => {
        if (!ok || warn || !xv || xv.im.digits !== "") return;
        const xr = numView(xv, DIGITS);
        if (xr.kind !== "num") return;
        const at = plainDecimal(xr.v);
        const f = await homeAt(`${check} f`, e, at);
        if (f.kind === "other") return;
        const df = await homeAt(`${check} f'`, e, at, `diff(${e.k.giac},x)`);
        await leak(angle, e.c.latex, check);
        // the root is shown to 12 digits: f there is as small as f' times that rounding
        const slope = df.kind === "num" ? df.v : 1;
        const tol = 1e-9 * Math.max(1, Math.abs(xr.v) * Math.abs(slope));
        compared++;
        if (f.kind === "refused") {
          // G838's decision: a point where Home gives f no value but f's limit there is exactly 0 is a root (the continuous extension)
          const lim = (await ask(angle, `${check} limit`, e.c.latex, "home", `limit(${e.k.giac},x,${at})`, s))?.result;
          const l = lim ? viewOfResult(lim) : other;
          if (!(l.kind === "num" && Math.abs(l.v) <= tol)) failures.push({ id: `${angle} ${check} ${e.c.latex}`, check, detail: `Home refuses f(${display})` });
        }
        else if (!(Math.abs(f.v) <= tol)) failures.push({ id: `${angle} ${check} ${e.c.latex}`, check, detail: `f(${display}) = ${Math.abs(f.v).toExponential(2)}, tolerance ${tol.toExponential(2)}` });
      };
      if (r) await residual("root", r.ok, r.warn, r.x?.value, r.x?.display ?? "");
      const so = await ask(angle, "solve", e.c.latex, "solve", { kind: "equations", equations: [`(${e.k.giac})=0`], unknowns: ["x"], guesses: ["1"] }, s);
      if (so) await residual("solve", so.ok, so.warn, so.roots[0]?.result.value, so.roots[0]?.result.display ?? "");
    }
  }
  return { failures, skipped, compared, cases: cases.length, restarts: engine.restarts, maxHeap: engine.maxHeap, calls: engine.calls };
}
