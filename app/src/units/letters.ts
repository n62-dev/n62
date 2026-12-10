// SPDX-License-Identifier: GPL-3.0-or-later
// R351: `units.letters`, the last unit given to each letter of a unit-view formula (docs/04 6.2): each evaluation writes its
// filled letter slots, and the view seeds an empty letter slot from it, after a picked row's seed and a stored name's unit
// (units/view.ts). The pattern of `units.targets` (units/alternatives.ts). A name that holds a value is never in it: its
// unit is its definitions-log entry's (G371, R353). Loaded with the unit view and the backup's check.
import { validSlot } from "../input/chipUnit.ts";
import type { Kv } from "../state/storage.ts";
import type { UnitSlot } from "./types.ts";

/** The stamped store's key (state/storage.ts): per Giac name, the slot its letter last held when a formula was evaluated. */
export const UNIT_LETTERS = "units.letters";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** `units.letters` as stored; an entry that is not a slot is left out, a missing or bad record is {}. */
export async function readLetters(kv: Kv): Promise<Record<string, UnitSlot>> {
  const v = await kv.get<unknown>(UNIT_LETTERS);
  if (!isRecord(v)) return {};
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]): [string, UnitSlot][] => {
    const s = validSlot(x);
    return s ? [[k, s]] : [];
  }));
}

/** An evaluation: each letter in `slots` remembers its slot (the others keep theirs); nothing to write is no write. */
export async function writeLetters(kv: Kv, slots: Readonly<Record<string, UnitSlot>>): Promise<void> {
  if (Object.keys(slots).length === 0) return;
  await kv.set(UNIT_LETTERS, { ...(await readLetters(kv)), ...slots });
}

/** The backup's check (state/backup.ts VALIDATORS), strict as its rule asks: an object whose every entry is a slot the read keeps. */
export const lettersOk = (v: unknown): boolean => isRecord(v) && Object.values(v).every((x) => validSlot(x) !== undefined);
