// SPDX-License-Identifier: GPL-3.0-or-later
// G394: the stored name registry's key and its check (state/names.ts holds the seed): split so the backup's check (state/backup.ts)
// reads it without the seed's tokenizer and Giac-print modules, whose chunks every lazy import of the backup would list.
import { invalid, type Invalid, type NamePair } from "../engine/nameRegistry.ts";

/** The stored key (backup.ts BACKUP_KEYS, docs/04 6.2). */
export const NAMES_KEY = "names";

/** The DATA_VERSION that brought the key (state/migrations.ts 7 → 8): a backup whose parts are older has no registry, and
 *  restores its names through the seed (backup.ts checkBackup). */
export const NAMES_SINCE = 8;

/** What the key holds: the pairs, or null until they are seeded. */
export type NamesRecord = NamePair[] | null;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Why a stored `names` value is refused (the backup's check, one reason per refusal), or undefined: a list of
 *  `{display, engine}` (an alias `alias: true`, nothing else) that nameRegistry.ts validate takes; null is "seed me". */
export function namesRefusal(v: unknown): Invalid | "shape" | undefined {
  if (v === null) return undefined;
  if (!Array.isArray(v)) return "shape";
  const shaped = v.every(
    (p) =>
      isObject(p) &&
      typeof p["display"] === "string" &&
      typeof p["engine"] === "string" &&
      (p["alias"] === undefined || p["alias"] === true) &&
      Object.keys(p).every((k) => k === "display" || k === "engine" || k === "alias"),
  );
  return shaped ? invalid(v as NamePair[])?.why : "shape";
}
export const namesOk = (v: unknown): boolean => namesRefusal(v) === undefined;
