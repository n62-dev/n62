// SPDX-License-Identifier: GPL-3.0-or-later
// R174, R1018: the text of Settings › Help and about › Testing: one paragraph, no trap and no table (those stay in
// tests/golden/README.md). Its counts come from `virtual:about`'s `trust` (tools/trust/facts.mts reads the golden files at build
// time). No number is written here.
import { fill, group, word, type TrustTable } from "../../../tools/trust/wording.mts";
import { enTrust } from "../i18n/enTrust.ts";
import type { AboutData } from "./aboutData.svelte.ts";

/** The whole level. The words come from `table` (enTrust, or another language's). */
export function trustText(trust: AboutData["trust"], table: TrustTable = enTrust): string {
  const g = trust.golden;
  return fill(word(table, "trust.page"), { answers: group(g.answers), computed: group(g.computed), open: group(g.open) });
}
