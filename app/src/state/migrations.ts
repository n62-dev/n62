// SPDX-License-Identifier: GPL-3.0-or-later
// The DATA_VERSION steps (state/storage.ts): a lazy chunk (R103). kvGet loads it only for a record stamped below
// DATA_VERSION whose key has a step (STEP_KEYS); the backup's check, the presets and the library import (engine side)
// import it as they are loaded later anyway.
import { migrateAngleDefs, migrateAngleText } from "../engine/angleMigration.ts";
import { stamp, unstamp, type Migrations } from "./storage.ts";

export const MIGRATIONS: Migrations = {
  // 0 → 1: only the stamp is new.
  0: {},
  // 1 → 2: a definitions entry may carry `desc` (G33); nothing to rewrite.
  1: {},
  // 2 → 3 (G46): Giac runs in radians and the degree mode lives in the text (`pasdeg`); pasexp goes
  // (engine/angleMigration.ts).
  2: { defs: migrateAngleDefs, library: migrateAngleText },
  // 3 → 4 (R94): nothing to rewrite; the stamp guards settings schema 4 from builds that would drop its fields.
  3: {},
  // 4 → 5 (G371): a definitions entry may carry its value's σ (facts `uncDigits`, `uncSigma`) and unit (`unit`);
  // nothing to rewrite (an old entry has neither, and a missing fact claims nothing): the stamp guards the log from
  // builds that would drop them.
  4: {},
  // 5 → 6 (R782): settings schema 5 holds `barSlot`; nothing to rewrite (a missing one is CAS): the stamp guards the field from
  // builds that would drop it.
  5: {},
  // 6 → 7 (R966): settings schema 6 holds `look.findFull`, `look.hand` and `uncertainty: "round"`; nothing to rewrite (a
  // missing one is its default): the stamp guards them from builds that would drop them.
  6: {},
  // 7 → 8 (G394): the new key `names`, the name registry (state/names.ts); nothing stored is rewritten. Absent, it is
  // seeded at the next start from what the old records reach (state/nameStore.ts: a seed needs Giac's free test, so it
  // runs where the engine is, never in a step); the stamp keeps the old records from builds that know no registry.
  7: {},
  // 8 → 9 (R351): the new key `units.letters`, the last unit per letter (units/letters.ts); nothing stored is rewritten (an
  // older record has no such key, and none is a letter with no unit remembered); the stamp keeps it from builds that know no such key.
  8: {},
  // 9 → 10 (R1008): settings schema 7 accepts `barSlot: "units"` (Units, the place); nothing to rewrite: the stamp keeps it from
  // builds that would read it as CAS and write that back.
  9: {},
  // 10 → 11 (R1039): settings schema 8 holds `chipSplit` (the bar's chip as two buttons, off by default); nothing to rewrite (a missing one is false): the stamp
  // keeps the field from builds that would drop it.
  10: {},
};

/** Plain text (a library file, G33) written in `from`, brought up to DATA_VERSION by the same steps as the stored `defs`. */
export function migratedText(key: string, text: string, from: number, steps: Migrations = MIGRATIONS): string {
  return String(unstamp(key, stamp(text, from), steps).value);
}
