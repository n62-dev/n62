// SPDX-License-Identifier: GPL-3.0-or-later
// G575f1: rule 2 (regrouped.ts) reads the value's kind, and the values of regroup's and normal's answers, through the
// bridge (P20), never from Giac's printed text, keeps a rewrite of a constant only with the same value at both reads
// (fix round 1), and puts back the step budget the caller set, as homeSetupCommands sets it. A fake engine whose prints
// and bridge values disagree tells the reads apart; its values have the shapes bridge-3 gives on the real engine (probed
// 2026-12-12: a free name's at[P] null, [sqrt(3)] shape [1], normal past its budget kind error) and mpmath's digits
// (5*sqrt(3); z = acosh(-2) = ln(2+sqrt(3))+i*pi and the principal cube root of z^3, 2.0622200978889-2.7113153212463*i).
import { describe, expect, it } from "vitest";
import type { GiacValue } from "./bridge.ts";
import { defaultHomeSettings, homeSetupCommands } from "./homeEval.ts";
import type { Giac } from "./numericRead.ts";
import { budgetCommand, regrouped } from "./regrouped.ts";

const TEXT = "2*sqrt(3)+3*sqrt(3)";
const at = (re30: string, re50: string, im30 = "0", im50 = "0"): GiacValue["at"] => ({ "30": [[re30, im30]], "50": [[re50, im50]] });
const FIVE_ROOT3 = at("8.66025403784438646763723170753", "8.6602540378443864676372317075293618347140262690519");
const ONE_NUMBER: GiacValue = { kind: "symbolic", text: TEXT, at: FIVE_ROOT3 };
const NORMAL: GiacValue = { kind: "symbolic", text: "5*sqrt(3)", at: FIVE_ROOT3 };

/** A fake engine: regroup gives `regroup` (by default the text itself), the prints say "a real constant, normal
 *  5*sqrt(3)" (what the old text reads took), the bridge says `value` for the answer, `normal` for normal's and
 *  `regroupValue` for regroup's text. */
function fake(value: GiacValue, normal: GiacValue = NORMAL, regroup = TEXT, regroupValue: GiacValue = value): { giac: Giac; evals: string[]; reads: string[] } {
  const evals: string[] = [];
  const reads: string[] = [];
  const giac: Giac = {
    eval(input: string): string {
      evals.push(input);
      if (input.startsWith("regroup(")) return regroup;
      if (input.startsWith("lname(")) return "[]";
      if (input.startsWith("type(")) return "real";
      if (input.startsWith("normal(")) return "5*sqrt(3)";
      return "";
    },
    value(text: string): GiacValue {
      reads.push(text);
      return text.startsWith("normal(") ? normal : text === regroup && text !== TEXT ? regroupValue : value;
    },
  };
  return { giac, evals, reads };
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
    const { giac, evals } = fake({ kind: "list", text: "[sqrt(3)]", shape: [1], at: at("1.73205080756887729352744634151", "1.7320508075688772935274463415058723669428052538104") });
    expect(regrouped(giac, "ans", TEXT)).toBe(TEXT);
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  it("leaves a value with no number (a free name, a test)", () => {
    for (const v of [
      { kind: "symbolic", text: "x+2*x", at: { "30": null, "50": null } },
      { kind: "boolean", text: "true", at: { "30": null, "50": null } },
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

  it("refuses normal's answer when its value is another number", () => {
    const { giac, evals } = fake(ONE_NUMBER, { kind: "symbolic", text: "5*sqrt(2)", at: at("7.07106781186547524400844362105", "7.0710678118654752440084436210484903928483593768847") });
    expect(regrouped(giac, "ans", TEXT)).toBe(TEXT);
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  // fix round 1, finding 1: regroup's (z^3)^(1/3) → z is another cube root of z^3 when arg(z) is past pi/3
  it("refuses regroup's rewrite of a constant whose value is another number", () => {
    const TXT = "(ln(-sqrt(3)-2)^3)^(1/3)";
    const OUT = "ln(-sqrt(3)-2)";
    const root: GiacValue = { kind: "symbolic", text: TXT, at: at("2.06222009788891842157859421281", "2.0622200978889184215785942128092493764126083864054", "-2.71131532124631614052796307396", "-2.7113153212463161405279630739603601784010262961083") };
    const z: GiacValue = { kind: "symbolic", text: OUT, at: at("1.31695789692481670862504634731", "1.3169578969248167086250463473079684440269819714675", "3.14159265358979323846264338328", "3.1415926535897932384626433832795028841971693993751") };
    const { giac, evals } = fake(root, { ...z, text: OUT }, OUT, z);
    expect(regrouped(giac, "ans", `${TXT}*1`)).toBe(`${TXT}*1`);
    expect(evals).not.toContain("ans:=regroup(ans)");
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  it("keeps regroup's rewrite of a constant with the same value", () => {
    const OUT = "5*sqrt(3)";
    const { giac, evals } = fake(ONE_NUMBER, { ...NORMAL, text: "5*sqrt(3)" }, OUT, { kind: "symbolic", text: OUT, at: FIVE_ROOT3 });
    expect(regrouped(giac, "ans", TEXT)).toBe(OUT);
    expect(evals).toContain("ans:=regroup(ans)");
  });

  it("refuses a constant whose two reads disagree (no value to compare)", () => {
    const { giac, evals } = fake({ kind: "symbolic", text: TEXT, at: at("8.66025403784438646763723170753", "1.2") });
    expect(regrouped(giac, "ans", TEXT)).toBe(TEXT);
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  // fix round 1, finding 3: a huge integer prints as Integer_too_large_for_display, so its angle cannot be sized; no value
  // is read (MPFR's reduction is deaf to the step budget), and regroup keeps phase-1's merge rule
  it("reads no value of a text holding a huge integer", () => {
    const T = "tan(9*Integer_too_large_for_display)-2*1";
    const { giac, reads } = fake(ONE_NUMBER, NORMAL, T);
    expect(regrouped(giac, "ans", T)).toBe(T);
    expect(reads).toEqual([]);
  });

  // fix round 2, finding 1: normal took (0.1+0.2*i)*3's (3+6*i)/10 to 3/(2-4*i), the same value as a reciprocal
  it("refuses normal's text that divides by i where the shown text did not", () => {
    const T = "(3+6*i)/10";
    const v: GiacValue = { kind: "symbolic", text: T, at: at("0.3", "0.3", "0.6", "0.6") };
    const { giac, evals } = fake(v, { ...v, text: "3/(2-4*i)" }, T);
    expect(regrouped(giac, "ans", T)).toBe(T);
    expect(evals).not.toContain("ans:=normal(ans)");
  });

  // G575f2: the divisor is read with giacPrint.ts's readers: a call with its brackets or a bare name; i after the divisor
  // (i/pi, 1/pi*i) or inside pi is not below
  it.each([
    ["3/sqrt(i)", false],
    ["3/i", false],
    ["i/pi", true],
    ["1/pi*i", true],
  ])("reads the divisor of normal's %s (kept: %s)", (t, kept) => {
    const T = "(3+6*i)/10";
    const v: GiacValue = { kind: "symbolic", text: T, at: at("0.3", "0.3", "0.6", "0.6") };
    const { giac, evals } = fake(v, { ...v, text: t }, T);
    expect(regrouped(giac, "ans", T)).toBe(kept ? t : T);
    expect(evals.includes("ans:=normal(ans)")).toBe(kept);
  });

  // fix round 2, finding 2: a reduction has no more digits, its long literals as they were and no new *1/ factor
  it("refuses regroup's rewrites that expand instead of reduce", () => {
    const rows: [string, string, GiacValue["at"]][] = [
      // the same digits, a *1/ factor the text lacked (DEG 3+exp(1.5e8)/asin(3) gained i*1/180*pi*…)
      ["3*pi/(2*sqrt(5))", "6*1/4*pi/sqrt(5)", at("2.10744441931221791794691239296", "2.1074444193122179179469123929614684398399527561202")],
      // fewer digits, a long literal halved (acos(sqrt(-2)-10^35): 2*sqrt(…)+199…94 → 2*(sqrt(…)+99…97))
      ["(2*sqrt(5)+19999999999999999994)/(2/2)", "2*(sqrt(5)+9999999999999999997)", at("19999999999999999998.472135955", "19999999999999999998.472135954999579392818347337463")],
      // more digits (asin(sqrt(-2)-10^35): 200…0*sqrt(2)/(2*sqrt(…)) → 400…0*sqrt(2)*1/2/sqrt(…))
      ["200*sqrt(2)/(2*sqrt(3))", "400*sqrt(2)*1/2/sqrt(3)", at("81.6496580927726032732428024902", "81.649658092772603273242802490196379732198249355222")],
    ];
    for (const [T, OUT, values] of rows) {
      const v: GiacValue = { kind: "symbolic", text: T, at: values };
      const { giac, evals } = fake(v, { ...v, text: T }, OUT);
      expect(regrouped(giac, "ans", T), OUT).toBe(T);
      expect(evals, OUT).not.toContain("ans:=regroup(ans)");
    }
  });

  it("keeps regroup's reductions of a constant (4*pi/8 → 1/2*pi, 16*pi/8 → 2*pi)", () => {
    const half = at("1.57079632679489661923132169164", "1.5707963267948966192313216916397514420985846996876");
    for (const [T, OUT, values] of [
      ["4*pi/8", "1/2*pi", half],
      ["sqrt(pi)/2*sqrt(pi)/2", "1/4*pi", at("0.78539816339744830961566084582", "0.78539816339744830961566084581987572104929234984378")],
    ] as const) {
      const v: GiacValue = { kind: "symbolic", text: T, at: values };
      const { giac, evals } = fake(v, { ...v, text: T }, OUT);
      expect(regrouped(giac, "ans", T), OUT).toBe(OUT);
      expect(evals).toContain("ans:=regroup(ans)");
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
