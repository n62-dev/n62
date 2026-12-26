// SPDX-License-Identifier: GPL-3.0-or-later
// A283: the golden gate's wall-clock bars measure our desktop and phone (docs/04 8.3), not a GitHub runner's machine. With
// GITHUB_ACTIONS=true a clock bar reports ("TIMING (GitHub runner, not gated): ...") and does not fail; everything that is
// not a clock (values, marks, text, dimensions, refusals, call counts, a case that only ran out of time) fails as before.
// GOLDEN_LIMIT_SCALE=<number> multiplies every limit below (a test knob: 0.001 makes every bar miss).
// The clock bars: invariants' seconds, units' p95, home's and precision's per-case limit and budgetMs, and the steps and flags
// sub-tests that pipeline-logs.ts (isTiming) names. No engine import: a pure module.
import { FLAGS_LOAD_ITEMS, isStepsLoad } from "../pipeline-logs.ts";

type Env = Readonly<Record<string, string | undefined>>;

export const onRunner = (env: Env): boolean => env.GITHUB_ACTIONS === "true";

/** The limit of a clock bar, lowered by GOLDEN_LIMIT_SCALE when that is a positive number. */
export function clockLimit(env: Env, limit: number): number {
  const k = Number(env.GOLDEN_LIMIT_SCALE);
  return Number.isFinite(k) && k > 0 ? limit * k : limit;
}

/** True when the bar fails: the measure is over the limit (`le`: passes up to and including it; `lt`: must stay below it) and this is not a GitHub runner. */
export function clockBarFails(env: Env, measured: number, limit: number, bar: "le" | "lt" = "le"): boolean {
  const over = bar === "le" ? measured > limit : measured >= limit;
  return over && !onRunner(env);
}

/** clockBarFails, and on a runner the TIMING line for a bar that is over its limit. */
export function clockBar(env: Env, name: string, measured: number, limit: number, unit: string, bar: "le" | "lt" = "le", log: (line: string) => void = console.log): boolean {
  const over = bar === "le" ? measured > limit : measured >= limit;
  if (over && onRunner(env)) log(`TIMING (GitHub runner, not gated): ${name} ${measured.toFixed(2).replace(/\.?0+$/, "")} ${unit} against ${bar === "le" ? "≤" : "<"} ${Number(limit.toFixed(2))} ${unit}`);
  return clockBarFails(env, measured, limit, bar);
}

/** An answer that is an error only because the case ran out of time: a hang is a bug the gate keeps, so it is named and still fails. */
export const ranOutOfTime = (text: string): boolean => /Stopped: it took too long/.test(text);

/** A flags sub-test that ran out of its spawn timeout under load (pipeline-logs.ts FLAGS_LOAD_ITEMS: patch-canary.ts, canaries.mjs), on a runner. */
export const flagsClockOnly = (env: Env, file: string, timedOut: boolean): boolean => onRunner(env) && timedOut && FLAGS_LOAD_ITEMS.test(`${file}: timed out after 120 s`);

/** A steps finding of a case that only differs between the real and the 8× clock under load (pipeline-logs.ts STEPS_LOAD_ITEMS), on a runner.
 *  `stopped`: the fast clock stopped the case (A322: some count only then). */
export const stepsClockOnly = (env: Env, stage: string, id: string, stopped = false): boolean => onRunner(env) && isStepsLoad(`${stage}/${id}`, stopped);
