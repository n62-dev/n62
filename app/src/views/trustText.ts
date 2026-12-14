// SPDX-License-Identifier: GPL-3.0-or-later
// R174: the text of Settings › Help and about › Why trust it. Every number and every trap comes from `virtual:about`'s `trust`
// (tools/trust/facts.mts reads the golden files and the patch table at build time); the three sentences are A93's, word for
// word, from tools/trust/wording.mts, the same function tests/golden/README.md's block is generated with. No number is written here.
import { trapShown, trapWord, trustSentences, word, type ShownStyle, type TrustTable } from "../../../tools/trust/wording.mts";
import { enTrust } from "../i18n/enTrust.ts";
import type { AboutData } from "./aboutData.svelte.ts";

type Trust = AboutData["trust"];

/** The three sentences as the page shows them: tests/golden/README.md's, with the patch sentence's date from the data. */
function trustParagraphs(trust: Trust, table: TrustTable = enTrust): string {
  return trustSentences(trust, trust.patches.authorDate, table);
}

/** What N62 shows for a trap: tools/trust/wording.mts's rule, the one the markdown table uses, with the level's curly quotes. */
function shown(trap: Trust["traps"][number], table: TrustTable): string {
  const style: ShownStyle = { refused: word(table, "trust.refused"), open: "“", close: "”" };
  return trapShown(trap.mark, trap.expect, style);
}

/** A trap as four lines, its number first (the caption says "trap 1"). A label is markdown in the table (backticks); the level is plain text. */
function trapLines(trap: Trust["traps"][number], i: number, table: TrustTable): string {
  return [
    `${i + 1}. ${trapWord(table, trap.id, "label").replace(/`/g, "")}`,
    `${word(table, "trust.n62")}: ${shown(trap, table)}`,
    `${word(table, "trust.true")}: ${trap.truth || trapWord(table, trap.id, "truth")}`,
    `${word(table, "trust.double")}: ${trapWord(table, trap.id, "double")}`,
  ].join("\n");
}

/** The whole level: the sentences, the traps, the caption. The words come from `table` (enTrust, or another language's). */
export function trustText(trust: Trust, table: TrustTable = enTrust): string {
  return [trustParagraphs(trust, table), word(table, "trust.traps"), ...trust.traps.map((t, i) => trapLines(t, i, table)), word(table, "trust.note")].join("\n\n");
}
