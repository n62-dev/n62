// SPDX-License-Identifier: GPL-3.0-or-later
// Night review 2026-12-08, hunt ca-1: the library's export and import as the worker runs them (engine/host.ts:1077, :1080),
// whose copy of the name registry nothing fills (setNames is called by state/nameStore.ts only). A log holding a user pair
// whose engine name ends in `_` (ΔT ↔ DeltaT_, nameRegistry.ts allocate's second candidate) is exported and read back.
//   GIAC_OUT=<abs engine dir> env -C <worktree>/app npx tsx <this file> (.mts: top-level await)
import { exportLibrary, parseLibrary } from "../../../app/src/engine/library.ts";
import { loadNodeGiac } from "../../../app/src/engine/nodeGiac.ts";
import { LIBRARY_FORMAT } from "../../../app/src/state/libraryFormat.ts";
import { NameTable, setNames } from "../../../app/src/engine/nameRegistry.ts";
import type { DefEntry } from "../../../app/src/engine/defs.ts";

const parse = (await loadNodeGiac()).bridge.parse;
const log = [
  { name: "DeltaT_", kind: "var", cmds: ["DeltaT_:=(2)"], preview: "2" },
  { name: "rate", kind: "var", cmds: ["rate:=(3)"], preview: "3" },
] as unknown as DefEntry[];
const read = (label: string): void => {
  const { text } = exportLibrary(log, LIBRARY_FORMAT);
  console.log(`-- ${label}: exported\n${text.trim()}`);
  try {
    const lib = parseLibrary(text, parse, LIBRARY_FORMAT);
    console.log(`-- ${label}: read back: ${lib.defs.map((d) => d.name).join(", ")}`);
  } catch (e) {
    console.log(`-- ${label}: refused: ${(e as Error).message}`);
  }
};
read("worker (no setNames)");
setNames(new NameTable([{ display: "ΔT", engine: "DeltaT_" }]));
read("main thread's table (setNames done)");
