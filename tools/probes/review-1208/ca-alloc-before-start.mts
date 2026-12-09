// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, hunt ca: an allocation that runs before the name store's start (state/jobRun.ts allocateName does
// not wait for startNames, unlike runJob at :30). The stored registry says ΔT ↔ DeltaT and the log holds DeltaT (ΔT's value).
// Before start(): the table is empty, so ΔT is allocated anew; after start(): ΔT keeps DeltaT.
//   env -C <worktree>/app npx tsx <this file> (.mts: top-level await)
import { allocate, names } from "../../../app/src/state/nameStore.ts";
import { fakeKv } from "../../../app/src/state/fakeKv.ts";
import type { Calc } from "../../../app/src/calc/port.ts";

const calc = { names: async () => [{ name: "DeltaT", kind: "var" }] } as unknown as Calc;
const ours = (): boolean => false;
console.log("before start():", JSON.stringify(await allocate(calc, "ΔT", ours)));
// Giac's free test as giacFree.ts answers it here: DeltaT is the user's own (stored), DeltaT_ … are free
await names.start(fakeKv([["names", [{ display: "ΔT", engine: "DeltaT" }]]]), async (n) => n.map(() => true));
console.log("after start(): ", JSON.stringify(await allocate(calc, "ΔT", ours)));
