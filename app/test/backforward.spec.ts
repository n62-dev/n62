// SPDX-License-Identifier: GPL-3.0-or-later
// R1115: a step forward in the browser is no back press (input/backLayer.ts). After a back the browser holds the entry
// above; its forward closes nothing and opens nothing again, and one back then does what it did before. Real
// history.back() and history.forward(). The fake engine, 412 × 839.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 839 } });

const find = (p: Page) => p.getByTestId("find");
const layer = (p: Page) => p.evaluate(() => (history.state as { n62Layer?: number } | null)?.n62Layer);
const armed = (p: Page) => p.evaluate(() => window.n62.session.shift);
const gone = (p: Page) => expect.poll(() => p.url()).toBe("about:blank"); // back left the app
/** One step through the history, up to its popstate and whatever traversal the app answers it with. */
async function step(p: Page, way: "back" | "forward"): Promise<void> {
  await p.evaluate((w) => new Promise<void>((done) => (addEventListener("popstate", () => done(), { once: true }), history[w]())), way);
  await p.waitForTimeout(250);
}

test.beforeEach(async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
});

test("Find with Shift armed: back disarms Shift, forward leaves Find open, back closes it, back leaves", async ({ page }) => {
  await tap(page, ["math", "shift"]);
  await expect(find(page)).toBeVisible();
  await expect.poll(() => layer(page)).toBe(1);
  await step(page, "back");
  expect(await armed(page)).toBe(false);
  await step(page, "forward");
  await expect(find(page)).toBeVisible();
  expect(await armed(page)).toBe(false); // nothing is opened again
  expect(await layer(page)).toBe(0);
  await step(page, "back");
  await expect(find(page)).toBeHidden();
  await page.goBack();
  await gone(page);
});

test("nothing open: forward, once and twice, leaves no dead entry, so one back leaves", async ({ page }) => {
  await tap(page, ["math", "shift"]);
  await expect.poll(() => layer(page)).toBe(1);
  await step(page, "back");
  await step(page, "back");
  await expect(find(page)).toBeHidden();
  await step(page, "forward");
  await step(page, "forward");
  await expect(find(page)).toBeHidden();
  expect(await layer(page)).toBeUndefined();
  await page.goBack();
  await gone(page);
});

test("after a reload, forward onto the entry above goes back to the app's own", async ({ page }) => {
  await tap(page, ["math"]);
  await expect.poll(() => layer(page)).toBe(0);
  await step(page, "back");
  // (the layers' code comes when the browser is idle after the start; it listens from then on)
  const code = page.waitForResponse((r) => r.url().includes("/input/backLayer.ts"));
  await page.reload();
  await code;
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await page.waitForTimeout(250);
  await step(page, "forward");
  expect(await layer(page)).toBeUndefined();
  await page.goBack();
  await gone(page);
});

test("after a reload with two layers open, one back closes the layer opened then", async ({ page }) => {
  await tap(page, ["math", "shift"]);
  await expect.poll(() => layer(page)).toBe(1);
  await page.reload();
  await expect(page.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
  await tap(page, ["math"]);
  await expect(find(page)).toBeVisible();
  await expect.poll(() => layer(page)).toBe(0);
  await step(page, "back");
  await expect(find(page)).toBeHidden();
});
