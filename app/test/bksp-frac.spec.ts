// SPDX-License-Identifier: GPL-3.0-or-later
// R26e (bug F18), R944: ⌫ and Del at a fraction or a root. MathLive's own delete removes an emptied index or part (`\sqrt[3]{8}`
// minus the 3 is `\sqrt8`, and Enter computes √8), joins a fraction's parts at the start of the denominator (`5 ÷ 2 3
// ◀ ◀ ⌫` gave 523), leaves a root at the start of its index and deletes what stands before it, and deletes ∂ marks
// alone. The rule (decisions.md "⌫ and Del keep a template whole", points 2-4; R944's rule 3): an emptied box shows □; ⌫ at
// the start of a box (Del: its end) or in an empty one removes the template when no box but its main one (the numerator, the
// whole part, ⁿ√'s radicand) holds a value, keeping the main box's content, and selects the template first otherwise: the
// fraction too, nothing is joined. By keys; expected lines, selections and cursors derived from the rule.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";
const MIXED = "#@\\tfrac{#?}{#?}";
const DERIV = "\\frac{\\partial#0}{\\partial#?}";

async function del(page: Page): Promise<string> {
  await tap(page, ["shift", "bksp"]);
  return entryValue(page);
}
/** A Tmpl palette cell, by the key path (`run`), as the palette inserts it. */
const insert = (page: Page, latex: string): Promise<void> =>
  page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), latex);
/** The selected LaTeX, or "" when the selection is collapsed. */
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });
const position = (page: Page): Promise<number> => page.evaluate(() => window.n62.entry.field?.position ?? -1);

// ---- ⁿ√ -------------------------------------------------------------------------------------------------------------
test("ⁿ√ on an empty line, then ⌫ in the empty index empties the line", async ({ page }) => {
  await tap(page, ["shift", "pow"]);
  expect(await entryValue(page)).toBe(`\\sqrt[${PH}]{${PH}}`);
  expect(await bksp(page)).toBe("");
});

test("³√8 with the 3 deleted keeps the index □, and 4 typed there gives ⁴√8", async ({ page }) => {
  await tap(page, ["shift", "pow", "d3", "right", "d8", "left", "left"]);
  expect(await entryValue(page)).toBe("\\sqrt[3]{8}");
  expect(await bksp(page)).toBe(`\\sqrt[${PH}]{8}`);
  expect(await selected(page)).toBe(PH);
  await tap(page, ["d4"]);
  expect(await entryValue(page)).toBe("\\sqrt[4]{8}");
});

test("5 ⁿ√ 2 3 ◀ ◀ ⌫ selects the root, the next ⌫ deletes it, and the 5 stays", async ({ page }) => {
  await tap(page, ["d5", "shift", "pow", "d2", "d3", "left", "left"]);
  const line = `5\\sqrt[23]{${PH}}`;
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(`\\sqrt[23]{${PH}}`);
  expect(await bksp(page)).toBe("5");
  expect(await bksp(page)).toBe("");
});

test("⌫ at the start of ⁿ√'s radicand selects the root (the index holds a value), and a 1 then replaces it", async ({ page }) => {
  await tap(page, ["shift", "pow", "d3", "right", "d8", "left"]);
  expect(await bksp(page)).toBe("\\sqrt[3]{8}");
  expect(await selected(page)).toBe("\\sqrt[3]{8}");
  await tap(page, ["d1"]);
  expect(await entryValue(page)).toBe("1");
});

test("⁴√8 ⌫ from the end: into the radicand, □, then the root is selected and goes (the 4 is a value)", async ({ page }) => {
  await tap(page, ["shift", "pow", "d4", "right", "d8", "right"]);
  expect(await bksp(page)).toBe("\\sqrt[4]{8}"); // steps in
  expect(await position(page)).toBe(4);
  expect(await bksp(page)).toBe(`\\sqrt[4]{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe(`\\sqrt[4]{${PH}}`); // rule 3: the index holds a value
  expect(await selected(page)).toBe(`\\sqrt[4]{${PH}}`);
  expect(await bksp(page)).toBe("");
});

// ---- √ --------------------------------------------------------------------------------------------------------------
test("5 √ 2 3 ◀ ◀ ⌫ keeps the content, as a bracket does (F10): 523", async ({ page }) => {
  await tap(page, ["d5", "shift", "sq", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("523");
});

test("5 √ 2 ⌫ shows □ in the root, and ⌫ ⌫ then gives 5 and the empty line", async ({ page }) => {
  await tap(page, ["d5", "shift", "sq", "d2"]);
  expect(await bksp(page)).toBe(`5\\sqrt{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("5");
  expect(await bksp(page)).toBe("");
});

test("√ 2 then Del at the end of the root keeps the 2", async ({ page }) => {
  await tap(page, ["shift", "sq", "d2"]);
  expect(await del(page)).toBe("2");
});

// ---- fractions ------------------------------------------------------------------------------------------------------
// G2 item 47 (the owner's G2, 2026-10-15) joined the parts at the start of the denominator (5‸23); the owner, 2026-11-28
// (answer 3): no press glues two boxes, the fraction is selected first like any node, the G2 differs on purpose
test("5 ÷ 2 3 ◀ ◀ ⌫ selects the fraction, never the G2's join 5‸23; the next ⌫ deletes it", async ({ page }) => {
  await tap(page, ["d5", "div", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("\\frac{5}{23}");
  expect(await selected(page)).toBe("\\frac{5}{23}");
  expect(await position(page)).toBe(6);
  expect(await bksp(page)).toBe("");
});

test("÷ ▶ 2 3 ◀ ◀ ⌫ with an empty numerator: the denominator holds a value, so the fraction is selected", async ({ page }) => {
  await tap(page, ["div", "right", "d2", "d3", "left", "left"]);
  expect(await entryValue(page)).toBe(`\\frac{${PH}}{23}`);
  expect(await bksp(page)).toBe(`\\frac{${PH}}{23}`);
  expect(await selected(page)).toBe(`\\frac{${PH}}{23}`);
  expect(await bksp(page)).toBe("");
});

test("÷ inside a sum: 1 + 5 ÷ 2 3 ◀ ◀ ⌫ selects only the fraction, the next ⌫ leaves 1+", async ({ page }) => {
  await tap(page, ["d1", "add", "d5", "div", "d2", "d3", "left", "left"]);
  expect(await bksp(page)).toBe("1+\\frac{5}{23}");
  expect(await selected(page)).toBe("\\frac{5}{23}");
  expect(await bksp(page)).toBe("1+");
  expect(await position(page)).toBe(2);
});

for (const key of ["div", "frac"]) {
  test(`5 ${key} ⌫ gives 5 back: the key took the 5, the empty part goes with it`, async ({ page }) => {
    await tap(page, ["d5", key]);
    expect(await entryValue(page)).toBe(`\\frac{5}{${PH}}`);
    expect(await bksp(page)).toBe("5");
    expect(await position(page)).toBe(1);
  });
}

test("÷ ÷ on an empty line (a nested fraction), then ⌫ ⌫ empties the line through a □ numerator", async ({ page }) => {
  await tap(page, ["div", "div"]);
  expect(await entryValue(page)).toBe(`\\frac{\\frac{${PH}}{${PH}}}{${PH}}`);
  expect(await bksp(page)).toBe(`\\frac{${PH}}{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

test("2 + ÷ 2 ▶ 3 4 ◀ ◀ ◀ ◀ ⌫ at the start of the numerator selects the fraction, and the + stays", async ({ page }) => {
  await tap(page, ["d2", "add", "div", "d2", "right", "d3", "d4", "left", "left", "left", "left"]);
  const line = "2+\\frac{2}{34}";
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe("\\frac{2}{34}");
  expect(await bksp(page)).toBe("2+");
});

test("5/23 with the cursor at the end of the numerator, Del selects the fraction (the mirror of ⌫), the next Del deletes it", async ({ page }) => {
  await tap(page, ["d5", "div", "d2", "d3", "left", "left", "left"]);
  expect(await entryValue(page)).toBe("\\frac{5}{23}");
  expect(await position(page)).toBe(2);
  expect(await del(page)).toBe("\\frac{5}{23}");
  expect(await selected(page)).toBe("\\frac{5}{23}");
  expect(await del(page)).toBe("");
});

// review: a join of the parts' LaTeX with no separator ran a numerator ending in a control word into a letter (\pi + x
// gave \pix, one unknown command); no press joins now, so no line holds it
test("π ÷ x ◀ ⌫ selects π/x, the next ⌫ deletes it; no line holds the unknown command \\pix", async ({ page }) => {
  await tap(page, ["shift", "d3", "div", "x", "left"]);
  expect(await entryValue(page)).toBe("\\frac{\\pi}{x}");
  expect(await bksp(page)).toBe("\\frac{\\pi}{x}");
  expect(await selected(page)).toBe("\\frac{\\pi}{x}");
  expect(await bksp(page)).toBe("");
});

test("π ÷ x ◀ ◀ Del at the end of the numerator selects π/x (the mirror), the next Del deletes it", async ({ page }) => {
  await tap(page, ["shift", "d3", "div", "x", "left", "left"]);
  expect(await entryValue(page)).toBe("\\frac{\\pi}{x}");
  expect(await del(page)).toBe("\\frac{\\pi}{x}");
  expect(await selected(page)).toBe("\\frac{\\pi}{x}");
  expect(await del(page)).toBe("");
});

// ---- the mixed number -----------------------------------------------------------------------------------------------
test("the mixed number on an empty line, then ⌫ empties the line", async ({ page }) => {
  await insert(page, MIXED);
  expect(await entryValue(page)).toBe(`${PH}\\tfrac{${PH}}{${PH}}`);
  expect(await bksp(page)).toBe("");
});

test("5 mixed ⌫ gives 5 back", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, MIXED);
  expect(await bksp(page)).toBe("5");
});

test("5 mixed 2 3 ◀ ◀ ⌫ selects the mixed number (the numerator holds a value), the next ⌫ deletes it", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, MIXED);
  await tap(page, ["d2", "d3", "left", "left"]);
  const line = `5\\tfrac{23}{${PH}}`;
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await bksp(page)).toBe("");
});

test("5 mixed 2 3 ◀ ◀ ◀ ◀ ⌫ ⌫: the whole part's digit shows □ (a leaf), then the mixed number is selected and goes", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, MIXED);
  await tap(page, ["d2", "d3", "left", "left", "left"]);
  expect(await position(page)).toBe(1); // the end of the whole part
  expect(await bksp(page)).toBe(`${PH}\\tfrac{23}{${PH}}`);
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe(`${PH}\\tfrac{23}{${PH}}`);
  expect(await selected(page)).toBe(`${PH}\\tfrac{23}{${PH}}`);
  expect(await bksp(page)).toBe("");
});

// ---- ∂ --------------------------------------------------------------------------------------------------------------
test("∂ on an empty line, then ⌫ empties the line", async ({ page }) => {
  await insert(page, DERIV);
  expect(await bksp(page)).toBe("");
});

test("5 ∂ 2 3 ◀ ◀ ⌫ never deletes a ∂ alone: only the expression holds something, so it stays", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, DERIV);
  await tap(page, ["d2", "d3", "left", "left"]);
  expect(await entryValue(page)).toBe(`5\\frac{\\partial23}{\\partial${PH}}`);
  expect(await bksp(page)).toBe("523");
  expect(await position(page)).toBe(1);
});

test("∂ 2 ▶ x, then ⌫ to the empty line: the two ∂ marks go together", async ({ page }) => {
  await insert(page, DERIV);
  await tap(page, ["d2", "right"]);
  await page.evaluate(() => window.n62.entry.run({ kind: "type", text: "x" }));
  expect(await entryValue(page)).toBe("\\frac{\\partial2}{\\partial x}");
  const seen: string[] = [];
  for (let i = 0; i < 8 && (await entryValue(page)) !== ""; i++) seen.push(await bksp(page));
  expect(seen.at(-1)).toBe("");
  for (const l of seen) expect((l.match(/\\partial/g) ?? []).length % 2).toBe(0);
  // the x shows □, then ⌫ in the empty variable keeps the 2 (no value but the main box's): both marks go at once
  expect(seen).toEqual([`\\frac{\\partial2}{\\partial${PH}}`, "2", ""]);
});

// ---- a template that fills a fraction's part leaves its □ when it goes (point 2) ------------------------------------
for (const [keys, name, presses] of [
  [["paren"], "( )", 1],
  [["shift", "sq"], "√", 1],
  [["sq"], "x²", 2],
] as const) {
  test(`÷ ${name} on an empty line, then ⌫ leaves the numerator's □, and one more ⌫ empties the line`, async ({ page }) => {
    await tap(page, ["div", ...keys]);
    let line = "";
    for (let i = 0; i < presses; i++) line = await bksp(page);
    expect(line).toBe(`\\frac{${PH}}{${PH}}`);
    expect(await selected(page)).toBe(PH);
    expect(await bksp(page)).toBe("");
  });
}
