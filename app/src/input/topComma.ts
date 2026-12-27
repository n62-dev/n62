// SPDX-License-Identifier: GPL-3.0-or-later
// R995, R1067: the refusal of a separator at the top of the line, where no call or list holds it, so the parser says the
// rule, not "unexpected token at ','". A comma is `3,5`, typed for 3.5 under the point setting (a continental habit, and
// the number pad's `,` before R995): the message says where the decimal mark is set. A `;` comes from the , key under the
// comma setting and from Alpha + + under either, so its message names no setting. Kept apart from parse.ts (the 800-line rule).
import { parseError } from "../i18n/enParser.ts";
import type { Tok } from "./tokenize.ts";

/** A token the parser cannot take at the top of the line (the first it left after the whole line, or the line's first): a
 *  comma or a `;` is refused with its rule; any other token returns, and the caller refuses it as before. The parser
 *  reads no setting (R57f1): under the comma setting the line's mark is `{,}` and the , key types `;`, so a bare comma
 *  comes from the point setting. */
export function refuseTopSeparator(t: Tok | undefined): void {
  if (t?.t === "ch" && t.v === ",") throw parseError("parse.topComma");
  if (t?.t === "ch" && t.v === ";") throw parseError("parse.topSemicolon");
}
