// SPDX-License-Identifier: GPL-3.0-or-later
// R1096 (F671): a history result drawn as a product (2×10⁻⁹, 3√2, 2x²) went on the line bare, so the next key took its
// last factor only: 2×10⁻⁹ then x² was 2×10⁻¹⁸, marked exact. It goes in within brackets, as a sum does (R746). Picked by
// two taps and by ▲ Enter (the empty line), in textbook and one-line entry. Expected values: mpmath (oracle), 40 digits: (2e-9)² = 4e-18;
// 1/4.7e-6 = 10⁷/47; (3e3)² = 9e6; (3√2)² = 18; (2x²)² = 4x⁴; 5/2e-9 = 2.5e9; 6/(3√2) = √2; (2e-9)! = 0.999999998845569;
// 1/(1/2e-9+1/5) = 5/2500000001 (= 1.9999999992e-9).
import { expect, test, type Page } from "@playwright/test";
import { entryValue, lastResult, open, tap, tapTwice, unitsKey } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const done = (page: Page) => page.locator('[data-status="done"]');
/** The exact text of the last row (Giac's, `full`), once `n` rows are done. */
async function full(page: Page, n: number): Promise<string | undefined> {
  await expect(done(page)).toHaveCount(n);
  return page.evaluate(() => window.n62.session.items.at(-1)?.full);
}
/** `latex` as the first row of the view. */
async function first(page: Page, latex: string, view: "home" | "cas"): Promise<void> {
  await page.evaluate((v) => window.n62.session.setView(v), view);
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(done(page)).toHaveCount(1);
}
/** The two ways to pick the newest row's result, with the line empty or not. */
const PICK = {
  "two taps": (page: Page) => tapTwice(page.locator('[data-testid="result"] .result').first()),
  "▲ Enter": (page: Page) => tap(page, ["up", "enter"]),
} as const;

/** name, view, the row's input, extras, the keys before the pick, the keys after it, the exact result. */
interface Row {
  name: string;
  view: "home" | "cas";
  input: string;
  sci?: boolean;
  line?: boolean;
  before?: string[];
  after: string[];
  want: string;
}
const rows: Row[] = [
  { name: "2×10⁻⁹, x²", view: "home", input: "2\\emark-9", after: ["sq"], want: "1/250000000000000000" },
  { name: "4.7×10⁻⁶, x⁻¹", view: "home", input: "4.7\\emark-6", after: ["shift", "div"], want: "10000000/47" },
  { name: "SCI 3×10³ (1500×2), x²", view: "home", input: "1500\\times2", sci: true, after: ["sq"], want: "9000000" },
  { name: "CAS 3√2, x²", view: "cas", input: "\\sqrt{18}", after: ["sq"], want: "18" },
  { name: "CAS 2x², x²", view: "cas", input: "2x^{2}", after: ["sq"], want: "4*x^4" },
  { name: "one-line 5÷, then 2×10⁻⁹", view: "home", input: "2\\emark-9", line: true, before: ["d5", "div"], after: [], want: "2500000000" },
  { name: "one-line CAS 6÷, then 3√2", view: "cas", input: "\\sqrt{18}", line: true, before: ["d6", "div"], after: [], want: "sqrt(2)" },
];

for (const r of rows)
  // ▲ picks only on an empty line (routeMore.ts historyKey): a row with keys before the pick has two taps alone
  for (const [how, pick] of Object.entries(PICK).filter(([how]) => !r.before || how === "two taps"))
    // the two "before" rows are one-line cases; the others hold in both entries
    for (const line of r.line ? [true] : [false, true]) {
    test(`${r.name}, ${line ? "one-line" : "textbook"}, picked by ${how}: the whole value is taken`, async ({ page }) => {
      if (line) await page.evaluate(() => window.n62.session.setEntry("line"));
      if (r.sci) await page.evaluate(() => window.n62.session.setFormat("sci"));
      await first(page, r.input, r.view);
      if (r.before) await tap(page, r.before);
      await pick(page);
      await tap(page, [...r.after, "enter"]);
      expect(await full(page, 2)).toBe(r.want);
    });
    }

test("2×10⁻⁹ then ! takes the whole value", async ({ page }) => {
  await first(page, "2\\emark-9", "home");
  await PICK["two taps"](page);
  await tap(page, ["shift", "d9"]);
  await tap(page, ["d1"]); // the palette's `!`, the first of its second row, is picked by its number
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(2);
  await expect(lastResult(page)).toHaveAttribute("data-text", "0.999999998846");
});

test("2×10⁻⁹ then ∥ 5 takes the whole value", async ({ page }) => {
  await first(page, "2\\emark-9", "home");
  await PICK["two taps"](page);
  await tap(page, ["shift", "paren", "d5", "enter"]);
  expect(await full(page, 2)).toBe("5/2500000001");
});

test("control: the picked product is one unit box on the units key, and the caret enters it", async ({ page }) => {
  await first(page, "2\\emark-9", "home");
  await PICK["two taps"](page);
  expect(await entryValue(page)).toBe("\\left(2\\times10^{-9}\\right)");
  await tap(page, ["left", "left", "d3"]); // ◀ past the bracket, into the exponent
  expect(await entryValue(page)).toContain("10^{-93}");
  await tap(page, ["bksp"]);
  await unitsKey(page);
  expect(await page.evaluate(() => window.n62.unitView?.view.ids.filter((id) => id !== "end"))).toEqual(["u1"]);
});

test("control: × still goes between a number and the picked product", async ({ page }) => {
  await first(page, "2\\emark-9", "home");
  await tap(page, ["d2"]);
  await PICK["two taps"](page);
  expect(await entryValue(page)).toBe("2\\times\\left(2\\times10^{-9}\\right)");
});
