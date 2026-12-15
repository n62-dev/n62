// SPDX-License-Identifier: GPL-3.0-or-later
// Probe (night review 2026-12-08, fh-1): what Paste makes of readings copied from a spreadsheet (a column, a row) and
// of the same readings in the list form Copy writes. Read-only.
//   env -C <review>/app npx tsx <this>
import { parsePastedNumber } from "../../../app/src/clipboard/paste.ts";

const cases: [string, string][] = [
  ["one number", "9.81"],
  ["column, LF", "9.81\n9.79\n9.83"],
  ["column, CRLF + trailing", "9.81\r\n9.79\r\n9.83\r\n"],
  ["row, tabs", "9.81\t9.79\t9.83"],
  ["braces (Copy's list)", "{9.81,9.79,9.83}"],
  ["bare commas", "9.81, 9.79, 9.83"],
  ["one cell + trailing newline", "9.81\n"],
];
for (const [label, text] of cases) {
  const r = parsePastedNumber(text);
  console.log(`${label.padEnd(28)} ${JSON.stringify(text).padEnd(26)} -> ${r ? r.latex : "null (refused)"}`);
}
