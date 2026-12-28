// SPDX-License-Identifier: GPL-3.0-or-later
// Giac's exact text of a result, when it has one. Small enough for the start chunk: the Menu needs it to grey out an item.
import type { Rational } from "../state/displayMode.ts";

/** R950, R1075: the longest bare integer or fraction Paste reads, up to the exact chip's 2 kB (homeEval.ts FULL_EXACT_MAX). */
export const EXACT_PASTE_MAX = 2048;

export function copyExact(i: { status: string; rational?: Rational; full?: string; fullExact?: boolean; drawn?: string; exactShown?: string }): string | undefined {
  if (i.status !== "done") return undefined;
  if (i.exactShown !== undefined) return i.exactShown; // G918f1: a value row in DEG: `full` is radian text
  if (i.rational) return i.rational.d === "1" ? i.rational.n : `${i.rational.n}/${i.rational.d}`;
  if (i.fullExact && i.full) return i.drawn ?? i.full;
  return undefined;
}
