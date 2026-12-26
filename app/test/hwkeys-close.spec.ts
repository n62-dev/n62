// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

// R1077 (F617): a ) leaves the root that a typed sqrt( or cbrt( or a √ key opened, as it leaves a bracket pair; it
// was a dead press, so the rest of the line went under the root. Values are derived.
test.describe("R1077: a typed ) leaves the root", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.type("s"); // the first hardware letter asks for the index
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
  });
  /** `name(` typed until the names are in: its box, empty. Then `rest`, Enter and the result. */
  const gives = async (page: Page, name: string, box: string, rest: string, result: string, count = 1): Promise<void> => {
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type(`${name}(`);
        return entryValue(page);
      })
      .toBe(box);
    await page.keyboard.type(rest);
    await enterGives(page, result, count);
  };
  const enterGives = async (page: Page, result: string, count = 1): Promise<void> => {
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-status="done"]')).toHaveCount(count);
    await expect(lastResult(page)).toHaveAttribute("data-text", result);
  };
  const PH = "\\placeholder{}";

  test("sqrt(2)+1 is 1+√2 ≈ 2.41421356237 (it was √3)", async ({ page }) => {
    await gives(page, "sqrt", `\\sqrt{${PH}}`, "2)+1", "2.41421356237");
    await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "≈");
  });
  test("sqrt(2)*sqrt(8) is 4 (the second sqrt( was inside the first)", async ({ page }) => {
    await gives(page, "sqrt", `\\sqrt{${PH}}`, "2)*sqrt(8)", "4");
  });
  test("cbrt(8)+1 is 3; abs(-2)+1 is 3 and sqrt(abs(2)+7) is 3 (typed abs( is a pair)", async ({ page }) => {
    await gives(page, "cbrt", `\\sqrt[3]{${PH}}`, "8)+1", "3");
    await gives(page, "abs", `\\operatorname{abs}\\left(${PH}\\right)`, "-2)+1", "3", 2);
    await gives(page, "sqrt", `\\sqrt{${PH}}`, "abs(2)+7)", "3", 3);
  });
  test("the √ key, 2, a hardware ) then +1 is 2.41421356237", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["shift", "sq"]);
    await page.keyboard.type("2)+1");
    await enterGives(page, "2.41421356237");
  });
  test("the nth-root key, 3, ▶, 8, a hardware ) then +1 is 3", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["shift", "pow"]);
    await page.keyboard.type("3");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.type("8)+1");
    await enterGives(page, "3");
  });
  test("controls: root( opens a pair, sin(1)+1 and (2+3)*2 as before, ) with nothing to close is dead", async ({ page }) => {
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type("root(");
        return entryValue(page);
      })
      .toBe(`\\operatorname{root}\\left(${PH}\\right)`);
    await page.keyboard.type("8,3)+1");
    expect(await entryValue(page)).toBe("\\operatorname{root}\\left(8,3\\right)+1");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("sin(1)+1");
    expect(await entryValue(page)).toBe("\\sin\\left(1\\right)+1");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("(2+3)*2");
    expect(await entryValue(page)).toBe("\\left(2+3\\right)\\times2");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("2)+1");
    expect(await entryValue(page)).toBe("2+1");
  });
});
