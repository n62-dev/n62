// SPDX-License-Identifier: GPL-3.0-or-later
// vg probe (night review 2026-12-08): G606 shows a minimum's y as 0 when f, f', f'' bound it near 0. Does a true
// minimum value of 1E-61 .. 1E-40 come out as 0 (and with which mark)?
//   GIAC_OUT=<dir> npx tsx extremum-tiny.ts      (from app/ of the review worktree)
const W = "../../../../app/src/engine";
const { EngineHost } = await import(`${W}/host.ts`);
const { loadNodeGiac } = await import(`${W}/nodeGiac.ts`);
const { defaultHomeSettings } = await import(`${W}/homeEval.ts`);
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
const s = { ...defaultHomeSettings };
for (const e of ["-40", "-50", "-55", "-58", "-60", "-61", "-64", "-70"]) {
  for (const [kind, f] of [["extremum", `(x-1/3)^2+10^(${e})`], ["extremum", `(x-0.3)^2+10^(${e})`]] as const) {
    const r = host.analyze({ kind, f, x0: "0", variable: "x" }, s);
    console.log(JSON.stringify(f), "=>", r.ok ? `x ${r.x?.display} y ${r.y?.display} warn ${r.warn} yfacts ${JSON.stringify(r.y?.facts ?? null)} kind ${r.extremum}` : `fail ${r.info}`);
  }
}
for (const f of ["10^40*(x-1/3)^2+10^(-25)", "10^40*(x-1/3)^2", "10^20*(x-1/3)^2+10^(-35)", "(x-10^10/3)^2+10^(-35)"]) {
  const x0 = f.startsWith("(x-10^10") ? "3000000000" : "0";
  const r = host.analyze({ kind: "extremum", f, x0, variable: "x" }, s);
  console.log(JSON.stringify(f), "=>", r.ok ? `x ${r.x?.display} y ${r.y?.display} warn ${r.warn} yfacts ${JSON.stringify(r.y?.facts ?? null)} kind ${r.extremum}` : `fail ${r.info}`);
}
const r2 = host.analyze({ kind: "intersection", f: "x^2-2+10^(-60)", g: "2-x^2", x0: "1", variable: "x" }, s);
console.log("intersection x^2-2+1E-60 vs 2-x^2 =>", r2.ok ? `x ${r2.x?.display} y ${r2.y?.display} warn ${r2.warn} yfacts ${JSON.stringify(r2.y?.facts ?? null)}` : r2.info);
