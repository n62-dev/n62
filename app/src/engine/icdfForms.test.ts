// SPDX-License-Identifier: GPL-3.0-or-later
// G847: Giac's icdf(law(args),p) and icdf(law,args,p) are the law's own inverse (moyal.cc _icdf); lawForms writes them
// so for the laws the polish covers, and leaves every other form as typed (text only); a cut the polish cannot reach
// confirms no digit (real Giac).
import { beforeAll, describe, expect, it } from "vitest";
import { defaultHomeSettings } from "./homeEval.ts";
import { ICDF_REPLACED } from "./icdf.ts";
import { LAWS, lawForms } from "./icdfForms.ts";
import { giacAvailable, nodeHost } from "./nodeGiac.ts";
import type { EngineHost } from "./host.ts";
import { defaultCasSettings } from "./types.ts";

describe("LAWS against ICDF_REPLACED (G847 fix round 3)", () => {
  it("every law's inverse is polished, and every polished inverse has a law", () => {
    const inverses = new Set(Object.values(LAWS).map(([inverse]) => inverse));
    for (const inverse of inverses) expect(Object.hasOwn(ICDF_REPLACED, inverse), inverse).toBe(true);
    // an alias (normal_icdf) is read through the same definition as its name: one law per definition is enough
    const reached = new Set([...inverses].map((f) => ICDF_REPLACED[f]));
    const polished = Object.entries(ICDF_REPLACED).filter(([f]) => f.endsWith("_icdf"));
    expect(polished.filter(([, def]) => !reached.has(def)).map(([f]) => f)).toEqual([]);
  });
});

describe("lawForms (G847)", () => {
  it("writes icdf(law(args),p) as the law's inverse call", () => {
    expect(lawForms("icdf(gammad(2,3),10^-13)", "typed")).toBe("gammad_icdf(2,3,10^-13)");
    expect(lawForms("icdf(betad(2,3),10^-15)", "typed")).toBe("betad_icdf(2,3,10^-15)");
    expect(lawForms("icdf(normald(0,1),10^-20)", "typed")).toBe("normald_icdf(0,1,10^-20)");
    expect(lawForms("icdf(studentd(3),1/10)+icdf(fisher(3,4),1/10)", "typed")).toBe("student_icdf(3,1/10)+fisher_icdf(3,4,1/10)");
    expect(lawForms("icdf(chisquared(3),1/10)", "typed")).toBe("chisquare_icdf(3,1/10)");
  });

  it("writes icdf(law,args,p) the same", () => {
    expect(lawForms("icdf(gammad,2,3,10^-13)", "typed")).toBe("gammad_icdf(2,3,10^-13)");
    expect(lawForms("icdf(normald,0,1,1/10)", "typed")).toBe("normald_icdf(0,1,1/10)");
  });

  it("writes an inner call first", () => {
    expect(lawForms("icdf(normald(icdf(gammad(2,3),1/2),1),1/10)", "typed")).toBe("normald_icdf(gammad_icdf(2,3,1/2),1,1/10)");
  });

  it("leaves a law the polish does not cover, a wrong count and strings as typed", () => {
    for (const t of ["icdf(binomial(10,1/2),1/10)", "icdf(cauchyd(0,1),1/10)", "icdf(normald(1/10))", "icdf(normald(0,1))", "icdf(gammad,2,1/10)", "icdf([1,2,3],1/2)", "\"icdf(gammad(2,3),1/2)\""]) {
      expect(lawForms(t, "typed")).toBe(t);
    }
  });
});

/** G847: Giac's gamma or beta inverse that the polish cannot reach (a program body, an unaudited function beside it, a recursive function,
 *  a function that stores a global, fix round 3) is cut the same at every precision, so its two reads confirm no digit: ⚠ without a count, never ⚠ 12 or ⚠ 13. */
describe.skipIf(!giacAvailable())("Giac's cut left unpolished confirms no digit (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
    host.home("g847h(x):={local y; y:=gammad_icdf(2,3,x); return y+1;}", defaultHomeSettings);
    // fix round 1: a recursive function cannot be inlined (icdfForms hidden); with a float beside the cut it showed ⚠ 12
    host.home("g847s(n):=if n<1 then gammad_icdf(2,3,10^-13)+approx(1/3) else g847s(n-1) fi", defaultHomeSettings);
    // fix round 3: a function that stores a global runs once, so it is not written as its program: Giac's cut 0 showed =
    host.home("g847n:=0", defaultHomeSettings);
    host.home("g847c(x):={g847n:=g847n+1; return gammad_icdf(2,3,x);}", defaultHomeSettings);
  });
  for (const input of ["gammad_icdf(2,3,10^-13)+Psi(1.0)", "g847h(10^-13)", "g847s(2)", "g847c(10^-13)", "g847a:=g847c(10^-13)"]) {
    it(`${input}: ⚠ with no count, in Home and CAS`, () => {
      const home = host.home(input, { ...defaultHomeSettings, digits: 12, angle: "rad", workDigits: 30 }).result;
      expect(home.facts).toMatchObject({ warn: "unaudited", reliableDigits: null });
      const cas = host.cas(input, { ...defaultCasSettings, digits: 12, angle: "rad" }).result;
      expect(cas.facts).toMatchObject({ warn: "unaudited", reliableDigits: null });
    });
  }
});
