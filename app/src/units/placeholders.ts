// SPDX-License-Identifier: GPL-3.0-or-later
// The placeholders of a unit formula (P15): the parser's units mode writes `pasu<n>` for slot n and `pask<n>` for
// constant n, both from 1. The one rule that reads them, for the builder (build.ts) and an equation's sides
// (equationJob.ts, G388). Plain TS.
const PLACEHOLDER = /\bpas([uk])(\d+)\b/g;
const HAS_PLACEHOLDER = /\bpas[uk]\d+\b/;

/** `text` with each placeholder replaced by `to` of its kind (u a slot, k a constant), its number and its text. */
export function withPlaceholders(text: string, to: (kind: "u" | "k", n: number, all: string) => string): string {
  return text.replace(PLACEHOLDER, (all, kind: "u" | "k", n: string) => to(kind, Number(n), all));
}

/** Whether `text` holds a placeholder. */
export const holdsPlaceholder = (text: string): boolean => HAS_PLACEHOLDER.test(text);
