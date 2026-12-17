// SPDX-License-Identifier: GPL-3.0-or-later
// G836 (hunt 2026-12-07): the Function app's Area shows only the digits two estimates agree on. Romberg with Giac's
// default tolerance (1e-12 whatever Digits is) showed cos(30x) on 0..1 as −0.0329343874702 with 12 digits claimed.
// Every value below is source: oracle (mpmath 1.3, mp.dps 45: the closed form where there is one, else quad on
// subintervals, checked again at 60 digits).
import { beforeAll, describe, expect, it } from "vitest";
import { EngineHost } from "./host.ts";
import { defaultHomeSettings } from "./homeEval.ts";
import { decimalFromString, roundSignificant } from "./format.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import { enEngine } from "../i18n/enEngine.ts";
import { infoText } from "../i18n/enInfo.ts";

const settings = (digits: number) => ({ ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) });

/** [f, a, b, true value, its 12 digits as shown]. */
const CASES: [string, string, string, string, string][] = [
  // the four of the hunt (sin(30)/30, sin(50)/50, (e·(cos 100 + 100 sin 100) − 1)/10001, the antiderivative of e^(−x/4) sin 10x)
  ["cos(30*x)", "0", "1", "-0.03293438746976205966625829690981527168289", "-0.0329343874698"],
  ["exp(x)*cos(100*x)", "0", "1", "-0.013628679767782249207097256705518015053", "-0.0136286797678"],
  ["cos(50*x)", "0", "1", "-0.0052474970740785757182878729382524509177", "-0.00524749707408"],
  ["exp(-x/4)*sin(10*x)", "1", "7", "-0.077699247155368790978225921639581627248", "-0.0776992471554"],
  // no closed form in Giac: the two estimates are Romberg's (quad on 0..3 in 30 parts)
  ["exp(cos(x))*cos(30*x)", "0", "3", "0.0110866778003845197835473515726216704359", "0.0110866778004"],
  ["sin(sin(x))", "0", "1", "0.43060610312069060491237735524846578643361", "0.430606103121"],
];

describe.skipIf(!giacAvailable())("Area digits are confirmed by a second estimate (G836)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });

  /** Every confirmed digit (at most `digits`) is the true value's, rounded. */
  const expectRight = (f: string, a: string, b: string, truth: string, digits: number) => {
    const r = host.analyze({ kind: "area", f, a, b }, settings(digits));
    expect(r.ok, infoText(r.info)).toBe(true);
    const v = r.value!;
    const n = Math.min(v.facts.reliableDigits ?? digits, digits);
    expect(n, `${f}: ${v.display} (${infoText(r.info)})`).toBeGreaterThanOrEqual(12);
    const got = roundSignificant(v.value!.re, n);
    const want = roundSignificant(decimalFromString(truth, 60)!, n);
    expect(got, `${f} on ${a}..${b} at ${digits} digits: ${v.display}, ${n} confirmed (${infoText(r.info)})`).toEqual(want);
    return r;
  };

  it.each(CASES)("∫ %s on %s..%s at 12 digits", (f, a, b, truth, shown) => {
    const r = expectRight(f, a, b, truth, 12);
    expect(r.value!.display).toBe(shown);
    expect(r.warn, infoText(r.info)).toBe(false);
  });

  it.each(CASES)("∫ %s on %s..%s at 30 digits: right or ⚠ n with n right", (f, a, b, truth) => {
    expectRight(f, a, b, truth, 30);
  });

  // Controls: right today, they keep their digits and marks.
  it.each([
    ["sin(x)", "0", "pi", "2"], // source: derived
    ["1/sqrt(x)", "0", "1", "2"], // source: derived (endpoint singularity)
    ["ln(x)", "0", "1", "-1"], // source: derived (endpoint singularity)
    ["sin(x)/x", "0", "1000", "1.57023312197"], // source: oracle (mpmath si(1000)); a long interval
  ])("control ∫ %s on %s..%s = %s", (f, a, b, want) => {
    const r = host.analyze({ kind: "area", f, a, b }, settings(12));
    expect(r.ok, infoText(r.info)).toBe(true);
    expect(r.value!.display).toBe(want);
    expect(r.warn, infoText(r.info)).toBe(false);
  });

  it("1/x on 0..1 diverges and is refused", () => {
    const r = host.analyze({ kind: "area", f: "1/x", a: "0", b: "1" }, settings(12));
    expect(r.ok).toBe(false);
    expect(infoText(r.info)).toBe(enEngine["error.integralDiverges"]);
  });
});
