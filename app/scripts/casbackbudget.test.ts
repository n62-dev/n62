// SPDX-License-Identifier: GPL-3.0-or-later
// G820: the nightly casback's time budget and its SLOW lines (tools/probes/casback/budget.ts; the script itself on the real engine).
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { giacAvailable } from "../src/engine/nodeGiac.ts";
import { casbackClock, tooCostly } from "../../tools/probes/casback/budget.ts";

describe("the casback clock (G820)", () => {
  it("is over once the budget has passed, and not before", () => {
    let t = 0;
    const c = casbackClock(10, 20, () => {}, () => t);
    expect(c.over()).toBe(false);
    t = 9_999;
    expect(c.over()).toBe(false);
    t = 10_000;
    expect(c.over()).toBe(true);
    expect(casbackClock(0, 20, () => {}, () => 5).over()).toBe(true);
  });
  it("says SLOW for a question over 20 s, at once, and nothing for a quick one", () => {
    let t = 0;
    const said: string[] = [];
    const c = casbackClock(900, 20, (l) => said.push(l), () => t);
    expect(c.timed("quick", () => { t += 19_000; return 7; })).toBe(7);
    expect(said).toEqual([]);
    c.timed("antiderivative: x*exp(x)", () => { t += 61_500; });
    expect(said).toEqual(["  casback SLOW antiderivative: x*exp(x) 61.5 s"]);
  });
  it("says SLOW also when the question throws", () => {
    let t = 0;
    const said: string[] = [];
    const c = casbackClock(900, 20, (l) => said.push(l), () => t);
    expect(() => c.timed("boom", () => { t += 30_000; throw new Error("x"); })).toThrow("x");
    expect(said).toEqual(["  casback SLOW boom 30.0 s"]);
  });
});

describe("the cost cap (G820)", () => {
  it("does not ask a power beside a big factorial (seed 20789's 9.81^(10!)/e^0.3), and asks the rest", () => {
    expect(tooCostly("9.81^factorial(10)/exp(0.3)")).toMatch(/^a power beside factorial\(10\)/);
    expect(tooCostly("9.81^factorial(9)")).not.toBeNull();
    expect(tooCostly("x^2*factorial(12)")).not.toBeNull();
    expect(tooCostly("9.81^factorial(7)")).toBeNull();
    expect(tooCostly("factorial(10)+sin(x)")).toBeNull();
    expect(tooCostly("x^3+2*x")).toBeNull();
  });
});

describe.skipIf(!giacAvailable())("casback --nightly --seconds (G820)", () => {
  const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  it("--seconds 0 stops before its first question and says so beside its counts", () => {
    const r = spawnSync(process.execPath, ["scripts/casback.ts", "--nightly", "--seed", "5", "--count", "30", "--laws", "1", "--seconds", "0"], { cwd: app, encoding: "utf8", timeout: 240_000 });
    expect(r.status).toBe(0);
    const last = r.stdout.trim().split("\n").at(-1)!;
    expect(last).toMatch(/^CASBACK NIGHTLY: \d+ questions and \d+ laws \(seed 5\): 0 checked, \d+ skipped as not checkable, 0 failed, total [\d.]+ s; stopped at the time budget after 0 of \d+; 0 new$/);
  }, 300_000);
  it("--nightly prints an AT line before each law and question (a killed step names the one that hung)", () => {
    const run = (extra: string[]): string[] =>
      spawnSync(process.execPath, ["scripts/casback.ts", ...extra, "--seed", "5", "--count", "3", "--laws", "0", "--seconds", "60"], { cwd: app, encoding: "utf8", timeout: 240_000 }).stdout.split("\n");
    const lines = run(["--nightly"]);
    const at = lines.filter((l) => l.startsWith("  casback AT "));
    expect(at.length).toBeGreaterThan(0);
    const last = lines.findIndex((l) => l.startsWith("CASBACK NIGHTLY: "));
    expect(last).toBeGreaterThan(lines.findIndex((l) => l.startsWith("  casback AT ")));
    expect(at[0]).toMatch(/^  casback AT (product|det|inv|rank|linsolve|lcm|gcd|division|hamdist) d\d+: /);
    const m = /after (\d+) of/.exec(lines[last]!);
    if (m) expect(at.length).toBeLessThanOrEqual(Number(m[1]));
  }, 300_000);
});