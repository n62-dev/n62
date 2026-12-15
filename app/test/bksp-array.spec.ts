// SPDX-License-Identifier: GPL-3.0-or-later
// R26g (bug F20), R944: ⌫ and Del at the 2×2 matrix, the row and column vectors and piecewise. MathLive keeps such a table as
// one atom whose cells are its branches, in reading order, each from its empty sentinel one level deeper; piecewise's
// condition cells start with the letters of `\text{if }`. Its own delete removes the □ of an emptied cell (a cell with
// nothing in it) and then nothing more, does nothing at the start of a cell, and deletes a filled table whole from right
// after it. The rule (decisions.md "⌫ and Del keep a template whole", points 2-4, and R944's rule 3): every cell is a box
// and none is the main one. An emptied cell keeps its □; ⌫ at the start of a cell or in an empty one (Del: at its end)
// removes an empty table, and selects a filled one first (the next ⌫ deletes it); ⌫ right after a table (rule 2, R945)
// deletes the last leaf of its last cell in the same press. A row is never removed: the table keeps its shape (the brief's
// default). By keys; the palette cells by the key path (`run`), as the Tmpl palette inserts them. Expected lines
// derived from the rule.
import { expect, test, type Page } from "@playwright/test";
import { bksp, entryValue, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page);
});

const PH = "\\placeholder{}";
const MATRIX = "\\begin{pmatrix}#? & #?\\\\ #? & #?\\end{pmatrix}";
const ROW = "\\begin{pmatrix}#? & #?\\end{pmatrix}";
const COL = "\\begin{pmatrix}#?\\\\ #?\\end{pmatrix}";
const CASES = "\\begin{cases}#? & \\text{if }#?\\\\ #? & \\text{if }#?\\end{cases}";
const IF = "\\text{if }";
const m22 = (a: string, b: string, c: string, d: string): string => `\\begin{pmatrix}${a} & ${b}\\\\ ${c} & ${d}\\end{pmatrix}`;
const cases = (a: string, b: string, c: string, d: string): string =>
  `\\begin{cases}${a} & ${IF}${b}\\\\ ${c} & ${IF}${d}\\end{cases}`;

async function del(page: Page): Promise<string> {
  await tap(page, ["shift", "bksp"]);
  return entryValue(page);
}
/** A Tmpl palette cell, by the key path (`run`), as the palette inserts it. */
const insert = (page: Page, latex: string): Promise<void> =>
  page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), latex);
/** A MathLive command by the key path (the grid's way to reach the line's ends). */
const cmd = (page: Page, name: string): Promise<void> =>
  page.evaluate((n) => window.n62.entry.run({ kind: "cmd", name: n }), name);
/** The selected LaTeX, or "" when the selection is collapsed. */
const selected = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const mf = window.n62.entry.field;
    return !mf || mf.selectionIsCollapsed ? "" : mf.getValue(mf.selection, "latex");
  });
/** 5, then the matrix filled with 1 2 3 4 by keys (▶ goes to the next cell). */
async function filledMatrix(page: Page): Promise<string> {
  await tap(page, ["d5"]);
  await insert(page, MATRIX);
  await tap(page, ["d1", "right", "d2", "right", "d3", "right", "d4"]);
  const line = `5${m22("1", "2", "3", "4")}`;
  expect(await entryValue(page)).toBe(line);
  return line;
}

// ---- an empty table goes in one ⌫ (point 4) ----------------------------------------------------------------------------
for (const [name, latex] of [["the 2×2 matrix", MATRIX], ["the row vector", ROW], ["the column vector", COL], ["piecewise", CASES]] as const) {
  test(`${name} on an empty line, then ⌫ empties the line`, async ({ page }) => {
    await insert(page, latex);
    expect(await bksp(page)).toBe("");
  });

  test(`5 ${name}, then ⌫ ⌫: the table goes whole, then the 5`, async ({ page }) => {
    await tap(page, ["d5"]);
    await insert(page, latex);
    expect(await bksp(page)).toBe("5");
    expect(await bksp(page)).toBe("");
  });

  test(`5 ${name}, Del from right before it: the first cell is empty, so the empty table goes in the same press`, async ({ page }) => {
    await tap(page, ["d5"]);
    await insert(page, latex);
    const line = await entryValue(page);
    await page.evaluate(() => {
      if (window.n62.entry.field) window.n62.entry.field.position = 1; // right after the 5
    });
    expect(line).not.toBe("5");
    // R945: right before the table Del acts at the start of its first cell, which is empty: no cell holds a value, so the table goes (rule 3)
    expect(await del(page)).toBe("5");
    expect(await selected(page)).toBe("");
  });
}

// ---- an emptied cell keeps its □ (point 2) -----------------------------------------------------------------------------
test("matrix, 2, ⌫: the cell shows □ again, and the next ⌫ removes the empty matrix", async ({ page }) => {
  await insert(page, MATRIX);
  await tap(page, ["d2"]);
  expect(await bksp(page)).toBe(m22(PH, PH, PH, PH));
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

test("matrix, ▶ 7, ⌫: the second cell shows □, the next ⌫ removes the matrix (no cell holds a value)", async ({ page }) => {
  await insert(page, MATRIX);
  await tap(page, ["right", "d7"]);
  expect(await bksp(page)).toBe(m22(PH, PH, PH, PH));
  expect(await selected(page)).toBe(PH);
  expect(await bksp(page)).toBe("");
});

// ---- ⌫ at the start of a cell: an empty table goes, a filled one is selected (rule 3) --------------------------------------
test("matrix, ▶ 2 3 ◀ ◀ ⌫: the matrix is selected (the cell holds a value), the next ⌫ deletes it", async ({ page }) => {
  await insert(page, MATRIX);
  await tap(page, ["right", "d2", "d3", "left", "left"]);
  const line = m22(PH, "23", PH, PH);
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await bksp(page)).toBe("");
});

test("matrix, 1 ▶ 2 ▶ 3: ⌫ at the start of the second row selects the matrix, and no row is removed", async ({ page }) => {
  await insert(page, MATRIX);
  await tap(page, ["d1", "right", "d2", "right", "d3", "left"]);
  const line = m22("1", "2", "3", PH);
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await bksp(page)).toBe("");
});

test("piecewise: ⌫ at the start of a condition selects the table; the if never goes alone", async ({ page }) => {
  await insert(page, CASES);
  await tap(page, ["x", "right", "d0", "left"]);
  const line = cases("x", "0", PH, PH);
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await bksp(page)).toBe("");
});

test("piecewise: Del at the end of a value selects the table, the next Del deletes it", async ({ page }) => {
  await insert(page, CASES);
  await tap(page, ["x"]);
  const line = cases("x", PH, PH, PH);
  expect(await del(page)).toBe(line);
  expect(await selected(page)).toBe(line);
  expect(await del(page)).toBe("");
});

// ---- at the first cell: a filled table is selected first (point 4) ----------------------------------------------------
test("5 matrix 2 3 ◀ ◀ ⌫ selects the matrix, the next ⌫ deletes it, and the 5 stays", async ({ page }) => {
  await tap(page, ["d5"]);
  await insert(page, MATRIX);
  await tap(page, ["d2", "d3", "left", "left"]);
  const line = `5${m22("23", PH, PH, PH)}`;
  expect(await entryValue(page)).toBe(line);
  expect(await bksp(page)).toBe(line);
  expect(await selected(page)).toBe(m22("23", PH, PH, PH));
  expect(await bksp(page)).toBe("5");
});

// ---- ⌫ right after a table deletes the last leaf of its last cell (R945, rule 2) ------------------------------------------
test("5, a filled matrix, ⌫ from the end of the line deletes the last cell's 4 (□ shows, selected); the matrix stays", async ({ page }) => {
  await filledMatrix(page);
  await cmd(page, "moveToMathfieldEnd");
  expect(await bksp(page)).toBe(`5${m22("1", "2", "3", PH)}`);
  expect(await selected(page)).toBe(PH);
});

test("5, a filled matrix, Del from before it deletes the first cell's 1 (□ shows, selected); the matrix stays", async ({ page }) => {
  await filledMatrix(page);
  await cmd(page, "moveToMathfieldStart");
  await cmd(page, "moveToNextChar");
  expect(await del(page)).toBe(`5${m22(PH, "2", "3", "4")}`);
  expect(await selected(page)).toBe(PH);
});

test("5, a filled matrix: repeated ⌫ from the end: the last cell's 4 shows □, the matrix is selected and goes, then the 5 (point 8)", async ({ page }) => {
  await filledMatrix(page);
  await cmd(page, "moveToMathfieldEnd");
  const seen: string[] = [];
  for (let i = 0; i < 16 && (await entryValue(page)) !== ""; i++) seen.push(await bksp(page));
  expect(seen).toEqual([`5${m22("1", "2", "3", PH)}`, `5${m22("1", "2", "3", PH)}`, "5", ""]);
});
