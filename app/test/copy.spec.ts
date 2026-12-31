// SPDX-License-Identifier: GPL-3.0-or-later
// Copy, paste, share and export (docs/04 section 2.6, backlog step 9, P5): one test per action and a copy → paste round
// trip, by key sequences on the real engine. Expected values are derived: an exact 1/3 and 2/3 copy as the fraction (R1075),
// their decimal expansion in the session text, √3 to its 39 confirmed digits (Python decimal).
import { expect, test, type Page } from "@playwright/test";
import { finger } from "./core-lib.ts";
import { COPY, entryValue, KEYCOPY, KEYPASTE, lastResult, open, openCopyAs, PASTE, recordVibrations, savedText, savePicker, setClipboard, tap, vibrations } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);

// the digits of 1/3 and 2/3 as the session text writes them beside their mark
const THIRD_DIGITS = "0." + "3".repeat(40);
const TWO_THIRDS_DIGITS = "0." + "6".repeat(39) + "7";
const ROOT3 = "1.73205080756887729352744634150587236694"; // 39 confirmed digits

/** 1 ÷ 3 Enter, then 2 ÷ 3 Enter. */
async function thirds(page: Page): Promise<void> {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await tap(page, ["d2", "div", "d3", "enter"]);
  await done(page, 2);
}

const pickMenu = async (page: Page, label: string): Promise<void> => {
  await tap(page, ["@menu"]);
  await expect(page.getByTestId("menu")).toBeVisible();
  await page.getByRole("menuitem", { name: new RegExp(`^\\d ${label}$`) }).click();
};

const pickCopyAs = async (page: Page, label: string): Promise<void> => {
  await openCopyAs(page);
  await page.getByRole("menuitem", { name: new RegExp(`^\\d ${label}$`) }).click();
};

test("Shift + Select (COPY) copies the full value of the last result, not the 12 shown digits", async ({ page }) => {
  await tap(page, ["shift", "sq", "d3", "enter"]);
  await done(page, 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "1.73205080757");
  await tap(page, COPY);
  await expect(page.getByTestId("notice")).toHaveText("Copied 39 digits: 1.732 050 807 56…");
  await expect.poll(() => clipboard(page)).toBe(ROOT3);
});

test("Shift + Select (COPY) copies the picked row (Up on an empty line)", async ({ page }) => {
  await thirds(page);
  await tap(page, ["up", "up", ...COPY]);
  await expect.poll(() => clipboard(page)).toBe("1/3");
});

test("Menu with a picked row copies that row, not the last result (R13, S2 I1)", async ({ page }) => {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await tap(page, ["d2", "div", "d3", "enter"]);
  await done(page, 2);
  await tap(page, ["d1", "div", "d4", "enter"]);
  await done(page, 3);
  await tap(page, ["up", "up"]);
  await pickCopyAs(page, "Full value");
  await expect(page.getByTestId("notice")).toHaveText("Copied: 2/3");
  await expect.poll(() => clipboard(page)).toBe("2/3");
});

// R723: Shift + Select is Copy, Shift + Deselect is Paste
test("Shift + Select copies the picked row's full value, what a hold on that result copies", async ({ page }) => {
  await thirds(page);
  await finger(page, "result:last", { ms: 700 }); // (a hold on the last result: 2/3)
  await expect.poll(() => clipboard(page)).toBe("2/3");
  await setClipboard(page, "");
  await tap(page, ["up", "up"]); // 1÷3 picked
  await tap(page, KEYCOPY);
  await expect(page.getByTestId("notice")).toHaveText("Copied: 1/3");
  await expect.poll(() => clipboard(page)).toBe("1/3");
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 3);
  await finger(page, "result:last", { ms: 700 }); // what a hold on the 1÷3 result copies
  const held = await clipboard(page);
  await tap(page, ["esc"]); // (no pick left over)
  await setClipboard(page, "");
  await tap(page, ["up", ...KEYCOPY]); // 1÷3 Enter ▲, Shift + Select
  await expect.poll(() => clipboard(page)).toBe(held);
});

test("Shift + Select with no rows is a dead press (the double pulse, no clipboard write); with no pick it copies the last row's full value", async ({ page }) => {
  await recordVibrations(page);
  await open(page, ""); // (again: the recorder is in from the first script)
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
  await setClipboard(page, "untouched");
  await tap(page, ["shift"]);
  await page.waitForTimeout(100);
  const v = (await vibrations(page)).length;
  await tap(page, ["select"]); // Shift + Select
  await expect.poll(async () => (await vibrations(page)).length - v).toBe(3); // the key down + the dead key's double
  await expect(page.getByTestId("notice")).toHaveCount(0);
  expect(await clipboard(page)).toBe("untouched");
  await thirds(page);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2/3");
});

test("Shift + Deselect pastes the clipboard's number onto the line", async ({ page }) => {
  await setClipboard(page, "42");
  await tap(page, KEYPASTE);
  await expect.poll(() => entryValue(page)).toBe("42");
});

test("Shift + Deselect (PASTE) pastes a number as the keyboard's own LaTeX", async ({ page }) => {
  await setClipboard(page, "1.5E-3");
  await tap(page, PASTE);
  await expect.poll(() => entryValue(page)).toBe("1.5\\emark-3"); // drawn 1.5ᴇ-3, as the exponent key types it (R14)
  await tap(page, ["esc"]);
  await setClipboard(page, "1.5-2*i");
  await tap(page, PASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(1.5-2\\imaginaryI\\right)"); // R988: one term on the empty line, brackets
});

test("Paste refuses what is not a number, and says so", async ({ page }) => {
  await setClipboard(page, "hello");
  await tap(page, PASTE);
  await expect(page.getByTestId("notice")).toHaveText("Paste: not a number");
  expect(await entryValue(page)).toBe("");
});

test("copy → paste gives the value back (P5)", async ({ page }) => {
  await thirds(page);
  await tap(page, COPY); // 2/3, the fraction (R1075)
  await tap(page, PASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(\\frac{2}{3}\\right)"); // R988: one term on the empty line, brackets
  await tap(page, ["enter"]);
  await done(page, 3);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.666666666667");
  // and a number with an exponent, through the E key of the clipboard text
  await setClipboard(page, "2.5E-4");
  await tap(page, [...PASTE, "mul", "d4", "enter"]);
  await done(page, 4);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.001"); // 2.5E-4 × 4
});

test("Menu: Copy as › As shown, Exact, LaTeX", async ({ page }) => {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await pickCopyAs(page, "As shown");
  await expect.poll(() => clipboard(page)).toBe("0.333333333333");
  await expect(page.getByTestId("notice")).toHaveText("Copied: 0.333 333 333 333"); // R832, R904: the bar's rows name the copy (here the 12 digits it holds)
  await pickCopyAs(page, "Exact");
  await expect.poll(() => clipboard(page)).toBe("1/3");
  await expect(page.getByTestId("notice")).toHaveText("Copied: 1/3");
  await pickCopyAs(page, "LaTeX");
  await expect.poll(() => clipboard(page)).toContain("0.333333333333");
  await pickCopyAs(page, "Full value");
  await expect.poll(() => clipboard(page)).toBe("1/3");
});

test("Menu: Copy as › Python gives the row as a sympy script (R181)", async ({ page }) => {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await pickCopyAs(page, "Python");
  await expect.poll(() => clipboard(page)).toContain("Rational(1, 3)");
  expect((await clipboard(page)).split("\n")[0]).toMatch(/^# n62 .*Copy as Python/);
});

test("☰ 4 Export › Python saves the session as n62-<date>.py (R181)", async ({ page }) => {
  await savePicker(page, "fake");
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await tap(page, ["@menu", "d4"]);
  await expect(page.getByTestId("sheet-title")).toHaveText(/› Export$/);
  await page.getByRole("menuitem", { name: /^\d Python$/ }).click();
  await expect(page.getByTestId("notice")).toHaveText("Python saved");
  const file = await savedText(page);
  expect(file?.name).toMatch(/^n62-\d{4}-\d{2}-\d{2}\.py$/);
  expect(file?.text).toContain("Rational(1, 3)");
});

test("Menu: Copy exact is on for an exact result and off for one that is only digits", async ({ page }) => {
  await tap(page, ["d2", "sq", "enter"]);
  await done(page, 1);
  await openCopyAs(page);
  await expect(page.getByRole("menuitem", { name: /Exact$/ })).toBeEnabled(); // 2² = 4
  await tap(page, ["esc", "esc", "d1", "div", "d3", "shift", "enter"]); // back out of Copy › and let the pick go; 1/3, then ≈ (R576) enters approx(1/3)
  await done(page, 2);
  await tap(page, ["esc"]);
  await openCopyAs(page);
  await expect(page.getByRole("menuitem", { name: /Exact$/ })).toBeDisabled(); // approx(1/3) is digits only
});

test("Menu: Share session shares, or copies one line per entry when the device cannot share", async ({ page }) => {
  await thirds(page);
  await pickMenu(page, "Share session");
  await expect(page.getByTestId("notice")).toHaveText("This device cannot share: copied instead");
  expect((await clipboard(page)).split("\n")).toEqual([`1/3 ≈ ${THIRD_DIGITS}`, `2/3 ≈ ${TWO_THIRDS_DIGITS}`]);
});

test("Menu: Share session opens the share sheet where the platform has one", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (d: unknown) => ((window as unknown as { __shared: unknown[] }).__shared.push(d), Promise.resolve()),
    });
  });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["d1", "d2", "enter"]);
  await done(page, 1);
  await pickMenu(page, "Share session");
  await expect(page.getByTestId("notice")).toHaveText("Shared");
  expect(await page.evaluate(() => (window as unknown as { __shared: { text: string }[] }).__shared[0]?.text)).toBe("12 = 12");
});

// R584 (F364): the √ key then 2 is MathLive's `\\sqrt2`, no braces; every text route writes it sqrt(2), none leaves a backslash
test("R584: √2 by keys: Share session, the work report and the CSV write sqrt(2), no backslash", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: (d: unknown) => ((window as unknown as { __shared: unknown[] }).__shared.push(d), Promise.resolve()),
    });
  });
  await savePicker(page, "fake");
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["shift", "sq", "d2", "enter"]);
  await done(page, 1);
  await pickMenu(page, "Share session");
  await expect(page.getByTestId("notice")).toHaveText("Shared");
  const shared = await page.evaluate(() => (window as unknown as { __shared: { text: string }[] }).__shared[0]?.text);
  expect(shared).toMatch(/^sqrt\(2\) ≈ 1\.41421356237309504880/);
  expect(shared).not.toContain("\\");
  await tap(page, ["@menu", "d4"]);
  await expect(page.getByTestId("sheet-title")).toHaveText(/› Export$/);
  await page.getByTestId("menu").locator('[data-id="csv"]').tap();
  await expect(page.getByTestId("notice")).toHaveText("CSV saved");
  const csv = await savedText(page);
  expect(csv?.text.split("\r\n")[1]).toMatch(/^sqrt\(2\),1\.41421356237309504880/);
  expect(csv?.text).not.toContain("\\");
  await tap(page, ["@menu", "d4"]);
  await page.getByRole("menuitem", { name: /^\d Work report$/ }).click();
  await expect(page.getByTestId("notice")).toHaveText("Work report saved");
  const report = await savedText(page);
  expect(report?.text).toContain("- Input: `sqrt(2)`");
  expect(report?.text).not.toContain("\\");
});

// F672: a picked chip is written as the row computed it: 3 − 4.5 is −1.5, and its square 2.25, never −1.5^2
test("F672: a picked negative result, squared, is shared with its brackets", async ({ page }) => {
  await tap(page, ["d3", "sub", "d4", "dot", "d5", "enter"]);
  await done(page, 1);
  await tap(page, ["up", "enter", "sq", "enter"]);
  await done(page, 2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "2.25");
  await pickMenu(page, "Share session");
  await expect(page.getByTestId("notice")).toHaveText("This device cannot share: copied instead");
  expect((await clipboard(page)).split("\n")).toEqual(["3-4.5 = -1.5", "(-1.5)^2 = 2.25"]);
});

test("Menu: Clear history empties the view", async ({ page }) => {
  await thirds(page);
  await pickMenu(page, "Clear history");
  await expect(page.locator('[data-status="done"]')).toHaveCount(0);
});

test("a long press on a history row copies that row's result (R276), opens no menu, and the lift does not insert or pick", async ({ page }) => {
  await thirds(page);
  await setClipboard(page, "");
  const first = page.locator('[data-testid="result"] .result').first();
  const box = await first.boundingBox();
  if (!box) throw new Error("no result row");
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
  await expect.poll(() => clipboard(page)).toBe("1/3"); // the first row, not the last
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await expect(page.getByTestId("row-actions")).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
});

test("two short taps on a history row put the result on the line (R147: the first picks); neither opens the menu", async ({ page }) => {
  await tap(page, ["d1", "div", "d3", "enter"]);
  await done(page, 1);
  await lastResult(page).click();
  await expect(page.getByTestId("menu")).toHaveCount(0);
  expect(await entryValue(page)).toBe("");
  await lastResult(page).click();
  await expect(page.getByTestId("menu")).toHaveCount(0);
  expect(await entryValue(page)).toContain("\\res");
});

test("Num: the table as CSV with full values, from ☰ → Copy table as CSV (R278: the Copy key is gone)", async ({ page }) => {
  await tap(page, ["@symb", "d1", "div", "x", "enter", "@num"]);
  const td = page.locator('[data-testid="num-table"] tr:has(td[data-x="0.1"]) td').nth(1);
  await expect(td).toHaveAttribute("data-text", "10");
  await pickMenu(page, "Copy table as CSV");
  await expect(page.getByTestId("notice")).toHaveText("Copied the table as CSV");
  const csv = (await clipboard(page)).split("\r\n");
  expect(csv.slice(0, 4)).toEqual(["x,F1", "0,NaN", "0.1,10", "0.2,5"]);
});

test("a key right after Paste waits for the pasted number: ÷ with a slow clipboard divides 1.5 (R8, R57f1)", async ({ page }) => {
  await setClipboard(page, "1.5");
  // the clipboard answers late, as on a loaded phone: ÷ is pressed before the read is back
  await page.evaluate(() => {
    const read = navigator.clipboard.readText.bind(navigator.clipboard);
    navigator.clipboard.readText = () => new Promise((ok) => setTimeout(() => ok(read()), 400));
  });
  await tap(page, [...PASTE, "div", "d3"]);
  await expect.poll(() => entryValue(page)).toBe("\\frac{1.5}{3}");
  await tap(page, ["enter"]);
  await done(page, 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.5");
});

// G784: Copy writes the names the screen shows. The letters i and β are names the parser stores as the stand-ins i_ and
// beta_ (engine/standIns.ts, R58b); Giac prints those, the screen draws the letters, and Copy writes the letters too.
/** The line typed on the hardware keyboard (its i is the letter, a name, except right after a number: R1110), then Enter. The word is rainbows: rainbow itself is
 *  the R881 egg (Enter turns the colour mode on, no row), so the product of names this test needs has one letter more. */
async function typed(page: Page, s: string, n: number): Promise<void> {
  await page.locator("math-field").first().focus();
  await page.keyboard.type(s);
  await page.keyboard.press("Enter");
  await done(page, n);
}

test("G784: 2·i and rainbows (hardware i) copy as 2*i and r*a*i*n*b*o*w*s; β·2 (Chars) as β*2; As shown and Exact the same names", async ({ page }) => {
  await typed(page, "2*i", 1); // (R1110: 2i would be the imaginary unit)
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2*i");
  await expect(page.getByTestId("notice")).toHaveText("Copied: 2*i");
  await typed(page, "rainbows", 2);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("r*a*i*n*b*o*w*s");
  await tap(page, ["shift", "vars"]);
  await page.getByTestId("menu").locator('[data-id="beta"]').tap();
  await tap(page, ["mul", "d2", "enter"]);
  await done(page, 3);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toMatch(/^(?:β\*2|2\*β)$/);
  const full = await clipboard(page);
  for (const what of ["As shown", "Exact"]) {
    await setClipboard(page, "");
    await pickCopyAs(page, what);
    await expect.poll(() => clipboard(page)).toBe(full);
  }
});

test("G784 controls: 2+3·i with Shift + 2 (the constant) and e² from the eˣ key copy as before", async ({ page }) => {
  await tap(page, ["d2", "add", "d3", "mul", "shift", "d2", "enter"]);
  await done(page, 1);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2+3*i");
  await tap(page, ["shift", "ln", "d2", "enter"]);
  await done(page, 2);
  await tap(page, KEYCOPY);
  // e² = 7.389056098930650227230427460575007813180|3… (oracle: mpmath, 50 digits): 40 digits, the trailing 0 dropped
  await expect.poll(() => clipboard(page)).toBe("7.38905609893065022723042746057500781318");
});

// G784f1: Paste reads one number, so a copied name cannot come back as its row (docs/04 2.6; whether Paste reads names: decisions.md,
// Needs the user). A text n62 copied from a row with a name (a stand-in turned into its letter) is refused, named, not read as
// another value: `2*i` from the name i would paste as the constant i (principle 3). The copy is remembered across a reload.
const NAME_NOTICE = "Paste: the copy holds a name, not a number";

test("G784f1: Paste of 2·i (hardware i) copied by n62 is refused, the line stays empty; after a reload too", async ({ page }) => {
  await typed(page, "2*i", 1);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2*i");
  await tap(page, KEYPASTE);
  await expect(page.getByTestId("notice")).toHaveText(NAME_NOTICE);
  expect(await entryValue(page)).toBe("");
  await page.reload();
  await page.waitForFunction(() => customElements.get("math-field") !== undefined && window.n62 !== undefined);
  await page.evaluate(() => window.n62.entry.ready);
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  expect(await clipboard(page)).toBe("2*i");
  await tap(page, KEYPASTE);
  await expect(page.getByTestId("notice")).toHaveText(NAME_NOTICE);
  expect(await entryValue(page)).toBe("");
});

test("G784f1: a hold on the 2·i row's result and Copy as › As shown, Exact are refused too; a Copy with no name clears it", async ({ page }) => {
  await typed(page, "2*i", 1);
  for (const what of ["As shown", "Exact"]) {
    await setClipboard(page, "");
    await pickCopyAs(page, what);
    await expect.poll(() => clipboard(page)).toBe("2*i");
    await tap(page, ["esc"]); // (no pick left over)
    await tap(page, KEYPASTE);
    await expect(page.getByTestId("notice")).toHaveText(NAME_NOTICE);
    expect(await entryValue(page)).toBe("");
  }
  await setClipboard(page, "");
  await finger(page, "result:last", { ms: 700 });
  await expect.poll(() => clipboard(page)).toBe("2*i");
  await tap(page, KEYPASTE);
  await expect(page.getByTestId("notice")).toHaveText(NAME_NOTICE);
  expect(await entryValue(page)).toBe("");
  // 2 × the constant i (Shift + 2) copies the same text with no name: the next Copy without one, so it pastes as the constant
  await tap(page, ["d2", "mul", "shift", "d2", "enter"]);
  await done(page, 2);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2*i");
  await tap(page, KEYPASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(2\\imaginaryI\\right)"); // R988: one term on the empty line
});

test("R1110: a typed 2i is the imaginary unit, no name: copied, it pastes back", async ({ page }) => {
  await typed(page, "2i", 1);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2*i");
  await tap(page, KEYPASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(2\\imaginaryI\\right)"); // R988: one term on the empty line
});

test("G784f1 controls: 2*i set from outside pastes the constant i; r*a*i*n*b*o*w and β*2 refused as before; 2+3·i (Shift + 2) copied pastes back", async ({ page }) => {
  await setClipboard(page, "2*i");
  await tap(page, PASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(2\\imaginaryI\\right)"); // R988: one term on the empty line
  await tap(page, ["esc"]);
  for (const s of ["r*a*i*n*b*o*w", "β*2"]) {
    await setClipboard(page, s);
    await tap(page, PASTE);
    await expect(page.getByTestId("notice")).toHaveText("Paste: not a number");
    expect(await entryValue(page)).toBe("");
  }
  await tap(page, ["d2", "add", "d3", "mul", "shift", "d2", "enter"]);
  await done(page, 1);
  await tap(page, KEYCOPY);
  await expect.poll(() => clipboard(page)).toBe("2+3*i");
  await tap(page, KEYPASTE);
  await expect.poll(() => entryValue(page)).toBe("\\left(2+3\\imaginaryI\\right)");
});
