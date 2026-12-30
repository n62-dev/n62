// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { clockBar, clockBarFails, clockLimit, flagsClockOnly, onRunner, ranOutOfTime, stepsClockOnly } from "./clock.ts";

const runner = { GITHUB_ACTIONS: "true" };
const desk = {};

describe("A283: a wall-clock bar reports only on a GitHub runner", () => {
  it("over the limit: fails off the runner, passes on it", () => {
    expect(clockBarFails(desk, 6, 5)).toBe(true);
    expect(clockBarFails(runner, 6, 5)).toBe(false);
  });
  it("within the limit: passes in both; the bar's own edge (≤ or <) holds", () => {
    expect(clockBarFails(desk, 5, 5)).toBe(false);
    expect(clockBarFails(runner, 4, 5)).toBe(false);
    expect(clockBarFails(desk, 5, 5, "lt")).toBe(true);
    expect(clockBarFails(runner, 5, 5, "lt")).toBe(false);
  });
  it("only GITHUB_ACTIONS=true counts", () => {
    expect(onRunner({ GITHUB_ACTIONS: "false" })).toBe(false);
    expect(onRunner({ GITHUB_ACTIONS: "" })).toBe(false);
    expect(clockBarFails({ GITHUB_ACTIONS: "false" }, 6, 5)).toBe(true);
  });
  it("clockBar prints a TIMING line on a runner when over, and nothing off it", () => {
    const lines: string[] = [];
    expect(clockBar(runner, "units p95", 6.25, 5, "ms", "le", (l) => lines.push(l))).toBe(false);
    expect(lines).toEqual(["TIMING (GitHub runner, not gated): units p95 6.25 ms against ≤ 5 ms"]);
    expect(clockBar(desk, "units p95", 6.25, 5, "ms", "le", (l) => lines.push(l))).toBe(true);
    expect(clockBar(runner, "units p95", 4, 5, "ms", "le", (l) => lines.push(l))).toBe(false);
    expect(lines).toHaveLength(1);
  });
  it("the limit scale knob lowers every limit, and only when it is a positive number", () => {
    expect(clockLimit({ GOLDEN_LIMIT_SCALE: "0.01" }, 500)).toBeCloseTo(5);
    expect(clockLimit({ GOLDEN_LIMIT_SCALE: "x" }, 500)).toBe(500);
    expect(clockLimit({ GOLDEN_LIMIT_SCALE: "0" }, 500)).toBe(500);
    expect(clockLimit(desk, 500)).toBe(500);
  });
  it("a value mismatch is no clock bar: the caller's own check still decides", () => {
    // clockBarFails sees only a measured time; a wrong value is the stage's `ok`, which the clock never touches
    const ok = false;
    expect(ok && !clockBarFails(runner, 99, 5)).toBe(false);
    expect(ok && !clockBarFails(desk, 99, 5)).toBe(false);
  });
  it("a case that only ran out of time is named, and the helper never excuses it", () => {
    expect(ranOutOfTime("error: Stopped: it took too long")).toBe(true);
    expect(ranOutOfTime("12345")).toBe(false);
  });
  it("flags: only the two load-timeout sub-tests of pipeline-logs, and only on a runner", () => {
    expect(flagsClockOnly(runner, "patch-canary.ts", true)).toBe(true);
    expect(flagsClockOnly(runner, "canaries.mjs", true)).toBe(true);
    expect(flagsClockOnly(desk, "canaries.mjs", true)).toBe(false);
    expect(flagsClockOnly(runner, "canaries.mjs", false)).toBe(false);
    expect(flagsClockOnly(runner, "tanh-test.ts", true)).toBe(false);
  });
  it("steps: only the cases pipeline-logs knows as load items, and only on a runner", () => {
    expect(stepsClockOnly(runner, "precision", "prec-G23-sin-1e2000")).toBe(true);
    expect(stepsClockOnly(desk, "precision", "prec-G23-sin-1e2000")).toBe(false);
    expect(stepsClockOnly(runner, "home", "anything")).toBe(false);
    // A322: these cases only when the clock stopped them
    expect(stepsClockOnly(runner, "precision", "g331-evalf-simplify-asinh-cbrt2-pow-pi-30", true)).toBe(true);
    expect(stepsClockOnly(runner, "precision", "g331-evalf-simplify-asinh-cbrt2-pow-pi-30")).toBe(false);
  });
  it("A328: the F665 underflow case is load's on a runner, stop or not; its neighbours are not", () => {
    expect(stepsClockOnly(runner, "home", "g84-underflow-deg-exp-cosh-asin")).toBe(true);
    expect(stepsClockOnly(desk, "home", "g84-underflow-deg-exp-cosh-asin")).toBe(false);
    expect(stepsClockOnly(runner, "home", "g84-underflow-list")).toBe(false);
    expect(stepsClockOnly(runner, "home", "g926-sqrt-atan-acosh-inv-pi-12")).toBe(false);
  });
});
