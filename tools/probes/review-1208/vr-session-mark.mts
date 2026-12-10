// SPDX-License-Identifier: GPL-3.0-or-later
// vr probe (night review 2026-12-08): Share session (clipboard/text.ts sessionText) marks a finished row with no `value`
// by copyMark, which returns undefined there, and markText writes "=" for undefined. A CAS row with a float in a symbolic
// result (casItem: approximate, facts exact false, no value) or a Home/CAS list of floats (no value, items facts) would read
// "=" in the shared text while rowMark (the other exports) and the screen mark it otherwise.
// Run: env -C <worktree>/app npx tsx <this file>
import { casItem } from "../../../app/src/state/resultItem.ts";
import { sessionText, sessionCsv, copyMark, type CopySource } from "../../../app/src/clipboard/text.ts";
import type { DisplayContext } from "../../../app/src/state/displayMode.ts";

const CTX: DisplayContext = { format: "std", digits: 12, fixDecimals: 4, angle: "rad" };
// CAS `x+1/2.0` → Giac `x+0.5`: a symbolic result with a float, approximate (casItem's G27 branch)
const r = casItem({ ok: true, text: "x+0.5", approximate: true, facts: { exact: false, reliableDigits: null } as never }, false);
const item = { view: "cas", latex: "x+\\frac{1}{2.0}", status: "done", text: "x+0.5", resultLatex: "x+0.5", ...r } as unknown as CopySource;
console.log("item fields:", JSON.stringify({ approximate: r.approximate, facts: r.facts, full: r.full, fullExact: r.fullExact, value: r.value }));
console.log("copyMark:", JSON.stringify(copyMark(item, CTX)));
console.log("sessionText:", JSON.stringify(sessionText([item], {}, CTX)));
try {
  console.log("sessionCsv:", JSON.stringify(sessionCsv([item], {}, CTX)));
} catch (e) {
  console.log("sessionCsv threw", String(e));
}
