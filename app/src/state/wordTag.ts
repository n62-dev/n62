// SPDX-License-Identifier: GPL-3.0-or-later
// R552 (F314; docs/04 5.4): a row whose word op ran in another word than the one in force says which, as R265's DEG/RAD tag
// does for the angle: "8s" (8 bits, signed), "64u" (64 bits, unsigned). The history and the work report both read it.
import type { HistoryItem } from "./session.svelte.ts";
import type { WordSetting } from "./wordSetting.ts";

/** A word as the tag writes it: its bits and `s` or `u`. */
export const wordTag = (w: WordSetting): string => `${w.bits}${w.signed ? "s" : "u"}`;

/** Whether two words are the same size and sign. */
export const sameWord = (a: WordSetting, b: WordSetting): boolean => a.bits === b.bits && a.signed === b.signed;

/** The tag of `item` when it read the word (readsWord), carries the word it ran in and that differs from `now`, the word in
 *  force; null otherwise (and while `now` is not known yet). */
export function rowWordTag(item: HistoryItem, now: WordSetting | undefined): string | null {
  return item.readsWord && item.word && now && !sameWord(item.word, now) ? wordTag(item.word) : null;
}
