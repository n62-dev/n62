// SPDX-License-Identifier: GPL-3.0-or-later
// G575f1: rule 2 (regrouped.ts collected) reads the value's kind and normal's answer through the bridge (P20), never
// from Giac's printed text, and puts back the step budget the caller set, as homeSetupCommands sets it. A fake engine
// whose prints and bridge values disagree tells the two reads apart; its values are the shapes bridge-3 gave on the real
// engine (probed 2026-12-12: 2*sqrt(3)+3*sqrt(3) at 12 digits [["8.66025403784","0"]], x+2*x null, [sqrt(3)] shape [1],
// normal past its budget kind error).
import { describe, expect, it } from "vitest";
import type { GiacValue } from "./bridge.ts";
import { defaultHomeSettings, homeSetupCommands } from "./homeEval.ts";
import type { Giac } from "./numericRead.ts";
import { budgetCommand, regrouped } from "./regrouped.ts";

const TEXT = "2*sqrt(3)+3*sqrt(3)";
const ONE_NUMBER: GiacValue = { kind: "symbolic", text: TEXT, at: { "12": [["8.66025403784", "0"]] } };
const NORMAL: GiacValue = { kind: "symbolic", text: "5*sqrt(3)", at: {} };

/** A fake engine: regroup leaves the text, the prints say "a real constant, normal 5*sqrt(3)" (what the old text reads
 *  took), the bridge says `value` for the answer and `normal` for normal's. */
function fake(value: GiacValue, normal: GiacValue = NORMAL): { giac: Giac; evals: string[] } {
  const evals: string[] = [];
  const giac: Giac = {
    eval(input: string): string {
      evals.push(input);
      if (input.startsWith("regroup(")) return TEXT;
      if (input.startsWith("lname(")) return "[]";
      if (input.startsWith("type(")) return "real";
      if (input.startsWith("normal(")) return "5*sqrt(3)";
      return "";
    },
    value(text: string): GiacValue {
      return text.startsWith("normal(") ? normal : value;
    },
  };
  return { giac, evals };
}

const lastBudget = (evals: string[]): string | undefined => evals.filter((e) => e.startsWith("ckbudget")).at(-1);

describe("G575f1: rule 2 through the bridge", () => {
  it("collects a constant the bridge reads as one number, and stores it", () => {
    const { giac, evals } = fake(ONE_NUMBER);
    expect(regrouped(giac, "ans", TEXT)).toBe("5*sqrt(3)");
    expect(evals).toContain("ans:=normal(ans)");
    expect(evals.some((e) => e.startsWith("lname(") || e.startsWith("type("))).toBe(false);
  });

  it("leaves a value the bridge gives a shape (a list of one number), whatever the prints say", () => {
    const { giac, evals } = fake({ kind: "list", text: "[sqrt(3)]", shape: [1], at: { "12": [["1.73205080757", "0"]] } });
    expect(regrouped(giac, "ans", TEXT)).toBe(TEXT);
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  it("leaves a value with no number at 12 digits (a free name, a test)", () => {
    for (const v of [
      { kind: "symbolic", text: "x+2*x", at: { "12": null } },
      { kind: "boolean", text: "true", at: { "12": null } },
    ] as GiacValue[])
      expect(regrouped(fake(v).giac, "ans", TEXT)).toBe(TEXT);
  });

  it("refuses normal's answer when the bridge calls it undef or an error", () => {
    for (const kind of ["undef", "error"] as const) {
      const { giac, evals } = fake(ONE_NUMBER, { kind, text: "5*sqrt(3)" });
      expect(regrouped(giac, "ans", TEXT), kind).toBe(TEXT);
      expect(evals).not.toContain("ans:=normal(ans)");
    }
  });

  it("puts back Home's budget as Home set it, and none in CAS", () => {
    for (const budgetSteps of [0, 0.5, 1234.9, defaultHomeSettings.budgetSteps]) {
      const set = homeSetupCommands({ ...defaultHomeSettings, budgetSteps }).find((c) => c.startsWith("ckbudget"));
      const { giac, evals } = fake(ONE_NUMBER);
      regrouped(giac, "ans", TEXT, budgetSteps);
      expect(lastBudget(evals), String(budgetSteps)).toBe(set);
    }
    const { giac, evals } = fake(ONE_NUMBER);
    regrouped(giac, "ans", TEXT);
    expect(lastBudget(evals)).toBe("ckbudget 0");
    expect(budgetCommand(null)).toBe("ckbudget 0");
  });
});
