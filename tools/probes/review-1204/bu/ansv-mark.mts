// bu-probe (night review 2026-12-04): a row's frozen Ans (`ans.shown`, G642/R836) is stored as the screen drew it at Enter
// (session.svelte.ts:488 `this.display(src, true).latex`: decimal comma and digit groups applied), but read back with the
// decimal mark in force *now* (entry/macros.ts noGapsOf via clipboard/plaintext.ts entryText). A comma that was the
// decimal mark is read as a digit group after a switch to the point, and a comma that was a group as the decimal mark
// after a switch to the comma.
// Run: env -C <review>/app npx tsx <this file>
const R = new URL("../../../../app/src", import.meta.url).pathname;
const { renderNumeric } = await import(`${R}/state/displayMode.ts`);
const { decimalFromString } = await import(`${R}/engine/format.ts`);
const { freezeAns, spokenAns } = await import(`${R}/entry/macros.ts`);
const { entryText } = await import(`${R}/clipboard/plaintext.ts`);
const { parsePastedNumber } = await import(`${R}/clipboard/paste.ts`);

const zero = decimalFromString("0")!;
const num = (s: string) => ({ value: { re: decimalFromString(s)!, im: zero }, facts: { exact: true, reliableDigits: null } });
const ctx = (comma: boolean, groupSep: "thin" | "comma") => ({ format: "std", digits: 12, fixDecimals: 4, angle: "rad", groupSep, ...(comma ? { decimalComma: true } : {}) });

function scenario(title: string, value: string, enterComma: boolean, groupSep: "thin" | "comma", laterComma: boolean) {
  // what Session.submit stores as ans.shown: display(src, true).latex = renderNumeric(..., grouped = true) for a Home row
  const shown = renderNumeric(num(value), undefined, ctx(enterComma, groupSep), true)!.latex;
  const row = "\\ans\\cdot2";
  const drawn = freezeAns(row, { shown }); // what the history row draws (and a hold copies)
  const copied = entryText(drawn, laterComma ? { decimalComma: true } : {}); // ClipActions' opts in point mode: no decimalComma
  const pasted = parsePastedNumber(copied.replace(/·2$/, "").replace(/^\(|\)$/g, ""), laterComma ? { decimalComma: true } : {});
  const spoken = spokenAns(drawn, (v: string) => `Ans, ${v}`, laterComma);
  console.log(`${title}\n  Ans was ${value} (entered with ${enterComma ? "comma" : "point"}, groups ${groupSep}); now ${laterComma ? "comma" : "point"}`);
  console.log(`  stored shown: ${shown}\n  history draws: ${drawn}\n  Copy (hold on input): ${copied}\n  that number pasted back: ${pasted?.latex}\n  spoken: ${spoken}`);
}
scenario("A: decimal comma at Enter, point later", "12.345", true, "thin", false);
scenario("B: point + comma groups at Enter, decimal comma later", "12345", false, "comma", true);
scenario("C (control): no switch, comma", "12.345", true, "thin", true);
scenario("D (control): no switch, point + comma groups", "12345", false, "comma", false);
