// SPDX-License-Identifier: GPL-3.0-or-later
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

// R1110 (owner, 2026-12-29): on a hardware keyboard the word `pi` typed alone is π, and an `i` right after a number is
// the imaginary unit; every other letter stays a letter. What the line shows is what is computed. |3+4i| = 5 and
// sin(π/6) = 1/2 are derived; the rest is what the keys type.
const ready = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
const done = (page: Page, count: number): Promise<void> =>
  expect(page.locator('[data-status="done"]')).toHaveCount(count, { timeout: 15_000 });

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await ready(page);
  await page.evaluate(() => {
    window.n62.session.setView("cas");
    window.n62.entry.focus();
  });
  await page.keyboard.type("s"); // the first hardware letter asks for Find's index, which makes `abs(` a call
  await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
  await expect.poll(async () => (await typed(page, "solve(")).startsWith("solve")).toBe(false);
  await page.evaluate(() => window.n62.entry.clear());
});

const typed = async (page: Page, text: string): Promise<string> => {
  await page.evaluate(() => {
    window.n62.entry.clear();
    window.n62.entry.focus();
  });
  await page.keyboard.type(text);
  return entryValue(page);
};

for (const view of ["home", "cas"] as const) {
  for (const entry of ["textbook", "line"] as const) {
    test.describe(`${view}, ${entry} entry`, () => {
      test.beforeEach(async ({ page }) => {
        await page.evaluate(
          ([v, m]) => {
            window.n62.session.setView(v);
            window.n62.session.setEntry(m);
          },
          [view, entry] as const,
        );
      });

      test("2*pi is 2π", async ({ page }) => {
        expect(await typed(page, "2*pi")).toBe("2\\times\\pi");
      });
      test("2pi is 2π", async ({ page }) => {
        expect(await typed(page, "2pi")).toBe("2\\pi");
      });
      test("sin(pi/6) is 1/2", async ({ page }) => {
        const line = await typed(page, "sin(pi/6)");
        expect(line).toContain("\\pi");
        expect(line).not.toMatch(/(?<!\\)pi/);
        await page.keyboard.press("Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", /^(1\/2|0\.5)$/);
      });
      test("abs(3+4i) is 5", async ({ page }) => {
        expect(await typed(page, "abs(3+4i)")).toContain("4\\imaginaryI");
        await page.keyboard.press("Enter");
        await done(page, 1);
        await expect(lastResult(page)).toHaveAttribute("data-text", "5");
      });
    });
  }
}

test.describe("controls and the word going on", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["pin", "pin"],
    ["api", "api"],
    ["p*i", "p\\times i"],
    ["i", "i"],
    ["xi", "xi"],
    ["x2i", "x2i"],
    ["2in", "2in"],
    ["2i2", "2i2"],
    ["pi2", "pi2"],
    ["pie", "pie"],
  ];
  for (const [text, line] of cases) {
    test(`${text} stays letters`, async ({ page }) => {
      expect(await typed(page, text)).toBe(line);
    });
  }
  test("x_i and x_pi: a subscript stays letters", async ({ page }) => {
    expect(await typed(page, "x_i")).toBe("x_{i}");
    expect(await typed(page, "x_pi")).toBe("x_{pi}");
  });
  test("_ right after gives the letters back: pi_1, 2i_1", async ({ page }) => {
    expect(await typed(page, "pi_1")).toBe("pi_1");
    expect(await typed(page, "2i_1")).toBe("2i_1");
  });
  test("the exponent of a subscripted name is no subscript: x_1^pi, x_1^2pi, x_1^2i", async ({ page }) => {
    expect(await typed(page, "x_1^pi")).toBe("x_1^{\\pi}");
    expect(await typed(page, "x_1^2pi")).toBe("x_1^{2\\pi}");
    expect(await typed(page, "x_1^2i")).toBe("x_1^{2\\imaginaryI}");
  });
  for (const [text, atom] of [["pi", "\\pi"], ["2i", "2\\imaginaryI"]] as const) {
    test(`evaluate-at's value box is no subscript: ${text}`, async ({ page }) => {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["tmpl"]);
      await page.getByTestId("menu").locator('[data-id="evalat"]').tap();
      await expect(page.getByTestId("menu")).toBeHidden();
      await page.evaluate(() => window.n62.entry.focus());
      await page.keyboard.type("x");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type("x");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type(text);
      expect(await entryValue(page)).toBe(`\\left.x\\right|_{x=${atom}}`);
    });
  }
  test("sum(i,i,1,4): i after ( or , is a letter", async ({ page }) => {
    expect(await typed(page, "sum(i,i,1,4)")).not.toContain("imaginaryI");
    await page.keyboard.press("Enter");
    await done(page, 1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "10");
  });
  test("every other letter after a number stays a letter", async ({ page }) => {
    for (const c of "abcdfghjklmnopqrstuvwxyzABCDFGHIJKLMNOPQRSTUVWXYZ") expect(await typed(page, `2${c}`)).toBe(`2${c}`);
  });
  test("2im( and 2isprime( are the function, not the imaginary unit", async ({ page }) => {
    for (const name of ["im", "isprime"]) expect(await typed(page, `2${name}(`)).not.toContain("imaginaryI");
  });
  test("a name prompt's text stays letters", async ({ page }) => {
    await page.evaluate(() => (window.n62.shell.prompt = { label: "Name", aside: { latex: "", chips: {} }, key: () => false, cancel: () => {} }));
    expect(await typed(page, "2i pi")).not.toMatch(/imaginaryI|\\pi/);
  });
  // The session holds a stored i under its engine name i_, so the variable is stored for real: 2·7 = 14.
  test("a stored variable i stays the user's: 2i is 14", async ({ page }) => {
    expect(await typed(page, "i:=7")).toBe("i:=7");
    await page.keyboard.press("Enter");
    await done(page, 1);
    await expect.poll(() => page.evaluate(() => window.n62.session.userNames.map((n) => n.name))).toContain("i_");
    expect(await typed(page, "2i")).toBe("2i");
    await page.keyboard.press("Enter");
    await done(page, 2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "14");
  });
  test("a stored name pi stays the user's", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.setNames([{ name: "pi" }])); // (the engine stores no pi: by hand)
    expect(await typed(page, "2pi")).toBe("2pi");
  });
  test("Undo takes the π back to the letters", async ({ page }) => {
    expect(await typed(page, "pi")).toBe("\\pi");
    await page.keyboard.press("Control+z");
    expect(await entryValue(page)).toBe("pi");
  });
});
