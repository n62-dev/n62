// SPDX-License-Identifier: GPL-3.0-or-later
// R188 (docs/04 5.3): Shift + 4 lists the stored matrices after its fixed rows (the eight functions, then New at row 9,
// live since R190); picking one shows it in a grid of rows and columns, its values through the Home formatter, read
// from the engine. ▲ ▼ ◀ ▶ move the highlight, Esc closes the grid. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, matrixKey, open, sheet, sheetKey, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

async function store(page: Page, giac: string, name: string): Promise<void> {
  await page.evaluate((g) => window.n62.session.submit(g, g), giac);
  await page.waitForFunction((n) => window.n62.session.userNames.some((u) => u.name === n), name, { timeout: 20_000 });
}

const grid = (page: Page) => page.getByTestId("matrix-grid");
/** The highlighted cell as "row,column" (1-based). */
const active = (page: Page): Promise<string | null> => grid(page).locator('td[data-active="true"]').getAttribute("data-cell");

test("a stored matrix is listed after New, and its grid shows its values; the arrows move, Esc closes", async ({ page }) => {
  await store(page, "M:=[[1,2],[3,4]]", "M");
  await store(page, "k:=5", "k");
  await tap(page, ["shift", "d4"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Matrix");
  const rows = sheet(page).getByRole("menuitem");
  await expect(rows).toHaveCount(10); // the eight functions, New, M (k holds a number: not listed)
  await expect(rows.nth(8)).toHaveAttribute("aria-label", /^9 New/);
  await expect(rows.nth(8)).not.toHaveAttribute("aria-disabled", "true"); // R190: New is live
  await expect(rows.nth(9)).toHaveAttribute("aria-label", /^0 M/);
  await expect(sheet(page).locator('[data-id="matrix:k"]')).toHaveCount(0);

  await sheetKey(page, ["d0"]); // key 0 picks the first stored matrix
  await expect(grid(page)).toBeVisible();
  await expect(grid(page).locator("tbody tr")).toHaveCount(2);
  const cells = grid(page).locator("td[data-cell]");
  await expect(cells).toHaveCount(4);
  expect(await cells.evaluateAll((els) => els.map((e) => e.getAttribute("data-text")))).toEqual(["1", "2", "3", "4"]);

  // the arrows of the on-screen keypad (the phone's path) and of a hardware keyboard move the highlight
  await expect.poll(() => active(page)).toBe("1,1");
  await tap(page, ["down"]);
  await expect.poll(() => active(page)).toBe("2,1");
  await tap(page, ["right"]);
  await expect.poll(() => active(page)).toBe("2,2");
  await sheetKey(page, ["up"]);
  await expect.poll(() => active(page)).toBe("1,2");
  await sheetKey(page, ["left"]);
  await expect.poll(() => active(page)).toBe("1,1");
  await sheetKey(page, ["left"]); // at the edge it stays
  await expect.poll(() => active(page)).toBe("1,1");

  await tap(page, ["esc"]);
  await expect(grid(page)).toBeHidden();
});

test("the grid's numbers go through the Home formatter (the decimal comma)", async ({ page }) => {
  await store(page, "N:=[[1.5,2],[3,4.25]]", "N");
  await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  await matrixKey(page, "matrix:N", "d0");
  const cells = grid(page).locator("td[data-cell]");
  await expect(cells).toHaveCount(4);
  expect(await cells.evaluateAll((els) => els.map((e) => e.getAttribute("data-text")))).toEqual(["1,5", "2", "3", "4,25"]);
});

test("a value shown rounded keeps Home's ≈ (fix round 1: 1/3 showed 0.333333333333 with no mark)", async ({ page }) => {
  await store(page, "M:=[[1/3,2],[3,4]]", "M");
  await matrixKey(page, "matrix:M", "d0");
  const cells = grid(page).locator("td[data-cell]");
  await expect(cells).toHaveCount(4);
  expect(await cells.evaluateAll((els) => els.map((e) => e.getAttribute("data-text")))).toEqual(["0.333333333333", "2", "3", "4"]);
  await expect(grid(page).locator('td[data-cell="1,1"] [data-testid="mark"]')).toHaveText("≈");
  await expect(grid(page).locator('td[data-cell="1,2"] [data-testid="mark"]')).toHaveCount(0); // an exact integer: no mark
});

test("a matrix that holds a symbol: its numbers in the app's digits (Digits 4) with Home's marks, read through the bridge", async ({ page }) => {
  await store(page, "S:=[[x,1.23456789012],[evalf(sqrt(2)),y]]", "S");
  await page.evaluate(() => window.n62.session.setDigits(4));
  await matrixKey(page, "matrix:S", "d0");
  const cells = grid(page).locator("td[data-cell]");
  await expect(cells).toHaveCount(4);
  // 1.23456789012 is read as the exact rational it typed (≈ when rounded); evalf's float beside a symbol is unchecked (⚠)
  expect(await cells.evaluateAll((els) => els.map((e) => [e.getAttribute("data-text"), e.querySelector('[data-testid="mark"]')?.textContent?.trim() ?? ""]))).toEqual([
    ["x", ""],
    ["1.235", "≈"],
    ["1.414", "⚠"],
    ["y", ""],
  ]);
});

test("with no matrix stored there is no matrix row", async ({ page }) => {
  await store(page, "k:=5", "k");
  await tap(page, ["shift", "d4"]);
  const rows = sheet(page).getByRole("menuitem");
  await expect(rows).toHaveCount(9);
  await expect(rows.nth(8)).toHaveAttribute("aria-label", /^9 New/);
  await expect(sheet(page).locator('[data-id^="matrix:"]:not([data-id="matrix:new"])')).toHaveCount(0);
});

// G937: a matrix with a trig cell can be edited in DEG. Values: mpmath, cos 40° = 0.766044443119, sin 40° = 0.642787609687,
// cos 40 rad = -0.666938061652, sin 40 rad = 0.745113160479.
const C40 = "0.766044443119";
const S40 = "0.642787609687";

const cellAt = (page: Page, rc: string) => grid(page).locator(`td[data-cell="${rc}"]`);
const texts = (page: Page): Promise<(string | null)[]> => grid(page).locator("td[data-cell]").evaluateAll((els) => els.map((e) => e.getAttribute("data-text")));
const angle = (page: Page, a: "rad" | "deg"): Promise<void> => page.evaluate((a) => window.n62.session.setAngle(a), a);
const lastLatex = (page: Page): Promise<string> => page.evaluate(() => window.n62.session.items.at(-1)?.latex ?? "");

/** Sends `latex` through the parser (as Enter does) and waits for its row; the row's text. */
async function line(page: Page, latex: string): Promise<string> {
  const n = await page.evaluate(() => window.n62.session.items.length);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await page.waitForFunction((n) => window.n62.session.items.length > n && window.n62.session.items.at(-1)?.status !== "pending", n, { timeout: 20_000 });
  return page.evaluate(() => window.n62.session.items.at(-1)?.text ?? "");
}

/** Types the cell's keys and Enter, and waits for the edit to end. */
async function typeCell(page: Page, ids: string[]): Promise<void> {
  await tap(page, [...ids, "enter"]);
  await expect(page.getByTestId("matrix-refusal")).toHaveCount(0);
  await expect(grid(page).locator('td[data-editing="true"]')).toHaveCount(0);
}

test("DEG: a rotation matrix typed into a new matrix, then a column added", async ({ page }) => {
  await angle(page, "deg");
  await tap(page, ["shift", "d4"]);
  await sheetKey(page, ["d9"]);
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
  await typeCell(page, ["cos", "d4", "d0"]);
  await tap(page, ["right"]);
  await typeCell(page, ["neg", "sin", "d4", "d0"]);
  await tap(page, ["down", "left"]);
  await typeCell(page, ["sin", "d4", "d0"]);
  await tap(page, ["right"]);
  await typeCell(page, ["cos", "d4", "d0"]);
  await expect.poll(() => texts(page)).toEqual([C40, `-${S40}`, S40, C40]);
  await tap(page, ["@menu", "d2"]);
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(6);
  await expect.poll(() => texts(page)).toEqual([C40, `-${S40}`, "0", S40, C40, "0"]);
  await expect(page.getByTestId("matrix-refusal")).toHaveCount(0);
  // the row reads the elements as the row draws them, and its recall gives the same matrix
  const row = await lastLatex(page);
  expect(row).not.toContain("\\pi");
  await tap(page, ["esc", "esc"]);
  await line(page, row);
  await matrixKey(page, "matrix:A", "d0");
  await expect.poll(() => texts(page)).toEqual([C40, `-${S40}`, "0", S40, C40, "0"]);
});

test("a matrix stored in RAD is edited in DEG: its untouched cells keep their values", async ({ page }) => {
  await angle(page, "rad");
  await line(page, "R:=\\begin{pmatrix}\\cos\\left(40\\right)&0\\\\\\sin\\left(40\\right)&1\\end{pmatrix}");
  await angle(page, "deg");
  await matrixKey(page, "matrix:R", "d0");
  const values = ["-0.666938061652", "0", "0.745113160479", "9"];
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
  await tap(page, ["down", "right"]);
  await typeCell(page, ["d9"]);
  await expect.poll(() => texts(page)).toEqual(values);
  const row = await lastLatex(page);
  await tap(page, ["esc", "esc"]);
  await line(page, row); // a recall in DEG reads the same values
  await angle(page, "rad");
  await matrixKey(page, "matrix:R", "d0");
  await expect.poll(() => texts(page)).toEqual(values);
});

test("a matrix of x stored in RAD is edited in DEG, its row reading back in another form", async ({ page }) => {
  await angle(page, "rad");
  await line(page, "S:=\\begin{pmatrix}\\sin\\left(x\\right)&\\arctan\\left(x\\right)&1\\end{pmatrix}");
  await angle(page, "deg");
  await matrixKey(page, "matrix:S", "d0");
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(3);
  await tap(page, ["right", "right"]);
  await typeCell(page, ["d9"]);
  await tap(page, ["esc", "esc"]);
  await angle(page, "rad");
  expect(await line(page, "S")).toBe("[[sin(x),atan(x),9]]");
});

test("DEG: a cell of x is drawn as its row draws it, and an edit beside it keeps it", async ({ page }) => {
  await angle(page, "deg");
  await line(page, "T:=\\begin{pmatrix}\\tan\\left(x\\right)&1\\\\\\arcsin\\left(x\\right)&\\sin\\left(x+1\\right)\\end{pmatrix}");
  expect(await line(page, "T")).toBe("[[tan(x),1],[asin(x),sin(x+1)]]");
  await matrixKey(page, "matrix:T", "d0");
  await expect.poll(() => texts(page)).toEqual(["tan(x)", "1", "asin(x)", "sin(x+1)"]);
  await tap(page, ["right"]);
  await typeCell(page, ["d2"]);
  await expect.poll(() => texts(page)).toEqual(["tan(x)", "2", "asin(x)", "sin(x+1)"]);
  await tap(page, ["esc"]);
  expect(await line(page, "T")).toBe("[[tan(x),2],[asin(x),sin(x+1)]]");
});

test("control, DEG: exact, decimal, complex and letter cells are kept", async ({ page }) => {
  await angle(page, "deg");
  await page.evaluate(() => window.n62.session.setView("cas"));
  await store(page, "K:=[[1/3,evalf(sqrt(2)),3+4*i,x]]", "K");
  const was = await line(page, "K");
  await page.evaluate(() => window.n62.session.setView("home"));
  await matrixKey(page, "matrix:K", "d0");
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
  const before = await texts(page);
  await tap(page, ["@menu", "d2"]);
  await expect.poll(() => texts(page)).toEqual([...before, "0"]);
  await tap(page, ["@menu", "d4"]); // the column under the highlight (1,1): 1/3 goes
  await expect.poll(() => texts(page)).toEqual([...before.slice(1), "0"]);
  await tap(page, ["esc"]);
  await page.evaluate(() => window.n62.session.setView("cas"));
  expect(await line(page, "K")).toBe(was.replace("1/3,", "").replace("]]", ",0]]"));
});

test("an element the line reads as another value (Γ(x), read as γ·x) still refuses the write", async ({ page }) => {
  await angle(page, "deg");
  await page.evaluate(() => window.n62.session.setView("cas"));
  await store(page, "G:=[[gamma(x),1]]", "G");
  await page.evaluate(() => window.n62.session.setView("home"));
  await matrixKey(page, "matrix:G", "d0");
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(2);
  const n = await page.evaluate(() => window.n62.session.items.length);
  await tap(page, ["right", "d2", "enter"]);
  await expect(page.getByTestId("matrix-refusal")).toHaveText("This matrix holds an element the line cannot write back");
  expect(await page.evaluate(() => window.n62.session.items.length)).toBe(n);
});

for (const a of ["rad", "deg"] as const) {
  test(`${a}: a cell 0^0 is refused in Home's words, and nothing is sent`, async ({ page }) => {
    await angle(page, a);
    await store(page, "M:=[[1,2],[3,4]]", "M");
    await matrixKey(page, "matrix:M", "d0");
    await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
    const n = await page.evaluate(() => window.n62.session.items.length);
    await tap(page, ["d0", "pow", "d0", "enter"]);
    await expect(page.getByTestId("matrix-refusal")).toHaveText("No value found");
    expect(await page.evaluate(() => window.n62.session.items.length)).toBe(n);
    await tap(page, ["esc"]);
    await expect.poll(() => texts(page)).toEqual(["1", "2", "3", "4"]);
  });
}

test("a tap on a cell moves the highlight there; a half-typed cell is entered first", async ({ page }) => {
  await store(page, "M:=[[1,2],[3,4]]", "M");
  await matrixKey(page, "matrix:M", "d0");
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
  await cellAt(page, "2,2").tap();
  await expect.poll(() => active(page)).toBe("2,2");
  await typeCell(page, ["d9"]);
  await expect.poll(() => texts(page)).toEqual(["1", "2", "3", "9"]);
  // half-typed in (2,2), a tap on (1,1): 7 goes into (2,2), then (1,1) is highlighted and typed into
  await tap(page, ["d7"]);
  await cellAt(page, "1,1").tap();
  await expect.poll(() => texts(page)).toEqual(["1", "2", "3", "7"]);
  await expect.poll(() => active(page)).toBe("1,1");
  await expect(grid(page).locator('td[data-editing="true"]')).toHaveCount(0);
  await typeCell(page, ["d5"]);
  await expect.poll(() => texts(page)).toEqual(["5", "2", "3", "7"]);
});

test("a tap away from a cell the parser refuses keeps the highlight and shows why", async ({ page }) => {
  await store(page, "M:=[[1,2],[3,4]]", "M");
  await matrixKey(page, "matrix:M", "d0");
  await expect(grid(page).locator("td[data-cell]")).toHaveCount(4);
  await tap(page, ["d1", "add"]);
  await cellAt(page, "2,2").tap();
  await expect(page.getByTestId("matrix-refusal")).not.toBeEmpty();
  await expect.poll(() => active(page)).toBe("1,1");
  expect(await entryValue(page)).not.toBe("");
  await expect.poll(() => texts(page)).toEqual(["1", "2", "3", "4"]);
});
