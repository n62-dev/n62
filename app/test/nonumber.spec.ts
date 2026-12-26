// SPDX-License-Identifier: GPL-3.0-or-later
// Function app: a cell is a number or says why not (R1073). Key sequences on the real engine.
import { expect, test } from "@playwright/test";
import { open, tap } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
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
