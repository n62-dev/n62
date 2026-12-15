// SPDX-License-Identifier: GPL-3.0-or-later
// bu-2 probe (night review 2026-12-08): the pairs a finished row adds to the registry by the seed's rule (state/nameStore.ts
// noteRow builds exactly this SeedSources from the row's LaTeX and the stored names), with every name Giac-free as the
// worker's giacFree would say for these. A row that stores nothing still changes the stored `names` part, which
// sync/backupSync.ts compares as a part the user makes (MADE_PARTS) before a silent restore.
// Run: env -C <review>/app npx tsx <this file>
import { seedPairs, seedSources } from "../../../app/src/state/names.ts";

for (const latex of ["T_{1}+1", "2\\cdot\\operatorname{rate}", "\\operatorname{\\Delta T}\\cdot 3", "x^2+1"]) {
  const src = seedSources({ defs: [], history: { home: [{ latex }] } });
  console.log(`${latex} -> ${JSON.stringify(seedPairs(src, (ns) => ns.map(() => true)))}`);
}
