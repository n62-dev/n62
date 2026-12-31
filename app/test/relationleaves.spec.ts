// SPDX-License-Identifier: GPL-3.0-or-later
// R1123: a relation is no part of a power's base or of a typed exponent. x², x, =, 4 was (x=4)², and a typed x^2>=4 was
// x^{2>}=4, refused. Textbook entry. The lines are what the keys mean; the values are derived (3² = 9, 2^(2³) = 256).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const clear = (page: Page): Promise<void> => page.evaluate(() => window.n62.entry.clear());

// Shift + 6, the relations palette, and the keypad's = (Shift + .)
const KEYS: readonly [string, string[], string][] = [
  ["=", ["shift", "dot"], "="],
  ["≠", ["shift", "d6", "d5"], "\\ne"],
  ["<", ["shift", "d6", "d7"], "<"],
  ["≤", ["shift", "d6", "d8"], "\\le"],
  [">", ["shift", "d6", "d9"], ">"],
  ["≥", ["shift", "d6", "div"], "\\ge"],
  ["==", ["shift", "d6", "d4"], "=="],
];
// a hardware keyboard's characters (no typed ≠: != is the factorial's ! and then =, the control below)
const TYPED = ["=", "<", ">", "<=", ">="];
const BASES: readonly [string, string[], string][] = [
  ["x", ["x"], "x"],
  ["3", ["d3"], "3"],
  ["π", ["shift", "d3"], "\\pi"],
];

const PLACES: readonly [string, (page: Page) => Promise<void>][] = [
  ["Home", async () => {}],
  ["CAS", (page) => tap(page, ["@cas"])],
  [
    "Solve's E1",
    async (page) => {
      await tap(page, ["@place", "d4", "@symb"]);
      await expect(page.getByTestId("entry-label")).toHaveText("E1:");
    },
  ],
];

/** The line, without the space MathLive writes after a command before a digit or a letter. */
const line = async (page: Page): Promise<string> => (await entryValue(page)).replace(/(\\[A-Za-z]+) /g, "$1");

for (const [place, go] of PLACES) {
  for (const [name, base, latex] of BASES) {
    test(`${place}: x², ${name}, a relation key, 4 reads ${name}² and 4`, async ({ page }) => {
      await go(page);
      for (const [what, keys, rel] of KEYS) {
        await clear(page);
        await tap(page, ["sq", ...base, ...keys, "d4"]);
        await expect.poll(() => line(page), what).toBe(`${latex}^2${rel}4`);
      }
    });

    test(`${place}: x², ${name}, a typed relation, 4 reads ${name}² and 4`, async ({ page }) => {
      await go(page);
      for (const rel of TYPED) {
        await clear(page);
        await tap(page, ["sq", ...base]);
        await page.keyboard.type(`${rel}4`);
        await expect.poll(() => line(page), rel).toBe(`${latex}^2${rel}4`);
      }
    });
  }
}

const enterGives = async (page: Page, result: string): Promise<void> => {
  await page.keyboard.press("Enter");
  await expect(lastResult(page)).toHaveAttribute("data-text", result);
};

// [typed, the line in textbook entry, the value]
const TYPED_LINES: readonly [string, string, string][] = [
  ["3^2>=4", "3^2>=4", "true"],
  ["3^2<=4", "3^2<=4", "false"],
  ["3^2<4", "3^2<4", "false"],
  ["3^2>4", "3^2>4", "true"],
  ["2^2^3>=4", "2^{2^3}>=4", "true"],
];
for (const [typed, shown, value] of TYPED_LINES) {
  test(`typed ${typed} leaves the exponent and is ${value}`, async ({ page }) => {
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.type(typed);
    expect(await line(page)).toBe(shown);
    await enterGives(page, value);
  });

  test(`one-line entry: typed ${typed} is ${value}`, async ({ page }) => {
    await page.evaluate(() => window.n62.session.setEntry("line"));
    await page.evaluate(() => window.n62.entry.focus());
    await page.keyboard.type(typed);
    await enterGives(page, value);
  });
}

test("typed x^2>=4, x^2<4 and x^2>4 in CAS keep the relation out of the exponent", async ({ page }) => {
  await tap(page, ["@cas"]);
  await page.evaluate(() => window.n62.entry.focus());
  for (const typed of ["x^2>=4", "x^2<4", "x^2>4", "2^x^2>4"]) {
    await clear(page);
    await page.keyboard.type(typed);
    expect(await line(page)).toBe(typed === "2^x^2>4" ? "2^{x^2}>4" : typed);
  }
});

test("⌫ right after takes only the relation back, and Undo is one step", async ({ page }) => {
  await tap(page, ["sq", "x", "shift", "dot", "bksp"]);
  expect(await line(page)).toBe("x^2");
  await tap(page, ["add"]); // (the caret is after the power)
  expect(await line(page)).toBe("x^2+");
  await clear(page);
  await tap(page, ["sq", "x", "shift", "d6", "d8"]);
  await expect.poll(() => line(page)).toBe("x^2\\le");
  await tap(page, ["undo"]);
  expect(await line(page)).toBe("x^2");
  await clear(page);
  await page.keyboard.type("x^2>");
  await page.keyboard.press("Backspace");
  expect(await line(page)).toBe("x^2");
});

test("control: + stays in the base, (x+1)² and (3+1)²", async ({ page }) => {
  for (const base of ["x", "d3"]) {
    await clear(page);
    await tap(page, ["sq", base, "add", "d1"]);
    expect(await line(page)).toBe(`\\left(${base === "x" ? "x" : "3"}+1\\right)^2`);
  }
});

test("control: a relation inside a bracket, a call or a template stays there", async ({ page }) => {
  await tap(page, ["sq", "x", "add", "shift", "dot"]); // the base's bracket
  expect(await line(page)).toBe("\\left(x+=\\right)^2");
  await clear(page);
  await page.evaluate(() => window.n62.entry.focus());
  for (const [typed, shown] of [
    ["(x=1)^2", "\\left(x=1\\right)^2"],
    ["2^(x<1)", "2^{\\left(x<1\\right)}"],
    ["2^(x>1)", "2^{\\left(x>1\\right)}"],
    ["2^√x<1", "2^{\\sqrt{x<1}}"],
  ] as const) {
    await clear(page);
    await page.keyboard.type(typed);
    expect(await line(page)).toBe(shown);
  }
});

test("control: an empty exponent keeps the caret, and the keypad's = stays in an exponent", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.focus());
  for (const rel of ["<", ">", "="]) {
    await clear(page);
    await page.keyboard.type(`2^${rel}`);
    expect(await line(page)).toBe(`2^{${rel}}`);
  }
  await clear(page);
  await tap(page, ["d2", "pow", "x", "shift", "dot"]);
  expect(await line(page)).toBe("2^{x=}");
});

test("control: !=, := and Store ▶ as before", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("x!=4");
  expect(await line(page)).toBe("x!=4");
  await clear(page);
  await tap(page, ["sq", "x"]);
  await page.keyboard.type(":=");
  expect(await line(page)).toBe("x^2:=");
  await clear(page);
  await tap(page, ["sq", "x", "shift", "emark"]);
  expect(await line(page)).toBe("x^2\\blacktriangleright");
});

test("control: under an open sheet a typed < or > leaves the caret in the exponent", async ({ page }) => {
  await page.evaluate(() => window.n62.entry.focus());
  await page.keyboard.type("2^3");
  await tap(page, ["shift", "d6"]);
  await expect(page.getByTestId("sheet-title")).toBeVisible();
  await page.evaluate(() => window.n62.entry.focus()); // the field keeps focus while a sheet is open
  await page.keyboard.type("<>");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("sheet-title")).toHaveCount(0);
  await page.keyboard.type("4");
  expect(await line(page)).toBe("2^{34}");
});
