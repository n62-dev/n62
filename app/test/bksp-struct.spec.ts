// SPDX-License-Identifier: GPL-3.0-or-later
// R958: the structural ⌫ bugs the entry sweep found (F502, F503, F506 to F511; sandra's ⌫ report of 2026-12-02, section 5): each
// left a half template, lost a box or lost a value, wrong under any ⌫ model. Each case presses its shrunk key sequence (as the
// sweep's known row had it) through the sweep's runner (entrysweep/runner.ts: every check after every press, the G2 walk b6g, then
// ⇥ and ⌫ to the empty line, b4) and asks for no failure; then the same presses by hand, with the line each press must leave.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open } from "./helpers.ts";
import { pressOf, type Line } from "./entrysweep/gen.ts";
import { pressOn, reset, runnerOf, runSequence, type Runner } from "./entrysweep/runner.ts";

test.use({ viewport: { width: 412, height: 915 }, permissions: ["clipboard-read", "clipboard-write"] });

/** A known row's id: `<view> <entry>: <presses>`. */
function sequenceOf(id: string): { view: Line; entry: "textbook" | "line"; presses: ReturnType<typeof pressOf>[] } {
  const m = /^(\w+) (textbook|line): (.+)$/.exec(id);
  if (!m) throw new Error(`not an id: ${id}`);
  return { view: m[1] as Line, entry: m[2] as "textbook" | "line", presses: (m[3] as string).split(" ").map(pressOf) };
}

/** The sequence's presses on a fresh line; the line after each. */
async function lines(page: Page, id: string): Promise<string[]> {
  const s = sequenceOf(id);
  await reset(page, { ...s, clip: "" });
  const out: string[] = [];
  for (const p of s.presses) {
    await pressOn(page, p);
    out.push(await entryValue(page));
  }
  return out;
}

const PH = "\\placeholder{}";
const CARET = '\\char"5E ';
const ROWS: [string, string][] = [
  ["F502", "home line: sin pow bksp"],
  ["F502", "home line: ln pow bksp"],
  ["F502", "home line: shift+cos sq bksp"],
  ["F502", "home line: shift+cos pow bksp"],
  ["F502", "cas line: tmpl:dms pow bksp"],
  ["F502", "home line: shift+pow pow bksp"],
  ["F502", "home line: tmpl:logbase sq bksp"],
  ["F502", "cas line: shift+neg shift+enter d7 bksp pow bksp"],
  ["F503", "cas textbook: shift+space bksp"],
  ["F503", "home line: shift+space bksp"],
  ["F503", "home textbook: shift+space bksp"],
  ["F506", "cas line: shift+log shift+paren shift+bksp left shift+add bksp"],
  ["F506", "cas line: shift+div d2 bksp bksp log right shift+comma bksp"],
  ["F506", "home textbook: shift+div d8 alpha+x bksp"],
  ["F506", "home textbook: pow d3 shift+mul bksp"],
  ["F507", "cas textbook: paren right shift+paren bksp"],
  ["F508", "home textbook: pow pow bksp"],
  ["F508", "cas textbook: pow tmpl:dms bksp"],
  ["F508", "cas textbook: tmpl:dms shift+sq bksp add bksp"],
  ["F509", "cas line: tmpl:mixed tmpl:sum bksp"],
  ["F509", "home line: tmpl:mixed tmpl:product bksp"],
  ["F509", "home textbook: tmpl:mixed alpha+emark bksp"],
  ["F509", "solve textbook: tmpl:dms d7 bksp tmpl:sum bksp"],
  ["F510", "home line: tmpl:integral d6 d9 select select log"],
  ["F511", "cas textbook: shift+ln left tan bksp"],
  ["F511", "home textbook: shift+log left d6 shift+paren bksp"],
  ["F596", "home line: x pow d2 left left bksp"],
  ["F596", "function line: x sq left left bksp"],
  ["F596", "solve line: x pow d2 left left bksp"],
  ["F596", "home line: d1 add x pow d2 left left bksp"],
  ["F596", "home line: x pow d2 left left left shift+bksp"],
  ["F596", "home line: d2 pow d3 left left bksp"],
  ["F596", "home line: x pow left bksp"],
  ["F596", "home line: x pow d2 left left select bksp"],
  // (a base typed before a ^ that stood with none, then taken back)
  ["F596", "home line: d1 add sq left left x bksp"],
  ["F596", "home line: pow left d5 bksp"],
  // (a key into the base's □, taken back; an operator there; a ^ before an exponent that had its own)
  ["F596", "home line: x pow d2 left left bksp cos bksp"],
  ["F596", "home line: x pow d2 left left bksp sub bksp"],
  ["F596", "home line: d5 sq left left sq bksp"],
  ["F596", "home line: d8 sq left left bksp sq bksp"],
];

let r: Runner;
test.beforeEach(async ({ page }) => {
  await open(page);
  r = runnerOf(page);
});

for (const [bug, id] of ROWS) {
  test(`${bug}: the sweep finds nothing on ${id}`, async ({ page }) => {
    const s = sequenceOf(id);
    const hit = await runSequence(r, { id: `r958:${bug}`, ...s, clip: "" });
    const shown = process.env["STRUCT_PROBE"] !== undefined ? ` (lines: ${(await lines(page, id)).join(" | ")})` : "";
    expect(hit === null ? "" : `[${hit.check}] press ${hit.index}: ${hit.detail}; ${hit.before || "(empty)"} → ${hit.after || "(empty)"}${shown}`).toBe("");
  });
}

// ---- the rules, line by line: the line the last press leaves, derived from each rule ----------------------------------------
const LINES: [string, string, string][] = [
  ["F502 a ^ never stands without its base: ⌫ that empties the base takes it", "home line: sin pow bksp", `\\sin\\left(${PH}\\right)`],
  ["F502 an exponent after it makes a node with a value: selected first", "home line: shift+cos sq bksp", `\\arccos\\left(\\left(${PH}\\right)\\char"5E 2\\right)`],
  ["F502 ⁿ√'s index", "home line: shift+pow pow bksp", `\\sqrt[${PH}]{${PH}}`],
  ["F503 an empty subscript goes on one ⌫", "home textbook: shift+space bksp", ""],
  ["F506 the base box closes on its remaining atoms", "home textbook: shift+div d8 alpha+x bksp", "8^{-1}"],
  ["F507 ⌫ in ∥'s empty second box keeps the value", "cas textbook: paren right shift+paren bksp", `\\left(${PH}\\right)`],
  ["F508 a power typed on an empty base fills that box", "home textbook: pow pow", `\\left(${PH}^{${PH}}\\right)^{${PH}}`],
  ["F508 ⌫ removes only what was typed last", "home textbook: pow pow bksp", `\\left(${PH}\\right)^{${PH}}`],
  ["F508 ⌫ after + typed in DMS's degrees removes the +", "cas textbook: tmpl:dms shift+sq bksp add bksp", `${PH}\\degree${PH}\\prime${PH}\\doubleprime`],
  ["F509 ⌫ never removes a box of a template it did not empty", "home line: tmpl:mixed tmpl:product bksp", `${PH}\\tfrac{${PH}}{${PH}}`],
  ["F509 a letter in the whole part goes alone", "home textbook: tmpl:mixed alpha+emark bksp", `${PH}\\tfrac{${PH}}{${PH}}`],
  ["F510 a key on a selected ∫ takes all of it", "home line: tmpl:integral d6 d9 select select log", `\\log\\left(\\int_{69}^{${PH}}${PH}\\,\\mathrm{d}${PH}\\right)`],
  ["F511 ⌫ removes only the typed function", "cas textbook: shift+ln left tan bksp", `\\exponentialE^{${PH}}`],
  ["F511 (10ˣ, ∥)", "home textbook: shift+log left d6 shift+paren bksp", `106^{${PH}}`],
  ["F596 a one-line base ⌫ empties shows □ before its exponent", "home line: x pow d2 left left bksp", `${PH}${CARET}2`],
  ["F596 (x², Function)", "function line: x sq left left bksp", `${PH}${CARET}2`],
  ["F596 (Solve)", "solve line: x pow d2 left left bksp", `${PH}${CARET}2`],
  ["F596 (after +)", "home line: d1 add x pow d2 left left bksp", `1+${PH}${CARET}2`],
  ["F596 (Del)", "home line: x pow d2 left left left shift+bksp", `${PH}${CARET}2`],
  ["F596 (a number)", "home line: d2 pow d3 left left bksp", `${PH}${CARET}3`],
  ["F596 (Ans)", "home line: shift+add pow d2 left left bksp", `${PH}${CARET}2`],
  ["F596 (Select on the base)", "home line: x pow d2 left left select bksp", `${PH}${CARET}2`],
  ["F596 the next ⌫ selects the whole power", "home line: x pow d2 left left bksp bksp", `${PH}${CARET}2`],
  ["F596 and the one after deletes it", "home line: x pow d2 left left bksp bksp bksp", ""],
  ["F596 an empty ^ goes with its base", "home line: x pow left bksp", ""],
  ["F596 (in a bracket)", "home line: paren x pow left bksp", `\\left(${PH}\\right)`],
  ["F596 a longer base keeps its ^", "home line: d1 d2 pow d3 left left bksp", `1${CARET}3`],
  ["F596 a key into the □, taken back", "home line: x pow d2 left left bksp cos bksp", `${PH}${CARET}2`],
  ["F596 an operator there too", "home line: x pow d2 left left bksp sub bksp", `${PH}${CARET}2`],
  ["F596 x² into the □, taken back with its ^2", "home line: d8 sq left left bksp sq bksp", `${PH}${CARET}2`],
  ["F596 (after ∡)", "home line: d2 shift+mul x pow d2 left left bksp", `2\\mathbin{\\measuredangle}${PH}${CARET}2`],
  ["F596 (after AND)", "home line: x shift+d6 d6 x pow d2 left left bksp", `x\\operatorname{\\mathrm{AND}}${PH}${CARET}2`],
  ["F596 textbook unchanged", "home textbook: x pow d2 left left bksp", `${PH}^2`],
];
for (const [rule, id, line] of LINES) {
  test(`${rule}: ${id} leaves ${line || "(empty)"}`, async ({ page }) => {
    expect((await lines(page, id)).at(-1)).toBe(line);
  });
}

// ---- F510: a filled template goes in one ⌫ only after a press that selected it -------------------------------------------
/** The line and its selection's LaTeX after each press. */
async function shown(page: Page, id: string): Promise<[string, string][]> {
  const s = sequenceOf(id);
  await reset(page, { ...s, clip: "" });
  const out: [string, string][] = [];
  for (const p of s.presses) {
    await pressOn(page, p);
    out.push(await page.evaluate(() => {
      const mf = window.n62.entry.field;
      return [mf?.value ?? "", mf && !mf.selectionIsCollapsed ? mf.getValue(mf.selection, "latex") : ""] as [string, string];
    }));
  }
  return out;
}
const INT69 = `\\int_{69}^{${PH}}`;
for (const [what, id, body] of [
  ["an empty integrand", "home line: tmpl:integral d6 d9 select select bksp bksp", `${PH}\\,\\mathrm{d}${PH}`],
  ["x in the integrand", "home line: tmpl:integral right right x left left left d6 d9 select select bksp bksp", `x\\,\\mathrm{d}${PH}`],
] as const) {
  test(`F510: ⌫ on a Select that stopped on ∫'s bounds selects the whole ∫ (${what}), the next ⌫ deletes it`, async ({ page }) => {
    const all = await shown(page, id);
    if (process.env["STRUCT_PROBE"] !== undefined) console.log(all.map(([v, t]) => `${v} [${t}]`).join("\n"));
    const [first, second] = all.slice(-2) as [[string, string], [string, string]];
    expect(first).toEqual([`${INT69}${body}`, `${INT69}${body}`]);
    expect(second[0]).toBe("");
  });
}
