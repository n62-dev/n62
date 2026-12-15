// SPDX-License-Identifier: GPL-3.0-or-later
// G814 (F145, F462): the size of a periodic function's angle is taken without reducing the angle. The real Giac cases record
// every call the check makes: none holds a periodic call of an angle past the cap (it would be MPFR's deaf reduction).
import { beforeAll, describe, expect, it } from "vitest";
import { angleTooBig, decidesOnHugeAngle, holdHugeDecisions, log10Of, namedAngleTooBig, pastCapSize, reachesHugeAngle, withoutHugeFloats } from "./hugeAngle.ts";
import { defaultHomeSettings, homeSetupCommands, type HomeResult, type HomeSettings } from "./homeEval.ts";
import { EngineHost } from "./host.ts";
import { giacAvailable, loadNodeGiac, nodeHost } from "./nodeGiac.ts";
import { valuePrecision, type Giac } from "./numeric.ts";
import type { ChipFactsTable } from "./chipFacts.ts";
import { CHIP_ANS, CHIP_PREFIX } from "./ourNames.ts";
import { latexToGiac } from "../input/latex-to-giac.ts";
import { giacOfEntry } from "../input/entry.ts";
import { ANS_KEY } from "../input/chips.ts";
import { chipOf } from "../state/results.ts";
import { chipFactsOf, homeItem } from "../state/resultItem.ts";
import { defaultCasSettings, type CasResult } from "./types.ts";

describe("G814: the size line and the printed size", () => {
  it("past the cap: n integer digits with n + P + 40 above 1000, as G141's literal (P = 40 at 12 digits)", () => {
    expect(pastCapSize(919, 40)).toBe(false); // 920 digits: 1000, the top level still holds it
    expect(pastCapSize(920, 40)).toBe(true);
    expect(pastCapSize(1575967.8, 40)).toBe(true); // e^(10!)
    expect(pastCapSize(26.06, 40)).toBe(false); // e^60
    expect(pastCapSize(-3, 40)).toBe(false);
    expect(pastCapSize(Number.NaN, 40)).toBe(false);
  });
  it("reads MPFR's log10 as a number, an infinity past its range, and nothing else", () => {
    expect(log10Of("0.157596781593052023218041662096e7")).toBeCloseTo(1575967.8159, 3);
    expect(log10Of("0.301029995663981195213738894725")).toBeCloseTo(Math.log10(2), 12);
    expect(log10Of("+infinity")).toBe(Infinity);
    expect(log10Of("-infinity")).toBeNull();
    expect(log10Of("ln(abs(1.00000000000000000000000000000+x))/ln(10)")).toBeNull();
    expect(log10Of("undef")).toBeNull();
    expect(log10Of("")).toBeNull();
  });
});

describe.skipIf(!giacAvailable())("G814: the size check reduces no angle (real Giac)", () => {
  const calls: string[] = [];
  let giac: Giac;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    for (const c of homeSetupCommands(defaultHomeSettings)) L.giac.eval(c);
    L.giac.eval(`Digits:=${defaultHomeSettings.digits}`);
    L.giac.setPowLimit(defaultHomeSettings.powLimit);
    giac = {
      eval: (s) => (calls.push(s), L.giac.eval(s)),
      value: (s, p, t) => (calls.push(s), L.bridge.value(s, p, t)),
    };
  });
  const P = valuePrecision(12);
  const PERIODIC_CALL = /\b(sin|cos|tan|sec|csc|cot)\(/;
  const check = (text: string, q: "typed" | "printed" = "typed"): { big: boolean; asked: string[]; ms: number } => {
    calls.length = 0;
    const t0 = performance.now();
    const big = angleTooBig(giac, text, P, q);
    return { big, asked: [...calls], ms: performance.now() - t0 };
  };

  // derived: log10 of each angle (e^(10!): 3628800*log10(e) = 1575967.8; 3^(10!): 3628800*log10(3) = 1731377.6; cosh(2ᴇ8): 86858896.1)
  for (const text of ["cos(exp(factorial(10)))", "tan(3^factorial(10))-2", "cos(cosh(200000000))", "cos(exp(602000000)+120)", "cos(pasdeg*exp(factorial(10)))", "sin(10^940)"]) {
    it(`${text}: past the cap, at once, and no call holds a periodic function`, () => {
      const r = check(text);
      expect(r.big).toBe(true);
      expect(r.asked.length).toBeGreaterThan(0);
      expect(r.asked.filter((c) => PERIODIC_CALL.test(c))).toEqual([]);
      expect(r.ms).toBeLessThan(500);
    });
  }

  it("a nested angle: the inner call is sized first and the outer one is never asked", () => {
    const r = check("sin(cos(exp(factorial(10)))*2)");
    expect(r.big).toBe(true);
    expect(r.asked.filter((c) => PERIODIC_CALL.test(c))).toEqual([]);
  });

  it("under the cap: an inner call under the cap is evaluated for the outer size, nothing past it", () => {
    const r = check("sin(cos(1)*10^5)+cos(exp(60))+sin(10^30)+cos(exp(2000))");
    expect(r.big).toBe(false);
    expect(r.asked.some((c) => c.includes("cos(1)"))).toBe(true);
  });

  // fix round 2 (sweep seed 1793847172): Giac's exact abs of the outer complex angle runs to its interrupt (about 400 ms,
  // three times: the list, then the angle again twice), so Home's Enter took 1.5 s and was refused past the deadline under
  // load. The float's abs is quick: one call per level (the inner angle, then the outer one); the outer one is
  // |90-10^-6+cos((1-10^-12 i)^pi)| ≈ 90.5 (log10 1.9568), under the cap.
  it("an angle whose exact abs is slow is sized from its float, one call per level", () => {
    const r = check("cos(pasdeg*((90-10^(-6))+cos(pasdeg*((1-(1/10^12)*i)^pi))))");
    expect(r.big).toBe(false);
    expect(r.asked.length).toBe(2);
    expect(r.ms).toBeLessThan(200);
  });

  it("an angle plain from its text asks Giac nothing", () => {
    expect(check("sin(1)+cos(pasdeg*30)+tan(pi/7)").asked).toEqual([]);
    expect(check("1+2").asked).toEqual([]);
  });

  it("a free name is no reason", () => {
    expect(check("cos(x*exp(factorial(10)))").big).toBe(false);
  });

  it("an angle that would change state when sized is never sized: a store, a random draw, a user function", () => {
    giac.eval("g814inc(x):={g814c:=g814c+1;g814c}");
    for (const text of ["sin(g814inc(1))", "sin(g814c:=g814c+1)", "cos(rand(10)*exp(factorial(10)))", "cos(g814inc(1)*exp(factorial(10)))"]) {
      const r = check(text);
      expect(r.big, text).toBe(false);
      expect(r.asked.filter((c) => c.includes("log10(")), text).toEqual([]);
    }
    giac.eval("purge(g814inc)");
  });

  it("a decision is refused only when its own argument holds the angle", () => {
    expect(decidesOnHugeAngle(giac, "floor(cos(exp(factorial(10)))*10)", "", P)).toBe(true);
    expect(decidesOnHugeAngle(giac, "cos(exp(factorial(10)))>0", "", P)).toBe(true);
    expect(decidesOnHugeAngle(giac, "abs(-2)+cos(exp(factorial(10)))", "", P)).toBe(false);
    // Giac printed an abs( the input does not call (sqrt of an even power): the whole input is the decision's
    expect(decidesOnHugeAngle(giac, "sqrt(cos(exp(factorial(10)))^2)", "abs(cos(exp(3628800)))", P)).toBe(true);
  });

  it("Giac's printed text, and a stored value read by its name", () => {
    expect(check("cos(exp(3628800))", "printed").big).toBe(true);
    giac.eval("g814w:=cos(exp(factorial(10)))");
    calls.length = 0;
    expect(namedAngleTooBig(giac, "g814w+1", P)).toBe(true);
    expect(calls.filter((c) => PERIODIC_CALL.test(c))).toEqual([]);
    giac.eval("purge(g814w)");
  });

  // G814f1: Giac's exact run evaluates the float an approx or evalf forces, deaf for 8 s on cos(e^(10!))
  it("approx and evalf of an angle past the cap become their argument; any other stays, and none is asked", () => {
    const strip = (text: string): string => {
      calls.length = 0;
      const out = withoutHugeFloats(giac, text, P);
      expect(calls.filter((c) => c.includes("approx(") || PERIODIC_CALL.test(c))).toEqual([]);
      return out;
    };
    expect(strip("approx(cos(exp(factorial(10))))")).toBe("(cos(exp(factorial(10))))");
    expect(strip("evalf(cos(exp(factorial(10))),12)")).toBe("(cos(exp(factorial(10))))");
    expect(strip("approx(tan(3^factorial(10)))-2")).toBe("(tan(3^factorial(10)))-2");
    expect(strip("approx(1+evalf(cos(exp(factorial(10)))))")).toBe("(1+(cos(exp(factorial(10)))))");
    expect(strip("approx(1/3)+approx(cos(exp(factorial(10))))")).toBe("approx(1/3)+(cos(exp(factorial(10))))");
    expect(strip("approx(cos(exp(60)))")).toBe("approx(cos(exp(60)))");
  });

  // G814f1 fix round 1: a stored angle past the cap holds no periodic call in the typed text, but its float is as deaf
  it("approx of a name that holds an angle past the cap becomes the name, and its float is not asked", () => {
    giac.eval("g814v:=cos(exp(factorial(10)))");
    calls.length = 0;
    expect(withoutHugeFloats(giac, "approx(g814v)", P)).toBe("(g814v)");
    expect(withoutHugeFloats(giac, "evalf(g814v+1,12)", P)).toBe("(g814v+1)");
    expect(calls.filter((c) => c.includes("approx(") || c.includes("evalf(g814v") || PERIODIC_CALL.test(c))).toEqual([]);
    giac.eval("g814e:=exp(60)");
    expect(withoutHugeFloats(giac, "approx(cos(g814e))", P)).toBe("approx(cos(g814e))");
    giac.eval("purge(g814v,g814e)");
  });

  // G815 fix round 2: Giac's abs of cos(e^(10!)) decided its sign, a guess, deaf for 8 s at P and again at P + 20
  it("CAS holds an abs over an angle past the cap as Giac's call; anything else that decides on it is left", () => {
    const hold = (text: string): ReturnType<typeof holdHugeDecisions> => {
      calls.length = 0;
      const out = holdHugeDecisions(giac, text, P, (e) => giac.eval(`(${e})`));
      // no abs of the angle's cosine is run, and no float of a periodic call is asked (the size check's evalf holds none)
      expect(calls.filter((c) => /abs\((cos|sin)\(/.test(c) || (c.includes("evalf(") && PERIODIC_CALL.test(c)))).toEqual([]);
      return out;
    };
    expect(hold("abs(cos(exp(factorial(10))))")).toEqual({ held: "quote(abs(cos(exp(3628800))))", bare: "(cos(exp(factorial(10))))" });
    expect(hold("2+abs(cos(exp(factorial(10))))")).toEqual({ held: "2+quote(abs(cos(exp(3628800))))", bare: "2+(cos(exp(factorial(10))))" });
    for (const left of ["floor(cos(exp(factorial(10))))", "abs(cos(exp(factorial(10))))>0", "abs(abs(cos(exp(factorial(10)))))", "abs(cos(exp(60)))", "abs(sin(10^2000))", "abs(cos(exp(factorial(10))))+(c815:=1)"]) {
      expect(hold(left), left).toBeNull();
    }
  });
});

describe.skipIf(!giacAvailable())("G814: Home's size check runs nothing twice, and ⚠ 0 stays ⚠ 0 (real Giac)", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = await nodeHost();
  });
  const home = (input: string) => host.home(input, defaultHomeSettings).result;

  // derived: one increment of 0 (fix round 2: the size check ran inc once more, c was 2)
  it("c:=0, inc(x):={c:=c+1;c}, then sin(inc(1)) leaves c = 1", () => {
    home("c:=0");
    home("inc(x):={c:=c+1;c}");
    home("sin(inc(1))");
    expect(home("c").display).toBe("1");
    home("purge(c,inc)");
  });

  it("a store inside the angle runs once: c:=0, sin(c:=c+1) leaves c = 1", () => {
    home("c:=0");
    home("sin(c:=c+1)");
    expect(home("c").display).toBe("1");
    home("purge(c)");
  });

  // abs(-2)+cos(e^(10!)) lies in [1, 3]: no digit, never the placeholder 0 under a bare ⚠ (fix round 2)
  it("a once input that rests on a decision beside the angle keeps no digit confirmed", () => {
    const r = home("abs(-2)+cos(exp(factorial(10)))=>g814u");
    expect(r.ok).toBe(true);
    expect(r.facts.reliableDigits).toBe(0);
    expect(r.facts.why?.decided).toBeUndefined();
  });

  // G814f1: Ans and the copy keep Giac's exact text; a purge answers the value it removes, sized before it runs
  it("approx of the angle keeps the exact text; a purge of a stored one answers ⚠ 0 and frees the name", () => {
    const a = home("approx(cos(exp(factorial(10))))");
    expect([a.facts.reliableDigits, a.exact, a.full]).toEqual([0, "cos(exp(3628800))", "cos(exp(3628800))"]);
    home("g814p:=2+cos(exp(factorial(10)))");
    const t0 = performance.now();
    const r = home("purge(g814p)");
    expect(performance.now() - t0).toBeLessThan(1000);
    expect([r.ok, r.facts.reliableDigits, r.full]).toEqual([true, 0, "2+cos(exp(3628800))"]);
    expect(home("g814p").display).toBe("g814p");
  });
});

// G814f2: the three G814 audits shared one cause, each check sizing an angle its own way (typed text in one place, stored
// names in another). Each inline case of G814 and G814f1 (precision.yaml) gets two twins, generated: the angle stored in a
// name first, and the angle reached through Ans (its chip, as the session builds it). A twin gives the inline answer, in
// the same budget, and asks Giac no float of the name or the chip. Left out: tan(3^(10!)), whose exact power is past
// powLimit, so no name and no Ans can hold its value (the inline run fails on it and answers ⚠ 0 from the error).
// The guards under the cap (`keep`) are twinned too: the shared check (reachesHugeAngle) must not flag the name, and Ans
// gives the inline answer. `keep: "stored"`: a stored value's float is Giac's at Digits, weaker than the inline one, and
// was so before G814 (phase-1 e5e2b29c, no hugeAngle.ts: approx(g) of a stored cos(e^60) confirms 13 digits, not 40;
// floor(g) of a stored cos(e^2000) is undecided by decideTwice, not 0): out of this package, so there the stored name is
// held to the shared check and the budget only, and Ans (an exact chip goes in as its text) to the inline answer.
describe.skipIf(!giacAvailable())("G814f2: an angle past the cap reached through a stored name or Ans answers as typed (real Giac)", () => {
  const calls: string[] = [];
  let host: EngineHost;
  let sizer: Giac;
  beforeAll(async () => {
    const L = await loadNodeGiac();
    sizer = { eval: (t) => L.giac.eval(t), value: (t, p, tree) => L.bridge.value(t, p, tree) };
    const evalOnce = L.giac.eval.bind(L.giac);
    L.giac.eval = (text: string) => (calls.push(text), evalOnce(text));
    const value = L.bridge.value.bind(L.bridge);
    L.bridge.value = (text, at, tree) => (calls.push(text), value(text, at, tree));
    host = new EngineHost(L.giac, L.bridge);
  });
  const ANGLE = "cos(exp(factorial(10)))";
  const DEG = { ...defaultHomeSettings, angle: "deg" as const };
  // `#` stands for the angle; the == and ≠ tests as the parser sends them (emit.ts equalityTest), with g in its place
  const test = (latex: string): string => latexToGiac(latex).replace(/\bg\b/g, "#");
  const CASES: { around: string; angle: string; s?: HomeSettings; keep?: "same" | "stored" }[] = [
    ...["cos(exp(factorial(10)))", "cos(exp(10^6))", "cos(cosh(2e8))", "cos(exp(6.02e8)+120)", "sin(10^940)"].map((angle) => ({ around: "#", angle })),
    { around: "#", angle: "cos(pasdeg*exp(factorial(10)))", s: DEG },
    // the gate sweep's F62 tree (sweep-known.yaml held it as a hang): sin(cosh(10!))+e^cos(7), log10 cosh(10!) = 1575967.5 (derived: 3628800*log10(e) - log10(2))
    { around: "#+exp(cos(7))", angle: "sin(cosh(factorial(10)))" },
    { around: "#+exp(cos(pasdeg*7))", angle: "sin(pasdeg*cosh(factorial(10)))", s: DEG },
    ...["x+#", "abs(#)", "floor(#*10)", "abs(-2)+#", "#+det([1,2])", "#=>g814s", "abs(-2)+#=>g814u", test("g==0"), test("g\\ne0")].map((around) => ({ around, angle: ANGLE })),
    ...["approx(#)", "evalf(#,12)"].map((around) => ({ around, angle: ANGLE })),
    // G814f2's own: a decision on the name or Ans alone
    ...["floor(#)", "sign(#)", "round(#)", "#>0"].map((around) => ({ around, angle: ANGLE })),
    // the guards under the cap (g814-keep-*, g814f1-keep-approx-cos-e-60): the shared check must not refuse a name or Ans
    // that holds one; cos(exp(2000)), 869 integer digits, is the largest angle still held
    ...["cos(exp(60))", "sin(10^30)", "cos(exp(2000))", "cos(2*pi*10^2000)"].map((angle) => ({ around: "#", angle, keep: "same" as const })),
    { around: "approx(#)", angle: "cos(exp(60))", keep: "stored" },
    { around: "floor(#)", angle: "cos(exp(2000))", keep: "stored" },
  ];
  const BUDGET_MS = 1000;
  const answer = (r: HomeResult): unknown[] => [r.ok, r.display, r.facts?.reliableDigits ?? null];
  const run = (text: string, s: HomeSettings, chips?: ChipFactsTable): { r: HomeResult; ms: number; asked: string[] } => {
    calls.length = 0;
    const t0 = performance.now();
    const r = host.home(text, s, undefined, chips).result;
    return { r, ms: performance.now() - t0, asked: [...calls] };
  };
  // a float of the twin's value: an evalf or approx call, or a decision Giac takes on it, whose text reads the name
  const floatOf = (asked: string[], name: string): string[] => asked.filter((c) => new RegExp(`\\b${name}\\b`).test(c) && /\b(evalf|approx|floor|sign|round)\(|(?<![=-])[<>]/.test(c));

  // G815f1: beside a held abs the CAS double check decides the other decisions on the bare text (a floor of exactly 1
  // showed 0), and asks no float of the angle (finiteLevel's climb evalf would reduce it, deaf) nor Giac's abs of it
  it("CAS decides the rest beside a held abs, with no float of the angle asked", () => {
    const FLOOR_1 = "floor(cos(pi/7)-cos(2*pi/7)+cos(3*pi/7)+1/2)";
    const cas = (text: string): { r: CasResult; ms: number; asked: string[] } => {
      calls.length = 0;
      const t0 = performance.now();
      const r = host.cas(text, defaultCasSettings).result;
      return { r, ms: performance.now() - t0, asked: [...calls] };
    };
    // the size check's evalf of the angle itself (log10 of exp(10!)) holds no periodic call: it stays
    const deaf = (asked: string[]): string[] =>
      asked.filter((c) => /exp\((factorial\(10\)|3628800)\)/.test(c) && ((/\b(evalf|approx)\(/.test(c) && /\b(sin|cos|tan|sec|csc|cot)\(/.test(c)) || /(?<!quote\()abs\((cos|sin)\(/.test(c)));
    for (const [text, want] of [
      [`abs(${ANGLE})+${FLOOR_1}`, { ok: false, error: "undecided" }],
      [`[abs(${ANGLE}),${FLOOR_1}]`, { ok: false, error: "undecided" }],
      [`abs(${ANGLE})+floor(7/2)`, { ok: true, text: "abs(cos(exp(3628800)))+3" }],
      [`abs(${ANGLE})`, { ok: true, text: "abs(cos(exp(3628800)))" }],
    ] as const) {
      const out = cas(text);
      expect(out.r, text).toMatchObject(want);
      expect(out.ms, text).toBeLessThan(BUDGET_MS);
      expect(deaf(out.asked), text).toEqual([]);
    }
  }, 60000);

  for (const c of CASES) {
    const s = c.s ?? defaultHomeSettings;
    const inline = c.around.replaceAll("#", c.angle);
    it(`${inline.length > 60 ? c.around.slice(0, 60) : inline}: a stored name and Ans give the inline answer within ${BUDGET_MS} ms`, () => {
      const typed = run(inline, s);
      expect(typed.ms, "inline").toBeLessThan(BUDGET_MS);
      host.home(`g814n:=${c.angle}`, s);
      const named = run(c.around.replaceAll("#", "g814n"), s);
      if (c.keep) expect(reachesHugeAngle(sizer, c.around.replaceAll("#", "g814n"), valuePrecision(s.digits)), "the shared check").toBe(false);
      if (c.keep === "stored") expect(named.ms, "stored name").toBeLessThan(BUDGET_MS);
      else expect([...answer(named.r), named.ms < BUDGET_MS], "stored name").toEqual([...answer(typed.r), true]);
      // a guard keeps its digits, so Giac asks the float of its name or chip; past the cap it never may
      if (!c.keep) expect(floatOf(named.asked, "g814n"), "stored name").toEqual([]);
      const first = host.home(c.angle, s).result;
      const chip = chipOf({ status: "done", ...homeItem(first, false) });
      expect(chip, "an Ans chip").toBeDefined();
      const p = giacOfEntry("\\ans", "home", { chips: { [ANS_KEY]: chip! } });
      const viaAns = run(c.around.replaceAll("#", p.giac), s, p.named && chipFactsOf(p.named));
      expect([...answer(viaAns.r), viaAns.ms < BUDGET_MS], `Ans (${p.giac})`).toEqual([...answer(typed.r), true]);
      if (!c.keep) expect(floatOf(viaAns.asked, `${CHIP_PREFIX}${CHIP_ANS}`), "Ans").toEqual([]);
      // one name a purge: purge(g814n,g814s) answers a list, which the check leaves out (F462), and its float is deaf
      for (const n of ["g814n", "g814s", "g814u"]) host.home(`purge(${n})`, s);
    }, 60000);
  }
});
