// SPDX-License-Identifier: GPL-3.0-or-later
// R15c4, R706: the tips are shown once each. The record is the kv key `tipsSeen`: `true` once all seven were shown (the record
// before R706, Settings › Help and about's seven), else the list of the cards seen (state/tipsSeen.ts, in the tips' lazy
// chunks). This decides, in the start chunk, whether the tips' chunk is loaded at all; which cards are due is decided there
// (views/tipMoments.ts). A store that cannot be read shows nothing (it may hold the record).
import { kvGet, type KvRead } from "./storage.ts";

export const TIPS_SEEN = "tipsSeen";

/** True while a card is still to come on this profile (`tips=off` hides them all: the e2e tests, a deep link). */
export async function tipsDue(search: string, read: (key: string) => Promise<KvRead<unknown>> = kvGet): Promise<boolean> {
  if (/[?&]tips=off(&|$)/.test(search)) return false;
  const r = await read(TIPS_SEEN);
  return r.kind === "none" || (r.kind === "value" && r.value !== true);
}
