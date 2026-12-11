// SPDX-License-Identifier: GPL-3.0-or-later
// R996: log takes one value and at most one base, the rule the parser (parse.ts func) and the three emitters (emit.ts,
// emit-js.ts, emit-js-complex.ts) share: log(8,2,5) or log₂(8,4) is refused, never cut to its first two arguments.
import { parseError } from "../i18n/enParser.ts";

/** Throws the parse error when a Log call holds more than a value and one base (`n` its arguments, a subscript base counted). */
export function assertLogArity(n: number): void {
  if (n > 2) throw parseError("parse.logArity");
}
