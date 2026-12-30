// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open } from "./helpers.ts";

// R1108: characters typed on a hardware keyboard. With the decimal comma a typed `,` is the mark in keys mode too; `_` in a
// name is part of the name (a command with `_`, a subscripted letter); a typed √ is a root. student_cdf(5,2) is mpmath's
// I-regularised value, 0.949030260585; the rest is derived (what the keys type).
const base = (): string => `http://localhost:${Number(process.env["PW_PORT"] ?? 5181)}`;
const focus = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.focus());
const comma = (page: Page): Promise<void> => page.evaluate(() => window.n62.session.setDecimalMark("comma"));
const ready = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
const done = (page: Page, count: number): Promise<void> =>
  expect(page.locator('[data-status="done"]')).toHaveCount(count, { timeout: 15_000 });

test.describe("R1108: the comma key in comma mode, keys mode", () => {
  let page: Page;
  test.beforeEach(async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false, baseURL: base() });
    page = await ctx.newPage();
    await open(page, "");
    await ready(page);
    await focus(page);
  });
  test.afterEach(async () => {
    await page.context().close();
  });
  const keys = async (...names: string[]): Promise<void> => {
    for (const n of names) await page.keyboard.press(n);
  };
  const line = (value: string): Promise<void> => expect.poll(() => entryValue(page)).toBe(value);

  test("2,5 is one number", async () => {
    await comma(page);
    await keys("Digit2", "Comma", "Digit5");
    await line("2{,}5");
    await keys("Enter");
    await done(page, 1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "2,5");
  });
  test("{2,5} is a list of one number", async () => {
    await comma(page);
    await keys("Shift+BracketLeft", "Digit2", "Comma", "Digit5"); // (R1109: Shift + 8 is *)
    await line("\\left\\{2{,}5\\right\\}");
  });
  test("controls: the , key's place (V) and the ; key still type the separator", async () => {
    await comma(page);
    await keys("Digit2", "KeyV", "Digit5", "Semicolon", "Digit3");
    await line("2;5;3");
  });
  test("control: with the point the comma key types the separator", async () => {
    await keys("Digit2", "Comma", "Digit5");
    await line("2,5");
  });
  test("control: the screen's comma key types the separator in comma mode", async () => {
    await comma(page);
    await keys("Digit2");
    await page.locator('[data-key="comma"]').click();
    await focus(page);
    await keys("Digit5");
    await line("2;5");
  });
});

test.describe("R1108: typed on a hardware keyboard, type mode", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await ready(page);
    await page.evaluate(() => window.n62.session.setView("cas"));
    await focus(page);
    await page.keyboard.type("s"); // the first hardware letter asks for the index
    await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
    await expect
      .poll(async () => {
        await page.evaluate(() => window.n62.entry.clear());
        await page.keyboard.type("solve(");
        return (await entryValue(page)).startsWith("solve") ? "pair" : "call";
      })
      .toBe("call");
    await page.evaluate(() => window.n62.entry.clear());
  });

  for (const entry of ["textbook", "line"] as const) {
    test.describe(`${entry} entry`, () => {
      const typed = async (page: Page, text: string): Promise<string> => {
        await page.evaluate((m) => {
          window.n62.session.setEntry(m);
          window.n62.entry.clear();
          window.n62.entry.focus();
        }, entry);
        await page.keyboard.type(text);
        return entryValue(page);
      };

      test("student_cdf(5,2) is 0.949030260585", async ({ page }) => {
        expect(await typed(page, "student_cdf(5,2)")).toBe("\\operatorname{student\\_cdf}\\left(5,2\\right)");
        await page.keyboard.press("Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "0.949030260585");
      });
      test("binomial_cdf( and a name with two _ are the function", async ({ page }) => {
        expect(await typed(page, "binomial_cdf(")).toBe("\\operatorname{binomial\\_cdf}\\left(\\placeholder{}\\right)");
        expect(await typed(page, "number_of_edges(")).toBe("\\operatorname{number\\_of\\_edges}\\left(\\placeholder{}\\right)");
      });
      test("x_1+2: the subscript ends before the operator", async ({ page }) => {
        expect(await typed(page, "x_1+2")).toBe("x_1+2");
        await page.keyboard.press("Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "x_1+2");
      });
      test("other keys leave the subscript too", async ({ page }) => {
        expect(await typed(page, "x_1-x_2")).toBe("x_1-x_2");
        expect(await typed(page, "max(x_1,x_2)")).toBe("\\max\\left(x_1,x_2\\right)");
        expect(await typed(page, "(x_1)+1")).toBe("\\left(x_1\\right)+1");
        expect(await typed(page, "x_12=3")).toBe("x_{12}=3");
        expect(await typed(page, "x_1^2")).toBe(entry === "line" ? "x_1\\char\"5E 2" : "x_1^2");
      });
      test("control: a . and an unknown word's ( stay in the subscript, refused as before", async ({ page }) => {
        expect(await typed(page, "log_2(8")).toContain("log_{2\\left(8");
        expect(await typed(page, "x_1.5")).toContain("x_{1.5}");
      });
      test("√9 is 3, 3√2 is 3 times the root", async ({ page }) => {
        const root = entry === "line" ? "\\operatorname{\\mathrm{sqrt}}\\left(9\\right)" : "\\sqrt9";
        expect(await typed(page, "√9")).toBe(root);
        await page.keyboard.press("Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "3");
        expect(await typed(page, "3√2")).toContain("sqrt");
      });
    });
  }

  test("a keyboard with a √ key: its keydown is the root too, after a subscript as well", async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    const root = async (): Promise<void> => {
      await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "√", text: "√" });
      await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "√" });
    };
    await root();
    await page.keyboard.type("9");
    expect(await entryValue(page)).toBe("\\sqrt9");
    await page.evaluate(() => window.n62.entry.clear());
    await page.keyboard.type("x_1");
    await root();
    await page.keyboard.type("4");
    expect(await entryValue(page)).toBe("x_1\\sqrt4");
    await cdp.detach();
  });

  test("control: type mode's comma and the numpad's decimal key type the mark", async ({ page }) => {
    await comma(page);
    await focus(page);
    await page.keyboard.type("2,5;");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", code: "NumpadDecimal", key: ",", text: ",", location: 3 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", code: "NumpadDecimal", key: ",", location: 3 });
    await cdp.detach();
    expect(await entryValue(page)).toBe("2{,}5;{,}");
  });
});
