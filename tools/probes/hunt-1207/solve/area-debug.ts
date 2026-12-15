// SPDX-License-Identifier: GPL-3.0-or-later
// Debug: what Giac holds after the Function app's Area of x^-0.99 on [0, 1] (pasex: the exact integral; pasar: Romberg)
const W = "../../../../app/src/engine/";
const { EngineHost } = await import(W + "host.ts");
const { loadNodeGiac } = await import(W + "nodeGiac.ts");
const { defaultHomeSettings } = await import(W + "homeEval.ts");
const { giac, bridge } = await loadNodeGiac();
const ev0 = giac.eval.bind(giac); (giac as any).eval = (t: string) => { const t0 = performance.now(); const o = ev0(t); const dt = (performance.now() - t0).toFixed(0); if (Number(dt) > 50) console.log("    SLOW", dt, "ms", t.slice(0, 100)); if (/pasex:=|timeout|romberg/.test(t)) console.log("    EV", t.slice(0, 120), "=>", String(o).slice(0, 120)); return o; };
const host = new EngineHost(giac, bridge);
const s = { ...defaultHomeSettings, workDigits: 30 };
for (const f of (process.argv[2] ?? "1/x^0.99").split(";")) {
  const r = host.analyze({ kind: "area", f, a: process.argv[3] ?? "0", b: process.argv[4] ?? "1" }, s);
  console.log(f, "ok", r.ok, "info", r.info);
  for (const e of ["pasex", "evalf(pasex,30)", "pasar", "pasgq"]) console.log("  ", e, "=>", giac.eval(e).slice(0, 200));
}
