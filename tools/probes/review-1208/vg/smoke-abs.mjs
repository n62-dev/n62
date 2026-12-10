// SPDX-License-Identifier: GPL-3.0-or-later
// vg probe (night review 2026-12-08): engine/giac/smoke.mjs, but the engine from GIAC_OUT (the review worktree has no _out).
//   GIAC_OUT=<dir> node smoke-abs.mjs '<expr>' ...
const out = process.env.GIAC_OUT;
if (!out) throw new Error("GIAC_OUT not set");
const { default: createGiacModule } = await import(`${out}/giac.mjs`);
globalThis.UI = { add_evalf: 0, js_bigint: 0, disable3d: -1, Datestart: Date.now() };
const M = await createGiacModule({ print: () => {}, printErr: () => {} });
M.cwrap("giac_init", "number", [])();
const evalS = M.cwrap("giac_eval", "string", ["string"]);
for (const s of process.argv.slice(2)) {
  const a = performance.now();
  const r = evalS(s);
  console.log(JSON.stringify(s), "=>", r, `(${(performance.now() - a).toFixed(1)} ms)`);
}
