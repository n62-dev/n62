// SPDX-License-Identifier: GPL-3.0-or-later
// Sweep: the Function app's Area of cos(b·x) and e^(-x/4)·sin(b·x) on everyday windows, as the app asks it (analysis.ts
// "area"); prints one TSV row per case: f, a, b, shown text, mark, warn, method. oracle5.py judges the rows.
const W = "../../../../app/src/engine/";
const { EngineHost } = await import(W + "host.ts");
const { loadNodeGiac } = await import(W + "nodeGiac.ts");
const { defaultHomeSettings } = await import(W + "homeEval.ts");
const { markOf, formatConfirmed } = await import(W + "format.ts");
const { precisionFacts } = await import(W + "precisionFacts.ts");
const digits = Number(process.env.DIGITS ?? 12);
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
const s = { ...defaultHomeSettings, digits, workDigits: Math.max(30, digits + 10) };
const o = { format: "STD" as const, digits };
const windows: [string, string][] = [["0", "1"], ["0", "5"], ["-10", "10"], ["1", "7"]];
for (const b of [2, 3, 5, 7, 10, 15, 20, 30, 50]) {
  for (const [a, c] of windows) {
    for (const f of [`cos(${b}*x)`, `exp(-x/4)*sin(${b}*x)`]) {
      const r = host.analyze({ kind: "area", f, a, b: c }, s);
      if (!r.ok || !r.value) {
        console.log([f, a, c, "REFUSED", "", r.warn, r.method].join("\t"));
        continue;
      }
      const pf = precisionFacts(r.value);
      const m = markOf(pf, o);
      console.log([f, a, c, formatConfirmed(pf, o), (m?.mark ?? "") + (m?.n !== undefined ? m.n : ""), r.warn, r.method].join("\t"));
    }
  }
}
