// SPDX-License-Identifier: GPL-3.0-or-later
// G607: a root of an equation whose unknown is a bound of an integral, a sum or a product is substituted back on Home's
// road. solve1 works on Giac's value of the equation with the unknown free: `integrate(1/t^2,t,-1,x)` is already
// −1/x − 1 there, so the residual and snap's CAS check prove a root (x = 1) of a closed form the typed integral does
// not have (it diverges at t = 0 for every x ≥ 0). Here the root goes into the equation's text before Giac evaluates
// it, as a Num cell does (G603), and Home's refusals (converge.ts: integralDiverges) and its value decide. Other
// equations keep the solver's checks alone (no extra cost). Synchronous, UI-free; Giac text only through giacPrint.ts.
import { homeEval, homeSetupCommands, type Giac, type HomeSettings } from "./homeEval.ts";
import { callsOf, mapNames, namesIn, topLevelArgs, topLevelOps } from "./giacPrint.ts";
import { asExact, num } from "./solve1.ts";
import { decimalToString } from "./format.ts";
import { PLAIN_FORM } from "./stores.ts";
import { enEngine } from "../i18n/enEngine.ts";

/** Home's message for its error code (the i18n table), else null. */
function homeMessage(code: string): string | null {
  const key = `error.${code}`;
  return key in enEngine ? enEngine[key as keyof typeof enEngine] : null;
}

/** Home's answer variable: analysis must not change what Ans means in Home. G103: kept in one call (a free pasans
 *  prints as itself, so the copy says whether there was one) and put back in one. */
export function keepingAns<T>(giac: Giac, fn: () => T): T {
  const had = giac.eval("paskeep:=pasans") !== "pasans";
  try {
    return fn();
  } finally {
    giac.eval(had ? "pasans:=paskeep;purge(paskeep)" : "purge(pasans,paskeep)");
  }
}

/** The calls whose bounds may hold the unknown (args: body, variable, from, to). */
const BOUNDED = ["integrate", "int", "sum", "product"];
/** Calls that bind their second argument (Giac's names; `int` is integrate). */
const BINDERS = new Set([...BOUNDED, "diff", "derive", "limit", "subst", "seq", "solve", "fsolve", "taylor", "series", "romberg", "gaussquad", "function_diff", "unapply"]);
/** A derivative or an indefinite integral in the unknown: evaluated in the unknown, then the number put in (G603). */
const AT_THE_END = new Set(["diff", "derive"]);

/** The equation holds an integral, sum or product with the unknown `v` in a bound (G607's trigger). */
export function hasBoundUnknown(eq: string, v: string): boolean {
  for (const c of callsOf(eq, BOUNDED, "typed")) {
    if (c.close < 0) return false;
    const bounds = topLevelArgs(eq.slice(c.open + 1, c.close), "typed").slice(2);
    if (bounds.some((b) => namesIn(b, "typed").includes(v))) return true;
  }
  return false;
}

/**
 * `text` with each free `name` of `values` replaced by its value, scope by scope (G603's rule, on Giac text): an
 * integral, sum or product keeps its body and its own variable and takes the values in its bounds; a derivative or an
 * indefinite integral in a replaced name becomes `subst(…,name=(value))` of itself; a replaced name bound by any other
 * call, or the `name=a..b` form, gives null (no text: the caller keeps its own checks).
 */
export function atValues(text: string, values: ReadonlyMap<string, string>): string | null {
  const plain = (t: string): string | null => {
    let bad = false;
    const out = mapNames(t, (n) => {
      if (!values.has(n.name)) return null;
      if (n.call) bad = true;
      return `(${values.get(n.name)})`;
    }, "typed");
    return bad ? null : out;
  };
  let out = "";
  let i = 0;
  for (const c of callsOf(text, undefined, "typed")) {
    if (c.at < i) continue; // inside a call already taken
    if (c.close < 0 || values.has(c.name)) return null; // a replaced name called as a function: no text
    const head = plain(text.slice(i, c.at));
    if (head === null) return null;
    out += head;
    i = c.close + 1;
    const whole = text.slice(c.at, i);
    const args = topLevelArgs(text.slice(c.open + 1, c.close), "typed");
    const bound = args[1]?.trim() ?? "";
    const byName = [...values.keys()].find((n) => bound === n || bound.startsWith(`${n}=`));
    if (BINDERS.has(c.name) && byName !== undefined) {
      if (bound !== byName) return null;
      const indefinite = (c.name === "integrate" || c.name === "int") && args.length === 2;
      if (AT_THE_END.has(c.name) || indefinite) {
        // Only the unknown itself: a known in the body stays as Giac's free name would read it, so leave the text.
        if (values.size !== 1) return null;
        out += `subst(${whole},${byName}=(${values.get(byName)}))`;
        continue;
      }
      if (!BOUNDED.includes(c.name) || args.length < 4) return null;
      const rest = args.slice(2).map((a) => atValues(a, values));
      if (rest.some((a) => a === null)) return null;
      out += `${c.name}(${args[0]},${args[1]},${rest.join(",")})`;
      continue;
    }
    const inner = args.map((a) => atValues(a, values));
    if (inner.some((a) => a === null)) return null;
    out += `${text.slice(c.at, c.open)}(${inner.join(",")})`;
  }
  const tail = plain(text.slice(i));
  return tail === null ? null : out + tail;
}

/** Giac text of left − right of `eq` (an expression is its own left side), or null when `eq` has more than one `=`. */
export function difference(eq: string): string | null {
  const eqs = topLevelOps(eq, ["==", ":=", "<=", ">=", "!=", "="], new Set()).filter((o) => o.op === "=");
  if (eqs.length > 1) return null;
  if (!eqs.length) return eq;
  const at = eqs[0]!.at;
  return `(${eq.slice(0, at)})-(${eq.slice(at + 1)})`;
}

export interface HomeCheck {
  /** false: Home refuses the equation at the root, or its value there is not 0 to the root's digits. */
  ok: boolean;
  /** Why, for the info line when !ok. */
  why?: string;
}

/**
 * G607: a solution checked on Home's road: left − right of `eq` with each name of `values` (every unknown and every
 * known) replaced by its value (an unknown's the exact fraction of its digits, never Giac's exact(), G605), through
 * homeEval. A refusal or a value whose size is above 10^-digits of `scale` refuses the solution; `scale` is
 * max(1, |left|, |right|) as the solver computed it (Giac's closed form at the solution). The caller decides whether the
 * equation needs it (hasBoundUnknown). Leaves Giac's Digits at `work`, its clock at the solver's `clockS` and Ans as it was.
 */
export function rootAtHome(giac: Giac, eq: string, values: ReadonlyMap<string, string>, scale: number, h: HomeSettings, work: number, clockS: number): HomeCheck {
  const text = atValues(eq, values);
  const diff = text === null ? null : difference(text);
  if (diff === null) return { ok: true }; // a shape the rule does not cover: the solver's checks stand
  // Home's decisions (decisions.ts) use pasfa and pasfb as scratch and purge them: solve1's f′ and f″, kept here.
  giac.eval("pasrhfa:=pasfa;pasrhfb:=pasfb");
  for (const c of homeSetupCommands(h)) giac.eval(c);
  giac.eval(`Digits:=${h.digits}`);
  try {
    const r = keepingAns(giac, () => homeEval(giac, diff, h, undefined, PLAIN_FORM));
    if (!r.ok) {
      // Home's message for its refusal (enEngine, as analysis.ts shows integralDiverges), never its internal code.
      const msg = r.error ? homeMessage(r.error) : null;
      return { ok: false, why: msg ?? (r.error ? `the equation at the root: ${r.error}` : "the equation has no value at the root") };
    }
    if (!r.value) return { ok: false, why: "the equation is not a number at the root" };
    const size = Math.hypot(Number(decimalToString(r.value.re)), Number(decimalToString(r.value.im)));
    if (!(size <= 10 ** -h.digits * scale)) return { ok: false, why: "the equation is not 0 at the root" };
    return { ok: true };
  } finally {
    giac.eval(`timeout ${clockS}`);
    giac.eval("ckbudget 0");
    giac.eval(`Digits:=${work}`);
    giac.eval("pasfa:=pasrhfa;pasfb:=pasrhfb;purge(pasrhfa,pasrhfb)");
  }
}

/** A computed Giac value (work precision) as the exact fraction of its digits (G605). */
export function exactAt(giac: Giac, expr: string, work: number): string {
  giac.eval(`Digits:=${work}`);
  return asExact(giac.eval(`evalf(${expr},${work})`));
}

/**
 * rootAtHome for solve1's root in `pasx` (one unknown `v`, the knowns by name): the scale from solve1's paslft and
 * pasrgt at pasx. An equation without `v` in a bound passes at no cost.
 */
export function pasxAtHome(giac: Giac, eq: string, v: string, knowns: ReadonlyMap<string, string>, h: HomeSettings, work: number, clockS: number): HomeCheck {
  if (!hasBoundUnknown(eq, v)) return { ok: true };
  const root = exactAt(giac, "pasx", work);
  const scale = num(giac.eval(`evalf(max(1,abs(subst(paslft,${v}=pasx)),abs(subst(pasrgt,${v}=pasx))),${work})`)) ?? 1;
  return rootAtHome(giac, eq, new Map([...knowns, [v, root]]), scale, h, work, clockS);
}
