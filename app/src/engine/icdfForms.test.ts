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
import { latexToGiac } from "../input/latex-to-giac.ts";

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

/** G847f1: an == or ≠ test over a user function that hides a polished call (recursive, a string in its body, or storing a
 *  global) compares Giac's cut 0 of gammad_icdf(2,3,10^-13) (oracle 1.49071220722E-7, tests/golden/precision.yaml
 *  g835-gammad_icdf-2-3-1e-13-12): it showed true with no mark. Refused as G846's tie, in Home and CAS; a function written
 *  as its program is decided on its polished body (icdfTestVerdict). Gamma's 0.559448996672 at 1/2 (oracle, g847-keep-fn-gammad-body). */
describe.skipIf(!giacAvailable())("G847f1: a test over a hidden polished call is refused (real Giac)", () => {
  let host: EngineHost;
  const hs = { ...defaultHomeSettings, digits: 12, budgetSteps: 20 * defaultHomeSettings.budgetSteps };
  const cs = { ...defaultCasSettings, digits: 12 };
  beforeAll(async () => {
    host = await nodeHost();
    for (const d of [
      "g847pf(x):=gammad_icdf(2,3,x)",
      "g847pr(x,n):=when(n<1,gammad_icdf(2,3,x),g847pr(x,n-1))",
      'g847ps(x):={local s; s:="a"; return gammad_icdf(2,3,x);}',
      "g847pn:=0",
      "g847pc(x):={g847pn:=g847pn+1; return gammad_icdf(2,3,x);}",
    ]) host.home(d, hs);
  });
  /** What Home and CAS show for the test as the parser sends it (emit.ts equalityTest): the text, or the refusal's code. */
  const both = (latex: string): [string, string] => {
    const i = latexToGiac(latex);
    const [h, c] = [host.home(i, hs).result, host.cas(i, cs).result];
    return [h.ok ? h.display : `error.${h.error}`, c.ok ? c.text : `error.${c.error}`];
  };
  const call = (f: string, args: string): string => `\\operatorname{${f}}(${args})`;
  const E13 = "10^{-13}";

  it("a hidden call's test is refused, never Giac's cut verdict", () => {
    for (const fn of [call("g847pr", `${E13},2`), call("g847ps", E13), call("g847pc", E13)]) {
      expect(both(`${fn}==0`), `${fn}==0`).toEqual(["error.undecided", "error.undecided"]);
      expect(both(`${fn}\\ne 0`), `${fn}≠0`).toEqual(["error.undecided", "error.undecided"]);
    }
    // a body value is refused too: no polished value decides it (it stayed as typed with ⚠)
    expect(both(`${call("g847pr", "\\frac{1}{2},2")}==0`)).toEqual(["error.undecided", "error.undecided"]);
  });

  it("control: a function written as its program is decided on its polished body", () => {
    expect(both(`${call("g847pf", E13)}==0`)).toEqual(["false", "false"]);
    expect(both(`${call("g847pf", E13)}\\ne 0`)).toEqual(["true", "true"]);
    expect(both(`${call("g847pf", "\\frac{1}{2}")}==0`)).toEqual(["false", "false"]);
  });
});

/** G847f1 fix round 1 (run 2138, findcensus): icdfForms walks the input's names that are no built-in by their print; a bare
 *  read of LQ or SVD (Giac words that print as undef) is a syntax error the next run reported, so Home refused both. */
describe.skipIf(!giacAvailable())("G847f1: a Giac word no built-in by its print is not read bare (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  for (const input of ["LQ([[1,2],[3,4]])", "SVD([[1,4],[4,1]])"]) {
    it(`${input}: Giac's answer in Home and CAS, no syntax error`, () => {
      const home = host.home(input, { ...defaultHomeSettings, digits: 12 }).result;
      expect(home.ok ? "ok" : home.display).toBe("ok");
      const cas = host.cas(input, { ...defaultCasSettings, digits: 12 }).result;
      expect(cas.ok ? "ok" : cas.text).toBe("ok");
    });
  }
});

/** G847f1 fix round 2 (run 2138): Giac's error for a written law form named the call as typed by running the input again as
 *  typed; an input that runs once (a call of a function that stores a global) did its store twice. */
describe.skipIf(!giacAvailable())("G847f1: a failed input that runs once is not run again (real Giac)", () => {
  let host: EngineHost;
  const cs = { ...defaultCasSettings, digits: 12 };
  beforeAll(async () => {
    host = await nodeHost();
    host.cas("g847qi(x):={g847qn:=g847qn+1; return x;}", cs);
  });
  const counted = (input: string): [string, string] => {
    host.cas("g847qn:=0", cs);
    const r = host.cas(input, cs).result;
    return [r.ok ? `ok ${r.text}` : r.text.split("\n")[0]!.trim(), host.cas("g847qn", cs).result.text];
  };
  it("its store is done once and its error names the call as typed", () => {
    expect(counted("g847qi(1)+icdf(gammad(2,3),2)")).toEqual(["GIAC_ERROR: icdf(gammad(2,3),2)", "1"]);
    expect(counted("g847qi(1)*icdf(normald(0,1),3)")).toEqual(["GIAC_ERROR: icdf(normald(0,1),3)", "1"]);
    expect(counted("g847qi(1)+icdf(normald(icdf(gammad(2,3),2),1),1/10)")).toEqual(["GIAC_ERROR: icdf(gammad(2,3),2)", "1"]);
  });
  it("control: an input that runs again names its error as typed too", () => {
    expect(counted("icdf(gammad(2,3),2)")).toEqual(["GIAC_ERROR: icdf(gammad(2,3),2)", "0"]);
  });
});

/** G847f2 (Opus pass 322): a user function named but not called (passed to map or apply, or by a body that is reached)
 *  was never visited, so Giac's cut 0 of gammad_icdf(2,3,10^-13) (oracle 1.49071220722E-7, tests/golden/precision.yaml
 *  g835-gammad_icdf-2-3-1e-13-12) showed = [0] in Home and [0] in CAS. Such a use hides the polished call: ⚠, never =. */
describe.skipIf(!giacAvailable())("G847f2: a user function passed uncalled hides its polished call (real Giac)", () => {
  let host: EngineHost;
  const hs = { ...defaultHomeSettings, digits: 12, angle: "rad" as const, workDigits: 30 };
  const cs = { ...defaultCasSettings, digits: 12, angle: "rad" as const };
  beforeAll(async () => {
    host = await nodeHost();
    for (const d of ["g847uf(x):=gammad_icdf(2,3,x)", "g847ug(x):=map([x],g847uf)", "g847uh(x):=x^2", "g847uk:=g847uf"]) host.home(d, hs);
  });
  for (const input of ["map([10^-13],g847uf)", "apply(g847uf,[10^-13])", "g847ug(10^-13)", "map([10^-13],g847uk)"]) {
    it(`${input}: ⚠ in Home and CAS, never =`, () => {
      const home = host.home(input, hs).result;
      expect(home.ok && home.facts.exact, `Home ${input}`).toBe(false);
      expect(home.facts).toMatchObject({ warn: "unaudited", reliableDigits: null });
      const cas = host.cas(input, cs).result;
      expect(cas.ok && cas.facts.exact, `CAS ${input}`).toBe(false);
      expect(cas.facts).toMatchObject({ warn: "unaudited", reliableDigits: null });
    });
  }
  it("controls: the called function keeps its polished value, a function with no polished call stays exact", () => {
    expect(host.home("g847uf(10^-13)", hs).result).toMatchObject({ ok: true, display: "1.49071220722E-7" });
    expect(host.cas("g847uf(10^-13)", cs).result).toMatchObject({ ok: true, text: "1.49071220722E-7" });
    const home = host.home("map([1/2],g847uh)", hs).result;
    expect([home.ok, home.ok && home.display, home.facts]).toEqual([true, "[0.25]", { exact: true, reliableDigits: null }]);
    const cas = host.cas("map([1/2],g847uh)", cs).result;
    expect([cas.ok, cas.text, cas.facts.warn]).toEqual([true, "[1/4]", undefined]);
  });
  it("controls: a program shown or stored by its name alone is not run, so not marked; a call of the stored name stays polished", () => {
    for (const input of ["g847uf", "g847uk2:=g847uf"]) {
      expect(host.home(input, hs).result.facts.warn, `Home ${input}`).toBeUndefined();
      expect(host.cas(input, cs).result.facts, `CAS ${input}`).toEqual({ exact: false, reliableDigits: null });
    }
    expect(host.home("g847uk2(10^-13)", hs).result).toMatchObject({ ok: true, display: "1.49071220722E-7", facts: { reliableDigits: 38 } });
    expect(host.home("g847uk2(10^-13)", hs).result.facts.warn).toBeUndefined();
  });
});
