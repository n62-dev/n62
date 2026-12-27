// SPDX-License-Identifier: GPL-3.0-or-later
// R281 (sd-3, docs/archive/store-design.md design A; mockup docs/archive/mockups/store-2026-11.html): Store ▶ puts `value ▶` on
// the line and opens "Store in": the title shows the value with its mark, the letters A–Z with their values, then the
// other names. A tap on a free letter stores (the name and Enter: a history row); a tap on a filled one arms it and the
// second tap stores; any other press disarms. Typed letters (digits after a letter too) and Enter store the typed name;
// Esc leaves `value ▶` on the line. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, KEYSTORE, lastResult, open, tap } from "./helpers.ts";

const store = (page: Page) => page.getByTestId("store");
const cell = (page: Page, letter: string) => store(page).locator(`[data-id="name:${letter}"]`);
const done = (page: Page) => page.locator('[data-status="done"]');
const names = (page: Page) => page.evaluate(() => window.n62.session.userNames.map((u) => u.name).sort());

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

test("Shift + ᴇ after a result: Ans ▶ on the line, the title shows the value with its mark; a tap on a free letter stores", async ({ page }) => {
  await tap(page, ["d1", "div", "d3", "right", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["shift", "emark"]);
  await expect(store(page).getByTestId("sheet-title")).toHaveText("Store ≈ 0.333333333333 in");
  expect(await entryValue(page)).toBe("\\ans\\blacktriangleright");
  await expect(store(page).getByTestId("sheet-cells").getByRole("menuitem")).toHaveCount(26);
  await expect(cell(page, "A")).toHaveAttribute("data-active", "true"); // it opens on the first free letter
  await cell(page, "B").tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(2); // the one store path: the name, Enter, a history row
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.333333333333");
  expect(await names(page)).toEqual(["B"]);
  // the next Store ▶ shows B with its value and mark
  await tap(page, ["d2", "shift", "emark"]);
  await expect(cell(page, "B")).toContainText("≈ 0.333333333333");
});

test("a filled letter asks first: the first tap arms it (5 · again?), the second stores; any other press disarms", async ({ page }) => {
  await tap(page, ["d5", "shift", "emark", "alpha", "vars", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["d9", "shift", "emark"]);
  await cell(page, "A").tap();
  await expect(cell(page, "A")).toHaveAttribute("data-armed", "true");
  await expect(cell(page, "A")).toContainText("= 5 · again?"); // with its mark, as the cell's value line (principle 3)
  await expect(store(page).getByTestId("find-preview")).toHaveText("A = 5. Tap A again to replace it with 9");
  await expect(done(page)).toHaveCount(1); // nothing stored yet
  await tap(page, ["right"]); // another press: disarmed
  await expect(cell(page, "A")).toHaveAttribute("data-armed", "false");
  await cell(page, "A").tap();
  await expect(done(page)).toHaveCount(1);
  await cell(page, "A").tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(2);
  await tap(page, ["alpha", "vars", "add", "d0", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "9");
});

test("Shift + ᴇ (Store ▶) opens it for the picked row; Esc leaves value ▶ on the line", async ({ page }) => {
  await tap(page, ["d4", "enter", "d6", "enter"]);
  await expect(done(page)).toHaveCount(2);
  await page.locator('[data-testid="result"] .result').first().tap(); // picks the row of 4
  await tap(page, KEYSTORE);
  await expect(store(page).getByTestId("sheet-title")).toHaveText("Store = 4 in");
  await tap(page, ["esc"]);
  await expect(store(page)).toBeHidden();
  expect(await entryValue(page)).toContain("\\blacktriangleright");
  expect(await names(page)).toEqual([]);
});

test("typed letters filter and Enter stores the typed name, digits after a letter included (A1)", async ({ page }) => {
  await tap(page, ["d3", "shift", "emark", "alpha", "vars"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("A");
  await expect(store(page).getByTestId("sheet-cells").getByRole("menuitem")).toHaveCount(1); // only A is left
  await tap(page, ["d1"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("A1");
  await expect(store(page).getByTestId("find-preview")).toHaveText("A1 is free · Enter stores 3 in A1 · keep typing for a longer name");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["A1"]);
});

test("one of n62's own names typed in the sheet is refused: 7 ▶ sigfig says why and stores nothing (our sigfig stays)", async ({ page }) => {
  await tap(page, ["d7", "shift", "emark"]);
  await page.evaluate(() => window.n62.entry.focus()); // the field keeps focus while a sheet is open (hardware letters)
  await page.keyboard.type("sigfig");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("sigfig");
  await expect(store(page).getByTestId("find-preview")).toHaveText("sigfig is one of n62's own names"); // R804f1: the preview reads the refusal before Enter
  await tap(page, ["enter"]);
  await expect(page.getByText("sigfig is one of n62's own names")).toBeVisible();
  expect(await names(page)).toEqual([]); // nothing reached the engine: sigfig:=7 would replace our definition
});

test("G354: one of Giac's own names typed in the sheet is refused: 5 ▶ mean is a refusal row, not Giac's list, and stores nothing", async ({ page }) => {
  await tap(page, ["d5", "shift", "emark"]);
  await page.evaluate(() => window.n62.entry.focus()); // the field keeps focus while a sheet is open (hardware letters)
  await page.keyboard.type("mean");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("mean");
  await expect(store(page).getByTestId("find-preview")).toHaveText("mean is Giac's own name"); // F625
  await tap(page, ["enter"]);
  const refused = page.locator('[data-status="error"]');
  await expect(refused).toHaveCount(1);
  await expect(refused.last()).toContainText("mean is Giac's own name"); // R356: the parser's allocation refuses it first (T1), before G354's engine check
  await expect(refused.last()).not.toContainText("reserved word");
  expect(await names(page)).toEqual([]);
});

test("F625: QR, Giac's own, says so in the sheet before Enter; Q on the way is free; Enter refuses as before and stores nothing", async ({ page }) => {
  await tap(page, ["d5", "shift", "emark", "alpha", "alpha", "d7"]);
  const line = store(page).getByTestId("find-preview");
  await expect(line).toHaveText("Q is free · Enter stores 5 in Q · keep typing for a longer name");
  await tap(page, ["d8"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("QR");
  await expect(line).toHaveText("QR is Giac's own name");
  await tap(page, ["enter"]);
  const refused = page.locator('[data-status="error"]');
  await expect(refused).toHaveCount(1);
  await expect(refused.last()).toContainText("QR is Giac's own name");
  expect(await names(page)).toEqual([]);
});

test("F625: D and E, which Giac lets take a value, and a new name of two letters still read free", async ({ page }) => {
  await tap(page, ["d5", "shift", "emark"]);
  await page.evaluate(() => window.n62.entry.focus()); // the field keeps focus while a sheet is open (hardware letters)
  const line = store(page).getByTestId("find-preview");
  for (const typed of ["D", "E", "QX"]) {
    await page.keyboard.type(typed);
    await expect(line).toHaveText(`${typed} is free · Enter stores 5 in ${typed} · keep typing for a longer name`);
    for (let k = 0; k < typed.length; k++) await page.keyboard.press("Backspace");
  }
});

test("R281f1: a key that types no name after typed letters keeps them: 7 ▶ x, Shift + ␣, 0, Enter stores x_0 as before the sheet", async ({ page }) => {
  await tap(page, ["d7", "shift", "emark", "x"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("x");
  await tap(page, ["shift", "space"]); // _ types no name: the sheet closes, x goes on the line, then the _
  await expect(store(page)).toBeHidden();
  await tap(page, ["d0"]);
  expect(await entryValue(page)).toMatch(/x_\{?0\}?$/);
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["x", "shift", "space", "d0", "right", "add", "d1", "enter"]);
  await expect(done(page)).toHaveCount(2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "8");
});

// R301 (night review 2026-11-14, vr-3): a row stored onto a line with text stores the line, and the title and a filled
// name's question name what is stored: `2+`, pick the row of 5, Store ▶ is `2+5 ▶` (derived: 2+5 = 7).
test("R301: 2+, a picked row of 5, Store ▶: the title names 2+5, A stores 7, and a filled A's question names 2+5", async ({ page }) => {
  await tap(page, ["d5", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["d2", "add"]);
  await page.locator('[data-testid="result"] .result').first().tap(); // picks the row of 5; the line stays (R273)
  await tap(page, KEYSTORE);
  await expect(store(page).getByTestId("sheet-title")).toHaveText("Store 2+5 in");
  await cell(page, "A").tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7");
  expect(await names(page)).toEqual(["A"]);
  // the picked last row (7) stores the same way (R830: ☰ has no Store row), and the filled A's question repeats the title's text
  await tap(page, ["d2", "add"]);
  await lastResult(page).tap();
  await tap(page, KEYSTORE);
  await expect(store(page).getByTestId("sheet-title")).toHaveText("Store 2+7 in");
  await cell(page, "A").tap();
  await expect(store(page).getByTestId("find-preview")).toHaveText("A = 7. Tap A again to replace it with 2+7");
  await cell(page, "A").tap();
  await expect(store(page)).toBeHidden();
  await expect(lastResult(page)).toHaveAttribute("data-text", "9");
});

// R301 (vr-7): Store ▶ on a linreg row puts the whole list before ▶ and opens "Store in" only, never R184's value sheet
// (data of golden g223-linreg: slope 97/50, intercept 3/20).
test("R301: Store ▶ on a linreg row opens only Store in, titled with the whole list; A stores the list", async ({ page }) => {
  const LINREG = "\\operatorname{linreg}\\left(\\left\\{1,2,3,4\\right\\},\\left\\{2.1,3.9,6.2,7.8\\right\\}\\right)";
  await page.evaluate((l) => window.n62.entry.set(l), LINREG);
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1, { timeout: 30_000 });
  const list = (await lastResult(page).getAttribute("data-text")) ?? "";
  expect(list).toMatch(/^\{.*1\.94.*\}$/);
  await page.locator('[data-testid="result"] .result').first().tap();
  await tap(page, KEYSTORE);
  await expect(store(page).getByTestId("sheet-title")).toContainText("1.94");
  await page.waitForTimeout(500); // (the value sheet opened later and replaced "Store in" before R301)
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await expect(store(page)).toBeVisible();
  await cell(page, "A").tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(2);
  await expect(lastResult(page)).toHaveAttribute("data-text", list);
  expect(await names(page)).toEqual(["A"]);
});

// R804 (owner, 2026-11-20, walk point B5): the line says what a typed letter does, and a typed name that is stored asks before
// Enter replaces it, as a tap does. `alpha d5` is V.
test("R804 (a): 4 ▶ Alpha 5: V is free, the line says Enter stores 4 in V and that a longer name can follow; Enter stores V = 4", async ({ page }) => {
  await tap(page, ["d4", "shift", "emark", "alpha", "d5"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("V");
  await expect(store(page).getByTestId("find-preview")).toHaveText("V is free · Enter stores 4 in V · keep typing for a longer name");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["V"]);
  await tap(page, ["alpha", "d5", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "4");
});

test("R804 (b): V = 4 stored; 9 ▶ Alpha 5 Enter asks first (V armed, Enter again replaces it with 9); the second Enter stores", async ({ page }) => {
  await tap(page, ["d4", "shift", "emark", "alpha", "d5", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["d9", "shift", "emark", "alpha", "d5"]);
  await expect(cell(page, "V")).toHaveAttribute("data-active", "true");
  await tap(page, ["enter"]);
  await expect(store(page)).toBeVisible();
  await expect(done(page)).toHaveCount(1); // nothing stored yet
  await expect(cell(page, "V")).toHaveAttribute("data-armed", "true");
  await expect(cell(page, "V")).toContainText("= 4 · again?");
  await expect(store(page).getByTestId("find-preview")).toHaveText("V = 4. Enter again replaces it with 9");
  await tap(page, ["enter"]);
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(2);
  await tap(page, ["alpha", "d5", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "9");
});

test("R804 (c): Vin = 9 stored; 2 ▶ V i n: Enter arms Vin; with only V typed, V is free and Enter stores V", async ({ page }) => {
  await tap(page, ["d9", "shift", "emark", "alpha", "d5"]);
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("in");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("Vin");
  await tap(page, ["enter"]); // Vin is free: stores at once
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["Vin"]);
  await tap(page, ["d2", "shift", "emark", "alpha", "d5"]);
  await expect(store(page).getByTestId("find-preview")).toHaveText("V is free · Enter stores 2 in V · keep typing for a longer name");
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("in");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("Vin");
  await tap(page, ["enter"]);
  await expect(store(page)).toBeVisible();
  await expect(done(page)).toHaveCount(1);
  await expect(store(page).getByTestId("find-preview")).toHaveText("Vin = 9. Enter again replaces it with 2");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(2);
  // with only V typed: V is free and Enter stores V at once
  await tap(page, ["d2", "shift", "emark", "alpha", "d5", "enter"]);
  await expect(done(page)).toHaveCount(3);
  expect(await names(page)).toEqual(["V", "Vin"]);
});

// R822: in the Store sheet a plain tap types the letter in the case Alpha types in the view: in CAS 7 ▶, a tap on Vars stores `a`, the name
// Alpha + Vars types on the line; in Home it stays A.
test("R822 (CAS): 7 ▶ then a tap on Vars stores a; Alpha + Vars, Enter on the line gives 7", async ({ page }) => {
  await tap(page, ["@cas", "d7", "shift", "emark", "vars", "enter"]);
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["a"]);
  await tap(page, ["alpha", "vars", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7");
});

test("R822 (Home): 7 ▶ then a tap on Vars still stores A", async ({ page }) => {
  await tap(page, ["d7", "shift", "emark", "vars", "enter"]);
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["A"]);
  await tap(page, ["alpha", "vars", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "7");
});

test("R550: Store ▶ then the π key: the row is the refusal, π is still π", async ({ page }) => {
  await tap(page, ["d3", "shift", "emark", "esc", "shift", "d3", "enter"]);
  const row = page.locator('[data-status="error"]').last();
  await expect(row).toContainText("π is a built-in name: store into another name");
  await expect(row).not.toContainText("GIAC_ERROR");
  await tap(page, ["esc", "d2", "shift", "d3", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "6.28318530718");
});

// R525: the natural key order for "define f": x → x² ▶ f is the definition f(x):=x^2, a function in Vars, never the
// store inside the arrow's body (the engine's "sto (x)->f not allowed").
test("R525: x, →, x, x², Store ▶ f, Enter defines the function f; f(3) is 9", async ({ page }) => {
  await tap(page, ["x", "shift", "d9"]);
  await page.getByTestId("menu").locator('[data-id="arrow"]').tap();
  await tap(page, ["x", "sq", "shift", "emark"]);
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("f");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("f");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1);
  await expect(page.locator('[data-status="error"]')).toHaveCount(0);
  expect(await page.evaluate(() => window.n62.session.userNames.filter((u) => u.name === "f").map((u) => u.kind))).toEqual(["fn"]);
  await page.evaluate(() => window.n62.entry.set("f\\left(3\\right)"));
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "9");
});

// R630 (owner, 2026-11-16, EN4): a list or matrix before a bracket gives its element, from 1; M(2) is row 2, M(1,2) the element
// (the G2, virtual calculator, owner). Keys only. Values derived: M = [[1,2,3],[4,5,6]], L = {1.5, 2.25, 3}.
const MATRIX23 = ["shift", "d5", "d1", "right", "d2", "right", "d3", "down", "d4", "right", "d5", "right", "d6", "right", "right"];
const LIST3 = ["shift", "d8", "d1", "dot", "d5", "comma", "d2", "dot", "d2", "d5", "comma", "d3", "right"];
for (const view of ["home", "cas"] as const) {
  test(`R630 (${view}): [[1,2,3],[4,5,6]] ▶ M; Alpha M ( 2 is the row [4,5,6], Alpha M ( 1 , 2 is 2`, async ({ page }) => {
    await tap(page, [...(view === "cas" ? ["@cas"] : []), ...MATRIX23, "shift", "emark", "alpha", "neg", "enter"]);
    await expect(done(page)).toHaveCount(1);
    await tap(page, ["alpha", "neg", "paren", "d2", "enter"]);
    await expect(done(page)).toHaveCount(2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "[4,5,6]");
    await tap(page, ["alpha", "neg", "paren", "d1", "comma", "d2", "enter"]);
    await expect(done(page)).toHaveCount(3);
    await expect(lastResult(page)).toHaveAttribute("data-text", "2");
  });
}

test("R630 (Home): {1.5,2.25,3} Enter, Ans ( 2 is 2.25; a tapped list result ( 2 the same; Ans 5 ( 2 is 10", async ({ page }) => {
  await tap(page, [...LIST3, "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["shift", "add", "paren", "d2", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.25");
  await page.locator('[data-testid="result"] .result').first().tap(); // picks the list's row
  await page.locator('[data-testid="result"] .result').first().tap(); // and puts it on the line, a result chip
  await tap(page, ["paren", "d2", "enter"]);
  await expect(done(page)).toHaveCount(3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.25");
  await tap(page, ["d5", "enter", "shift", "add", "paren", "d2", "enter"]);
  await expect(done(page)).toHaveCount(5);
  await expect(lastResult(page)).toHaveAttribute("data-text", "10");
});

test("R630 (Home): {1.5,2.25,3} ▶ L; Alpha L ( 4 is refused with the words L has 3 elements", async ({ page }) => {
  await tap(page, [...LIST3, "shift", "emark", "alpha", "sq", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["alpha", "sq", "paren", "d4", "enter"]);
  const refused = page.locator('[data-status="error"]');
  await expect(refused).toHaveCount(1);
  await expect(refused.last()).toContainText("L has 3 elements");
  await expect(refused.last()).not.toContainText("Invalid dimension");
});
