// SPDX-License-Identifier: GPL-3.0-or-later
// R706: which tips this profile has seen, card by card (the record `tipsSeen`, state/tips.ts). Read once by the tips' chunk
// (views/tipMoments.ts) before it shows anything; written by the first start's overlay (views/tipsHost.ts) and by each note at
// its moment. Never in the start chunk.
import { kvGet, kvSet, type KvRead } from "./storage.ts";
import { TIPS_SEEN } from "./tips.ts";

/** The cards of the first start (with their rings), and the five that come at their moment; ids as in i18n/enTips.ts. */
export const FIRST = ["place", "menu"] as const;
export const MOMENTS = ["rows", "fold", "line", "marks", "units"] as const;
export type TipId = (typeof FIRST)[number] | (typeof MOMENTS)[number];
const ALL = FIRST.length + MOMENTS.length;

/** The cards seen: `true` all of them; null until read or when it could not be (nothing is due then). */
let seen: Set<string> | true | null = null;
let reading: Promise<void> | undefined;

/** Read the record once. */
export function loadTipsSeen(read: (key: string) => Promise<KvRead<unknown>> = kvGet): Promise<void> {
  return (reading ??= read(TIPS_SEEN).then((r) => {
    if (r.kind === "failed" || seen !== null) return; // (a mark before the read, Settings' seven: it stands)
    const v = r.kind === "value" ? r.value : [];
    seen = Array.isArray(v) ? new Set(v.filter((x): x is string => typeof x === "string")) : true;
  }));
}

/** The card `id` is still to come. */
export const tipDue = (id: TipId): boolean => seen !== null && seen !== true && !seen.has(id);

/** Remember that these cards were shown; none given: all seven (stored as `true`, as is a list that reaches seven). */
export function markTipsSeen(ids?: readonly TipId[]): void {
  if (ids && seen !== true) {
    seen ??= new Set();
    for (const id of ids) seen.add(id);
    if (seen.size < ALL) return void kvSet(TIPS_SEEN, [...seen]);
  }
  seen = true;
  void kvSet(TIPS_SEEN, true);
}
