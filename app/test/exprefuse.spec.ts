// SPDX-License-Identifier: GPL-3.0-or-later
// R1099 (F674): = in an exponent (xʸ 2 then = with no ▶) is refused, where Solve found x = 1 for −x^{2=−4} (right: ±2);
// 2 then a unit key on Home reads the line the key alone reads. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";
import type * as Finder from "../src/find/finder.ts";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

const alert = (page: Page) => page.locator("article.item").last().getByRole("alert");

test("Solve: −x^{2=−4} says why under E1 and finds no root; x² = 4 beside it is read", async ({ page }) => {
  await tap(page, ["@place", "d4"]);
  await tap(page, ["@symb"]);
  await expect(page.getByTestId("entry-label")).toHaveText("E1:");
  await tap(page, ["neg", "x", "pow", "d2", "shift", "dot", "neg", "d4", "enter"]);
  const e1 = page.locator('.slot[data-name="E1"]');
  await expect(e1.getByRole("alert")).toContainText("= cannot stand in an exponent: press ▶ first");
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(0);

  // the control: ▶ first
  await tap(page, ["@symb"]);
  await e1.locator(".body").click();
  await tap(page, ["shift", "esc", "x", "pow", "d2", "right", "shift", "dot", "d4", "enter"]);
  await expect(e1.getByRole("alert")).toHaveCount(0);
  await tap(page, ["@num"]);
  await expect(page.locator('[data-testid="solve-table"] tr[data-name]')).toHaveCount(1);
});

test("Home: 2 then a unit key reads the unit line, as the key alone does", async ({ page }) => {
  await page.evaluate(async () => {
    const url = "/src/find/finder.ts";
    const f = (await import(/* @vite-ignore */ url)) as typeof Finder;
    const it = (await f.loadIndex(true)).byId.get("unit:F");
    if (!it) throw new Error("no unit:F in the index");
    window.n62.userKeys.set("u3", "primary", f.bindingOf(it));
  });
  const why = "F is a unit: units come with the unit view";
  await tap(page, ["u3", "enter"]);
  await expect(alert(page)).toContainText(why);
  await tap(page, ["shift", "esc", "d2", "u3", "enter"]);
  await expect(page.locator("article.item")).toHaveCount(2);
  await expect(alert(page)).toContainText(why);
});
