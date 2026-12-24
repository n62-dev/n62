// SPDX-License-Identifier: GPL-3.0-or-later
// R521 (S45 rsu-2): Solve solves with the rows' units (G500's builder, units/solveJob.ts): the answer in its row's unit,
// else the first typed unit of its dimension, else coherent SI with a prefix; Copy and To Home take the unit. Beside
// solve.spec.ts (its line), with its helpers. Expected values derived: d = v·t = (2 m/s)(3 s) = 6 m = 600 cm;
// V = Q/C = 3 pC / 1 pF = 3 V; C = Q/V = 1 pF; 600 × 2 = 1200.
import { expect, test, type Page } from "@playwright/test";
import { flick, inUnits, open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Apps → Solve → Symb (as solve.spec.ts). */
async function openSolve(page: Page): Promise<void> {
  await tap(page, ["@place", "d4"]);
  await expect(page.locator('[data-app="solve"]')).toBeVisible();
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
}
const value = (page: Page, name: string) => page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] td`);
/** In Num: select `name` and type a new value (Shift + Esc first, as solve.spec.ts). */
async function setValue(page: Page, name: string, keys: string[]): Promise<void> {
  await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
  await expect(page.getByTestId("entry-label")).toHaveText(`${name}=`);
  await tap(page, ["shift", "esc", ...keys, "enter"]);
}

test.describe("Solve solves with the rows' units (R521)", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  type Slot = { tokens: { unit: string; prefix?: string }[]; per?: number };
  const one = (unit: string, prefix?: string): Slot => ({ tokens: [{ ...(prefix ? { prefix } : {}), unit }] });
  const define = (page: Page, latex: string): Promise<void> =>
    page.evaluate((l) => (window.n62.shell.loaded.solve!.instance as unknown as { define(i: number, l: string): void }).define(0, l), latex);
  /** In Num: `name` takes `keys` as its value, then the unit through R502's box (its `set`, as the pad's Enter calls it). */
  const row = async (page: Page, name: string, keys: string[], slot: Slot | null, text = ""): Promise<void> => {
    await setValue(page, name, keys);
    await page.evaluate(([n, u]) => {
      const app = window.n62.shell.loaded.solve!.instance as unknown as { selectUnknown(n: string): void; unitRow(v: string, l: string): { set(u: unknown): void } | undefined };
      app.selectUnknown(n as string);
      app.unitRow("num", "")!.set(u);
    }, [name, slot && { slot, text }] as const);
  };
  const solveFor = async (page: Page, name: string): Promise<void> => {
    await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
    await tap(page, ["@menu", "d1"]);
  };
  const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
  /** E1 d = v·t, v = 2 m/s and t = 3 s typed with the units pad (R502: d9 = m, d3 = s). */
  async function product(page: Page): Promise<void> {
    await openSolve(page);
    await define(page, "d=v\\cdot t");
    await tap(page, ["@num"]);
    await expect(value(page, "t")).toBeVisible();
    for (const [name, keys, unit] of [["v", ["d2"], ["d9", "div", "d3"]], ["t", ["d3"], ["d3"]]] as const) {
      await page.locator(`[data-testid="solve-table"] tr[data-name="${name}"] th button`).tap();
      await tap(page, ["shift", "esc", ...keys]);
      await flick(page, "tmpl", "up");
      await inUnits(page);
      await tap(page, [...unit, "enter"]);
      await expect.poll(() => page.evaluate(() => window.n62.unitView !== undefined)).toBe(false);
    }
    await expect(value(page, "v")).toHaveText("2 m/s");
    await expect(value(page, "t")).toHaveText("3 s");
  }

  test("a product: d = v·t gives d = 6 m; with d's slot cm, 600 cm; the row keeps cm, so 500 typed on it is 500 cm", async ({ page }) => {
    await product(page);
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("6 m");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
    await row(page, "d", ["d1"], one("m", "c"), "cm");
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("600 cm");
    await setValue(page, "d", ["d5", "d0", "d0"]);
    await expect(value(page, "d")).toHaveText("500 cm");
    await expect(value(page, "d")).toHaveAttribute("data-value", "500");
  });

  test("an answer in an SI product keeps its unit: d = 600 cm, t = 3 s give v = 2 m/s, Copy 2 m/s; d from v as a known is 600 cm", async ({ page }) => {
    await openSolve(page);
    await define(page, "d=v\\cdot t");
    await tap(page, ["@num"]);
    await expect(value(page, "t")).toBeVisible();
    await row(page, "d", ["d6", "d0", "d0"], one("m", "c"), "cm");
    await row(page, "t", ["d3"], one("s"), "s");
    await setValue(page, "v", ["d1"]);
    await solveFor(page, "v");
    await expect(value(page, "v")).toHaveText("2 m/s");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
    expect(await page.evaluate(() => (window.n62.shell.loaded.solve!.instance as unknown as { units: Record<string, { slot: unknown }> }).units["v"]?.slot)).toEqual({ tokens: [{ unit: "m" }, { unit: "s" }], per: 1 });
    await tap(page, ["@menu"]);
    await page.getByTestId("menu").locator('[role^="menuitem"][data-id="copy"]').click();
    await expect.poll(() => clipboard(page)).toBe("2 m/s");
    await setValue(page, "d", ["d1"]);
    await expect(value(page, "d")).toHaveText("1 cm");
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("600 cm");
  });

  test("Q = C·V with C = 1 pF, Q = 3 pC: V = 3 V, no ⚠; C from V's answer as a known: C = 1 pF", async ({ page }) => {
    await openSolve(page);
    await define(page, "Q=C\\cdot V");
    await tap(page, ["@num"]);
    await expect(value(page, "V")).toBeVisible();
    await row(page, "C", ["d1"], one("F", "p"), "pF");
    await row(page, "Q", ["d3"], one("C", "p"), "pC");
    await solveFor(page, "V");
    await expect(value(page, "V")).toHaveText("3 V");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
    await expect(page.locator('[data-testid="solve-table"] [data-testid="mark"]')).toHaveCount(0);
    await setValue(page, "C", ["d5"]);
    await solveFor(page, "C");
    await expect(value(page, "C")).toHaveText("1 pF");
    await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "false");
  });

  for (const [latex, rows, words] of [
    ["X+A=B", [["A", ["d3"], "m"], ["B", ["d5"], "s"]], "Units don't match in E1: L vs T"],
    ["X\\cdot A=X\\cdot B", [["A", ["d2"], "m"], ["B", ["d3"], "m"]], "E1 does not fix the unit of X: give X a unit in its row"],
    ["\\exp\\left(\\frac{X}{A}\\right)=2", [["A", ["d2"], "m"]], "X sits inside exp(): give X a unit in its row"],
  ] as const)
    test(`the refusal on the report line in G500's words: ${words}`, async ({ page }) => {
      await openSolve(page);
      await define(page, latex);
      await tap(page, ["@num"]);
      await expect(value(page, "A")).toBeVisible();
      await setValue(page, "X", ["d1"]);
      for (const [name, keys, unit] of rows) await row(page, name, [...keys], one(unit), unit);
      await solveFor(page, "X");
      await expect(page.getByTestId("solve-info")).toHaveText(words);
      await expect(page.getByTestId("solve-report")).toHaveAttribute("data-warn", "true");
      await expect(value(page, "X")).toHaveText("1");
    });

  test("Copy of d = 600 cm gives 600 cm; To Home puts the chip of 600 with its unit, and the row from it says the unit was dropped", async ({ page }) => {
    await product(page);
    await row(page, "d", ["d1"], one("m", "c"), "cm");
    await solveFor(page, "d");
    await expect(value(page, "d")).toHaveText("600 cm");
    await expect.poll(() => page.evaluate(() => "d" in (window.n62.shell.loaded.solve!.instance as unknown as { copies: Record<string, string> }).copies)).toBe(true);
    await tap(page, ["@menu"]);
    await page.getByTestId("menu").locator('[role^="menuitem"][data-id="copy"]').click();
    await expect.poll(() => clipboard(page)).toBe("600 cm");
    await tap(page, ["@menu"]);
    await expect(page.getByTestId("menu").locator('[role^="menuitem"][data-id="tohome"]')).not.toHaveAttribute("aria-disabled", "true");
    await page.getByTestId("menu").locator('[role^="menuitem"][data-id="tohome"]').click();
    await expect(page.locator('[data-app="solve"]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => Object.values(window.n62.entry.chips).map((c) => [c.value, c.unit?.text, c.unit?.dim]))).toEqual([["600", "cm", "m1"]]);
    await tap(page, ["mul", "d2", "enter"]);
    const last = page.locator("article.item").last();
    await expect(last.locator(".result")).toHaveAttribute("data-text", "1200");
    await expect(last.getByTestId("unit-dropped")).toHaveText("unit dropped: Home has no units");
  });

  test("control: a unit on a row the equations do not use leaves the solve as today's (x² = 2 from 1)", async ({ page }) => {
    await openSolve(page);
    await define(page, "y=3");
    await tap(page, ["@num"]);
    await row(page, "y", ["d3"], one("m"), "m");
    await define(page, "x^2=2");
    await tap(page, ["@symb", "@num"]);
    await expect(value(page, "x")).toBeVisible();
    await setValue(page, "x", ["d1"]);
    await solveFor(page, "x");
    await expect(value(page, "x")).toHaveText("1.41421356237"); // oracle sqrt(2), solve.yaml sqrt2-pos
  });
});
