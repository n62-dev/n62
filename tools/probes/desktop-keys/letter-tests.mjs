// SPDX-License-Identifier: GPL-3.0-or-later
// Desktop keys note (sandra, 2026-12-12): the e2e files and calls that send a hardware LETTER (keyboard.type with a letter,
// keyboard.press of one letter, or a Shift/Alt chord on a letter) — the calls whose meaning keys mode would change if keys
// mode were on at a test's start. Also Escape presses and the round-pad taps. Read-only. Usage: node letter-tests.mjs <app/test>
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
const files = readdirSync(dir).filter((n) => n.endsWith(".spec.ts")).sort();
let typeCalls = 0, typeFiles = 0, chordCalls = 0, escFiles = 0, escCalls = 0, padMix = 0, kbFiles = 0;
for (const f of files) {
  const s = readFileSync(join(dir, f), "utf8");
  if (s.includes("page.keyboard")) kbFiles++;
  const t = [...s.matchAll(/keyboard\.(?:type\("([^"]*)"\)|press\("([A-Za-z])"\))/g)].filter((m) => /[A-Za-z]/.test(m[1] ?? m[2] ?? ""));
  if (t.length) { typeFiles++; typeCalls += t.length; }
  chordCalls += [...s.matchAll(/keyboard\.press\("(?:Alt|Shift)\+[A-Za-z]"\)/g)].length;
  const e = (s.match(/press\("Escape"\)/g) ?? []).length;
  if (e) { escFiles++; escCalls += e; }
  if (s.includes("page.keyboard") && /tap\(page, \[[^\]]*"(up|down|left|right)"/.test(s)) padMix++;
}
console.log(`spec files ${files.length}; with hardware keys ${kbFiles}`);
console.log(`letters typed: ${typeCalls} calls in ${typeFiles} files; Alt/Shift + letter presses: ${chordCalls}`);
console.log(`Escape: ${escCalls} presses in ${escFiles} files; hardware keys + round-pad taps: ${padMix} files`);
