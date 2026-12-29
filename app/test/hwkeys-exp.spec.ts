// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open } from "./helpers.ts";

// R1095 (owner, 2026-12-28): on a hardware keyboard in textbook entry, `=` and the argument separator typed directly in a
// power's exponent leave it first, so solve(x^2=4,x) can be typed. Values are derived.
test.describe("R1095: = and the separator leave a typed exponent", () => {
  const PH = "\\placeholder{}";
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.session.setView("cas"));
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.type("s"); // the first hardware letter asks for the index
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
    // the names are in once a typed solve( is a call
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type("solve(");
        return (await entryValue(page)).startsWith("solve") ? "pair" : "call";
      })
      .toBe("call");
    await page.evaluate(() => window.n62.entry.clear());
  });
  const line = async (page: Page, typed: string): Promise<string> => {
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type(typed);
    return entryValue(page);
  };
  const enterGives = async (page: Page, result: string): Promise<void> => {
    await page.keyboard.press("Enter");
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastResult(page)).toHaveAttribute("data-text", result);
  };

  test("solve(x^2=4,x) is {-2,2}", async ({ page }) => {
    await page.keyboard.type("solve(x^2=4,x)");
    await enterGives(page, "{-2,2}");
  });
  test("integrate(x^2,x) is x^3/3", async ({ page }) => {
    await page.keyboard.type("integrate(x^2,x)");
    await enterGives(page, "x^3/3");
  });
  test("x^2^3=5 leaves both exponents", async ({ page }) => {
    expect(await line(page, "x^2^3=5")).toBe("x^{2^3}=5");
  });
  test("a bracketed base's power is left too, and in a bracket in an exponent only the inner power is", async ({ page }) => {
    expect(await line(page, "(x+1)^2=4")).toBe("\\left(x+1\\right)^2=4");
    expect(await line(page, "2^(x^2=1)")).toBe("2^{\\left(x^2=1\\right)}");
  });
  test("the character and its move are one Undo step", async ({ page }) => {
    const before = await line(page, "x^2");
    await page.keyboard.type("=");
    expect(await entryValue(page)).toBe("x^2=");
    await page.keyboard.press("Control+z");
    expect(await entryValue(page)).toBe(before);
  });
  test("the exponent of a subscripted letter is left, its subscript is not", async ({ page }) => {
    const at = async (latexOfAtom: string): Promise<string> => {
      await page.evaluate((a) => {
        const p = window.n62;
        p.entry.clear();
        p.entry.set("x_{1}^{2}");
        const mf = p.entry.field;
        if (!mf) throw new Error("no field");
        for (let o = 1; o <= mf.lastOffset; o++) if (mf.getElementInfo(o)?.latex === a) mf.position = o;
      }, latexOfAtom);
      await page.keyboard.type(",");
      return entryValue(page);
    };
    expect(await at("2")).toBe("x_1^2,");
    expect(await at("1")).toBe("x_{1,}^2");
  });

  test("controls: ) leaves a bracket, and a bracket or call in the exponent keeps the , and =", async ({ page }) => {
    expect(await line(page, "(x^2)+1")).toBe("\\left(x^2\\right)+1");
    expect(await line(page, "2^(max(1,2))")).toBe("2^{\\left(\\max\\left(1,2\\right)\\right)}");
    expect(await line(page, "2^max(1,2)")).toBe("2^{\\max\\left(1,2\\right)}");
    expect(await line(page, "2^(x=1)")).toBe("2^{\\left(x=1\\right)}");
  });
  test("controls: + and - stay in the exponent, an empty exponent keeps the ,", async ({ page }) => {
    expect(await line(page, "2^3+4")).toBe("2^{3+4}");
    expect(await line(page, "2^-3")).toBe("2^{-3}");
    expect(await line(page, "2^,")).toBe("2^{,}");
    expect(await line(page, "2^=")).toBe("2^{=}");
  });
  test("control: a sum's limits keep the =", async ({ page }) => {
    for (const [box, value] of [[0, "\\sum_{n=1}^{\\placeholder{}}"], [1, "\\sum_{\\placeholder{}}^{n=1}"]] as const) {
      await page.evaluate((k) => {
        const p = window.n62;
        p.entry.clear();
        p.entry.set("\\sum_{\\placeholder{}}^{\\placeholder{}}");
        const mf = p.entry.field;
        if (!mf) throw new Error("no field");
        mf.position = 0;
        for (let i = 0; i <= k; i++) mf.executeCommand("moveToNextPlaceholder");
      }, box);
      await page.keyboard.type("n=1");
      expect(await entryValue(page)).toBe(value);
    }
  });
  test("with the decimal comma 2^1,5 is 2^1.5 and ; leaves the exponent", async ({ page }) => {
    await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
    await page.evaluate(() => window.n62.entry.focus());
    expect(await line(page, "2^1,5")).toBe("2^{1{,}5}");
    expect(await line(page, "2^1,5;x")).toBe("2^{1{,}5};x");
  });
});
