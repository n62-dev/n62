// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (sandra's CAS/Home hunt 2026-12-07): what Home and CAS draw for an input, with the mark, in a chosen format.
//   node tools/probes/hunt-cas-1207.ts 'sqrt(2)'                    # Home, STD 12
//   FMT=SCI DIGITS=5 node tools/probes/hunt-cas-1207.ts '1/3'       # Home, SCI 5
//   FMT=FIX FIXED=2 node tools/probes/hunt-cas-1207.ts 'pi'         # Home, FIX 2
//   MODE=cas node tools/probes/hunt-cas-1207.ts 'int(1/x,x,-1,1)'   # CAS: Giac text, casMark
// Each input on a fresh-state host is not guaranteed: inputs share one engine, as the app's session does.
import { EngineHost } from "../../../../app/src/engine/host.ts";
import { loadNodeGiac } from "../../../../app/src/engine/nodeGiac.ts";
import { defaultHomeSettings } from "../../../../app/src/engine/homeEval.ts";
import { defaultCasSettings } from "../../../../app/src/engine/types.ts";
import { formatConfirmed, markOf, type NumberFormat } from "../../../../app/src/engine/format.ts";
import { precisionFacts } from "../../../../app/src/engine/precisionFacts.ts";
import { casMark, markText } from "../../../../app/src/goldenRun.ts";

const mode = process.env.MODE ?? "home";
const digits = Number(process.env.DIGITS ?? 12);
const angle = process.env.ANGLE === "deg" ? "deg" : "rad";
const format = (process.env.FMT ?? "STD") as NumberFormat;
const fixed = Number(process.env.FIXED ?? 4);
const { giac, bridge } = await loadNodeGiac();
const host = new EngineHost(giac, bridge);

for (const input of process.argv.slice(2)) {
  const t0 = performance.now();
  if (mode === "cas") {
    const r = host.cas(input, { ...defaultCasSettings, digits, angle }).result;
    const num = r.numeric ? formatConfirmed(precisionFacts(r.numeric), { format, digits, fixed }) : undefined;
    console.log(`CAS ${JSON.stringify(input)} => ${r.ok ? r.text : "ERR " + r.error}  | mark ${markText(casMark(r, digits)) ?? "-"}${num ? "  numeric " + num : ""}  ${(performance.now() - t0).toFixed(0)} ms`);
    continue;
  }
  const r = host.home(input, { ...defaultHomeSettings, digits, angle, workDigits: Math.max(30, digits + 10) }).result;
  const p = precisionFacts(r);
  const o = { format, digits, fixed };
  const shown = formatConfirmed(p, o) ?? r.display;
  const m = markOf(p, o);
  console.log(`HOME ${JSON.stringify(input)} => ${r.ok ? shown : "ERR " + r.error} | mark ${markText(m) ?? "-"} path ${r.path} rd ${r.facts?.reliableDigits ?? "-"} exact ${r.facts?.exact ?? "-"}${r.facts?.warn ? " warn " + r.facts.warn : ""}  ${(performance.now() - t0).toFixed(0)} ms`);
}
