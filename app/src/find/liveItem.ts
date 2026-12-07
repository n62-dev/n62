// SPDX-License-Identifier: GPL-3.0-or-later
// A user's name as a Find live item (types.ts: kind `var` or `userfn`) and the LaTeX a pick puts on the line. No runes,
// so finder.ts (the Math key's Find, R508) uses it without Vars' sheet code (names.svelte.ts, which re-exports these).
import type { UserName } from "../engine/defs.ts";
import { isOwned, pairLatex } from "../engine/nameRegistry.ts";
import { parseText } from "../i18n/enParser.ts";
import { LETTER_NAMES } from "../engine/standIns.ts";
import { homeResultToLatex, typedName } from "../render/home.ts";
import { functionInsert } from "./rank.ts";
import type { FindItem } from "./types.ts";

/** A variable's name as the line takes it (R258; the store sheet types it after ▶, R281). R337: a stand-in e_ or i_ (R67)
 *  as the letter the keys type, which the parser reads back as the stand-in (`e_` itself would be e with an empty subscript).
 *  G393: a registry pair spelled differently (DeltaT ΔT) as its display's LaTeX (`\operatorname{\Delta T}`). */
export function nameLatex(name: string): string {
  const pair = pairLatex(name);
  if (pair !== null) return pair;
  if (Object.values(LETTER_NAMES).includes(name)) return typedName(name);
  const drawn = homeResultToLatex(name);
  return /^[A-Za-z](_[A-Za-z0-9]*)?$/.test(name) || drawn.startsWith("\\") ? drawn : `\\operatorname{${name.replace(/_/g, "\\_")}}`;
}

/** What an item inserts: a variable as the name the keys would type, a function as a call with the cursor in its
 *  argument, as `\operatorname` whatever the name's length: the parser reads it as a call and the box model as a name
 *  that owns its pair (R117: a one-letter `p\left(#0\right)` was a letter and a plain pair, so ⌫ left p3, p·3). R258: a
 *  value is drawn as one letter when the keys type it so (`A`, `x_1`, `k_B`, a Greek letter, which home.ts draws with a
 *  command); any other name (`rate`, `g0`, `beam_w`) goes in as `\operatorname{rate}`, one name, never r·a·t·e. */
export function insertOf(n: UserName): string {
  // R260f1: a function e_ or i_ (the letters' stand-ins, R67) goes in as the letter typed, `\operatorname{e}` as a
  // one-letter p; the parser reads it back as e_'s call while the session lists e_ as a function
  if (n.kind !== "var") return functionInsert(`fn:${Object.values(LETTER_NAMES).includes(n.name) ? typedName(n.name) : n.name}`);
  return nameLatex(n.name);
}

/** A name as a Find live item (types.ts: kind `var` or `userfn`). Its value text is searched too (`desc`). R260: titled
 *  as typed (`beta_` β, render/home.ts typedName), found by both; the stored name stays first, which a pick reads. */
export function liveItem(n: UserName): FindItem {
  const typed = typedName(n.name);
  // G394: a pair the start's re-check found Giac's own now says so in place of its value (it is refused on read)
  const desc = isOwned(n.name) ? parseText("parse.nowGiacOwn", { name: typed }) : (n.desc ?? n.preview);
  const names = typed === n.name ? [n.name] : [n.name, typed];
  return { id: `${n.kind === "fn" ? "userfn" : "var"}:${n.name}`, kind: n.kind === "fn" ? "userfn" : "var", names, title: typed, ...(desc ? { desc } : {}), tier: 0, insert: insertOf(n) };
}
