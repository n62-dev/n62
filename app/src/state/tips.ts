// SPDX-License-Identifier: GPL-3.0-or-later
// R15c4, R706: the tips are shown once each. The record is the kv key `tipsSeen`: `true` when all seven were shown (the
// record before R706, and Settings › Help and about's seven), else the list of the cards seen. The first start shows the
// first two (views/tipsHost.ts); the other five come at their moment (views/tipMoments.ts). Both are lazy chunks that only
// this decision loads. A store that cannot be read shows nothing (it may hold the record).
import { kvGet, kvSet, type KvRead } from "./storage.ts";

export const TIPS_SEEN = "tipsSeen";
/** The cards of the first start (with their rings), and the five that come at their moment; ids as in i18n/enTips.ts. */
export const FIRST = ["place", "menu"] as const;
export const MOMENTS = ["rows", "fold", "line", "marks", "units"] as const;
export type TipId = (typeof FIRST)[number] | (typeof MOMENTS)[number];

/** The cards seen: `true` all of them; null until read (nothing is due then). */
let seen: Set<string> | true | null = null;

/** What is due on this profile: the first start's cards, only some at their moment, or nothing (`tips=off`: the e2e tests, a deep link). */
export async function tipsDue(search: string, read: (key: string) => Promise<KvRead<unknown>> = kvGet): Promise<"first" | "moments" | false> {
  if (/[?&]tips=off(&|$)/.test(search)) return false;
  const r = await read(TIPS_SEEN);
  if (r.kind === "failed") return false;
  const v = r.kind === "value" ? r.value : [];
  seen = Array.isArray(v) ? new Set(v.filter((x): x is string => typeof x === "string")) : true;
  if (seen === true) return false;
  const s = seen;
  return !s.has("place") ? "first" : MOMENTS.some((id) => !s.has(id)) ? "moments" : false;
}

/** The card `id` is still to come. */
export const tipDue = (id: TipId): boolean => seen !== null && seen !== true && !seen.has(id);

/** Remember that these cards were shown; none given: all seven. */
export function markTipsSeen(ids?: readonly TipId[]): void {
  if (!ids || seen === true) {
    seen = true;
    return void kvSet(TIPS_SEEN, true);
  }
  seen ??= new Set();
  for (const id of ids) seen.add(id);
  void kvSet(TIPS_SEEN, [...seen]);
}
