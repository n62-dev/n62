// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, hunt ca-2: the name store's start whose free test is rejected once (a Cancel or a worker crash
// rejects every pending call, engine/workerEngine.ts:305). Afterwards: does an allocation of a new display still work?
//   env -C <worktree>/app npx tsx <this file> (.mts: top-level await)
import { allocate, names } from "../../../app/src/state/nameStore.ts";
import { fakeKv } from "../../../app/src/state/fakeKv.ts";
import type { Calc } from "../../../app/src/calc/port.ts";

const kv = fakeKv([["names", [{ display: "ΔT", engine: "DeltaT" }]]]);
let fail = true;
const free = async (n: readonly string[]): Promise<boolean[]> => {
  if (fail) { fail = false; throw new Error("worker stopped (Cancel)"); }
  return n.map(() => true);
};
await names.start(kv, free).then(() => console.log("start: settled"), (e: Error) => console.log(`start: rejected (${e.message})`));
const calc = { names: async () => [] } as unknown as Calc;
await allocate(calc, "σmax", () => false).then(
  (a) => console.log("allocate σmax after the failed start:", JSON.stringify(a)),
  (e: Error) => console.log(`allocate σmax after the failed start: rejected (${e.message})`),
);
await allocate(calc, "σmax", () => false).then(
  (a) => console.log("allocate σmax again:", JSON.stringify(a)),
  (e: Error) => console.log(`allocate σmax again: rejected (${e.message})`),
);
