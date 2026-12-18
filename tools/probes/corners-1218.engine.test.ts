// SPDX-License-Identifier: GPL-3.0-or-later
// F576 and F573 (2) (sandra, 2026-12-18): what the Function app's Root, Extremum and Area, and Solve, answer for the corner inputs of
// the backlog, on the real engine (default Home settings). Prints (to $PROBE_OUT), asserts nothing. Run: see corners-1218.vitest.config.mts.
import { appendFileSync } from "node:fs";
import { describe, it } from "vitest";
import { defaultHomeSettings } from "../../app/src/engine/homeEval.ts";
import { giacAvailable, nodeHost } from "../../app/src/engine/nodeGiac.ts";
import { infoText } from "../../app/src/i18n/enInfo.ts";
import type { AnalysisRequest } from "../../app/src/engine/types.ts";

const s = defaultHomeSettings;
// (vitest swallows console output here, as in ans-frozen.engine.test.ts: PROBE_OUT is the file the lines go to)
const say = (line: string): void => void appendFileSync(process.env["PROBE_OUT"] ?? "/dev/stderr", `${line}\n`);
const CASES: [string, AnalysisRequest][] = [
  ["root sign(x-sqrt(2)) from 1", { kind: "root", f: "sign(x-sqrt(2))", x0: "1" }],
  ["root sign(x-sqrt(2)) from 1.4", { kind: "root", f: "sign(x-sqrt(2))", x0: "1.4" }],
  ["root floor(x)-x/2 from 1.5", { kind: "root", f: "floor(x)-x/2", x0: "1.5" }],
  ["root floor(x)-x/2 from 0.5", { kind: "root", f: "floor(x)-x/2", x0: "0.5" }],
  ["extremum floor(x) from 0.5", { kind: "extremum", f: "floor(x)", x0: "0.5" }],
  ["extremum floor(x) from 1.5", { kind: "extremum", f: "floor(x)", x0: "1.5" }],
  ["area (5-1.05)-1.5e-15/x 0..1", { kind: "area", f: "(5-1.05)-1.5*10^(-15)/x", a: "0", b: "1" }],
  ["area 1/x 0..1", { kind: "area", f: "1/x", a: "0", b: "1" }],
  ["area 1e-3/x 0..1", { kind: "area", f: "10^(-3)/x", a: "0", b: "1" }],
  ["area 1e-9/x 0..1", { kind: "area", f: "10^(-9)/x", a: "0", b: "1" }],
  ...["10^(-10)", "10^(-12)", "10^(-13)", "10^(-14)", "10^(-16)"].map((c): [string, AnalysisRequest] => [`area (5-1.05)-${c}/x 0..1`, { kind: "area", f: `(5-1.05)-${c}/x`, a: "0", b: "1" }]),
  ["area (5-1.05)-1.5e-15/x 0.5..1 (control: no pole)", { kind: "area", f: "(5-1.05)-1.5*10^(-15)/x", a: "0.5", b: "1" }],
  ["area 1/sqrt(x) 0..1 (control: converges to 2)", { kind: "area", f: "1/sqrt(x)", a: "0", b: "1" }],
  ["area ln(x) 0..1 (control: converges to -1)", { kind: "area", f: "ln(x)", a: "0", b: "1" }],
];
describe.skipIf(!giacAvailable())("corners 1218", () => {
  it("prints", async () => {
    const host = await nodeHost();
    for (const [name, req] of CASES) {
      const r = host.analyze(req, s);
      say(`${name}: ok=${r.ok} x=${r.x?.display} y=${r.y?.display} ext=${r.extremum} warn=${r.warn} value=${r.value?.display} info=[${infoText(r.info)}]`);
    }
    for (const eq of ["floor(x)-x/2=0", "sign(x-sqrt(2))=0"]) {
      const r = host.solve({ kind: "equations", equations: [eq], unknowns: ["x"], guesses: ["1.5"] }, s);
      say(`solve ${eq}: ok=${r.ok} ${r.roots.map((q) => q.result.display).join(",")} info=[${infoText(r.info)}]`);
    }
  });
});
