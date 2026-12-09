// SPDX-License-Identifier: GPL-3.0-or-later
// vbu probe for bu-3 (night review 2026-12-08, verifier): the unit view's Eval path (units/view.ts:605 namedRequest with
// unitRequest, as view.ts request() builds it) allocates a fresh ΔT; is the pair in the session registry afterwards?
// Run: env -C <review>/app npx tsx <this file>
import { NameTable, setNames, currentNames } from "../../../app/src/engine/nameRegistry.ts";
import { namedRequest, slotFormula, unitRequest } from "../../../app/src/input/unitFormula.ts";

setNames(new NameTable([]));
const f = slotFormula("\\operatorname{\\Delta T}\\cdot 3", true, {});
const asked: string[] = [];
const namer = { allocate: async (d: string) => (asked.push(d), { pair: { display: d, engine: "DeltaT" }, fresh: true }) };
try {
  const req = await namedRequest((found) => unitRequest(f, () => undefined, {}, undefined, found), namer);
  console.log("allocated:", JSON.stringify(asked));
  console.log("request text:", JSON.stringify((req as { latex?: string; giac?: string; expr?: string }).giac ?? req).slice(0, 300));
} catch (e) {
  console.log("refused:", (e as Error).message);
}
console.log("registry has ΔT after Eval:", currentNames().byDisplay.has("ΔT"), "pairs:", JSON.stringify(currentNames().pairs));
