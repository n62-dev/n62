// SPDX-License-Identifier: GPL-3.0-or-later
// R997 (vr-4 item 2, night review 2026-12-08; decisions.md R258, R356): a Greek letter with a subscript (`\omega_{n}`) is a
// name token read through the registry, as Home's and CAS's Enter read it (input/entry.ts namedEntry): it gets the pair
// ω_n ↔ omega_n, and a CAS row draws it `\omega_{n}`, never `\mathrm{omega}_{n}` (render/tidy.ts).
import { afterEach, describe, expect, it } from "vitest";
import { namedEntry } from "./entry.ts";
import { latexToGiacInfo } from "./latex-to-giac.ts";
import { allocate, currentNames, NameTable, setNames, type NamePair } from "../engine/nameRegistry.ts";
import { tidyGiacLatex } from "../render/tidy.ts";

const calc = { allocate: async (d: string, earlier: readonly NamePair[]) => allocate(d, { table: (currentNames() as NameTable).with(earlier), stored: [], ours: () => false }, () => true) };
afterEach(() => setNames(new NameTable()));

describe("R997: ω_n through the registry", () => {
  it("CAS \\omega_{n}+1 with an empty registry gets the pair ω_n ↔ omega_n, and its row draws \\omega_{n}", async () => {
    const r = await namedEntry("\\omega_{n}+1", "cas", {}, calc);
    expect(r.giac).toBe("omega_n+1");
    expect(r.pairs).toEqual([{ display: "ω_n", engine: "omega_n" }]);
    setNames(new NameTable(r.pairs));
    // Giac's latex() of omega_n+1 (tools/probes/review-1208/vvr-run.out), with the printed text as Session passes it
    expect(tidyGiacLatex("\\mathrm{omega\\_n}+1", "omega_n+1")).toBe("\\omega_{n}+1");
    // held: the next line reads the pair, nothing new
    const again = await namedEntry("2\\omega_{n}", "home", {}, calc);
    expect(again.giac).toBe("2*omega_n");
    expect(again.pairs).toBeUndefined();
  });

  it("β_2 and Ω_k are names too; a typed omega_n beside ω_n is another name (omega_n_), as DeltaT beside ΔT", async () => {
    expect((await namedEntry("\\beta_{2}", "cas", {}, calc)).pairs).toEqual([{ display: "β_2", engine: "beta_2" }]);
    expect((await namedEntry("\\Omega_{k}", "cas", {}, calc)).pairs).toEqual([{ display: "Ω_k", engine: "Omega_k" }]);
    setNames(new NameTable([{ display: "ω_n", engine: "omega_n" }]));
    expect((await namedEntry("\\operatorname{omega_n}+\\omega_{n}", "cas", {}, calc)).giac).toBe("omega_n_+omega_n");
  });

  it("controls: an ω_n stored before (a plain omega_n) keeps its value; no registry reads omega_n as before; T_1 as today", async () => {
    setNames(new NameTable([{ display: "omega_n", engine: "omega_n" }]));
    const r = await namedEntry("\\omega_{n}+1", "home", {}, calc);
    expect(r.giac).toBe("omega_n+1");
    expect(r.pairs).toBeUndefined();
    setNames(new NameTable());
    expect(latexToGiacInfo("\\omega_{n}+1", { registry: new NameTable(), userValues: new Set(["omega_n"]) }).names).toBeUndefined();
    expect(latexToGiacInfo("\\omega_{n}+1", { units: false }).giac).toBe("omega_n+1");
    expect((await namedEntry("T_{1}+1", "cas", {}, calc)).pairs).toBeUndefined();
  });

  it("controls: Home's ΔT row as today; a name outside the grammar (Deltax_) draws as stored", () => {
    setNames(new NameTable([{ display: "ΔT", engine: "DeltaT" }]));
    expect(tidyGiacLatex("\\mathrm{DeltaT}+1", "DeltaT+1")).toBe("\\operatorname{\\Delta T}+1");
    expect(tidyGiacLatex("\\mathrm{Deltax\\_}+1", "Deltax_+1")).toBe("\\mathrm{Deltax\\_}+1");
  });
});
