// SPDX-License-Identifier: GPL-3.0-or-later
// R1124 (F688): a picked sum beside × was drawn bare: 2, ×, the pick 3+4i read `2×3+4i` and answered 6+8i, right for the pick,
// wrong as written (6+4i). Where the drawn value is a sum (+, − between terms, or ±) and × or ÷ stands beside it, written or
// not, the line holds real brackets (R1102's), in Home and CAS, textbook and one-line. Expected values: by hand, exact in
// Gaussian integers: 2(3+4i) = 6+8i, 2/(3+4i) = 0.24−0.32i, (3+4i)/2 = 1.5+2i, (3+4i)(1+1) = 6+8i.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap, tapTwice } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const done = (page: Page) => page.locator('[data-status="done"]');
const rowLatex = (page: Page) => page.evaluate(() => window.n62.session.items.at(-1)?.latex);
const results = (page: Page) => page.locator('[data-testid="result"] .result');
const top = (page: Page) => results(page).last();
const pickTop = (page: Page) => tapTwice(top(page));

/** A first row from `latex`. */
async function row(page: Page, latex: string, view: "home" | "cas" = "home"): Promise<void> {
  await page.evaluate((v) => window.n62.session.setView(v), view);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(done(page)).toHaveCount(1);
}

/** The unit view's row 5 ± 1 km, then Home: its pick is ☰ › 6 there, and its chip is drawn `5.0±1.0 km`. */
async function sigmaRow(page: Page): Promise<void> {
  await tap(page, ["@place", "d5", "d5", "shift", "comma", "d1", "enter", "d4", "d9", "enter"]); // the box's unit: km
  await expect(page.locator('.history [data-status="done"]')).toHaveCount(1);
  await tap(page, ["@home"]);
  await page.waitForFunction(() => window.n62.session.view === "home");
  await page.evaluate(() => window.n62.entry.clear());
}
async function sigmaPick(page: Page): Promise<void> {
  const before = await entryValue(page);
  await page.evaluate(() => window.n62.session.setView("units"));
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["up", "@menu", "d6"]);
  await page.waitForFunction(() => window.n62.session.view === "home");
  await expect.poll(() => entryValue(page)).not.toBe(before);
}
const oneLine = (page: Page) => page.evaluate(() => window.n62.session.setEntry("line"));

const CHIP = String.raw`\\res\{\d+\}\{.*?\}`;
const PAIRED = String.raw`\\left\(${CHIP}\\right\)`;
const re = (s: string): RegExp => new RegExp(`^${s}$`);
const COMPLEX = "1.5\\times2+4\\imaginaryI";
const approx = (l: string): string => `\\operatorname{approx}\\left(${l}\\right)`;

/** Enter the line: the row holds it, with `value` drawn and `mark` (null: none, a CAS row). */
async function enter(page: Page, line: RegExp, value: string, mark: "=" | "≈" | "⚠" | null, rows = 2): Promise<void> {
  expect(await entryValue(page)).toMatch(line);
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(rows);
  expect(await rowLatex(page)).toMatch(line);
  await expect(top(page)).toHaveAttribute("data-text", value);
  const drawn = page.locator("article.item").last().getByTestId("mark");
  if (mark === null) await expect(drawn).toHaveCount(0);
  else await expect(drawn).toHaveAttribute("data-mark", mark);
}

interface Pick {
  name: string;
  /** The first row, and the pick of its result onto Home's or CAS's line. */
  start: (page: Page) => Promise<void>;
  pick: (page: Page) => Promise<void>;
  /** Home's or CAS's finished rows once the line is entered. */
  rows: number;
  two: Want;
  over: Want;
  under: Want;
}
type Want = [value: string, mark: "=" | "≈" | "⚠" | null];
const PICKS: Pick[] = [
  { name: "3+4i", start: (p) => row(p, COMPLEX), pick: pickTop, rows: 2, two: ["6+8*i", "="], over: ["0.24-0.32*i", "="], under: ["1.5+2*i", "="] },
  { name: "CAS 3+4i", start: (p) => row(p, approx(COMPLEX), "cas"), pick: pickTop, rows: 2, two: ["6+8*i", null], over: ["(6-8*i)/25", null], under: ["(3+4*i)/2", null] },
  { name: "5±1 km", start: sigmaRow, pick: sigmaPick, rows: 1, two: ["10", "≈"], over: ["0.4", "≈"], under: ["2.5", "≈"] },
];

for (const p of PICKS)
  for (const line of [false, true]) {
    const mode = `${p.name}, ${line ? "one-line" : "textbook"}`;

    test(`${mode}: 2, ×, the pick`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await tap(page, ["d2", "mul"]);
      await p.pick(page);
      await enter(page, re(String.raw`2\\times${PAIRED}`), ...p.two, p.rows);
    });

    test(`${mode}: the pick, then × 2`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await p.pick(page);
      await tap(page, ["mul", "d2"]);
      await enter(page, re(String.raw`${PAIRED}\\times ?2`), ...p.two, p.rows);
    });

    test(`${mode}: 2, then the pick`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await tap(page, ["d2"]);
      await p.pick(page);
      await enter(page, re(String.raw`2\\times${PAIRED}`), ...p.two, p.rows);
    });

    test(`${mode}: the pick, then a bracket`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await p.pick(page);
      await tap(page, ["paren", "d2"]);
      await enter(page, re(String.raw`${PAIRED}\\left\(2\\right\)`), ...p.two, p.rows);
    });

    test(`${mode}: ⌫ after × gives the bare chip back, Undo is one step`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await p.pick(page);
      const bare = await entryValue(page);
      await tap(page, ["mul"]);
      expect(await entryValue(page)).toMatch(re(String.raw`${PAIRED}\\times`));
      await tap(page, ["bksp"]);
      expect(await entryValue(page)).toBe(bare);
      await tap(page, ["mul"]);
      await tap(page, ["undo"]);
      expect(await entryValue(page)).toBe(bare);
    });

    // A sign or ÷ before a chip that is already on the line.
    test(`${mode}: − typed before the chip`, async ({ page }) => {
      if (line) await oneLine(page);
      await p.start(page);
      await p.pick(page);
      const bare = await entryValue(page);
      await tap(page, ["left", "sub"]);
      expect(await entryValue(page)).toMatch(re(String.raw`-${PAIRED}`));
      await tap(page, ["bksp"]);
      expect(await entryValue(page)).toBe(bare);
    });

    if (line) {
      test(`${mode}: ÷ before the pick`, async ({ page }) => {
        await oneLine(page);
        await p.start(page);
        await tap(page, ["d2", "div"]);
        await p.pick(page);
        await enter(page, re(String.raw`2\\div ?${PAIRED}`), ...p.over, p.rows);
      });

      test(`${mode}: ÷ after the pick`, async ({ page }) => {
        await oneLine(page);
        await p.start(page);
        await p.pick(page);
        await tap(page, ["div", "d2"]);
        await enter(page, re(String.raw`${PAIRED}\\div ?2`), ...p.under, p.rows);
      });
    }
  }

for (const line of [false, true])
  test(`×, then the caret before a chip on the line, ${line ? "one-line" : "textbook"}: 2× typed before it`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, COMPLEX);
    await pickTop(page);
    await tap(page, ["left", "d2", "mul"]);
    await enter(page, re(String.raw`2\\times${PAIRED}`), "6+8*i", "=");
  });

test("the pick, then a letter", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await tap(page, ["x"]);
  expect(await entryValue(page)).toMatch(re(`${PAIRED}x`));
});

test("an Alpha-lock word after the pick: the first letter brackets, the next ones join, ⌫ takes them back", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  const bare = await entryValue(page);
  await tap(page, ["alpha", "alpha", "x"]);
  expect(await entryValue(page)).toMatch(re(`${PAIRED}D`));
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toBe(bare);
  await tap(page, ["x", "x"]);
  expect(await entryValue(page)).toMatch(re(String.raw`${PAIRED}\\operatorname\{DD\}`));
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toMatch(re(`${PAIRED}D`));
});

for (const f of [
  { name: "a Greek letter", latex: "\\lambda", line: String.raw`\\lambda` },
  { name: "a matrix", latex: "\\begin{pmatrix}1\\end{pmatrix}", line: String.raw`\\begin\{pmatrix\}1\\end\{pmatrix\}` },
])
  test(`the pick, then ${f.name}`, async ({ page }) => {
    await row(page, COMPLEX);
    await pickTop(page);
    await page.evaluate((latex) => window.n62.entry.run({ kind: "insert", latex }), f.latex);
    expect(await entryValue(page)).toMatch(re(`${PAIRED}${f.line}`));
  });

test("a second pick after a sum brackets the first one too", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await pickTop(page);
  expect(await entryValue(page)).toMatch(re(String.raw`${PAIRED}\\times${PAIRED}`));
});

test("Ans after a picked sum: the sum is in brackets", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await tap(page, ["shift", "add"]);
  expect(await entryValue(page)).toMatch(re(String.raw`${PAIRED}(\\times)?\\ans`));
});

// R1124f1: a bracket after a letter, a name, Ans or a chip is a call or an index, and a × written there breaks the next key
// (f+×…): a chip such a thing is typed before stays bare, as on phase-1 (F692).
for (const line of [false, true]) {
  test(`${line ? "one-line" : "textbook"}: a letter typed before a negative chip leaves it bare`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, "3-4.5");
    await pickTop(page);
    await tap(page, ["left", "x"]);
    expect(await entryValue(page)).toMatch(re(`x${CHIP}`));
  });
}

/** The caret before the chip on the line, the hardware keyboard on the field. */
async function before(page: Page): Promise<void> {
  await tap(page, ["left"]);
  await page.evaluate(() => window.n62.entry.focus());
}

for (const view of ["home", "cas"] as const)
  for (const line of [false, true]) {
    const mode = `${view === "home" ? "Home" : "CAS"}, ${line ? "one-line" : "textbook"}`;
    const start = async (page: Page): Promise<void> => {
      if (line) await oneLine(page);
      await row(page, view === "home" ? COMPLEX : approx(COMPLEX), view);
    };

    test(`${mode}: f typed before a picked 3+4i is a product, not a call`, async ({ page }) => {
      await start(page);
      await pickTop(page);
      await before(page);
      await page.keyboard.type("f");
      await enter(page, re(`f${CHIP}`), "f*(3+4*i)", null);
    });

    test(`${mode}: f+ typed before a picked 3+4i gets no × and no brackets`, async ({ page }) => {
      await start(page);
      await pickTop(page);
      await before(page);
      await page.keyboard.type("f+");
      await enter(page, re(String.raw`f\+${CHIP}`), "f+3+4*i", null);
    });

    test(`${mode}: f+ and the pick, the + deleted, is the product`, async ({ page }) => {
      await start(page);
      await page.evaluate(() => window.n62.entry.focus());
      await page.keyboard.type("f+");
      await pickTop(page);
      await tap(page, ["left", "bksp"]);
      await enter(page, re(`f${CHIP}`), "f*(3+4*i)", null);
    });
  }

const LIST = "\\left[5,6,7\\right]";
const SCALED = "[-7.5,-9,-10.5]";
for (const line of [false, true]) {
  const mode = line ? "one-line" : "textbook";

  test(`Home, ${mode}: a stored list L typed before a picked −1.5 is scaled, not indexed`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, `${LIST}\\blacktriangleright L`);
    await page.evaluate(() => window.n62.session.submit("3-4.5"));
    await expect(done(page)).toHaveCount(2);
    await pickTop(page);
    await before(page);
    await page.keyboard.type("L");
    await enter(page, re(`L${CHIP}`), SCALED, "=", 3);
  });

  test(`Home, ${mode}: a list Ans typed before a picked −1.5 keeps its meaning`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, "3-4.5");
    await page.evaluate((l) => window.n62.session.submit(l), LIST);
    await expect(done(page)).toHaveCount(2);
    await tapTwice(results(page).first());
    await tap(page, ["left", "shift", "add"]);
    await enter(page, re(String.raw`\\ans(\\times)?${CHIP}`), SCALED, "=", 3);
  });

  test(`Home, ${mode}: a two-letter Alpha word typed before a picked 3+4i keeps its meaning`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, COMPLEX);
    await pickTop(page);
    await tap(page, ["left", "alpha", "alpha", "x", "x"]);
    await enter(page, re(String.raw`\\operatorname\{DD\}${CHIP}`), "DD*(3+4*i)", null);
  });

  // The rule holds whatever follows the chip too: brackets for a key after it would make the call.
  test(`Home, ${mode}: f typed before the chip, then × 2 after it, is no call`, async ({ page }) => {
    if (line) await oneLine(page);
    await row(page, COMPLEX);
    await pickTop(page);
    await before(page);
    await page.keyboard.type("f");
    await tap(page, ["right", "mul", "d2"]);
    expect(await entryValue(page)).not.toContain("\\left(");
  });
}

// The other atoms that would call or index: a Greek letter and a subscripted name.
for (const c of [
  { name: "λ", latex: "\\lambda", line: String.raw`\\lambda` },
  { name: "x₁", latex: "x_{1}", line: String.raw`x_\{?1\}?` },
])
  test(`${c.name} typed before a picked 3+4i leaves it bare`, async ({ page }) => {
    await row(page, COMPLEX);
    await pickTop(page);
    await tap(page, ["left"]);
    await page.evaluate((latex) => window.n62.entry.run({ kind: "insert", latex }), c.latex);
    expect(await entryValue(page)).toMatch(re(`${c.line}${CHIP}`));
  });

// Controls: right as a product, so the brackets stay.
for (const c of [
  { name: "2×", keys: ["d2", "mul"], line: String.raw`2\\times` },
  { name: "a minus sign", keys: ["sub"], line: "-" },
  { name: "a closing bracket", keys: ["paren", "d2", "right"], line: String.raw`\\left\(2\\right\)` },
  { name: "a fraction", keys: ["d1", "div", "d2", "right"], line: String.raw`\\frac\{?1\}?\{?2\}?` },
  { name: "a root", keys: ["shift", "sq", "d4", "right"], line: String.raw`\\sqrt\{?4\}?` },
  { name: "π", keys: ["shift", "d3"], line: String.raw`\\pi ?` },
])
  test(`control: ${c.name} typed before a picked 3+4i on the line brackets it`, async ({ page }) => {
    await row(page, COMPLEX);
    await pickTop(page);
    await tap(page, ["left", ...c.keys]);
    expect(await entryValue(page)).toMatch(re(`${c.line}${PAIRED}`));
  });

// A polar value is no sum: the app draws it with \mathbin round the angle sign, so × beside it is right as written.
for (const c of [
  { name: "a negative angle", input: "3-4\\imaginaryI" },
  { name: "a positive angle", input: "3+4\\imaginaryI" },
])
  for (const line of [false, true])
    test(`control: a polar pick with ${c.name} beside ×, ${line ? "one-line" : "textbook"}, stays bare`, async ({ page }) => {
      if (line) await oneLine(page);
      await row(page, c.input);
      await tap(page, ["frac"]);
      await expect(top(page)).toHaveAttribute("data-text", /^5∡/);
      await tap(page, ["d2", "mul"]);
      await pickTop(page);
      await tap(page, ["mul", "d2"]);
      expect(await entryValue(page)).toMatch(re(String.raw`2\\times\\res\{\d+\}\{.*measuredangle.*\}\\times ?2`));
    });

test("textbook: ÷ typed before a chip on the line brackets it", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await tap(page, ["left", "div"]);
  expect(await entryValue(page)).toMatch(re(String.raw`\\frac\{\\placeholder\{\}\}\{\\placeholder\{\}\}${PAIRED}`));
});

// R1110's word rule goes on with the caret before a chip: the letters leave the chip bare (R1124f1), the i after 2 becomes
// the unit, and the next letter, ⌫ and Undo find the line as the key left it.
for (const c of [
  { name: "3+4i", input: COMPLEX },
  { name: "−1.5", input: "3-4.5" },
])
  for (const line of [false, true])
    test.describe(`a hardware keyboard before a picked ${c.name}, ${line ? "one-line" : "textbook"}`, () => {
      let bare = "";
      test.beforeEach(async ({ page }) => {
        if (line) await oneLine(page);
        await row(page, c.input);
        await page.evaluate(() => window.n62.entry.focus());
        await page.keyboard.type("s"); // the first hardware letter asks for Find's index, which makes `int(` a call
        await page.evaluate(() => (0, eval)('import("/src/find/finder.ts").then((m) => m.loadIndex(true))') as Promise<unknown>);
        await page.evaluate(() => window.n62.entry.clear());
        await pickTop(page);
        bare = await entryValue(page);
        await tap(page, ["left"]);
        await page.evaluate(() => window.n62.entry.focus());
      });

      test("2in keeps the letters", async ({ page }) => {
        await page.keyboard.type("2in");
        expect(await entryValue(page)).toMatch(re(`2in${CHIP}`));
      });

      test("2int( is the ∫ call", async ({ page }) => {
        await page.keyboard.type("2int(");
        const l = await entryValue(page);
        expect(l).toMatch(/^2\\operatorname\{int\}\\left\(/);
        expect(l).not.toContain("2\\imaginaryI");
      });

      test("2i, then ⌫, gives the bare chip back", async ({ page }) => {
        await page.keyboard.type("2i");
        expect(await entryValue(page)).toMatch(re(String.raw`2\\imaginaryI${CHIP}`));
        await page.keyboard.press("Backspace");
        expect(await entryValue(page)).toBe(`2${bare}`);
      });

      test("2i, then Undo, gives the letter i", async ({ page }) => {
        await page.keyboard.type("2i");
        await page.keyboard.press("Control+z");
        expect(await entryValue(page)).toMatch(re(`2i${CHIP}`));
      });
    });

// Controls: right as written, so bare.
const BARE = [
  { name: "a single number beside ×", input: "3-1.5", keys: ["d2", "mul"], after: ["mul", "d2"] },
  { name: "−1.5 after ×", input: "3-4.5", keys: ["d2", "mul"], after: [] },
  { name: "a ×10ⁿ pick beside ×", input: "\\sqrt{2}\\times10^{-10}", keys: ["d2", "mul"], after: ["mul", "d2"] },
  { name: "a sum after +", input: COMPLEX, keys: ["d2", "add"], after: ["add", "d2"] },
] as const;
for (const c of BARE)
  for (const line of [false, true])
    test(`control: ${c.name}, ${line ? "one-line" : "textbook"}, stays bare`, async ({ page }) => {
      if (line) await oneLine(page);
      await row(page, c.input);
      await tap(page, [...c.keys]);
      await pickTop(page);
      await tap(page, [...c.after]);
      expect(await entryValue(page)).not.toContain("\\left(");
      expect(await entryValue(page)).toContain("\\res{");
    });

test("control: a sum alone, then =, stays bare", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await tap(page, ["shift", "d6"]);
  await page.keyboard.press("Enter");
  expect(await entryValue(page)).not.toContain("\\left(");
});

test("control: Ans beside × has no brackets", async ({ page }) => {
  await row(page, COMPLEX);
  await tap(page, ["d2", "mul", "shift", "add"]);
  expect(await entryValue(page)).toBe("2\\times\\ans");
});

test("control: a sum in brackets gets no second pair from × outside them", async ({ page }) => {
  await row(page, COMPLEX);
  await tap(page, ["d2", "mul", "paren"]);
  await pickTop(page);
  await tap(page, ["right", "mul", "d2"]);
  expect(await entryValue(page)).toMatch(re(String.raw`2\\times${PAIRED}\\times ?2`));
});

test("control: textbook ÷ needs none, the fraction brackets", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await tap(page, ["div"]);
  expect(await entryValue(page)).toMatch(re(String.raw`\\frac\{${CHIP}\}\{\\placeholder\{\}\}`));
});

// The ∫ template after the pick is a factor with no × too: (3+4i)·∫₀¹x dx = 1.5+2i.
test("the pick, then ∫", async ({ page }) => {
  await row(page, COMPLEX);
  await pickTop(page);
  await page.evaluate(() => window.n62.entry.run({ kind: "insert", latex: "\\int_{0}^{1}x\\,\\mathrm{d}x" }));
  await enter(page, re(String.raw`${PAIRED}\\int.*`), "1.5+2*i", "=");
});

// A ⌫ or Del (a cut: lineclip.spec.ts) that brings × up to a bare chip: `2×5+` and the pick, the `5+` taken out, is 2(3+4i) = 6+8i.
async function fivePlus(page: Page): Promise<string> {
  await row(page, COMPLEX);
  await tap(page, ["d2", "mul", "d5", "add"]);
  await pickTop(page);
  const line = await entryValue(page);
  expect(line).not.toContain("\\left(");
  return line;
}
const TAKEN = [
  { name: "⌫ ⌫", run: (page: Page) => tap(page, ["left", "bksp", "bksp"]) },
  {
    name: "Del Del",
    run: async (page: Page) => {
      await tap(page, ["left", "left", "left"]);
      await page.evaluate(() => window.n62.entry.focus());
      await page.keyboard.press("Delete");
      await page.keyboard.press("Delete");
    },
  },
];
for (const t of TAKEN)
  for (const line of [false, true])
    test(`${t.name} beside a picked sum, ${line ? "one-line" : "textbook"}: the chip gets its brackets`, async ({ page }) => {
      if (line) await oneLine(page);
      await fivePlus(page);
      await t.run(page);
      await enter(page, re(String.raw`2\\times${PAIRED}`), "6+8*i", "=");
    });

test("the last ⌫ that brackets the chip is one Undo step", async ({ page }) => {
  await fivePlus(page);
  await tap(page, ["left", "bksp"]);
  const before = await entryValue(page);
  await tap(page, ["bksp"]);
  expect(await entryValue(page)).toMatch(re(String.raw`2\\times${PAIRED}`));
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe(before);
});

test("⌫ at the start of the bracket keeps it, and the next one takes the ×", async ({ page }) => {
  await row(page, COMPLEX);
  await tap(page, ["d2", "mul"]);
  await pickTop(page);
  const paired = await entryValue(page);
  await tap(page, ["left", "left", "bksp"]);
  expect(await entryValue(page)).toBe(paired);
  await tap(page, ["bksp"]);
  await enter(page, re(String.raw`2${PAIRED}`), "6+8*i", "=");
});
