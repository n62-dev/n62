// SPDX-License-Identifier: GPL-3.0-or-later
// R1102 (F681): a picked chip that is a negative, a sum or a product was drawn bare under a power: 3 − 4.5, pick −1.5, x²
// read `−1.5² = 2.25`, and as written −1.5² is −2.25. The key that raises it puts it in brackets, in Home and CAS,
// textbook and one-line; ⌫ right after gives the bare chip back, and Undo is one step. Expected values: mpmath (oracle),
// 12 digits: (−1.5)! = Γ(−0.5) = −3.54490770181.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap, tapTwice } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const done = (page: Page) => page.locator('[data-status="done"]');
const rowLatex = (page: Page) => page.evaluate(() => window.n62.session.items.at(-1)?.latex);
const pickTop = (page: Page) => tapTwice(page.locator('[data-testid="result"] .result').last());
const top = (page: Page) => page.locator('[data-testid="result"] .result').last();

/** A first row whose result, picked, is a chip; `value` the chip's drawn text. */
async function chipRow(page: Page, latex: string, view: "home" | "cas" = "home"): Promise<void> {
  await page.evaluate((v) => window.n62.session.setView(v), view);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(done(page)).toHaveCount(1);
}

const CHIP = String.raw`\\res\{\d+\}\{.*\}`;
const PAIRED = String.raw`\\left\(${CHIP}\\right\)`;
/** The line a key leaves: the chip in one pair, then what the key writes. */
const after = {
  "x²": { keys: ["sq"], text: String.raw`\^\{?2\}?`, line: String.raw`\\char"5E ?2` },
  "xʸ 3": { keys: ["pow", "d3"], text: String.raw`\^\{?3\}?`, line: String.raw`\\char"5E ?3` },
  "x⁻¹": { keys: ["shift", "div"], text: String.raw`\^\{-1\}`, line: String.raw`\^\{-1\}` },
  "!": { keys: ["shift", "d9", "d1"], text: "!", line: "!" },
} as const;
type Key = keyof typeof after;

/** The row's value and mark per key, as the key on the bare chip gives them on phase-1 (the brackets change neither); null: a CAS
 *  row with no mark (a symbolic or exactly written answer). mpmath: (3+4i)! = Γ(4+4i) = 0.705864932591 − 0.496739083997i; (√2·10⁻¹⁰)! = 0.999999999918,
 *  the cube of √2·10⁻¹⁰ 2.82842712475·10⁻³⁰; (−1.5)! = −2√π. An exact CAS result is picked as maths, so CAS's chips here are approx()'s. */
type Row = Record<Key, [value: string, mark: "=" | "≈" | "⚠" | null]>;
const rows = (sq: Row["x²"], cube: Row["xʸ 3"], inv: Row["x⁻¹"], fact: Row["!"]): Row => ({ "x²": sq, "xʸ 3": cube, "x⁻¹": inv, "!": fact });
const approx = (l: string): string => `\\operatorname{approx}\\left(${l}\\right)`;
const NEG = "3-4.5";
const COMPLEX = "1.5\\times2+4\\imaginaryI";
const TINY = "\\sqrt{2}\\times10^{-10}";
const TINY_GAMMA = "Gamma(1000000000141421356237309504880168872420969807857/1000000000000000000000000000000000000000000000000)";

const chips: { name: string; view: "home" | "cas"; input: string; want: Row }[] = [
  { name: "−1.5", view: "home", input: NEG, want: rows(["2.25", "="], ["-3.375", "="], ["-0.666666666667", "≈"], ["-3.54490770181", "≈"]) },
  { name: "3+4i", view: "home", input: COMPLEX, want: rows(["-7+24*i", "="], ["-117+44*i", "="], ["0.12-0.16*i", "="], ["0.705864932591-0.496739083997*i", "⚠"]) },
  { name: "≈ a×10ⁿ", view: "home", input: TINY, want: rows(["2E-20", "≈"], ["2.82842712475E-30", "≈"], ["7071067811.87", "≈"], ["0.999999999918", "≈"]) },
  { name: "CAS −1.5", view: "cas", input: approx(NEG), want: rows(["2.25", "≈"], ["-3.375", "≈"], ["2/-3", null], ["-2*sqrt(pi)", null]) },
  { name: "CAS 3+4i", view: "cas", input: approx(COMPLEX), want: rows(["-7+24*i", null], ["-117+44*i", null], ["1/(3+4*i)", null], ["Gamma(4+4*i)", null]) },
  { name: "CAS ≈ a×10ⁿ", view: "cas", input: approx(TINY), want: rows(["2E-20", "≈"], ["2.82842712475E-30", "≈"], ["7071067811.87", "≈"], [TINY_GAMMA, null]) },
  { name: "CAS abx", view: "cas", input: "\\operatorname{expand}\\left(\\operatorname{ab}\\times x\\right)", want: rows(["(ab*x)^2", null], ["(ab*x)^3", null], ["(ab*x)^-1", null], ["(ab*x)!", null]) },
];

for (const c of chips)
  for (const [key, a] of Object.entries(after))
    for (const line of [false, true])
      test(`${c.name}, ${key}, ${line ? "one-line" : "textbook"}: the line and the row hold one pair`, async ({ page }) => {
        if (line) await page.evaluate(() => window.n62.session.setEntry("line"));
        await chipRow(page, c.input, c.view);
        await pickTop(page);
        const bare = await entryValue(page);
        expect(bare).toMatch(new RegExp(`^${CHIP}$`));
        await tap(page, [...a.keys]);
        const want = new RegExp(`^${PAIRED}${line ? a.line : a.text}$`);
        expect(await entryValue(page)).toMatch(want);
        await tap(page, ["enter"]);
        await expect(done(page)).toHaveCount(2);
        expect(await rowLatex(page)).toMatch(want);
        const [value, mark] = c.want[key as Key];
        await expect(top(page)).toHaveAttribute("data-text", value);
        const drawn = page.locator("article.item").last().getByTestId("mark");
        if (mark === null) await expect(drawn).toHaveCount(0);
        else await expect(drawn).toHaveAttribute("data-mark", mark);
      });

for (const [key, a] of Object.entries(after))
  for (const line of [false, true])
    test(`${key} on −1.5, ${line ? "one-line" : "textbook"}: ⌫ gives the bare chip back, Undo is one step`, async ({ page }) => {
      if (line) await page.evaluate(() => window.n62.session.setEntry("line"));
      await chipRow(page, "3-4.5");
      await pickTop(page);
      const bare = await entryValue(page);
      const keys = key === "xʸ 3" ? ["pow"] : [...a.keys];
      await tap(page, keys);
      const paired = await entryValue(page);
      expect(paired).toContain("\\left(\\res");
      await tap(page, ["bksp"]);
      expect(await entryValue(page)).toBe(bare);
      await tap(page, keys);
      await tap(page, ["undo"]);
      expect(await entryValue(page)).toBe(bare);
    });

test("a selected chip under x² is bracketed too", async ({ page }) => {
  await chipRow(page, "3-4.5");
  await pickTop(page);
  await tap(page, ["select", "sq"]);
  expect(await entryValue(page)).toMatch(new RegExp(`^${PAIRED}\\^\\{?2\\}?$`));
});

test("a chip already in brackets gets no second pair", async ({ page }) => {
  await chipRow(page, "3-4.5");
  await tap(page, ["paren"]);
  await pickTop(page);
  await tap(page, ["right", "sq"]);
  expect(await entryValue(page)).toMatch(new RegExp(`^${PAIRED}\\^\\{?2\\}?$`));
});

// One-line 5÷ and 5−, and a power's □ base, before a pick (the brackets come with the pick).
for (const p of [
  { name: "one-line 5÷, then a×10ⁿ", line: true, input: "\\sqrt{2}\\times10^{-10}", keys: ["d5", "div"], want: "35355339059.3" },
  { name: "one-line 5−, then −1.5", line: true, input: "3-4.5", keys: ["d5", "sub"], want: "6.5" },
  { name: "textbook 5−, then 3+4i", line: false, input: "1.5\\times2+4\\imaginaryI", keys: ["d5", "sub"], want: "2-4*i" },
])
  test(`${p.name}: the picked chip is in brackets`, async ({ page }) => {
    if (p.line) await page.evaluate(() => window.n62.session.setEntry("line"));
    await chipRow(page, p.input);
    await tap(page, p.keys);
    await pickTop(page);
    expect(await entryValue(page)).toMatch(new RegExp(`${PAIRED}$`));
    await tap(page, ["enter"]);
    await expect(done(page)).toHaveCount(2);
    await expect(top(page)).toHaveAttribute("data-text", p.want);
  });

test("a pick into a power's □ base is in brackets", async ({ page }) => {
  await chipRow(page, "3-4.5");
  await tap(page, ["d1", "sq", "left", "bksp"]);
  await pickTop(page);
  expect(await entryValue(page)).toMatch(new RegExp(`^${PAIRED}\\^\\{?2\\}?$`));
});

// Controls: what reads as one term stays bare.
for (const c of [
  { name: "an unsigned number", input: "3-1.5" },
  { name: "a ≈ unsigned number", input: "\\sqrt{2}" },
])
  test(`control: ${c.name} chip gets no brackets`, async ({ page }) => {
    await chipRow(page, c.input);
    await pickTop(page);
    await tap(page, ["sq"]);
    expect(await entryValue(page)).toMatch(new RegExp(`^${CHIP}\\^\\{?2\\}?$`));
  });

test("control: Ans stays without", async ({ page }) => {
  await chipRow(page, "3-4.5");
  await tap(page, ["sq"]);
  expect(await entryValue(page)).toMatch(/^\\ans\^\{?2\}?$/);
});

test("control: ÷ in textbook needs none, the fraction brackets", async ({ page }) => {
  await chipRow(page, "3-4.5");
  await pickTop(page);
  await tap(page, ["div"]);
  expect(await entryValue(page)).toMatch(new RegExp(`^\\\\frac\\{${CHIP}\\}\\{\\\\placeholder\\{\\}\\}$`));
});

// A unit result picked into Home (Units, then ☰ › 6): its label is no second factor.
for (const u of [
  { name: "5 km", keys: ["d5"], line: new RegExp(`^${CHIP}\\^\\{?2\\}?$`) },
  { name: "−5 km", keys: ["neg", "d5"], line: new RegExp(`^${PAIRED}\\^\\{?2\\}?$`) },
])
  test(`a picked unit result ${u.name}: brackets for the minus only`, async ({ page }) => {
    await tap(page, ["@place", "d5", ...u.keys, "enter", "d4", "d9", "enter"]); // the box's unit: km
    await expect(page.locator('.history [data-status="done"]')).toHaveCount(1);
    await tap(page, ["@home"]);
    await page.waitForFunction(() => window.n62.session.view === "home");
    await page.evaluate(() => window.n62.entry.clear());
    await page.evaluate(() => window.n62.session.setView("units"));
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["up", "@menu", "d6"]);
    await page.waitForFunction(() => window.n62.session.view === "home");
    await expect.poll(() => entryValue(page)).toContain("\\text{km}");
    await tap(page, ["sq"]);
    expect(await entryValue(page)).toMatch(u.line);
    await tap(page, ["enter"]);
    await expect(top(page)).toHaveAttribute("data-text", "25");
  });
