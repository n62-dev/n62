// SPDX-License-Identifier: GPL-3.0-or-later
// bu-probe (night review 2026-12-04): a row's frozen Ans (`ans.shown`, G642/R836) is stored as the screen drew it at Enter
// (session.svelte.ts:488 `this.display(src, true).latex`: decimal comma and digit groups applied), but read back with the
// decimal mark in force *now* (entry/macros.ts noGapsOf via clipboard/plaintext.ts entryText). A comma that was the
// decimal mark is read as a digit group after a switch to the point, and a comma that was a group as the decimal mark
// after a switch to the comma.
// R963: the snapshot is built as Session.submit builds it (Session.ansOf: the fixed form, point and no groups, stamped) and
// read back as the history, a hold and a screen reader read it (entry/ansForm.ts frozenInput in the mark of the moment).
// Run: env -C <review>/app npx tsx <this file>
const R = new URL("../../../../app/src", import.meta.url).pathname;
const { decimalFromString } = await import(`${R}/engine/format.ts`);
const { spokenAns } = await import(`${R}/entry/macros.ts`);
const { fixedShown, frozenInput } = await import(`${R}/entry/ansForm.ts`);
const { renderNumeric } = await import(`${R}/state/displayMode.ts`);
const { entryText } = await import(`${R}/clipboard/plaintext.ts`);
const { parsePastedNumber } = await import(`${R}/clipboard/paste.ts`);

const zero = decimalFromString("0")!;
const num = (s: string) => ({ value: { re: decimalFromString(s)!, im: zero }, facts: { exact: true, reliableDigits: null } });

function scenario(title: string, value: string, enterComma: boolean, groupSep: "thin" | "comma", laterComma: boolean) {
  // what Session.submit stores as the row's ans: Session.ansOf (a runes module, not loadable here) draws the source row with the
  // point and thin groups, whatever the settings of Enter's moment (`enterComma`, `groupSep`), and keeps it in the fixed form
  const point = { format: "std", digits: 12, fixDecimals: 4, angle: "rad", groupSep: "thin" };
  const ans = { value, exact: true, ...fixedShown(renderNumeric(num(value), undefined, point, true)!.latex) };
  const shown = `${ans.shown} (${ans.fixed}; Enter's mark ${enterComma ? "comma" : "point"}, groups ${groupSep}, play no part)`;
  const row = "\\ans\\cdot2";
  const drawn = frozenInput(row, ans, { decimalComma: laterComma, groupSep }); // what the history row draws (App.svelte)
  const copied = entryText(frozenInput(row, ans, { decimalComma: laterComma }), laterComma ? { decimalComma: true } : {}); // a hold (ClipActions)
  const pasted = parsePastedNumber(copied.replace(/·2$/, "").replace(/^\(|\)$/g, ""), laterComma ? { decimalComma: true } : {});
  const spoken = spokenAns(drawn, (v: string) => `Ans, ${v}`, laterComma);
  console.log(`${title}\n  Ans was ${value} (entered with ${enterComma ? "comma" : "point"}, groups ${groupSep}); now ${laterComma ? "comma" : "point"}`);
  console.log(`  stored shown: ${shown}\n  history draws: ${drawn}\n  Copy (hold on input): ${copied}\n  that number pasted back: ${pasted?.latex}\n  spoken: ${spoken}`);
}
scenario("A: decimal comma at Enter, point later", "12.345", true, "thin", false);
scenario("B: point + comma groups at Enter, decimal comma later", "12345", false, "comma", true);
scenario("C (control): no switch, comma", "12.345", true, "thin", true);
scenario("D (control): no switch, point + comma groups", "12345", false, "comma", false);
