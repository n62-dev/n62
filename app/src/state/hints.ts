// SPDX-License-Identifier: GPL-3.0-or-later
// R882: which one-time hints this device has seen (views/hintRegistry.ts). The list is the kv key `hintsSeen`, read by the
// Fold chunk when it loads (keyboard/foldHint.ts) and cleared by Settings › Help and about › "Show tips and hints again"
// (views/aboutItems.ts); never in the start chunk. Until the list is read no hint is due, so a hint never delays a key; a
// store that cannot be read shows none (it may hold the list). `?tips=off` (the e2e tests, a deep link) turns hints off too,
// unless `hints=on` is given as well. Per install, not backed up (state/backup.ts LEFT_OUT), as `tipsSeen`.
import { kvGet, kvSet, type KvRead } from "./storage.ts";

export const HINTS_SEEN = "hintsSeen";

/** R1016: opens the keyboard help, once the field's chunk has put it here (keyboard/keysHelp.ts): `?` and Settings ask it. */
export const help: { open?: () => void } = {};

/** The ids seen; null until read, and for good when hints are off or the read failed. */
let seen: Set<string> | null = null;
/** Ids marked seen before the list was read: merged in at the read. */
const early = new Set<string>();
/** One unasked hint per launch at most (a hint no tap asked for; the fold hint is asked for by ⌄). */
let unasked = false;

export const hintsOff = (search: string): boolean => /[?&]tips=off(&|$)/.test(search) && !/[?&]hints=on(&|$)/.test(search);

/** Read the seen list once (the Fold chunk, as it loads). */
export async function loadHints(search: string, read: (key: string) => Promise<KvRead<unknown>> = kvGet): Promise<void> {
  if (hintsOff(search)) return;
  const r = await read(HINTS_SEEN);
  if (r.kind === "failed") return;
  const list = r.kind === "value" && Array.isArray(r.value) ? r.value.filter((v): v is string => typeof v === "string") : [];
  seen = new Set([...list, ...early]);
  if (early.size > 0 && seen.size > list.length) save();
  early.clear();
}

/** The hint `id` may show now: read, not seen, and (`asked` false) no unasked hint shown in this launch yet. */
export const hintDue = (id: string, asked: boolean): boolean => seen !== null && !seen.has(id) && (asked || !unasked);

const save = (): void => void kvSet(HINTS_SEEN, [...(seen ?? [])]);

/** The hint `id` is shown (it never shows again), or its gesture was made (the fold hint: a first fold by the swipe). */
export function markHintSeen(id: string, asked = true): void {
  if (!asked) unasked = true;
  if (seen === null) return void early.add(id);
  if (seen.has(id)) return;
  seen.add(id);
  save();
}

/** Settings › Help and about › "Show tips and hints again": every hint shows once more. */
export function clearHints(): void {
  early.clear();
  seen?.clear();
  void kvSet(HINTS_SEEN, []);
}
