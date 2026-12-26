// SPDX-License-Identifier: GPL-3.0-or-later
// G914 (F599): in CAS a number from a measured constant was unmarked, and a name stored from it kept no facts, so Home
// drew `w×2` and `w` with `=`. docs/04 2.4: never `=` with a CODATA input, ⚠ with the σ reason when σ is not carried
// (CAS carries none), and a name stored from such a row is ⚠ when read; 2.8: it keeps the inexact facts. On the engine.
import { expect, test, type Page } from "@playwright/test";
import { lastResult, open, tap, tapTwice } from "./helpers.ts";

const rows = (page: Page) => page.locator('[data-status="done"]');
const done = (page: Page, n: number) => expect(rows(page)).toHaveCount(n);
const why = (page: Page) => page.getByTestId("row-why");
/** The mark of the last row ("" for none). */
async function lastMark(page: Page): Promise<string> {
  const m = rows(page).last().getByTestId("mark");
  return (await m.count()) === 0 ? "" : (await m.innerText()).trim();
}
/** Find › G with its CODATA uncertainty, onto the line. */
const insertG = (page: Page) => page.evaluate(() => window.n62.entry.insertConst("G", "G", { value: "(667430/10^16)", exact: false, unc: "0.00015E-11" }));
const submit = (page: Page, latex: string) => page.evaluate((l) => window.n62.session.submit(l), latex);
const view = (page: Page, v: "home" | "cas") => page.evaluate((x) => window.n62.session.setView(x), v);

/** Store ▶ on the line, into the name A by the sheet. */
async function storeA(page: Page): Promise<void> {
  await tap(page, ["shift", "emark"]);
  await page.getByTestId("store").locator('[data-id="name:A"]').tap();
  await expect(page.getByTestId("store")).toBeHidden();
}

/** In Home, A×2 and A: both ⚠, never `=` (`n`: the rows Home has so far). */
async function homeReadsWarned(page: Page, n = 0): Promise<void> {
  await view(page, "home");
  await submit(page, "A\\cdot2");
  await done(page, n + 1);
  expect(await lastMark(page)).toBe("⚠");
  await submit(page, "A");
  await done(page, n + 2);
  expect(await lastMark(page)).toBe("⚠");
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@cas"]);
});

test("G: the row keeps its fraction, is ⚠ and says σ of G is not carried", async ({ page }) => {
  await insertG(page);
  await tap(page, ["enter"]);
  await done(page, 1);
  await expect(lastResult(page)).toHaveAttribute("data-text", "66743/1000000000000000");
  expect(await lastMark(page)).toBe("⚠");
  await tap(page, ["up"]);
  await expect(why(page)).toHaveText("⚠ σ of G not carried through this input");
});

test("G×x, a symbol: ⚠", async ({ page }) => {
  await insertG(page);
  await tap(page, ["mul"]);
  await page.evaluate(() => window.n62.entry.insert("x"));
  await tap(page, ["enter"]);
  await done(page, 1);
  expect(await lastMark(page)).toBe("⚠");
});

test("G ▶ A in CAS: Home A×2 and A are not =", async ({ page }) => {
  await insertG(page);
  await storeA(page);
  await done(page, 1);
  expect(await lastMark(page)).toBe("⚠");
  await homeReadsWarned(page);
});

test("the row of G as a chip, stored: Home A×2 and A are not =", async ({ page }) => {
  await insertG(page);
  await tap(page, ["enter"]);
  await done(page, 1);
  await tapTwice(lastResult(page));
  await storeA(page);
  await done(page, 2);
  await homeReadsWarned(page);
});

test("controls: 1/3 stays unmarked; approx of a name stored in Home with its σ is ≈ as before", async ({ page }) => {
  await submit(page, "\\frac{1}{3}");
  await done(page, 1);
  expect(await lastMark(page)).toBe("");
  await view(page, "home");
  await insertG(page);
  await storeA(page);
  await done(page, 1);
  await view(page, "cas");
  await submit(page, "\\operatorname{approx}\\left(A\\right)");
  await done(page, 2);
  expect(await lastMark(page)).toBe("≈");
});
