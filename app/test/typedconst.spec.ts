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

// The rest of R1110 (pass 382): before an exponent the word is still a constant, and an i the line uses as its own name
// is that letter after a number too. Every result is derived by hand.
const run = async (page: Page, text: string, result: string | RegExp): Promise<void> => {
  await page.keyboard.press("Enter");
  await done(page, 1);
  await expect(lastResult(page), text).toHaveAttribute("data-text", result);
};

for (const entry of ["textbook", "line"] as const) {
  test.describe(`a power's base and the line's own i, ${entry} entry`, () => {
    test.beforeEach(async ({ page }) => {
      await page.evaluate((m) => window.n62.session.setEntry(m), entry);
    });

    /** x² on an empty line, then `text` typed into its base. */
    const inBase = async (page: Page, text: string): Promise<string> => {
      await tap(page, ["sq"]);
      await page.evaluate(() => window.n62.entry.focus());
      await page.keyboard.type(text);
      return entryValue(page);
    };

    test("x² then pi is π²", async ({ page }) => {
      expect(await inBase(page, "pi")).toBe(entry === "textbook" ? "\\pi^2" : "\\left(\\pi\\right)\\char\"5E 2"); // (line entry's ^ is a character)
    });
    for (const text of ["pin", "pi2"]) {
      test(`x² then ${text} keeps its letters`, async ({ page }) => {
        const line = await inBase(page, text);
        expect(line).toContain(text);
        expect(line).not.toContain("\\pi");
      });
    }
    test("pi typed over the x of x_1 stays pi_1", async ({ page }) => {
      expect(await typed(page, "x_1")).toBe("x_1");
      await page.evaluate(() => {
        const mf = document.querySelector("math-field") as unknown as { selection: { ranges: [number, number][] } };
        mf.selection = { ranges: [[0, 1]] };
      });
      await page.keyboard.type("pi");
      expect(await entryValue(page)).toBe("pi_1");
    });

    // [typed, result]: 2+4+6+8 = 20; 1+3+5+7 = 16; (2·1)²+(2·2)² = 20; 2^(2·1)+2^(2·2) = 4+16 = 20 (line: 4+8 = 12); 2,4,6
    const letter: readonly (readonly [string, string | RegExp])[] = [
      ["sum(2i,i,1,4)", "20"],
      ["sum(2i+1,i,0,3)", "16"],
      ["sum((2i)^2,i,1,2)", "20"],
      ["sum(2^2i,i,1,2)", entry === "textbook" ? "20" : "12"], // (line entry: 2^2 times i)
      ["seq(2i,i,1,3)", /^\[2,4,6\]$/],
    ];
    for (const [text, result] of letter) {
      test(`${text} keeps the letter i`, async ({ page }) => {
        expect(await typed(page, text)).not.toContain("imaginaryI");
        await run(page, text, result);
      });
    }
    // 5+4i twice is 10+8i; (3+4i)(1−2i) = 11−2i
    const unit: readonly (readonly [string, RegExp])[] = [
      ["sum(5+4i,k,1,2)", /^10\+8\*?i$/],
      ["(3+4i)*(1-2i)", /^11-2\*?i$/],
    ];
    for (const [text, result] of unit) {
      test(`${text} keeps the imaginary unit`, async ({ page }) => {
        expect(await typed(page, text)).toContain("imaginaryI");
        await run(page, text, result);
      });
    }
    test("with the decimal comma the ; names the i as the comma does: sum(2i;i;1;4) is 20", async ({ page }) => {
      await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
      expect(await typed(page, "sum(2i;i;1;4)")).not.toContain("imaginaryI");
      await run(page, "sum(2i;i;1;4)", "20");
    });
    test("max(2i,k) keeps the imaginary unit", async ({ page }) => {
      expect(await typed(page, "max(2i,k)")).toContain("2\\imaginaryI");
    });
    test("f(i):=2i, then f(3) is 6", async ({ page }) => {
      expect(await typed(page, "f(i):=2i")).not.toContain("imaginaryI");
      await page.keyboard.press("Enter");
      await done(page, 1);
      await typed(page, "f(3)");
      await page.keyboard.press("Enter");
      await done(page, 2);
      await expect(lastResult(page)).toHaveAttribute("data-text", "6");
    });
    test("Σ from i=1 to 4 with 2i typed in its body keeps the letter i", async ({ page }) => {
      await tap(page, ["tmpl"]);
      await page.getByTestId("menu").locator('[data-id="sum"]').tap();
      await expect(page.getByTestId("menu")).toBeHidden();
      await page.evaluate(() => window.n62.entry.focus());
      for (const [i, box] of ["i", "1", "4", "2i"].entries()) {
        if (i > 0) await page.keyboard.press("ArrowRight");
        await page.keyboard.type(box);
      }
      expect(await entryValue(page)).not.toContain("imaginaryI");
      await run(page, "Σ", "20");
    });
    test("the i that turns the earlier 2i into a letter is one Undo step", async ({ page }) => {
      expect(await typed(page, "sum(2i,i")).toContain("2i,i");
      await page.keyboard.press("Control+z");
      expect(await entryValue(page)).toContain("2\\imaginaryI,i");
    });
    test("a word that goes on after the comma leaves the imaginary units, and the caret: max(2i+3i,4i,im", async ({ page }) => {
      expect(await typed(page, "max(2i+3i,4i,im")).toContain("2\\imaginaryI+3\\imaginaryI,4\\imaginaryI,im\\right)");
    });

    // R1110f2: the variable box names the i as the comma does, an i named to the right of the caret counts, and a
    // subscript's i is not the line's name.
    /** A template from Tmpl on an empty line, its boxes typed in the order ▶ walks them. */
    const template = async (page: Page, id: string, boxes: readonly string[]): Promise<string> => {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["tmpl"]);
      await page.getByTestId("menu").locator(`[data-id="${id}"]`).tap();
      await expect(page.getByTestId("menu")).toBeHidden();
      await page.evaluate(() => window.n62.entry.focus());
      for (const [k, box] of boxes.entries()) {
        if (k > 0) await page.keyboard.press("ArrowRight");
        await page.keyboard.type(box);
      }
      return entryValue(page);
    };
    const back = async (page: Page, n: number): Promise<void> => {
      for (let k = 0; k < n; k++) await page.keyboard.press("ArrowLeft");
    };
    const units = (line: string): number => line.split("\\imaginaryI").length - 1;

    // ∫₀¹ 2i di = 1; ∂(2i)/∂i = 2; 2i at i = 3 is 6
    const variable: readonly (readonly [string, readonly string[], string])[] = [
      ["integral", ["0", "1", "2i", "i"], "1"],
      ["deriv", ["2i", "i"], "2"],
      ["evalat", ["2i", "i", "3"], "6"],
    ];
    for (const [id, boxes, result] of variable) {
      test(`${id}: the variable box names the i, the result is ${result}`, async ({ page }) => {
        expect(await template(page, id, boxes)).not.toContain("imaginaryI");
        await run(page, id, result);
      });
    }
    test("one Undo after the variable i gives the units back, and a word going on does too", async ({ page }) => {
      expect(units(await template(page, "integral", ["0", "1", "2i+3i", "i"]))).toBe(0);
      await page.keyboard.press("Control+z");
      expect(units(await entryValue(page))).toBe(2);
      expect(units(await template(page, "integral", ["0", "1", "2i+3i", "im"]))).toBe(2);
      expect(await entryValue(page)).toContain("im");
    });
    // Σ walks variable, from, to, body: the body typed first leaves the units right of the variable's caret. 2+4+6+8 = 20
    test("Σ: the variable i typed after the body turns the body's 2i", async ({ page }) => {
      await template(page, "sum", ["k", "1", "4", "2i"]);
      await page.evaluate(() => {
        const mf = document.querySelector("math-field") as unknown as { position: number; getElementInfo(o: number): { latex?: string } | undefined };
        let o = 0;
        while (mf.getElementInfo(o)?.latex !== "k") o++;
        mf.position = o;
      });
      await page.keyboard.press("Backspace");
      await page.keyboard.type("i");
      expect(units(await entryValue(page))).toBe(0);
      await run(page, "Σ", "20");
    });
    // the i already named to the right of the caret: 2+4+6+8 = 20, ∂(2i)/∂i = 2
    test("sum(k,i,1,4) with k replaced by 2i is 20", async ({ page }) => {
      await typed(page, "sum(k,i,1,4)");
      await back(page, 7);
      await page.keyboard.press("Backspace");
      await page.keyboard.type("2i");
      expect(await entryValue(page)).not.toContain("imaginaryI");
      await run(page, "sum(2i,i,1,4)", "20");
    });
    test("∂k/∂i with k replaced by 2i is 2", async ({ page }) => {
      await template(page, "deriv", ["k", "i"]);
      await back(page, 1);
      await page.evaluate(() => {
        const mf = document.querySelector("math-field") as unknown as { position: number; getElementInfo(o: number): { latex?: string } | undefined };
        let o = 0;
        while (mf.getElementInfo(o)?.latex !== "k") o++;
        mf.position = o;
      });
      await page.keyboard.press("Backspace");
      await page.keyboard.type("2i");
      expect(await entryValue(page)).not.toContain("imaginaryI");
      await run(page, "∂", "2");
    });
    for (const text of ["x_i", "V_i"]) {
      test(`the i of ${text} is no name: the 2i after it is the imaginary unit`, async ({ page }) => {
        await typed(page, text);
        await page.keyboard.press("ArrowRight");
        await page.keyboard.type(text === "x_i" ? "+2i" : "*(1+2i)");
        expect(await entryValue(page)).toContain("2\\imaginaryI");
      });
    }
    test("x_1+2i holds the imaginary unit", async ({ page }) => {
      await typed(page, "x_1");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.type("+2i");
      expect(await entryValue(page)).toContain("2\\imaginaryI");
    });
    test("∫ with the variable x keeps the unit: ∫₀¹ 2i dx = 2i", async ({ page }) => {
      expect(units(await template(page, "integral", ["0", "1", "2i", "x"]))).toBe(1);
      await run(page, "∫", /^2\*?i$/);
    });
    test("∫ with the variable i keeps the unit in the upper bound", async ({ page }) => {
      expect(units(await template(page, "integral", ["0", "2i", "k", "i"]))).toBe(1);
    });
    test("evaluate-at 2i with x = 3 keeps the unit", async ({ page }) => {
      expect(units(await template(page, "evalat", ["2i", "x", "3"]))).toBe(1);
      await run(page, "evalat", /^2\*?i$/);
    });
  });
}
