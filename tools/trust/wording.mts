// SPDX-License-Identifier: GPL-3.0-or-later
// R174: the rules of A93's "Why trust it" words, with no node import, so the generator of tests/golden/README.md (facts.mts) and the in-app page
// (app/src/views/trustText.ts, from `virtual:about`'s `trust`) build the same sentences from the same counts. R372: the words are
// in app/src/i18n/enTrust.ts (a table with {name} placeholders for the counts); tests/golden/README.md says them in English.
import { enTrust } from "../../app/src/i18n/enTrust.ts";

/** A table of words: enTrust, or another language's. */
export type TrustTable = Readonly<Record<string, string>>;

/** The word of `key` in the table; a key a table lacks is shown as itself, so a gap is seen. */
export function word(table: TrustTable, key: string): string {
  return table[key] ?? key;
}

/** A sentence of the section: "golden", "patches" or "gate" (`trust.<name>` in the table). */
export function sentence(table: TrustTable, name: "golden" | "patches" | "gate"): string {
  return word(table, `trust.${name}`);
}

/** A trap's words: part is "label", "double" or "truth" (`trap.<id>.<part>` in the table). "" when the table has none. */
export function trapWord(table: TrustTable, id: string, part: "label" | "double" | "truth"): string {
  return table[`trap.${id}.${part}`] ?? "";
}

/** The template with each {name} replaced by its value. */
function fill(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? `{${k}}`);
}

/** The date of the author's source that the sentence names ("his 11 Dec 2026 source"); the one constant beside the Status column.
 *  `aboutTrust` carries it in `patches.authorDate` for the page. */
export const AUTHOR_SOURCE_DATE = "11 Dec 2026";

/** The counts the sentences read: facts.mts's `TrustFacts`, and `virtual:about`'s `trust`, both have them. */
export interface TrustCounts {
  readonly golden: {
    readonly answers: number;
    readonly open: number;
    readonly computed: number;
    readonly exact: number;
    readonly mpmath: number;
    readonly crossChecked: number;
    readonly handOrGuard: number;
  };
  readonly patches: {
    readonly total: number;
    readonly sent: number;
    readonly reported: number;
    readonly applied: number;
    readonly waiting: number;
    readonly notSent: number;
  };
}

/** 1966 → "1,966". */
export function group(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** The three paragraphs of the section's prose, separated by a blank line. */
export function trustSentences(f: TrustCounts, authorDate: string = AUTHOR_SOURCE_DATE, table: TrustTable = enTrust): string {
  const g = f.golden, p = f.patches;
  return [
    fill(sentence(table, "golden"), { answers: group(g.answers), open: group(g.open), computed: group(g.computed), mpmath: group(g.mpmath), exact: group(g.exact), crossChecked: group(g.crossChecked), handOrGuard: group(g.handOrGuard) }),
    fill(sentence(table, "patches"), { total: group(p.total), sent: group(p.sent), reported: group(p.reported), applied: group(p.applied), authorDate, waiting: group(p.waiting), notSent: group(p.notSent) }),
    sentence(table, "gate"),
  ].join("\n\n");
}

export const TRAP_CAPTION = "*The sign of the first double depends on the order the expression is evaluated in; the other doubles are what a plain IEEE double returns.*";

/** How a refusal is written: the word and the quote marks. The markdown table uses its own, the page the level's. */
export interface ShownStyle {
  readonly refused: string;
  readonly open: string;
  readonly close: string;
}
export const MARKDOWN_STYLE: ShownStyle = { refused: "refused", open: '"', close: '"' };

/** What N62 shows for a trap (R174f1): the golden row's mark and value; a row with no mark is a refusal and says so. One rule for
 *  the markdown table and the page, so a changed golden mark changes both. */
export function trapShown(mark: string, expect: string, style: ShownStyle = MARKDOWN_STYLE): string {
  return mark ? `${mark} ${expect}` : `${style.refused}: ${style.open}${expect}${style.close}`;
}
