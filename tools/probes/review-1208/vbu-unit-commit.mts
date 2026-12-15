// SPDX-License-Identifier: GPL-3.0-or-later
// vbu probe for bu-3 (night review 2026-12-08, verifier): the unit view's Eval path (units/view.ts:605 namedRequest with
// unitRequest, as view.ts request() builds it) allocates a fresh ΔT; is the pair in the session registry afterwards?
// R997: namedRequest gives the fresh pairs, and the view holds them before the request goes (units/view.ts evaluate, through
// input/unitHold.ts holdPairs: state/nameStore.ts names.commit, held); here on an empty store, every name free.
// Run: env -C <review>/app npx tsx <this file>
import { NameTable, setNames, currentNames } from "../../../app/src/engine/nameRegistry.ts";
import { namedRequest, slotFormula, unitRequest } from "../../../app/src/input/unitFormula.ts";
import { holdPairs } from "../../../app/src/input/unitHold.ts";
import { names } from "../../../app/src/state/nameStore.ts";
import type { Kv } from "../../../app/src/state/storage.ts";

setNames(new NameTable([]));
const data: Record<string, unknown> = { names: [] };
await names.start({ get: async (k: string) => data[k], set: async (k: string, v: unknown) => void (data[k] = v) } as unknown as Kv, async (ns) => ns.map(() => true));
const f = slotFormula("\\operatorname{\\Delta T}\\cdot 3", true, {});
const asked: string[] = [];
const namer = { allocate: async (d: string) => (asked.push(d), { pair: { display: d, engine: "DeltaT" }, fresh: true }) };
try {
  const { req, pairs } = await namedRequest((found) => unitRequest(f, () => undefined, {}, undefined, found), namer);
  await holdPairs(pairs); // (as the view, before the request goes)
  console.log("allocated:", JSON.stringify(asked));
  console.log("request text:", JSON.stringify((req as { latex?: string; giac?: string; expr?: string }).giac ?? req).slice(0, 300));
} catch (e) {
  console.log("refused:", (e as Error).message);
}
console.log("registry has ΔT after Eval:", currentNames().byDisplay.has("ΔT"), "pairs:", JSON.stringify(currentNames().pairs));
