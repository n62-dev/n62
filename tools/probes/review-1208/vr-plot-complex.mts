// SPDX-License-Identifier: GPL-3.0-or-later
// vr probe (night review 2026-12-08): R949's complex retry of a NaN plot sample, in RAD and DEG, against the values Home
// gives for the same line (run separately: ANGLE=deg node tools/probes/engine.ts 'abs(acos(2))' and the RAD line).
// Run: env -C <worktree>/app npx tsx <this file>
import { compileDefinition } from "../../../app/src/apps/function/compile.ts";

const cases: [string, number][] = [
  ["\\left|\\arccos\\left(x\\right)\\right|", 2],
  ["\\left|\\arcsin\\left(x\\right)\\right|", 2],
  ["\\left|\\ln\\left(x\\right)\\right|", -2],
  ["\\left(\\sqrt{x}\\right)^{2}", -2],
  ["\\left|\\arccos\\left(x\\right)\\right|+\\sin\\left(30\\right)", 2],
];
for (const angle of ["rad", "deg"] as const) {
  for (const [latex, x] of cases) {
    const c = compileDefinition(latex, angle);
    console.log(angle, latex, "giac:", c.giac, "x =", x, "plot y =", c.fn ? c.fn(x) : `(no fn: ${c.error})`);
  }
}
