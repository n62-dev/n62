// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (G814, F145, F462): raw Giac calls in Home's settings (its setup commands, Digits and powLimit), each timed, to see
// where the time of a periodic function of a huge angle goes, and that the size check (hugeAngle.ts) reduces no angle.
//   node tools/probes/hugeangle.ts 'evalf(abs(exp(factorial(10))),30)' 'cos(pasdeg*exp(3628800))'
//   ANGLE=deg DIGITS=30 node tools/probes/hugeangle.ts '…'      # one process per slow input: a deaf call cannot be stopped
// Engine: $GIAC_MJS, else $GIAC_OUT/giac.mjs, else engine/giac/_out/gsl (app/src/engine/nodeGiac.ts).
import { loadNodeGiac } from "../../app/src/engine/nodeGiac.ts";
import { defaultHomeSettings, homeSetupCommands } from "../../app/src/engine/homeEval.ts";

const s = { ...defaultHomeSettings, digits: Number(process.env.DIGITS ?? 12), angle: process.env.ANGLE === "deg" ? ("deg" as const) : ("rad" as const) };
const { giac } = await loadNodeGiac();
for (const c of homeSetupCommands(s)) giac.eval(c);
giac.eval(`Digits:=${s.digits}`);
giac.setPowLimit(s.powLimit);
for (const input of process.argv.slice(2)) {
  const t0 = performance.now();
  const out = giac.eval(input);
  console.log(`${(performance.now() - t0).toFixed(1).padStart(9)} ms  ${JSON.stringify(input)} => ${out.length > 120 ? `${out.slice(0, 120)}… (${out.length} chars)` : out}`);
}
