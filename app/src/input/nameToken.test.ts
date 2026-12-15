// SPDX-License-Identifier: GPL-3.0-or-later
// R356: the parser reads every name token through the registry (ParseOptions.registry): a new display is listed in
// ParseInfo.names under its proposed engine name, and withNames has the caller's allocation give each its engine name or
// refuse it (T1: Giac's own names), before the Giac text is final. Without a registry (Function, Solve) a name token not
// stored is refused, as before.
import { describe, expect, it } from "vitest";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { parseLatexInfo } from "./parse.ts";
import { withNames } from "./parseNames.ts";
import { allocate, NameTable, type NamePair } from "../engine/nameRegistry.ts";

const table = (...pairs: [string, string][]): NameTable => new NameTable(pairs.map(([display, engine]): NamePair => ({ display, engine })));
const GIACS = new Set(["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "mean", "betad"]);
/** Giac's free test as the probe found it (tools/probes/name-scan.mjs): these names are Giac's. */
const free = (n: string): boolean => !GIACS.has(n);
const taken = (reg: NameTable) => ({ table: reg, stored: [] as string[], ours: () => false });
/** The Giac text of `latex` with its new displays allocated, and the fresh pairs. */
const named = (latex: string, reg = table(), o: { units?: boolean } = {}) =>
  withNames((r) => latexToGiacInfo(latex, { registry: r, ...o }), reg, (d, earlier) => allocate(d, taken(reg.with(earlier)), free));

describe("R356: a name token through the registry", () => {
  it("a new display is listed in ParseInfo.names under its proposed engine name; a known one is not", () => {
    expect(parseLatexInfo("\\operatorname{\\Delta T}\\cdot2", { registry: table() }).names).toEqual({ ΔT: "DeltaT" });
    expect(parseLatexInfo("\\operatorname{\\Delta T}\\cdot2", { registry: table(["ΔT", "DeltaT"]) }).names).toBeUndefined();
    expect(parseLatexInfo("\\operatorname{\\Delta T}_{1}", { registry: table() }).names).toEqual({ ΔT_1: "DeltaT_1" });
    expect(parseLatexInfo("\\operatorname{rate}+\\operatorname{\\sigma max}", { registry: table() }).names).toEqual({ rate: "rate", σmax: "sigmamax" });
    // a stored value needs no allocation (R258), a single letter neither
    expect(parseLatexInfo("\\operatorname{rate}+\\operatorname{x}", { registry: table(), userValues: new Set(["rate"]) }).names).toBeUndefined();
  });

  it("ΔT·2 is DeltaT*2; σmax, a pair, is sigmamax; the typed sigmamax beside it is never σmax's variable", async () => {
    expect((await named("\\operatorname{\\Delta T}\\cdot2")).r.giac).toBe("DeltaT*2");
    expect((await named("\\operatorname{\\Delta T}\\cdot2")).pairs).toEqual([{ display: "ΔT", engine: "DeltaT" }]);
    expect((await named("\\operatorname{\\sigma max}", table(["σmax", "sigmamax"]))).r.giac).toBe("sigmamax");
    expect((await named("\\operatorname{sigmamax}", table(["σmax", "sigmamax"], ["sigmamax", "sigmamax_"]))).r.giac).toBe("sigmamax_");
    expect((await named("\\operatorname{sigmamax}", table(["σmax", "sigmamax"]))).r.giac).toBe("sigmamax_");
    // stored as σmax's engine name: the typed letters still are not it
    expect(latexToGiacInfo("\\operatorname{sigmamax}", { registry: table(["σmax", "sigmamax"]), userValues: new Set(["sigmamax"]) }).names).toEqual({ sigmamax: "sigmamax_" });
  });

  it("two new displays of one line that spell alike are two names, never one (σmax − sigmamax, ΔT − DeltaT)", async () => {
    for (const [latex, giac, display] of [
      ["\\operatorname{\\sigma max}-\\operatorname{sigmamax}", "sigmamax-sigmamax_", "σmax"],
      ["\\operatorname{sigmamax}-\\operatorname{\\sigma max}", "sigmamax-sigmamax_", "sigmamax"],
      ["\\operatorname{\\Delta T}-\\operatorname{DeltaT}", "DeltaT-DeltaT_", "ΔT"],
    ] as const) {
      const { r, pairs } = await named(latex);
      expect(r.giac).toBe(giac);
      expect(pairs).toHaveLength(2);
      expect(pairs[0]?.display).toBe(display);
    }
    // the proposals already differ in the first parse, before any allocation
    expect(parseLatexInfo("\\operatorname{\\sigma max}-\\operatorname{sigmamax}", { registry: table() }).names).toEqual({ σmax: "sigmamax", sigmamax: "sigmamax_" });
  });

  it("a subscript after the group is the name's: a bracket after it multiplies, never a call of the bare group", async () => {
    expect((await named("\\operatorname{rate}_{1}\\left(2\\right)")).r.giac).toBe("rate_1*(2)");
    expect((await named("\\operatorname{\\Delta T}_{1}\\left(2\\right)")).r.giac).toBe("DeltaT_1*(2)");
    expect((await named("\\operatorname{rate}\\left(2\\right)")).r.giac).toBe("rate(2)"); // (control: no subscript, a call)
  });

  it("a subscript after the group, a Greek letter with a subscript, a free name, and a call", async () => {
    expect((await named("\\operatorname{\\Delta T}_{1}")).r.giac).toBe("DeltaT_1");
    expect((await named("\\omega_{n}")).r.giac).toBe("omega_n");
    expect((await named("\\beta_{2}+1")).r.giac).toBe("beta_2+1");
    // ΔT stored: its subscripted ΔT_1 is another name, never ΔT's value then a stray subscript
    const stored = (latex: string) => latexToGiacInfo(latex, { registry: table(["ΔT", "DeltaT"]), userValues: new Set(["DeltaT"]) });
    expect(stored("\\operatorname{\\Delta T}_{1}+\\operatorname{\\Delta T}")).toMatchObject({ giac: "DeltaT_1+DeltaT", names: { ΔT_1: "DeltaT_1" } });
    expect((await named("\\operatorname{rate}+1")).r.giac).toBe("rate+1");
    expect((await named("\\operatorname{rate}\\left(2\\right)")).r.giac).toBe("rate(2)");
    expect((await named("\\operatorname{\\mathrm{rate}}\\cdot3")).r.giac).toBe("rate*3");
    expect((await named("\\operatorname{beam\\_w}")).r.giac).toBe("beam_w");
  });

  it("a display Giac's free test takes gets the next free spelling (βd: betad is Giac's)", async () => {
    expect((await named("\\operatorname{\\beta d}")).r.giac).toBe("betad_");
  });

  it("the store reads the name token through the registry", async () => {
    expect((await named("5\\blacktriangleright\\operatorname{\\Delta T}")).r.giac).toBe("DeltaT:=5");
    await expect(named("5\\blacktriangleright\\operatorname{mean}")).rejects.toThrow("mean is Giac's own name");
    expect(() => latexToGiacInfo("5\\blacktriangleright\\operatorname{sin}", { registry: table() })).toThrow("sin is a built-in name");
  });

  it("T1: Giac's own names are refused with the reason, never read as π, 12, 1e-12, ∞ or undef", async () => {
    for (const n of ["PI", "Pi", "DIGITS", "Digits", "epsilon", "inf", "MAX", "mean"]) {
      await expect(named(`\\operatorname{${n}}`)).rejects.toThrow(`${n} is Giac's own name`);
      await expect(named(`2\\placeholder[u1]{}\\cdot\\operatorname{${n}}`, table(), { units: true })).rejects.toThrow(`${n} is Giac's own name`);
    }
  });

  it("kept refusals: N62's own prefix; no registry (Function, Solve): a name token not stored", async () => {
    await expect(named("\\operatorname{pasx}")).rejects.toThrow("pasx starts with pas");
    expect(() => latexToGiacInfo("\\operatorname{rate}")).toThrow("read in Home and CAS only");
    expect(() => latexToGiacInfo("\\omega_{n}\\operatorname{\\Delta T}", {})).toThrow("read in Home and CAS only");
  });

  it("controls: T_1, a product of typed letters, a Greek letter beside a letter", async () => {
    expect((await named("T_{1}")).r.giac).toBe("T_1");
    expect((await named("\\Delta T")).r.giac).toBe("Delta*T");
    expect((await named("rate")).r.giac).toBe("r*a*t*e_");
  });
});
