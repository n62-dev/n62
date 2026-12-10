// SPDX-License-Identifier: GPL-3.0-or-later
// bu-1 probe (night review 2026-12-08): the same LaTeX read by Home's Enter (namedEntry, through the name registry, R356)
// and by a Num value line (apps/numLine.ts: storedEntry, the registry without allocation since R1003; Solve's knowns, Function's Start and Step),
// with the stored names Vars lists. Two orders: ΔT stored first (ΔT→DeltaT, a later ASCII DeltaT→DeltaT_), and ASCII
// DeltaT first (DeltaT→DeltaT, a later ΔT→DeltaT_), as nameRegistry.ts allocate gives them (name-rules.md section 3).
// Run: env -C <review>/app npx tsx <this file>
import { NameTable, setNames } from "../../../app/src/engine/nameRegistry.ts";
import { namedEntry, storedEntry } from "../../../app/src/input/entry.ts";

const noAlloc = { allocate: () => Promise.reject(new Error("no fresh name expected")) };
const cases: [string, { display: string; engine: string }[]][] = [
  ["ΔT first", [{ display: "ΔT", engine: "DeltaT" }, { display: "DeltaT", engine: "DeltaT_" }]],
  ["DeltaT first", [{ display: "DeltaT", engine: "DeltaT" }, { display: "ΔT", engine: "DeltaT_" }]],
];
const names = [{ name: "DeltaT", kind: "var" as const }, { name: "DeltaT_", kind: "var" as const }];
for (const [label, pairs] of cases) {
  setNames(new NameTable(pairs));
  for (const latex of ["\\operatorname{DeltaT}+1", "\\operatorname{\\Delta T}+1"]) {
    const home = await namedEntry(latex, "home", { names }, noAlloc);
    let num: string;
    try {
      num = storedEntry(latex, "home", { names }).giac;
    } catch (e) {
      num = `refused: ${(e as Error).message}`;
    }
    console.log(`${label} | ${latex} | Home: ${home.giac} | Num line: ${num}`);
  }
}
