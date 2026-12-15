// SPDX-License-Identifier: GPL-3.0-or-later
// R995: the refusal of a comma at the top of the line (`3,5`, typed for 3.5 under the point setting: a continental habit,
// and the number pad's `,` before R995). A comma there separates nothing (no call or list holds it), so the parser says
// the rule and where the decimal mark is set, not "unexpected token at ','". Kept apart from parse.ts (the 800-line rule).
import { parseError } from "../i18n/enParser.ts";
import type { Tok } from "./tokenize.ts";

/** The token the parser left after the whole line: a comma is refused with the rule; any other token returns, and the
 *  caller refuses it as before. The parser reads no setting (R57f1): under the comma setting the line's mark is `{,}`
 *  and the , key types `;`, so a bare comma comes from the point setting. */
export function refuseTopComma(t: Tok | undefined): void {
  if (t?.t === "ch" && t.v === ",") throw parseError("parse.topComma");
}
