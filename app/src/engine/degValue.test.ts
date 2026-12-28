// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (decisions.md "G918, an integral Giac cannot do"): in DEG CAS an answer that still holds integrate or sum keeps the
// exact form; its quadrature reads agreed with each other and claimed a wrong 13th digit. An integral Giac does is still
// drawn as its value. Oracle: mpmath, (1−cos(π°))·180/π = 0.0861069700412635.
import { beforeAll, describe, expect, it } from "vitest";
import { runPrecisionCase } from "../goldenRun.ts";
import { freshHost } from "../../scripts/golden/lib.ts";

type Case = Parameters<typeof runPrecisionCase>[0];
// `pasdeg`: the parser's angle factor, as a typed line gets it
const cas = (input: string, digits: number): Case => ({ id: "g918", kind: "cas", input, settings: { angle: "deg", digits } }) as Case;

describe("G918: CAS in DEG, an integral Giac cannot do", () => {
  let host: Awaited<ReturnType<typeof freshHost>>;
  beforeAll(async () => {
    host = await freshHost();
  }, 60_000);
  const run = (input: string, digits = 12) => runPrecisionCase(cas(input, digits), host, freshHost);

  it("keeps the integrate form at 30 digits (as a value: ⚠13 68.64837871517, right 68.648378715163)", async () => {
    const r = await run("int(sqrt(sin((x)*pasdeg)),x,0,90)", 30);
    expect(r.shown).toBe("integrate(exp(1/2*ln(sin(pi*x/180))),x,0,90)");
    expect(r.mark).toBeFalsy();
  }, 30_000);

  it("keeps the integrate form of im(int(tanh(sqrt(x)),x,-1,1/2))", async () => {
    const r = await run("im(int(tanh(sqrt(x)),x,-1,1/2))");
    expect(r.shown.startsWith("integrate(")).toBe(true);
    expect(r.mark).toBeFalsy();
  }, 60_000);

  it("draws the value of an integral Giac does", async () => {
    const r = await run("int(sin((x)*pasdeg),x,0,pi)");
    expect(r.shown).toBe("0.086106970041");
    expect(r.mark).toMatchObject({ mark: "⚠", n: 11 });
  }, 30_000);
});
