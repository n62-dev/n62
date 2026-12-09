// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, hunt ca: the name registry's table is module state that only state/nameStore.ts sets (main
// thread). In the Giac worker nothing calls setNames, so worker-side readers (engine/ourNames.ts isOwnName, which
// engine/library.ts importText runs at :196; library.ts describe's typedName at :394-397) see the empty table.
// This probe shows what those readers answer with the table empty (the worker's state) and with a user pair set (the
// main thread's state), for a pair whose engine name ends in `_` (allocate's second candidate, nameRegistry.ts:276-280).
//   env -C <worktree>/app npx tsx <this file>
import { isOwnName } from "../../../app/src/engine/ourNames.ts";
import { allocate, NameTable, setNames, typedName } from "../../../app/src/engine/nameRegistry.ts";

// allocate with a stored plain DeltaT (the user typed `DeltaT:=1` before): ΔT gets DeltaT_
const a = allocate("ΔT", { table: new NameTable(), stored: ["DeltaT"], ours: () => false }, () => true);
console.log("allocate ΔT with DeltaT stored:", JSON.stringify(a));
console.log("worker (no setNames): isOwnName(DeltaT_) =", isOwnName("DeltaT_"), " typedName(DeltaT_) =", typedName("DeltaT_"));
setNames(new NameTable([{ display: "ΔT", engine: "DeltaT_" }]));
console.log("main (setNames done): isOwnName(DeltaT_) =", isOwnName("DeltaT_"), " typedName(DeltaT_) =", typedName("DeltaT_"));
