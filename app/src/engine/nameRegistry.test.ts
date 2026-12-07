// SPDX-License-Identifier: GPL-3.0-or-later
// G393 (docs/archive/name-rules.md sections 1 and 3; owner 2026-11-16): the one registry of defined names. The grammar,
// display ↔ LaTeX, the allocation of engine names, Giac's own words (T1), drawing only through pairs (T2, T4), the
// bijection and its cap, and the delegation of typedName, isStandIn, both nameLatex and typedLatex.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { FakeCalc } from "../calc/fake.ts";
import { nameLatex } from "../find/liveItem.ts";
import { nameRow } from "../find/names.svelte.ts";
import { parseText } from "../i18n/enParser.ts";
import { tokenize } from "../input/tokenize.ts";
import { homeResultToLatex } from "../render/home.ts";
import { Session } from "../state/session.svelte.ts";
import type { Kv } from "../state/storage.ts";
import { formulaShownOf } from "../units/formulaShown.ts";
import { typedLatex } from "../views/storeSheet.svelte.ts";
import type { UserName } from "./defs.ts";
import { allocate, displayOf, displayOfGroup, engineOf, isName, isStandIn, latexOf, MAX_SPELLED, NameTable, setNames, typedName, validate, type Allocation, type NamePair, type Taken } from "./nameRegistry.ts";
import { isOurName, OUR_OTHER_NAMES } from "./ourNames.ts";
import { GREEK_NAMES } from "./standIns.ts";

/** Giac's free test as tools/probes/name-scan.mjs measured it on the engine (its output as it wrote it: a summary line,
 *  then one failing name a line), with the plain words of T1 that the design note's smoke run showed Giac reads
 *  (`[X,evalf(X),type(X)]`: PI [pi,3.14159265359,identifier], DIGITS [12,12.0,integer], mean ['mean','mean',func], …). */
const [SCAN_HEAD = "", ...SCAN_ROWS] = readFileSync(new URL("../../../tests/engine/name-scan.txt", import.meta.url), "utf8")
  .split("\n")
  .filter((l) => l !== "" && !l.startsWith("#"));
const SCAN_TAKEN = SCAN_ROWS.map((l) => l.split("\t")[0] as string);
const GIAC_OWN = ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "mean"];
const isGiacFree = (n: string): boolean => !SCAN_TAKEN.includes(n) && !GIAC_OWN.includes(n);
const ours = (n: string): boolean => isOurName(n) || OUR_OTHER_NAMES.includes(n);
const taken = (pairs: NamePair[] = [], stored: string[] = []): Taken => ({ table: new NameTable(pairs), stored, ours });
const engine = (a: Allocation): string => ("pair" in a ? a.pair.engine : `refused: ${parseText(a.refused.key, { name: a.refused.name })}`);

afterEach(() => setNames(new NameTable()));

describe("the grammar (section 1)", () => {
  it.each(["ΔT", "σmax", "T_1", "ΔT2", "ω_n", "ΔT_1", "rate", "Tα", "A", "θ", "k_B", "υ1"])("%s is a name", (s) => {
    expect(isName(s)).toBe(true);
  });
  // T3: π is the constant; ο, ς and the Latin look-alike capitals (Υ, Α) are `-` in GREEK_NAMES (R725 made υ a name: υ1 above)
  it.each(["2x", "ΔT 2", "a+b", "πr", "οx", "Υ1", "ςa", "", "rπ", "T_", "a_b_c", "_a", "Αx"])("%j is not a name", (s) => {
    expect(isName(s)).toBe(false);
  });
});

describe("display ↔ LaTeX", () => {
  it("latexOf draws a composite as one upright atom, its subscript braced", () => {
    expect(latexOf("ΔT_1")).toBe("\\operatorname{\\Delta T}_{1}");
    expect(latexOf("σmax")).toBe("\\operatorname{\\sigma max}");
    expect(latexOf("Tα")).toBe("\\operatorname{T\\alpha}");
    expect(latexOf("ΔT2")).toBe("\\operatorname{\\Delta T2}");
    expect(latexOf("ω_n")).toBe("\\omega_{n}");
    expect(latexOf("T_1")).toBe("T_{1}");
    expect(latexOf("rate")).toBe("\\operatorname{rate}");
    expect(latexOf("εr")).toBe("\\operatorname{\\varepsilon r}");
  });
  it("displayOfGroup keeps the letter of a Greek command: \\sigma max is σmax, distinct from a typed sigmamax", () => {
    expect(displayOfGroup(tokenize("\\sigma max"))).toBe("σmax");
    expect(displayOfGroup(tokenize("sigmamax"))).toBe("sigmamax");
    expect(displayOfGroup(tokenize("\\mathrm{\\Delta T}_{1}"))).toBe("ΔT_1");
    expect(displayOfGroup(tokenize("\\varepsilon r"))).toBe("εr");
    expect(displayOfGroup(tokenize("\\frac{1}{2}"))).toBeUndefined();
  });
});

describe("allocation (pure, Giac's free test injected)", () => {
  it("the scan's output is whole and covers every Greek spelling there is (else run the probe again with WRITE=1)", () => {
    const spellings = GREEK_NAMES.filter((n) => n !== "-").length;
    expect(SCAN_HEAD).toBe(`${spellings} spellings × 62 rests = ${spellings * 62} names, ${SCAN_TAKEN.length} fail`);
    expect(SCAN_TAKEN).toContain("mul");
  });
  it("a display takes its spelling: ΔT DeltaT, σmax sigmamax, ΔT_1 DeltaT_1, ω_n omega_n", () => {
    expect(engine(allocate("ΔT", taken(), isGiacFree))).toBe("DeltaT");
    expect(engine(allocate("σmax", taken(), isGiacFree))).toBe("sigmamax");
    expect(engine(allocate("ΔT_1", taken(), isGiacFree))).toBe("DeltaT_1");
    expect(engine(allocate("ω_n", taken(), isGiacFree))).toBe("omega_n");
  });
  it("a spelling Giac takes gets `_`: βd betad_, μl mul_ (the scan's betad, mul)", () => {
    expect(engine(allocate("βd", taken(), isGiacFree))).toBe("betad_");
    expect(engine(allocate("μl", taken(), isGiacFree))).toBe("mul_");
    expect(engine(allocate("γd", taken(), isGiacFree))).toBe("gammad_");
  });
  it("a plain DeltaT after ΔT gets DeltaT_; ΔT after a plain stored DeltaT gets DeltaT_", () => {
    expect(engine(allocate("DeltaT", taken([{ display: "ΔT", engine: "DeltaT" }]), isGiacFree))).toBe("DeltaT_");
    expect(engine(allocate("ΔT", taken([], ["DeltaT"]), isGiacFree))).toBe("DeltaT_");
    expect(engine(allocate("ΔT", taken([{ display: "DeltaT", engine: "DeltaT" }]), isGiacFree))).toBe("DeltaT_");
  });
  it("a third one gets __; no candidate is `_` and letters or digits (ΔT_2 still gets DeltaT_2)", () => {
    expect(engine(allocate("ΔT", taken([], ["DeltaT", "DeltaT_"]), isGiacFree))).toBe("DeltaT__");
    expect(engine(allocate("ΔT_2", taken([], ["DeltaT", "DeltaT_"]), isGiacFree))).toBe("DeltaT_2");
    const tried: string[] = [];
    allocate("ΔT", taken(), (n) => (tried.push(n), tried.length > 5));
    expect(tried).toEqual(["DeltaT", "DeltaT_", "DeltaT__", "DeltaT___", "DeltaT____", "DeltaT_____"]);
  });
  it("skips our tables and pas…; a stored plain name is its own; a known display keeps its name", () => {
    expect(engine(allocate("Δx", { ...taken(), ours: (n) => n === "Deltax" }, isGiacFree))).toBe("Deltax_");
    expect(engine(allocate("rate", taken([], ["rate"]), isGiacFree))).toBe("rate");
    expect(engine(allocate("sigfig", taken(), isGiacFree))).toBe("refused: sigfig is one of N62's own names");
    expect(engine(allocate("pasα", taken(), isGiacFree))).toBe("refused: pasα starts with pas, which N62 keeps for its own names");
    expect(allocate("ΔT", taken([{ display: "ΔT", engine: "DeltaT_" }]), isGiacFree)).toEqual({ pair: { display: "ΔT", engine: "DeltaT_" }, fresh: false });
    expect(allocate("θ", taken(), isGiacFree)).toEqual({ pair: { display: "θ", engine: "theta" }, fresh: false });
    expect(allocate("e", taken(), isGiacFree)).toEqual({ pair: { display: "e", engine: "e_" }, fresh: false });
    expect(engine(allocate("2x", taken(), isGiacFree))).toBe("refused: 2x is not a name: a letter first, then letters and digits, one subscript at the end");
  });
});

describe("Giac's own words (T1)", () => {
  it.each(GIAC_OWN)("a plain %s is refused, never renamed", (w) => {
    expect(engine(allocate(w, taken(), isGiacFree))).toBe(`refused: ${w} is Giac's own name`);
  });
});

describe("drawing only through pairs (T2, T4)", () => {
  it.each(["psia", "psig", "mus", "taux", "nux", "etab", "rhoa", "chi2", "phi1", "xin", "zeta1", "alphabet", "Deltax_"])("with no pair, %s is drawn as stored", (n) => {
    expect(displayOf(n)).toBe(n);
    expect(homeResultToLatex(n)).toBe(n);
  });
  it("the built-ins are as today: theta θ, beta_ β, e_ e", () => {
    expect([displayOf("theta"), displayOf("beta_"), displayOf("e_"), displayOf("i_"), displayOf("Pi_")]).toEqual(["θ", "β", "e", "i", "Π"]);
  });
  it("with the pair ΔT DeltaT_, DeltaT_ is ΔT, both ways", () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT_" }]));
    expect(displayOf("DeltaT_")).toBe("ΔT");
    expect(engineOf("ΔT")).toBe("DeltaT_");
    expect(isStandIn("DeltaT_")).toBe(true); // the user's name, though it ends in `_` (ourNames.ts isOwnName)
    expect(homeResultToLatex("DeltaT_+DeltaT")).toBe("\\operatorname{\\Delta T}+DeltaT");
  });
});

describe("the bijection holds for engineOf: a plain display never reads another display's engine name", () => {
  it("with the pair ΔT DeltaT, a typed DeltaT is not ΔT: no engine name until allocate gives it DeltaT_", () => {
    const pair = { display: "ΔT", engine: "DeltaT" };
    const table = new NameTable([pair]);
    expect(engineOf("DeltaT", table)).toBeUndefined();
    expect(engine(allocate("DeltaT", taken([pair]), isGiacFree))).toBe("DeltaT_");
    setNames(table);
    expect(typedLatex("DeltaT", [])).toBe("\\operatorname{DeltaT}");
  });
  it("a built-in letter's engine name is its letter's alone: theta, alpha, Omega have none as plain displays", () => {
    expect([engineOf("theta"), engineOf("alpha"), engineOf("Omega")]).toEqual([undefined, undefined, undefined]);
    expect([engineOf("θ"), engineOf("rate"), engineOf("x_1")]).toEqual(["theta", "rate", "x_1"]);
  });
});

describe("the bijection and its cap", () => {
  it("a second display for an engine name throws, and a second engine name for a display", () => {
    const t = new NameTable([{ display: "ΔT", engine: "DeltaT" }]);
    expect(() => t.add({ display: "DeltaT", engine: "DeltaT" })).toThrow(/DeltaT twice/);
    expect(() => t.add({ display: "ΔT", engine: "DeltaT_" })).toThrow(/ΔT twice/);
    expect(t.add({ display: "ΔT", engine: "DeltaT" })).toBe(t);
  });
  it("the validator refuses duplicates, non-ASCII engine names, pas…, built-in letters and a display that is no name", () => {
    expect(validate([{ display: "ΔT", engine: "DeltaT" }, { display: "rate", engine: "rate" }])).toBeUndefined();
    expect(validate([{ display: "ΔT", engine: "ΔT" }])).toMatch(/ASCII/);
    expect(validate([{ display: "ΔT", engine: "pasDeltaT" }])).toMatch(/pas/);
    expect(validate([{ display: "θ", engine: "theta_" }])).toMatch(/built-in/);
    expect(validate([{ display: "Θx", engine: "theta" }])).toMatch(/built-in/);
    expect(validate([{ display: "2x", engine: "x2" }])).toMatch(/not a name/);
  });
  const spelled = (n: number): NamePair[] => Array.from({ length: n }, (_, k) => ({ display: `ΔT${k}`, engine: `DeltaT${k}` }));
  it("more than 1,000 pairs spelled differently are refused; plain pairs never count", () => {
    const plain = Array.from({ length: 50 }, (_, k): NamePair => ({ display: `rate${k}`, engine: `rate${k}` }));
    expect(validate([...spelled(MAX_SPELLED), ...plain])).toBeUndefined();
    expect(validate(spelled(MAX_SPELLED + 1))).toMatch(/more than 1000/);
  });
  it("at the cap a new display is refused with the cap's words, never aliased, renamed or given a used engine name", () => {
    const full = taken(spelled(MAX_SPELLED));
    expect(engine(allocate("σmax", full, isGiacFree))).toBe("refused: N62 keeps at most 1,000 names spelled differently from their letters");
    expect(engine(allocate("DeltaT0", full, isGiacFree))).toBe("refused: N62 keeps at most 1,000 names spelled differently from their letters");
    expect(engine(allocate("rate", full, isGiacFree))).toBe("rate"); // plain: no new spelling
    expect(engine(allocate("ΔT7", full, isGiacFree))).toBe("DeltaT7"); // already a pair
  });
});

describe("a formula's text (R347) writes a pair by its display", () => {
  it.each(["DeltaT", "DeltaT_"])("ΔT stored as %s; theta and rate as Giac prints them", (e) => {
    setNames(new NameTable([{ display: "ΔT", engine: e }]));
    const f = { expression: `${e}*theta*beta_*rate`, dimension: "", dimensionText: "1", unit: "", exact: true, free: [], ms: 0 };
    expect(formulaShownOf(f, "").text).toBe("ΔT*theta*β*rate");
  });
});

describe("delegation: today's answers for every built-in, plain and stand-in name (controls), and a pair through the drawers", () => {
  // today's tests: typedName.test.ts, find/names.test.ts (R258, R337), render/render.test.ts (homeResultToLatex), ourNames.test.ts
  it.each([
    ["beta_", "β", true, "\\beta "],
    ["gamma_", "γ", true, "\\gamma "],
    ["epsilon_", "ε", true, "\\varepsilon "],
    ["Gamma_", "Γ", true, "\\Gamma "],
    ["Phi_", "Φ", true, "\\Phi "],
    ["Psi_", "Ψ", true, "\\Psi "],
    ["alpha", "α", false, "\\alpha "],
    ["theta", "θ", false, "\\theta "],
    ["phi", "φ", false, "\\varphi "],
    ["Omega", "Ω", false, "\\Omega "],
    ["e_", "e", true, "e"],
    ["i_", "i", true, "i"],
    ["A", "A", false, "A"],
    ["rate", "rate", false, "\\operatorname{rate}"],
    ["x_1", "x_1", false, "x_{1}"],
    ["k_B", "k_B", false, "k_{B}"],
    ["beam_w", "beam_w", false, "\\operatorname{beam\\_w}"],
    ["beta", "beta", false, "\\operatorname{beta}"],
    ["foo_", "foo_", false, "\\operatorname{foo\\_}"],
  ])("%s: typedName %s, isStandIn %s, nameLatex %s", (n, typed, stand, latex) => {
    expect(typedName(n)).toBe(typed);
    expect(isStandIn(n)).toBe(stand);
    expect(nameLatex(n)).toBe(latex);
  });
  it("controls: render/home.ts's nameLatex draws as today", () => {
    expect(homeResultToLatex("2*x_12+y_1")).toBe("2\\cdot x_{12}+y_{1}");
    expect(homeResultToLatex("alpha+epsilon_*phi")).toBe("\\alpha +\\varepsilon \\cdot \\varphi ");
    expect(homeResultToLatex("Psi_+Phi_")).toBe("\\Psi +\\Phi ");
    expect(homeResultToLatex("beta_2+zeta1")).toBe("beta_2+zeta1");
    expect(homeResultToLatex("2*DeltaT")).toBe("2\\cdot DeltaT");
  });
  it("with a pair ΔT DeltaT: Vars' row label is ΔT, the insert \\operatorname{\\Delta T}, a printed 2*DeltaT draws ΔT, the store sheet types it", () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    const kv: Kv = { get: () => Promise.resolve(undefined), set: () => Promise.resolve() };
    const n: UserName = { name: "DeltaT", kind: "var", preview: "5", view: "home", time: 1 };
    expect(nameRow(n, new Session(new FakeCalc(), kv).displayContext(), "var:DeltaT", false).label).toBe("ΔT");
    expect(nameLatex("DeltaT")).toBe("\\operatorname{\\Delta T}");
    expect(homeResultToLatex("2*DeltaT")).toBe("2\\cdot \\operatorname{\\Delta T}");
    expect(typedLatex("ΔT", [])).toBe("\\operatorname{\\Delta T}");
    expect(typedLatex("ΔT", [n])).toBe("\\operatorname{\\Delta T}");
    expect(typedName("DeltaT")).toBe("ΔT");
    expect(isStandIn("DeltaT")).toBe(false);
  });
});
