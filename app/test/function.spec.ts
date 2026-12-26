// SPDX-License-Identifier: GPL-3.0-or-later
// Function app key-sequence tests on the real engine (docs/shifts/brief.md section 8, item 2).
// Expected numbers: oracle = mpmath 1.3.0 at 30 digits, rounded to 12 significant digits.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, flick, open, tap, tapCounts, unitsKey } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

/** Enter sin(x) in F1 and x^3-2x in F2 from Home, by keys. */
async function defineTwo(page: Page): Promise<void> {
  await tap(page, ["@symb"]);
  await expect(page.locator('[data-app="function"]')).toBeVisible();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "symb");
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["sin", "x", "enter"]);
  await tap(page, ["down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
  await tap(page, ["x", "pow", "d3", "right", "sub", "d2", "x", "enter"]);
  expect(await entryValue(page)).toBe("x^3-2x");
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\sin\\left(x\\right)");
  await expect(page.locator('[data-name="F2"] .math')).toHaveAttribute("data-latex", "x^3-2x");
}

const engineHome = (page: Page, giac: string): Promise<string> =>
  page.evaluate(async (g) => (await window.n62.calc.home(g, { digits: 12, angle: "rad", format: "std" })).display, giac);

test("Function: sin(x) and x^3-2x are drawn; the trace y comes from the engine", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@plot"]);
  await expect(page.locator(".board canvas")).toBeVisible();
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  expect(await page.evaluate(() => window.n62.plot.curves)).toBe(2);
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "0");
  // one trace step is 0.1 at the default window (virtual-calc, G2 item 24)
  await tap(page, ["right", "right", "right", "right", "right", "right"]);
  await expect(page.getByTestId("trace-x")).toHaveText("0.6");
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "0.564642473395"); // oracle
  expect(await engineHome(page, "sin(0.6)")).toBe("0.564642473395");
  // ▼ traces F2: 0.6^3 - 1.2 = -0.984 (derived)
  await tap(page, ["down"]);
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "-0.984");
});

test("Function: Num shows a table whose values match the engine", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@num"]);
  // Num starts at 0 with step 0.1 (virtual-calc, G2 items 19 and 24)
  await expect(page.locator('[data-testid="num-table"] td.x').first()).toHaveText("0");
  await expect(page.locator('[data-testid="num-table"] td.x').nth(1)).toHaveText("0.1");
  await tap(page, ["@menu", "d2", "d1", "enter"]); // step 1
  const row = page.locator('[data-testid="num-table"] tr:has(td[data-x="1"])');
  await expect(row.locator("td").nth(1)).toHaveAttribute("data-text", "0.841470984808"); // oracle sin(1)
  await expect(row.locator("td").nth(2)).toHaveAttribute("data-text", "-1");
  expect(await engineHome(page, "sin(1)")).toBe("0.841470984808");
  // start 0.5 through the entry line, step 0.25 through the menu
  await tap(page, ["d0", "dot", "d5", "enter"]);
  await expect(page.locator('[data-testid="num-table"] td.x').first()).toHaveText("0.5");
  await tap(page, ["@menu", "d2", "d0", "dot", "d2", "d5", "enter"]);
  await expect(page.locator('[data-testid="num-table"] td.x').nth(1)).toHaveText("0.75");
  // ▼ scrolls by a row
  await tap(page, ["down"]);
  await expect(page.locator('[data-testid="num-table"] td.x').first()).toHaveText("0.75");
});

test("Function: root, extremum and intersection from the Plot menu (oracle)", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["down"]); // trace F2
  await tap(page, Array<string>(10).fill("right")); // x = 1
  await expect(page.getByTestId("trace-x")).toHaveText("1");
  await tap(page, ["@menu", "d1"]); // Root
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237"); // oracle sqrt(2)
  await expect(page.getByTestId("readout-info")).not.toHaveText(/⚠/);
  await tap(page, ["@menu", "d2"]); // Extremum near 1.414
  await expect(page.getByTestId("readout-x")).toHaveText("0.816496580928"); // oracle sqrt(2/3)
  await expect(page.getByTestId("readout-y")).toHaveText("\u22121.0886621079"); // oracle
  await tap(page, Array<string>(8).fill("right")); // 0.8 → 1.6
  await expect(page.getByTestId("trace-x")).toHaveText("1.6");
  // Intersection asks for the second function: the other functions that are on, then the x-axis (virtual-calc, G2 item 25)
  await tap(page, ["@menu", "d3"]);
  const list = page.getByTestId("menu").getByRole("menu");
  await expect(list).toHaveAttribute("aria-label", "Intersection of F2(x) and");
  await expect(list.getByRole("menuitem")).toHaveText(["1F1(x)", "2x-axis"]);
  await tap(page, ["d1"]); // F1
  await expect(page.getByTestId("readout-x")).toHaveText("1.61784493243"); // oracle findroot
  await expect(page.getByTestId("readout-y")).toHaveText("0.998893418501");
});

test("Function: definitions, window and view survive a reload", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await page.evaluate(() => window.n62.shell.flush());
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.n62?.shell?.current !== undefined, undefined, { timeout: 20_000 });
  await expect(page.locator('[data-app="function"]')).toBeVisible();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "plot");
  await tap(page, ["@symb"]);
  await expect(page.locator('[data-name="F2"] .math')).toHaveAttribute("data-latex", "x^3-2x");
});

test("Function: a sign change at the pole of 1/x is not a root: ⚠ and no x", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["d1", "div", "x", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["right", "right"]); // x = 0.2
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "5"); // derived
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("readout-info")).toContainText("⚠");
  await expect(page.getByTestId("readout-x")).toHaveCount(0);
});

test("Function: signed area of x^2 from 0 to 1 is 1/3 (derived)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["x", "sq", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["@menu", "d5"]); // start at x = 0
  await tap(page, Array<string>(10).fill("right")); // x = 1
  await expect(page.getByTestId("trace-x")).toHaveText("1");
  await tap(page, ["enter"]);
  await expect(page.getByTestId("readout-Signed area")).toHaveText("0.333333333333");
});

test("Function: Intersection with the x-axis is a root; Esc steps back out of the list", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["down", ...Array<string>(10).fill("right")]); // F2 at x = 1
  await tap(page, ["@menu", "d3"]);
  await expect(page.getByTestId("menu").getByRole("menu")).toHaveAttribute("aria-label", "Intersection of F2(x) and");
  await tap(page, ["esc"]); // back one level (R15c: no close-all key)
  await expect(page.getByTestId("menu").getByRole("menu")).toHaveAttribute("aria-label", "Plot menu");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("menu")).toHaveCount(0);
  await expect(page.getByTestId("readout-x")).toHaveCount(0);
  await tap(page, ["@menu", "d3", "d2"]); // x-axis
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237"); // oracle sqrt(2), as golden root-sqrt2
  await expect(page.getByTestId("readout-y")).toHaveText("0");
  // the plain menu comes back on the next Menu press
  await tap(page, ["@menu"]);
  await expect(page.getByTestId("menu").getByRole("menu")).toHaveAttribute("aria-label", "Plot menu");
});

test("Function: Num shows NaN at the pole of 1/x (virtual-calc, G2 item 19)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["d1", "div", "x", "enter", "@num"]);
  const cell = (x: string) => page.locator(`[data-testid="num-table"] tr:has(td[data-x="${x}"]) td`).nth(1);
  await expect(cell("0")).toHaveAttribute("data-text", "NaN");
  await expect(cell("0.1")).toHaveAttribute("data-text", "10");
  await expect(cell("0.3")).toHaveAttribute("data-text", "3.33333333333");
});

test("Function: Num shows NaN where the engine has no value, sin(x)/x at 0, and the CSV row says NaN (G168f1; virtual-calc, G2 items 19 and 22)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["sin", "x", "right", "div", "x", "enter"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\frac{\\sin\\left(x\\right)}{x}");
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="num-table"] tr:has(td[data-x="0"]) td').nth(1)).toHaveAttribute("data-text", "NaN");
  // the text the Copy key and Menu's CSV item copy (copy.spec.ts holds the clipboard path)
  const csv = await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { numCsv(): Promise<string | undefined> }).numCsv());
  expect(csv?.split("\r\n").slice(0, 2)).toEqual(["x,F1", "0,NaN"]);
});

test("Esc stops a running Num job; the definitions survive", async ({ page }) => {
  await open(page, "engine=fake&delay=4000");
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["sin", "x", "enter", "@num"]);
  await page.waitForFunction(() => window.n62.shell.busy);
  await tap(page, ["esc"]);
  await page.waitForFunction(() => !window.n62.shell.busy, undefined, { timeout: 1000 });
  await tap(page, ["@symb"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\sin\\left(x\\right)");
});

test("keys typed while the app's code is still loading are kept (regression)", async ({ page }) => {
  await tap(page, ["@symb", "sin", "x", "enter", "down", "d1", "div", "x", "enter"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\sin\\left(x\\right)");
  await expect(page.locator('[data-name="F2"] .math')).toHaveAttribute("data-latex", "\\frac{1}{x}");
});

// R148f2 (F201): a view key pressed while the app loads waits behind the typing already queued (decisions.md, View keys
// and the load queue). The chunk is held by a gate: tapping fast without it passes on the old code too.
for (const view of ["plot", "num"] as const)
  test(`Symb, x²−2, Enter, ${view === "plot" ? "Plot" : "Num"} during the app's load: F1 keeps the typing, then the view opens`, async ({ page }) => {
    let release = (): void => {};
    const gate = new Promise<void>((r) => (release = r));
    await page.route(/\/src\/apps\/function\/index\.ts/, async (route) => {
      await gate;
      await route.continue();
    });
    await tap(page, ["@symb", "x", "sq", "sub", "d2", "enter", `@${view}`]);
    expect(await page.evaluate(() => window.n62.shell.loading)).toBe("function");
    release();
    await page.waitForFunction(() => window.n62.shell.loading === null, undefined, { timeout: 15_000 });
    await expect(page.getByTestId("place")).toHaveAttribute("data-view", view);
    expect(await entryValue(page)).toBe("");
    await tap(page, ["@symb"]);
    await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "x^2-2");
  });

test("Apps key lists Home, CAS and the apps; U2 (Home by default) goes back to Home", async ({ page }) => {
  await tap(page, ["@place"]);
  await expect(page.getByTestId("apps")).toBeVisible();
  await tap(page, ["d4"]);
  await expect(page.locator('[data-app="solve"]')).toBeVisible();
  await tap(page, ["@home"]);
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "home");
  await tap(page, ["d1", "add", "d1", "enter"]);
  await expect(page.locator('[data-testid="result"] .result').last()).toHaveAttribute("data-text", "2");
});

test("Function: a warned root puts ⚠ on its readout lines, a clean one does not (M4-10)", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["down"]);
  await tap(page, Array<string>(10).fill("right"));
  await tap(page, ["@menu", "d1"]); // Root
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await expect(page.getByTestId("readout").getByTestId("mark")).toHaveCount(0);
  // the same root with fewer confirmed digits than shown: the x line gets the mark, the digits stay
  await page.evaluate(() => {
    const app = window.n62.shell.loaded.function!.instance as unknown as {
      fc: { analyze(...a: unknown[]): Promise<{ x?: Record<string, unknown>; y?: Record<string, unknown> }> };
    };
    const orig = app.fc.analyze.bind(app.fc);
    app.fc.analyze = async (...a) => {
      const r = await orig(...a);
      for (const c of [r.x, r.y]) if (c) c["facts"] = { ...(c["facts"] as object), exact: false, reliableDigits: 4 };
      return r;
    };
  });
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("readout").getByTestId("mark")).toHaveText(["⚠"]); // x only: y is the exact 0 at a checked root
});

test("Function in DEG: sin(x) is drawn in degrees; the curve is 0 at 180 and 1 at 90 (R64a)", async ({ page }) => {
  await page.getByTestId("chip-angle").tap();
  expect(await page.evaluate(() => window.n62.session.settings.angle)).toBe("deg");
  await tap(page, ["@symb"]);
  await tap(page, ["sin", "x", "enter"]);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  const y = (x: number): Promise<number> =>
    page.evaluate((xv) => {
      const b = window.n62.plot.board as unknown as { objectsList: { elType: string; Y(x: number): number }[] };
      return (b.objectsList.find((o) => o.elType === "curve") as { Y(x: number): number }).Y(xv);
    }, x);
  expect(Math.abs(await y(180))).toBeLessThan(1e-12); // radians would give -0.801
  expect(await y(90)).toBeCloseTo(1, 12);
  // a window around 180, the trace at 180 reads 0 (the engine's value, in DEG)
  // move the board itself (it reports the window back to the app, as a pan would)
  await page.evaluate(() => {
    const b = window.n62.plot.board as unknown as { setBoundingBox(bb: number[], keep: boolean): void };
    b.setBoundingBox([0, 2, 360, -2], false);
  });
  await page.waitForFunction(() => {
    const f = window.n62.shell.loaded.function!.instance as unknown as { win: { xmax: number } | null };
    return f.win !== null && f.win.xmax > 300;
  });
  await page.evaluate(() => {
    const f = window.n62.shell.loaded.function!.instance as unknown as { traceTo(x: number): void };
    f.traceTo(180);
  });
  await expect(page.getByTestId("trace-x")).toHaveText("180");
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "0");
  // Root from the trace at about 175 gives 180 (the drawn curve crosses there too)
  await page.evaluate(() => {
    const f = window.n62.shell.loaded.function!.instance as unknown as { traceTo(x: number): void };
    f.traceTo(175);
  });
  await tap(page, ["@menu", "d1"]);
  await expect(page.getByTestId("readout-x")).toHaveText("180");
});

// R257: the trace y and the Num cells follow the angle unit at once (night review 2026-11-09, bu-2).
test("Function: sin(x) traced at 0.1, the angle chip to DEG: y becomes sin(0.1°) (R257)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["sin", "x", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, ["right"]);
  await expect(page.getByTestId("trace-x")).toHaveText("0.1");
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "0.0998334166468"); // oracle sin(0.1)
  await page.getByTestId("chip-angle").tap();
  expect(await page.evaluate(() => window.n62.session.settings.angle)).toBe("deg");
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "0.0017453283659"); // oracle sin(0.1°)
});

test("Function: Num of sin(x), the angle chip to DEG: the rows change without a scroll, and the CSV with them (R257)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["sin", "x", "enter", "@num"]);
  await tap(page, ["@menu", "d2", "d1", "enter"]); // step 1
  const cell = page.locator('[data-testid="num-table"] tr:has(td[data-x="1"]) td').nth(1);
  await expect(cell).toHaveAttribute("data-text", "0.841470984808"); // oracle sin(1)
  await page.getByTestId("chip-angle").tap();
  expect(await page.evaluate(() => window.n62.session.settings.angle)).toBe("deg");
  await expect(cell).toHaveAttribute("data-text", "0.0174524064373"); // oracle sin(1°)
  // the text the Copy key and Menu's CSV item copy: the full value of sin(1°), 0.0174524064372835128… (oracle)
  const csv = await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { numCsv(): Promise<string | undefined> }).numCsv());
  const row = csv?.split("\r\n").find((l) => l.startsWith("1,"));
  expect(Number(row?.split(",")[1])).toBeCloseTo(0.0174524064373, 12);
});

// R261 (night review 2026-11-09, bu-5; owner 2026-11-09): Esc puts the slot's stored text back, Enter on an empty line
// leaves the slot alone, and Menu › Clear empties it as one Undo step.
const stored = (page: Page, name: string): Promise<string | null> => page.locator(`[data-name="${name}"] .math`).getAttribute("data-latex");
const edited = (page: Page): Promise<boolean> => page.evaluate(() => window.n62.shell.entryEdited);

test("Function Symb: typed text keeps ▲▼ in the line; Esc puts F1 back, then ▼ and ▲ move (R261)", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["up"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  const f1 = await stored(page, "F1");
  await tap(page, ["add", "d1", "down"]); // control: ▼ stays in a typed line
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  expect(await edited(page)).toBe(true);
  await tap(page, ["esc"]);
  expect(await entryValue(page)).toBe(f1);
  expect(await edited(page)).toBe(false);
  await tap(page, ["down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
  await tap(page, ["up"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  expect(await entryValue(page)).toBe(f1);
});

test("Function Symb: Esc, the line cleared, Enter: F1 keeps its text (R261)", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["up", "esc", "shift", "esc"]); // Shift + Esc: Clear empties the line
  expect(await entryValue(page)).toBe("");
  await tap(page, ["enter"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\sin\\left(x\\right)");
  expect(await entryValue(page)).toBe("\\sin\\left(x\\right)");
  expect(await edited(page)).toBe(false);
});

test("Function Symb: Menu › Clear empties F1, Undo brings it back (R261)", async ({ page }) => {
  await defineTwo(page);
  await tap(page, ["up", "@menu"]);
  await expect(page.getByTestId("menu").getByRole("menuitem").first()).toHaveText("1Clear");
  await tap(page, ["d1"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveCount(0);
  await expect(page.locator('[data-name="F2"] .math')).toHaveAttribute("data-latex", "x^3-2x");
  expect(await entryValue(page)).toBe("");
  await tap(page, ["undo"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", "\\sin\\left(x\\right)");
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  expect(await entryValue(page)).toBe("\\sin\\left(x\\right)");
  expect(await page.evaluate(() => window.n62.shell.loaded.function!.instance.busy)).toBe(false);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  expect(await page.evaluate(() => window.n62.plot.curves)).toBe(2);
});

// R262: Plot's Menu › To Home takes the readout's answer to Home's line as a chip with its facts.
const menuRow = (page: Page, id: string) => page.getByTestId("menu").locator(`[role^="menuitem"][data-id="${id}"]`);
test("Function: a Root readout, Menu › To Home: one chip on Home's line; ×2 gives 2.82842712475 ≈ (R262, oracle)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["x", "pow", "d2", "right", "sub", "d2", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  // no analysis yet: To Home is there but off, so Mode keeps its tenth place (R785, docs/06 3b)
  await tap(page, ["@menu"]);
  await expect(page.getByTestId("menu").getByRole("menuitem")).toHaveCount(10);
  await expect(menuRow(page, "tohome")).toBeDisabled();
  await expect(menuRow(page, "mode")).toHaveCount(1);
  await tap(page, ["esc"]);
  await tap(page, Array<string>(10).fill("right")); // x = 1
  await expect(page.getByTestId("trace-x")).toHaveText("1");
  await tap(page, ["@menu", "d1"]); // Root
  await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237");
  await tap(page, ["@menu"]);
  await expect(menuRow(page, "tohome")).toHaveAttribute("data-count", "plot-tohome");
  await menuRow(page, "tohome").click();
  await expect(page.locator('[data-app="function"]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Object.keys(window.n62.entry.chips).length)).toBe(1);
  const chip = await page.evaluate(() => Object.values(window.n62.entry.chips)[0]);
  expect(chip?.exact).toBe(false);
  expect(chip?.value.startsWith("1.41421356237309504880")).toBe(true);
  await tap(page, ["mul", "d2", "enter"]);
  await expect(page.locator('[data-status="done"]:not([data-count])')).toHaveCount(1); // (R369: the readout's row beside it)
  // 2·√2 = 2.828427124746190… (oracle, mpmath)
  await expect(page.locator('[data-status="done"]').last().locator(".result")).toHaveAttribute("data-text", "2.82842712475");
  await expect(page.getByTestId("mark").last()).toHaveAttribute("data-mark", "≈");
});

// G603 (T6a F404): a Num cell is Home's line for the definition with x put in first. ∫_{-1}^{x} 1/T² dT diverges for
// every x ≥ 0 (a non-integrable pole at T = 0; derived): at x = 1 the cell is refused as Home refuses the typed
// integral, never Giac's closed form −1/x − 1 at 1, −2.
test("Function: F1 = ∫_{-1}^{x} 1/T² dT, Num at x = 1 is refused (the integral does not converge), not -2 (G603)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await page.evaluate((l) => window.n62.entry.run({ kind: "insert", latex: l }), "\\int_{#?}^{#?}#0\\,\\mathrm{d}#?"); // the Tmpl palette's ∫
  await tap(page, ["neg", "d1", "right", "x", "right", "d1", "div", "alpha", "div", "sq", "right", "right", "alpha", "div"]);
  expect(await entryValue(page)).toBe("\\int_{-1}^{x}\\frac{1}{T^2}\\,\\mathrm{d}T");
  await tap(page, ["enter", "@num"]);
  await tap(page, ["@menu", "d2", "d0", "dot", "d5", "enter"]); // step 0.5
  const cell = page.locator('[data-testid="num-table"] tr:has(td[data-x="1"]) td').nth(1);
  await expect(cell).toHaveAttribute("data-text", "undefined"); // Num's word for any refused cell (no new words)
  const at1 = await page.evaluate(() => {
    const a = window.n62.shell.loaded.function!.instance as unknown as { numXs: string[]; numCell(r: number, c: number): { ok: boolean; error?: string } | undefined };
    return a.numCell(a.numXs.indexOf("1"), 0);
  });
  expect(at1).toMatchObject({ ok: false, error: "integralDiverges" }); // the reason Home gives: the integral does not converge
});

// R601 (F414): a Num cell reads the names in its function as they are now: Home stores a new A, Num shows the new value.
test("Function: Home 3▶A, F1 = A·x, Num at x = 1 is 3; Home 5▶A, back to Num: 5 (R601, derived)", async ({ page }) => {
  const storeA = async (d: string, n: number, replace = false): Promise<void> => {
    await tap(page, ["@home", d, "shift", "emark", "alpha", "vars", "enter"]); // d▶A
    if (replace) await tap(page, ["enter"]); // R804: a typed name that is stored asks first; the second Enter replaces it
    await expect(page.locator('[data-status="done"]')).toHaveCount(n);
    await page.waitForFunction((v) => window.n62.session.userNames.some((u) => u.name === "A" && u.preview === v), d.slice(1));
  };
  await storeA("d3", 1);
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["alpha", "vars", "x", "enter"]);
  await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", /^A\\?(cdot)? ?x$|^Ax$/);
  await tap(page, ["@num"]);
  await tap(page, ["@menu", "d2", "d1", "enter"]); // step 1
  const cell = page.locator('[data-testid="num-table"] tr:has(td[data-x="1"]) td').nth(1);
  await expect(cell).toHaveAttribute("data-text", "3");
  await storeA("d5", 2, true);
  await tap(page, ["@num"]); // back to the app, Num view
  await expect(page.locator('[data-app="function"]')).toBeVisible();
  await expect(cell).toHaveAttribute("data-text", "5");
});

// R600 (F407): a letter the user defined as a function is a call in a definition, as in Solve: A(x+1) at x = 2 is A(3) = 9.
test("Function: Home A(x):=x², F1 = A(x+1), Num at x = 2 is 9 (R600, derived)", async ({ page }) => {
  await tap(page, ["alpha", "vars", "paren", "x", "right", "alpha", "sub", "shift", "dot", "x", "sq", "enter"]); // A(x):=x²
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "A" && u.kind === "fn"));
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["alpha", "vars", "paren", "x", "add", "d1", "enter"]); // A(x+1)
  await tap(page, ["@num"]);
  await tap(page, ["@menu", "d2", "d1", "enter"]); // step 1
  await expect(page.locator('[data-testid="num-table"] tr:has(td[data-x="2"]) td').nth(1)).toHaveAttribute("data-text", "9");
});

// R361 (owner, 2026-11-16; decisions.md "R258"): the Plot draws a function that reads a value stored in Home, at the
// engine's value (bridge-3's parts), and says what it did with a σ, a unit or a value it cannot draw. Expected values
// derived: A·x² at x = 1 is A (3, then 5); the Root of A·x² − 12 near 1 is 2 (3x² = 12).
test.describe("the Plot draws a stored value (R361)", () => {
  const storeIn = async (page: Page, keys: string[], name: string[], n: number, replace = false): Promise<void> => {
    await tap(page, ["@home", ...keys, "shift", "emark", ...name, "enter"]); // keys ▶ name
    if (replace) await tap(page, ["enter"]); // R804: a typed name that is stored asks first; the second Enter replaces it
    await expect(page.locator('[data-status="done"]')).toHaveCount(n);
  };
  const A = ["alpha", "vars"];
  /** The first drawn curve's y at x (the plot cases' read of a curve, as the DEG case). */
  const curveY = (page: Page, x: number, k = 0): Promise<number> =>
    page.evaluate(
      ([xv, kv]) => {
        const b = window.n62.plot.board as unknown as { objectsList: { elType: string; Y(x: number): number }[] };
        return b.objectsList.filter((o) => o.elType === "curve")[kv]!.Y(xv);
      },
      [x, k] as const,
    );
  const notes = (page: Page) => page.getByTestId("plot-notes");
  const keys = (page: Page): Promise<Record<string, number>> => tapCounts(page).then((c) => c.keys);
  /** F1 = A·x² in Symb. */
  async function f1(page: Page): Promise<void> {
    await tap(page, ["@symb"]);
    await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
    await tap(page, ["alpha", "vars", "x", "pow", "d2", "enter"]);
    await expect(page.locator('[data-name="F1"] .math')).toHaveAttribute("data-latex", /^A.*x\^2$/);
  }
  async function plot(page: Page): Promise<void> {
    await tap(page, ["@plot"]);
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
  }

  test("Home 3 ▶ A, F1 = A·x²: drawn, 3 at x = 1; Home 5 ▶ A, back to Plot: 5; counted; Root of A·x² − 12 still 2", async ({ page }) => {
    await storeIn(page, ["d3"], A, 1);
    await f1(page);
    await plot(page);
    await expect.poll(() => curveY(page, 1)).toBe(3);
    await expect(notes(page)).toHaveCount(0); // a plain real value: drawn, nothing to say
    await expect.poll(async () => (await keys(page))["event:plot-stored"]).toBe(1);
    expect((await keys(page))["event:plot-open"]).toBe(1);
    await storeIn(page, ["d5"], A, 2, true);
    await tap(page, ["@plot"]); // back to the app, Plot view
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
    await expect.poll(() => curveY(page, 1)).toBe(5);
    await expect.poll(async () => (await keys(page))["event:plot-open"]).toBe(2);
    expect((await keys(page))["event:plot-stored"]).toBe(2);
    // the counts export holds both
    await tapCounts(page); // the counter's chunk is in (R990)
    const exported = await page.evaluate(async () => {
      const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
      return JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> };
    });
    expect(exported.keys["event:plot-open"]).toBe(2);
    expect(exported.keys["event:plot-stored"]).toBe(2);
    // control: the engine's Root of A·x² − 12 near 1 is 2 (A = 3: Home 3 ▶ A again)
    await storeIn(page, ["d3"], A, 3, true);
    await tap(page, ["@symb", "down"]);
    await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
    await tap(page, ["alpha", "vars", "x", "pow", "d2", "right", "sub", "d1", "d2", "enter"]); // F2 = A·x² − 12
    await tap(page, ["@plot"]);
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
    await tap(page, ["down"]); // trace F2
    await expect.poll(() => curveY(page, 1, 1)).toBe(-9); // drawn too: 3 − 12
    await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { traceTo(x: number): void }).traceTo(1));
    await tap(page, ["@menu", "d1"]);
    await expect(page.getByTestId("readout-x")).toHaveText("2");
  });

  test("F2 = B·x with B complex: one note names F2 and B, not drawn; F1 = A·x² still drawn; an off slot says nothing", async ({ page }) => {
    await storeIn(page, ["d3"], A, 1);
    await storeIn(page, ["d1", "add", "d2", "shift", "d2"], ["alpha", "math"], 2); // 1+2i ▶ B
    await f1(page);
    await tap(page, ["down", "alpha", "math", "x", "enter"]); // F2 = B·x
    await tap(page, ["down", "alpha", "tmpl", "x", "enter"]); // F3 = C·x, C never stored
    await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { slots: { toggle(i: number): void } }).slots.toggle(2)); // F3 off
    await plot(page);
    await expect(notes(page)).toHaveText("F2 uses B: not drawn, its value is not a real number");
    await expect.poll(() => curveY(page, 1)).toBe(3);
    expect(await curveY(page, 1, 1)).toBeNaN();
  });

  test("A stored as 3 ± 0.1 m (G371): F1 drawn at 3, the note names σ and the unit dropped", async ({ page }) => {
    await tap(page, ["d3", "shift", "comma", "d0", "dot", "d1"]); // 3 ± 0.1
    await unitsKey(page);
    await tap(page, ["d9"]); // m
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-result").locator(".value")).toHaveText("3.00 ± 0.10");
    await tap(page, ["shift", "emark"]);
    await page.getByTestId("store").locator('[data-id="name:A"]').tap();
    await expect(page.getByTestId("store")).toBeHidden();
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await f1(page);
    await plot(page);
    await expect(notes(page)).toHaveText("F1 uses A = 3.00 ± 0.10 m: unit dropped, drawn at 3");
    await expect.poll(() => curveY(page, 1)).toBe(3);
  });

  test("controls: x² draws as before with no note; no slot on: plot.empty unchanged", async ({ page }) => {
    await tap(page, ["@symb", "x", "pow", "d2", "enter"]);
    await plot(page);
    await expect.poll(() => curveY(page, 3)).toBe(9);
    await expect(notes(page)).toHaveCount(0);
    expect((await keys(page))["event:plot-stored"]).toBeUndefined();
    await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { slots: { toggle(i: number): void } }).slots.toggle(0));
    await tap(page, ["@plot"]);
    await expect(page.locator(".note")).toHaveText("Define a function in Symb to draw it.");
  });
});

// R504: the Plot draws a slot that calls a user function defined on a line (its stored LaTeX inlined); the Root is the engine's.
test.describe("Plot of a user function (R504)", () => {
  const curveAt = (page: Page, x: number): Promise<number> =>
    page.evaluate((xv) => {
      const b = window.n62.plot.board as unknown as { objectsList: { elType: string; Y(x: number): number }[] };
      return b.objectsList.find((o) => o.elType === "curve")?.Y(xv) ?? NaN;
    }, x);
  /** Home `f(x):=x²−n`, Enter, by keys (Shift + alpha types a small letter). */
  const home = async (page: Page, n: "d2" | "d3", rows: number): Promise<void> => {
    await tap(page, ["@home", "alpha", "shift", "pow", "paren", "x", "right", "alpha", "sub", "shift", "dot", "x", "sq", "sub", n, "enter"]);
    await expect(page.locator('[data-status="done"]:not([data-count])')).toHaveCount(rows);
    await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "f" && u.kind === "fn"));
  };

  test("f(x):=x²−2, F1 = f(x): drawn, Root √2; f redefined x²−3: Root √3; counted", async ({ page }) => {
    await home(page, "d2", 1);
    await tap(page, ["@symb"]);
    await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
    await tap(page, ["alpha", "shift", "pow", "paren", "x", "enter", "@plot"]);
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
    await expect.poll(() => curveAt(page, 2)).toBe(2);
    await expect.poll(async () => (await tapCounts(page)).keys["event:plot-userfn"]).toBe(1);
    await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { traceTo(x: number): void }).traceTo(1.4));
    await tap(page, ["@menu", "d1"]);
    await expect(page.getByTestId("readout-x")).toHaveText("1.41421356237"); // oracle sqrt(2)
    await tap(page, ["esc"]);
    await home(page, "d3", 2);
    await tap(page, ["@plot"]);
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
    await expect.poll(() => curveAt(page, 2)).toBe(1);
    // the Root of x²−2 and its × are gone with the curve they were on
    await expect(page.getByTestId("readout-x")).toHaveCount(0);
    expect(await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { marks: unknown[] }).marks.length)).toBe(0);
    await page.evaluate(() => (window.n62.shell.loaded.function!.instance as unknown as { traceTo(x: number): void }).traceTo(1.4));
    await tap(page, ["@menu", "d1"]);
    await expect(page.getByTestId("readout-x")).toHaveText("1.73205080757"); // oracle sqrt(3)
    const exported = await page.evaluate(async () => {
      const { countsText } = (await (0, eval)('import("/src/state/countsFile.ts")')) as typeof import("../src/state/countsFile.ts");
      return JSON.parse(countsText(window.n62.session.taps.counts)) as { keys: Record<string, number> };
    });
    expect(exported.keys["event:plot-userfn"]).toBeGreaterThanOrEqual(1);
  });
});

// R371: Plot ☰ › Window: x range, y range, Fit y, Go to x, Default, each typed on the labelled entry line (as Num's Start and Step)
const boxOf = (page: Page): Promise<number[]> => page.evaluate(() => (window.n62.plot.board?.getBoundingBox() ?? []) as number[]);
async function plotOf(page: Page, keys: string[]): Promise<void> {
  await tap(page, ["@symb", ...keys, "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
}
test.describe("Plot ☰ › Window (R371)", () => {
  test("Window is the sixth row and opens x range, y range, Fit y, Go to x, Default; Plot stays nine rows plus Mode", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu"]);
    await expect(page.getByTestId("menu").getByRole("menuitem")).toHaveCount(10);
    await expect(page.getByTestId("menu").getByRole("menuitem", { name: /^6 Window/ })).toBeVisible();
    await tap(page, ["d6"]);
    await expect(page.getByTestId("menu").getByRole("menu")).toHaveAttribute("aria-label", "Window");
    await expect(page.getByTestId("menu").getByRole("menuitem")).toHaveText([/x range/, /y range/, /Fit y/, /Go to x/, /Default/]);
  });

  test("x range: 0 then 0.01 on the labelled line sets x to [0, 0.01]; y stays", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    const before = await boxOf(page);
    await tap(page, ["@menu", "d6", "d1"]);
    await expect(page.getByTestId("entry-label")).toHaveText("x min:");
    await tap(page, ["d0", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveText("x max:");
    await tap(page, ["d0", "dot", "d0", "d1", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveCount(0);
    await expect.poll(async () => (await boxOf(page))[0]).toBeCloseTo(0, 9);
    const b = await boxOf(page);
    expect(b[2]).toBeCloseTo(0.01, 9);
    expect(b[1]).toBeCloseTo(before[1] as number, 6); // ymax unchanged (ymin follows the board's height as the entry line comes and goes, R928)
  });

  test("y range: -2 then 30 sets y to [-2, 30]; a max below the min is refused with a notice", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d2"]);
    await expect(page.getByTestId("entry-label")).toHaveText("y min:");
    await tap(page, ["sub", "d2", "enter", "d3", "d0", "enter"]);
    await expect.poll(async () => (await boxOf(page))[3]).toBeCloseTo(-2, 9);
    expect((await boxOf(page))[1]).toBeCloseTo(30, 9);
    // a max not above the min: refused, the window stays
    await tap(page, ["@menu", "d6", "d2", "d5", "enter", "d1", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveText("y max:");
    expect((await boxOf(page))[1]).toBeCloseTo(30, 9); // ymax unchanged
  });

  test("Fit y: x² over x in [0, 2] gives y from the engine's values 0…4, with a 5 % margin", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d1", "d0", "enter", "d2", "enter"]);
    await expect.poll(async () => (await boxOf(page))[2]).toBeCloseTo(2, 9);
    await tap(page, ["@menu", "d6", "d3"]);
    await expect.poll(async () => (await boxOf(page))[3]).toBeCloseTo(-0.2, 6);
    const b = await boxOf(page);
    expect(b[1]).toBeCloseTo(4.2, 6);
    expect(b[0]).toBeCloseTo(0, 9);
    expect(b[2]).toBeCloseTo(2, 9);
  });

  test("Fit y with no function on is off, with its reason", async ({ page }) => {
    await tap(page, ["@plot"]);
    await page.waitForFunction(() => window.n62.plot.board !== undefined);
    await tap(page, ["@menu", "d6"]);
    await expect(page.getByTestId("menu").locator('[data-id="fit"]')).toBeDisabled();
  });

  test("Go to x: 2.5 puts the trace at 2.5 and its readout is the engine's value (x² = 6.25)", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d4"]);
    await expect(page.getByTestId("entry-label")).toHaveText("Go to x:");
    await tap(page, ["d2", "dot", "d5", "enter"]);
    await expect(page.getByTestId("trace-x")).toHaveText("2.5");
    await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "6.25");
    await expect(page.getByTestId("entry-label")).toHaveCount(0);
  });

  test("Go to x outside the window moves the window to it", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d4", "d5", "d0", "enter"]);
    await expect(page.getByTestId("trace-x")).toHaveText("50");
    await expect.poll(async () => { const b = await boxOf(page); return (b[0] as number) < 50 && 50 < (b[2] as number); }).toBe(true);
  });

  test("Default resets the window to x in [-10, 10]", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d1", "d0", "enter", "d2", "enter"]);
    await expect.poll(async () => (await boxOf(page))[2]).toBeCloseTo(2, 9);
    await tap(page, ["@menu", "d6", "d5"]);
    await expect.poll(async () => (await boxOf(page))[0]).toBeCloseTo(-10, 6);
    expect((await boxOf(page))[2]).toBeCloseTo(10, 6);
  });

  test("controls: no labelled line in Plot until a Window row asks for one; typing there stays dead; an arrow leaves the edit", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await expect(page.getByTestId("entry-label")).toHaveCount(0);
    await tap(page, ["d5"]);
    expect(await entryValue(page)).toBe("");
    await tap(page, ["@menu", "d6", "d4"]);
    await expect(page.getByTestId("entry-label")).toHaveText("Go to x:");
    await tap(page, ["right"]); // not edited: leaves the edit and moves the trace as before
    await expect(page.getByTestId("entry-label")).toHaveCount(0);
    await expect(page.getByTestId("trace-x")).toHaveText("0.1");
  });
});

// R579 (F358): a traced or found negative number is drawn with a true minus, as Home draws it.
test("Function: Root of x²−2 from x = −1: the trace's and the readout's x have a true minus (R579)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["x", "pow", "d2", "right", "sub", "d2", "enter", "@plot"]);
  await page.waitForFunction(() => window.n62.plot.board !== undefined);
  await tap(page, Array<string>(10).fill("left"));
  await expect(page.getByTestId("trace-x")).toHaveText("−1");
  await tap(page, ["@menu", "d1"]); // Root
  await expect(page.getByTestId("readout-x")).toHaveText("−1.41421356237"); // oracle -sqrt(2)
});

// R1064 (F597): the Window rows read a line as Num's Start and Step do (π, 1/2, √2, 2×3; oracle mpmath).
test.describe("Plot ☰ › Window reads a line (R1064)", () => {
  test("Go to x: π, √2 and 2×3 put the trace there", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    for (const [keys, x] of [
      [["shift", "d3"], "3.14159265359"],
      [["shift", "sq", "d2"], "1.41421356237"],
      [["d2", "mul", "d3"], "6"],
    ] as const) {
      await tap(page, ["@menu", "d6", "d4", ...keys, "enter"]);
      await expect(page.getByTestId("trace-x")).toHaveText(x);
      await expect(page.getByTestId("entry-label")).toHaveCount(0);
    }
  });

  test("x range: 1/2 then π sets x to [0.5, π]; y range: min 1/2", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d1", "d1", "div", "d2", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveText("x max:");
    await tap(page, ["shift", "d3", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveCount(0);
    await expect.poll(async () => (await boxOf(page))[0]).toBeCloseTo(0.5, 9);
    expect((await boxOf(page))[2]).toBeCloseTo(Math.PI, 9);
    await tap(page, ["@menu", "d6", "d2", "d1", "div", "d2", "enter"]);
    await expect(page.getByTestId("entry-label")).toHaveText("y max:");
    await tap(page, ["d3", "d0", "enter"]);
    await expect.poll(async () => (await boxOf(page))[3]).toBeCloseTo(0.5, 9);
  });

  test("a line that is no number is refused and the row asks again", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    await tap(page, ["@menu", "d6", "d4", "x", "enter"]);
    await expect(page.getByTestId("notice")).toHaveText("Not a number");
    await expect(page.getByTestId("entry-label")).toHaveText("Go to x:");
  });

  test("a late answer does not overwrite a newer line or an edit that was left", async ({ page }) => {
    await plotOf(page, ["x", "sq"]);
    // hold the engine's answer for the next line until release()
    const hold = (): Promise<void> =>
      page.evaluate(() => {
        const { fc } = window.n62.shell.loaded.function!.instance as unknown as { fc: { home(...a: unknown[]): Promise<unknown> } };
        const orig = fc.home;
        const gate = new Promise<void>((r) => Object.assign(window, { release: r }));
        fc.home = async (...a) => {
          fc.home = orig;
          const out = await orig.apply(fc, a);
          await gate;
          Object.assign(window, { landed: true });
          return out;
        };
      });
    const release = async (): Promise<void> => {
      await page.evaluate(() => (window as unknown as { release(): void }).release());
      await page.waitForFunction(() => (window as unknown as { landed?: boolean }).landed === true);
      await page.evaluate(() => Object.assign(window, { landed: false }));
    };
    // π held, then a non-number on the same row: π is dropped
    await hold();
    await tap(page, ["@menu", "d6", "d4", "shift", "d3", "enter", "shift", "esc", "x", "enter"]);
    await expect(page.getByTestId("notice")).toHaveText("Not a number");
    await release();
    await expect(page.getByTestId("entry-label")).toHaveText("Go to x:");
    await expect(page.getByTestId("trace-x")).toHaveText("0");
    // π held, then an arrow leaves the edit: π is dropped
    await tap(page, ["shift", "esc"]);
    await hold();
    await tap(page, ["shift", "d3", "enter", "shift", "esc", "right"]);
    await expect(page.getByTestId("trace-x")).toHaveText("0.1");
    await release();
    await expect(page.getByTestId("trace-x")).toHaveText("0.1");
  });
});

// R1073 (F607; owner, 2026-12-24, Q23): a cell that is no number says so, never Giac's print of an unset name; Num names
// the name once. Derived: Y·0 = 0, Y·1 = Y (no number); 3 ▶ Y gives 3·1 = 3 and 3/10 + 3 = 3.3.
test("Function: F1 = Y·x, F2 = x·3/10+Y with Y unset: Num and the trace read \"not a number\" and name Y once; stored, numbers (R1073, derived)", async ({ page }) => {
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F1(x)=");
  await tap(page, ["alpha", "d1", "x", "enter", "down"]);
  await expect(page.getByTestId("entry-label")).toHaveText("F2(x)=");
  await tap(page, ["x", "mul", "d3", "div", "d1", "d0", "right", "add", "alpha", "d1", "enter", "@num"]);
  await tap(page, ["@menu", "d2", "d1", "enter"]); // step 1
  const cells = page.locator('[data-testid="num-table"] tr:has(td[data-x="1"]) td');
  await expect(cells.nth(1)).toHaveAttribute("data-text", "not a number");
  await expect(cells.nth(2)).toHaveAttribute("data-text", "not a number");
  await expect(page.locator('[data-testid="num-table"] tr:has(td[data-x="0"]) td').nth(1)).toHaveAttribute("data-text", "0");
  await expect(page.getByTestId("num-notes")).toHaveText("Y: not a number, it holds no value");
  await tap(page, ["@plot", "right"]);
  await expect(page.getByTestId("trace-x")).toHaveText("0.1");
  await expect(page.getByTestId("trace-y")).toHaveAttribute("data-text", "not a number");
  await expect(page.getByTestId("plot-notes")).toContainText("F1 uses Y: not drawn, it holds no value");
  await tap(page, ["@home", "d3", "shift", "emark", "alpha", "d1", "enter"]); // 3▶Y
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "Y"));
  await tap(page, ["@num"]);
  await expect(cells.nth(1)).toHaveAttribute("data-text", "3");
  await expect(cells.nth(2)).toHaveAttribute("data-text", "3.3");
  await expect(page.getByTestId("num-notes")).toHaveCount(0);
});
