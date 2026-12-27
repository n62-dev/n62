// SPDX-License-Identifier: GPL-3.0-or-later
// G46 (route R, S14 option 2): Giac runs in radians in every mode, so a symbolic result is radian text, right in every
// mode but read in degrees by a user in DEG (`atan(x)` for the antiderivative of 1/(1+x²) would be off by 180/π). In
// DEG the text drawn is the one a correct DEG engine would print: every trig function takes its argument back in
// degrees (`sin(pi/180*x)` → `sin(x)`) and every inverse returns degrees (`atan(x)` → `pi/180*atan(x)`). Only what is
// drawn and copied changes; Ans, chips and the stored value keep the radian text, which means the same in every mode.
// Synchronous, UI-free. Only erasable TypeScript syntax.
import { ANGLE_OUT, dropAngleFactor, hasAngleFactor } from "./angles.ts";
import type { Giac } from "./numeric.ts";
import { callsOf, closing, isError, mapNames } from "./giacPrint.ts";
import { markTests } from "./ourNames.ts";
import { PERIODIC as TRIG } from "./names.ts";

const INVERSE = ["asin", "acos", "atan", "asec", "acsc", "acot"];
/** Inert names Giac keeps as they are while it simplifies the arguments. */
const INERT = "pasdg_";
/** The inert names a test's own names stand under (namedInDegrees). */
const HELD = "pasdv_";
const NAMES = [...INVERSE, ...TRIG];
/** G927: in a test's side every command that returns an angle is rewritten as asin is (arg, atan2): the kept
 *  `arg(w)/pasdeg` reads arg(w), as typed. */
const SIDE_CALLS = [...ANGLE_OUT, ...TRIG];

/** The inert name of the n-th test set aside. */
const testName = (n: number): string => `${INERT}test${n}_`;

interface Test { a: string; b: string; negate: boolean }

/**
 * G927: the == and ≠ tests of an answer, piecewise conditions too, each under an inert name in `rest`. The display step
 * never evaluates one (Giac's == of two unlike texts is false, its != true); each side is converted alone. A program's
 * (`->`) stay in it.
 */
function testsAside(text: string): { rest: string; tests: Test[] } {
  const tests: Test[] = [];
  if (text.includes("->")) return { rest: text, tests };
  const rest = markTests(text, (a, b, negate) => testName(tests.push({ a, b, negate }) - 1), true);
  return { rest, tests };
}

/** It calls one of `names` (a trig function or an inverse), and holds no degree factor. */
const hasRadianCall = (t: string, names = NAMES): boolean => callsOf(t, names, "printed").length > 0 && !hasAngleFactor(t, "printed");

/** A constant still over the degree factor (DEGREE_QUOTIENTS). */
const hasQuotient = (t: string): boolean => DEGREE_QUOTIENTS.some((q) => t.includes(q));

/** The text needs the DEG display rule: it, or a side of one of its tests, calls a trig function or an inverse (a side
 *  also when it is over the degree factor), and holds no degree factor (a function body keeps `pasdeg`, so it follows
 *  the mode at call time and is drawn without it, R64). */
export function needsDegrees(text: string): boolean {
  if (text.includes('"')) return false;
  const { rest, tests } = testsAside(text);
  return hasRadianCall(rest) || tests.flatMap((t) => [t.a, t.b]).some((t) => hasRadianCall(t, SIDE_CALLS) || hasQuotient(t));
}

/** The names a test's side keeps while Giac rewrites it: what the rewrite reads and reduces. */
const SIDE_NAMES: ReadonlySet<string> = new Set([...SIDE_CALLS, "pi", "i"]);

/** `side` in degrees with every other name held inert: the test keeps its names, and Giac would put a stored value in. */
function namedInDegrees(giac: Giac, side: string): string | null {
  const held: string[] = [];
  const safe = mapNames(side, ({ name }) => (SIDE_NAMES.has(name) ? null : `${HELD}${held.push(name) - 1}_`), "printed");
  const out = backInDegrees(giac, safe, SIDE_CALLS);
  return out === null ? null : mapNames(out, ({ name }) => (name.startsWith(HELD) ? (held[Number(name.slice(HELD.length, -1))] ?? null) : null), "printed");
}

/** One side of a test as a DEG engine would print it, in the brackets Giac printed it in; null: it cannot be rewritten. */
function sideInDegrees(giac: Giac, side: string): string | null {
  const bracketed = side.startsWith("(") && closing(side, 0, "printed") === side.length - 1;
  const t = bracketed ? side.slice(1, -1) : side;
  const out = hasAngleFactor(t, "printed") ? dropAngleFactor(t, "printed") : hasRadianCall(t, SIDE_CALLS) ? namedInDegrees(giac, t) : (withoutDegreeQuotient(giac, t) ?? t);
  return out === null || !bracketed ? out : `(${out})`;
}

/**
 * The radian result `text` as a DEG engine would print it, or null when Giac cannot rewrite it (the caller keeps the
 * radian text). `sin(u)` → `sin(normal(180/pi*u))`, `asin(u)` → `pi/180*asin(u)`, under inert names so that only the
 * arguments simplify; the whole text goes through `normal` only when an inverse occurred (S14: 0.1–0.6 ms). G927: of
 * an == or ≠ test only the sides reach Giac, one at a time (testsAside).
 */
export function backInDegrees(giac: Giac, text: string, names = NAMES): string | null {
  const { rest, tests } = testsAside(text);
  // beside a test a constant's degree quotient is reduced here: withoutDegreeQuotient leaves such a text alone
  const quotient = tests.length > 0 && hasQuotient(rest) && !holdsNestedRoot(rest);
  // nothing outside the tests to rewrite: their names go back into the text as Giac printed it
  const asPrinted = !quotient && !hasRadianCall(rest) && tests.length > 0;
  let inverse = quotient;
  const walk = (t: string): string => {
    let out = "";
    let i = 0;
    for (const c of callsOf(t, names, "printed")) {
      if (c.at < i || c.close <= 0) continue;
      const arg = walk(t.slice(c.open + 1, c.close));
      out += t.slice(i, c.at);
      if (TRIG.has(c.name)) out += `${INERT}${c.name}(normal(180/pi*(${arg})))`;
      else {
        inverse = true;
        out += `(pi/180*${INERT}${c.name}(${arg}))`;
      }
      i = c.close + 1;
    }
    return out + t.slice(i);
  };
  const w = asPrinted ? rest : walk(rest);
  const out = asPrinted ? rest : giac.eval(inverse ? `normal(${w})` : w);
  if (isError(out) || out === "undef") return null;
  let back = "";
  let i = 0;
  for (const c of callsOf(out, names.map((n) => INERT + n), "printed")) {
    back += out.slice(i, c.at) + c.name.slice(INERT.length);
    i = c.at + c.name.length;
  }
  back += out.slice(i);
  for (const [n, t] of tests.entries()) {
    const a = sideInDegrees(giac, t.a);
    const b = sideInDegrees(giac, t.b);
    if (a === null || b === null || !back.includes(testName(n))) return null;
    const test = `${a}${t.negate ? "<>" : "=="}${b}`;
    // as Giac prints one: == in brackets of its own (which its evaluation of the name dropped), != bare
    back = back.replace(testName(n), () => (asPrinted || t.negate ? test : `(${test})`));
  }
  return back.includes(INERT) ? null : back;
}

/** The two forms Giac prints for a constant over `pasdeg`: `pi/6/(pi/180)`, and G300's chain of inverses, `180/20*pi/pi`. */
const DEGREE_QUOTIENTS = ["/(pi/180)", "*pi/pi"];

/** A root inside a root. `normal` of such a text can run for minutes and may move its branch (F2). */
function holdsNestedRoot(text: string): boolean {
  const roots = callsOf(text, ["sqrt"], "printed");
  return roots.some((a) => roots.some((b) => b.at > a.open && (a.close < 0 || b.at < a.close)));
}

/**
 * G301 (F196): a constant's degree quotient reduced, or null when the text is to stay as it is. `asin(1/2)/pasdeg` prints
 * `pi/6/(pi/180)`, which has no trig call left, so `needsDegrees` passes over it. Only those two printed forms, and only
 * with no free name: `normal` of any other text rewrites an answer nobody asked to change (`1/(1+sqrt(2))` → `sqrt(2)-1`).
 * Its answer counts only when it is shorter and has no `1*1` run, the sign that it expanded instead of reducing.
 */
export function withoutDegreeQuotient(giac: Giac, text: string): string | null {
  if (!hasQuotient(text) || text.includes('"') || callsOf(text, NAMES, "printed").length > 0) return null;
  if (testsAside(text).tests.length > 0) return null; // G927: `normal` would evaluate a test
  if (holdsNestedRoot(text) || giac.eval(`lname(${text})`) !== "[]") return null;
  const out = giac.eval(`normal(${text})`);
  if (isError(out) || out === "undef") return null;
  // a reduced quotient is shorter; a longer text (or Giac's `1*1*…` padding) is `normal` rewriting a nested root or a sum
  return out.includes("1*1") || out.length >= text.length ? null : out;
}
