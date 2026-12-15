// SPDX-License-Identifier: GPL-3.0-or-later
// R552 (F314): a history row whose word op ran in another word size than the one in force carries its word as a small tag
// ("8s": 8 bits, signed; "64u"), as R265's DEG/RAD tag does for the angle; a row with no word op carries none. Expected values
// are derived: shl(1,7) sets bit 7, which is 128 in an unsigned byte or in 64 bits and −128 in a signed byte. The real engine (GIAC_OUT).
import { expect, test, type Locator, type Page } from "@playwright/test";
import { open, sheet, tap } from "./helpers.ts";

const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
const done = (page: Page, n: number) => expect(page.locator('[data-status="done"]')).toHaveCount(n);
const rows = (page: Page): Locator => page.locator("article.item");
const tag = (row: Locator): Locator => row.getByTestId("row-word");
const SHL = "\\operatorname{shl}\\left(1,7\\right)";

/** Settings › Numbers › Word (as wordsetting.spec.ts opens it), the option or the switch tapped, then back to Home. */
async function setWord(page: Page, bits: 8 | 64, signed: boolean): Promise<void> {
  await tap(page, ["help", "d3"]);
  await tap(page, ["d7"]);
  await sheet(page).locator(`[data-id="bits"] [data-option="${bits}"]`).tap();
  const on = (await sheet(page).locator('[data-id="signed"]').getAttribute("data-selected")) === "true";
  if (on !== signed) await sheet(page).locator('[data-id="signed"]').tap();
  await tap(page, ["esc", "esc", "esc"]);
  await expect(sheet(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
});

test("shl(1,7) run in Word 8 signed shows 8s when the word is 64 unsigned again, and no tag while the word is 8 signed; 2+3 never has one", async ({ page }) => {
  await setWord(page, 8, true);
  await page.evaluate((s) => window.n62.session.submit(s), SHL);
  await done(page, 1);
  await tap(page, ["d2", "add", "d3", "enter"]);
  await done(page, 2);
  await expect(rows(page).first().getByTestId("result").locator(".result")).toHaveAttribute("data-text", "-128");
  await expect(tag(rows(page).first())).toHaveCount(0); // the word in force
  await setWord(page, 64, false);
  await expect(tag(rows(page).first())).toHaveText("8s");
  await expect(tag(rows(page).nth(1))).toHaveCount(0);
  await expect(rows(page).first().getByTestId("result").locator(".result")).toHaveAttribute("data-text", "-128"); // not re-run
  await setWord(page, 8, true);
  await expect(tag(rows(page).first())).toHaveCount(0);
});

test("a row run in the default word shows 64u in a byte", async ({ page }) => {
  await page.evaluate((s) => window.n62.session.submit(s), SHL);
  await done(page, 1);
  await expect(tag(rows(page).first())).toHaveCount(0);
  await setWord(page, 8, false);
  await expect(tag(rows(page).first())).toHaveText("64u");
});

test("f(x):=shl(x,1), f(64) in Word 8 signed gives -128 and shows 8s once the word is 64 unsigned; so does g(x):=f(x)+1, g(64) (R552f1)", async ({ page }) => {
  await setWord(page, 8, true);
  for (const line of ["f(x):=shl(x,1)", "g(x):=f(x)+1", "f(64)", "g(64)"]) await page.evaluate((s) => window.n62.session.submit(s, s), line);
  await done(page, 4);
  await expect(rows(page).nth(2).getByTestId("result").locator(".result")).toHaveAttribute("data-text", "-128");
  await expect(rows(page).nth(3).getByTestId("result").locator(".result")).toHaveAttribute("data-text", "-127");
  await expect(tag(rows(page).nth(2))).toHaveCount(0); // the word in force
  await setWord(page, 64, false);
  await expect(tag(rows(page).nth(2))).toHaveText("8s");
  await expect(tag(rows(page).nth(3))).toHaveText("8s");
  await expect(tag(rows(page).nth(1))).toHaveCount(0); // g's definition runs no body: no tag
});
