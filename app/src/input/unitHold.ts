// SPDX-License-Identifier: GPL-3.0-or-later
// R997 (bu-3): the unit view's new name pairs held in the session's registry (state/nameStore.ts) before its request goes, as
// Home's Enter holds a row's (state/jobRun.ts runJob): the row draws ΔT, and a later typed DeltaT is another name. Its own
// module, in the parser's unit chunk (vite.config.ts unitInput), not the view's (its size pin); apart from unitFormula.ts,
// which the golden gate runs, so the registry's store stays out of the gate's import closure (A136).
import type { NamePair } from "../engine/nameRegistry.ts";

/** Commit `pairs` as held for the page (nameStore commit with `hold`), after any start re-check; a failure changes nothing. */
export const holdPairs = (pairs: readonly NamePair[]): Promise<void> =>
  import("../state/nameStore.ts").then((m) => m.names.settle().then(() => m.names.commit(pairs, true))).catch(() => undefined);
