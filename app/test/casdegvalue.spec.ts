// SPDX-License-Identifier: GPL-3.0-or-later
// G918 (F613; owner, 2026-12-24, Q15): CAS in DEG shows the value form, as ≈ gives it, where the exact form is a number
// that still holds a trig call: "(−180cos(π)+180)/π" reads as 360/π, though cos(π) there is cos(π°). Ans and chips keep
// the exact value. Oracle: mpmath, (1−cos(π°))·180/π = 0.0861069700412635 and sin(1°) = 0.0174524064372835.
import { expect, test, type Page } from "@playwright/test";
import { KEYCOPY, open, openCopyAs, setClipboard, tap, waitStored } from "./helpers.ts";

const INTEGRAL = "\\int_0^{\\pi}\\sin\\left(x\\right)\\mathrm{d}x";
const rows = (page: Page) => page.locator('[data-status="done"]');
const result = (page: Page, n: number) => rows(page).nth(n - 1).locator(".result");
const why = (page: Page) => page.getByTestId("row-why");

/** Enter `latex` on the CAS line and wait for its row, the n-th. */
async function run(page: Page, latex: string, n: number): Promise<void> {
  await page.evaluate((l) => window.n62.session.submit(l), latex);
  await expect(rows(page)).toHaveCount(n);
}
/** The mark of the n-th row ("" for none). */
async function markOf(page: Page, n: number): Promise<string> {
  const m = rows(page).nth(n - 1).getByTestId("mark");
  return (await m.count()) === 0 ? "" : (await m.innerText()).trim();
}
/** The reason line of the last row, by its pick. */
async function reason(page: Page): Promise<string> {
  await tap(page, ["up"]);
  await expect(why(page)).toBeVisible();
  return (await why(page).innerText()).trim();
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["@cas"]);
});

test("DEG: the integral of sin from 0 to π is its value, marked and worded as ≈ gives it", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, `\\operatorname{approx}\\left(${INTEGRAL}\\right)`, 1);
  const approx = { text: (await result(page, 1).getAttribute("data-text"))!, mark: await markOf(page, 1), why: await reason(page) };
  await tap(page, ["esc"]);
  await run(page, INTEGRAL, 2);
  await expect(result(page, 2)).toHaveAttribute("data-text", approx.text);
  expect(approx.text.startsWith("0.0861069700")).toBe(true);
  expect(approx.mark).toBe("⚠");
  expect(await markOf(page, 2)).toBe("⚠");
  expect(await reason(page)).toBe(approx.why);
});

test("DEG: sin(1) is its value with ≈; the row's chip keeps the exact sine", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, "\\sin\\left(1\\right)", 1);
  await expect(result(page, 1)).toHaveAttribute("data-text", "0.0174524064373");
  expect(await markOf(page, 1)).toBe("≈");
  // what Ans and a chip take: the radian text of sin(1°), not the twelve digits drawn
  expect(await page.evaluate(() => window.n62.session.cas.at(-1)?.full)).toBe("sin(pi/180)");
});

test("DEG: a stored integral is drawn as its value; the name holds the exact value", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, `a:=${INTEGRAL}`, 1);
  expect((await result(page, 1).getAttribute("data-text"))!.startsWith("0.0861069700")).toBe(true);
  expect(await markOf(page, 1)).toBe("⚠");
  await run(page, "a-\\frac{180}{\\pi}+\\frac{180}{\\pi}\\cdot\\cos\\left(\\pi\\right)", 2);
  await expect(result(page, 2)).toHaveAttribute("data-text", "0");
});

test("DEG controls: sin(30) stays 1/2, cos(x) and x·sin(1) stay symbolic", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, "\\sin\\left(30\\right)", 1);
  await expect(result(page, 1)).toHaveAttribute("data-text", "1/2");
  expect(await markOf(page, 1)).toBe("");
  await run(page, "\\cos\\left(x\\right)", 2);
  await expect(result(page, 2)).toHaveAttribute("data-text", "cos(x)");
  await run(page, "x\\cdot\\sin\\left(1\\right)", 3);
  await expect(result(page, 3)).toHaveAttribute("data-text", "x*sin(1)");
});

// approx confirms no digit of this 0 (it prints noise): the exact form says more
test("DEG control: a value with no confirmed digit stays exact", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, "\\sin\\left(2\\right)-2\\sin\\left(1\\right)\\cos\\left(1\\right)", 1);
  expect(await result(page, 1).getAttribute("data-text")).toContain("cos(");
});

// the fix round's controls: approx confirms no digit of 1e-2000 (warn "unchecked", no count), and the shown answer of
// tan(atan(2i)) holds no trig call though Giac's unreduced text does
test("DEG control: a value with no checked digit, and an answer shown without a trig call, stay exact", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setAngle("deg"));
  await run(page, "\\arccos\\left(\\cos\\left(10^{-2000}\\right)\\right)", 1);
  expect(await result(page, 1).getAttribute("data-text")).toContain("cos(");
  await run(page, "\\tan\\left(\\arctan\\left(2\\imaginaryI\\right)\\right)", 2);
  await expect(result(page, 2)).toHaveAttribute("data-text", "2*i");
  expect(await markOf(page, 2)).toBe("");
});

test("RAD control: the integral of sin from 0 to π is 2", async ({ page }) => {
  await run(page, INTEGRAL, 1);
  await expect(result(page, 1)).toHaveAttribute("data-text", "2");
  expect(await markOf(page, 1)).toBe("");
});

// G918f1: what a value row gives as its exact value. mpmath: sin(1°) = 0.01745240643728351281941897851631619…,
// sqrt(sin(1°)) = 0.13210755632167114164138595960190045…, cos(10^-10 °) = 0.999999999999999999999998476912901066457…,
// cos(10^-10) = 0.999999999999999999995000…
test.describe("Copy and the reason line of a value row (G918f1)", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  const clipboard = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
  const exactItem = (page: Page) => page.getByRole("menuitem", { name: /^\d Exact$/ });
  /** Copy (Shift + Select) of the last row. */
  async function copied(page: Page): Promise<string> {
    await setClipboard(page, "");
    await tap(page, KEYCOPY);
    await expect.poll(() => clipboard(page)).not.toBe("");
    return clipboard(page);
  }
  /** ☰ › Copy as › Exact of the last row. */
  async function copiedExact(page: Page): Promise<string> {
    await setClipboard(page, "");
    await openCopyAs(page);
    await exactItem(page).click();
    await expect.poll(() => clipboard(page)).not.toBe("");
    return clipboard(page);
  }
  const deg = (page: Page) => page.evaluate(() => window.n62.session.setAngle("deg"));

  test("DEG sin(1): the exact value is sin(1), also after a reload", async ({ page }) => {
    await deg(page);
    await run(page, "\\sin\\left(1\\right)", 1);
    expect(await copied(page)).toMatch(/^0\.017452406437283512819418978516316\d*$/);
    expect(await copiedExact(page)).toBe("sin(1)");
    expect(await reason(page)).toMatch(/the exact value is sin\(1\)$/);
    await waitStored<{ cas: { exactShown?: string }[] }>(page, "history", (h) => h.cas[0]?.exactShown, "sin(1)");
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    expect(await reason(page)).toMatch(/the exact value is sin\(1\)$/);
  });

  test("DEG integral: Copy as Exact reads back as the same value", async ({ page }) => {
    await deg(page);
    await run(page, INTEGRAL, 1);
    expect(await copied(page)).toMatch(/^0\.086106970041263\d*$/);
    expect(await copiedExact(page)).toBe("(-180*cos(pi)+180)/pi");
    expect(await reason(page)).not.toContain("pi/180");
  });

  test("DEG solve list: Copy as Exact has braces and degrees", async ({ page }) => {
    await deg(page);
    await run(page, "\\operatorname{solve}\\left(x^2=\\sin\\left(1\\right),x\\right)", 1);
    const digits = await copied(page);
    expect(digits).toContain("0.132107556321");
    expect(digits).not.toContain("sin");
    expect(await copiedExact(page)).toBe("{-sqrt(sin(1)),sqrt(sin(1))}");
    expect(await reason(page)).not.toMatch(/list\[|pi\/180/);
  });

  test("DEG cos(10^-10): the exact value is the cosine, not 1", async ({ page }) => {
    await deg(page);
    await run(page, "\\cos\\left(10^{-10}\\right)", 1);
    await expect(result(page, 1)).toHaveAttribute("data-text", "1");
    expect(await copied(page)).toMatch(/^0\.999999999999999999999998476912901\d*$/);
    const exact = await copiedExact(page);
    expect(exact).toContain("cos(");
    expect(exact).not.toContain("pi");
    expect(await reason(page)).toContain(`the exact value is ${exact}`);
  });

  for (const angle of ["rad", "deg"] as const)
    test(`${angle} approx(cos(10^-10)): no exact value`, async ({ page }) => {
      if (angle === "deg") await deg(page);
      await run(page, "\\operatorname{approx}\\left(\\cos\\left(10^{-10}\\right)\\right)", 1);
      await expect(result(page, 1)).toHaveAttribute("data-text", "1");
      expect(await copied(page)).toMatch(angle === "rad" ? /^0\.999999999999999999995\d*$/ : /^0\.999999999999999999999998476912901\d*$/);
      await openCopyAs(page);
      await expect(exactItem(page)).toBeDisabled();
      await tap(page, ["esc"]);
      await tap(page, ["esc"]);
      expect(await reason(page)).not.toContain("exact value");
    });
});
