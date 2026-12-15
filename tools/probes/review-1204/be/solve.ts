// SPDX-License-Identifier: GPL-3.0-or-later
// be hunt (night review 2026-12-04): Solve's one-equation path through the real engine host, one equation per argument
// as `equation | guess`; prints ok, the root's display, its mark facts, the method, the info and warn.
//   GIAC_OUT=… node solve.ts 'sin(x)/x=1 | 0.1'
const R = new URL("../../../../", import.meta.url).pathname.replace(/\/$/, "");
const { EngineHost } = await import(`${R}/app/src/engine/host.ts`);
const { loadNodeGiac } = await import(`${R}/app/src/engine/nodeGiac.ts`);
const { defaultHomeSettings } = await import(`${R}/app/src/engine/homeEval.ts`);
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);
const s = { ...defaultHomeSettings, angle: process.env.ANGLE === "deg" ? "deg" : "rad" };
for (const arg of process.argv.slice(2)) {
  const [equation, guess] = arg.split("|").map((x) => x.trim());
  const t0 = performance.now();
  const o = host.solve({ kind: "equations", equations: [equation!], unknowns: ["x"], guesses: [guess ?? "0"] }, s);
  const r = o.roots[0]?.result;
  console.log(arg, "=>", JSON.stringify({ ok: o.ok, display: r?.display, facts: r?.facts, method: o.method, info: o.info, warn: o.warn, error: o.error, rr: o.residualRel }), `${(performance.now() - t0).toFixed(0)} ms`);
}
