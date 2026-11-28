// SPDX-License-Identifier: GPL-3.0-or-later
// Throwaway probe (sandra): history scroll position after fold, scroll up, unfold. Pixel 7 = 412 x 915.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, touch } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

const LINE = '[data-testid="entry"]';
const SLICE = '[data-testid="fold-slice"]';
const keys = (p: Page) => p.getByTestId("keys");
const isFolded = (p: Page, on: boolean) => expect(keys(p)).toHaveAttribute("data-folded", String(on));

async function swipe(p: Page, sel: string, dy: number): Promise<void> {
  const f = await touch(p, sel);
  await f.move(0, dy, 4);
  await f.end();
}
const doneRows = (p: Page, n: number) =>
  expect.poll(() => p.evaluate(() => window.n62.session.items.filter((x) => x.status === "done").length)).toBe(n);
async function rows(p: Page, n: number): Promise<void> {
  for (let i = 1; i <= n; i++) {
    await tap(p, [`d${(i % 9) + 1}`, "enter"]);
    await doneRows(p, i);
  }
}
type M = { top: number; max: number; gap: number; client: number; newestInView: boolean; rows: number };
const measure = (p: Page): Promise<M> =>
  p.evaluate(() => {
    const s = document.querySelector<HTMLElement>("section.history")!;
    const last = [...s.querySelectorAll<HTMLElement>("article.item")].at(-1)!;
    const sr = s.getBoundingClientRect();
    const lr = last.getBoundingClientRect();
    const max = s.scrollHeight - s.clientHeight;
    return {
      top: Math.round(s.scrollTop), max, gap: Math.round(max - s.scrollTop), client: s.clientHeight,
      newestInView: lr.bottom <= sr.bottom + 1 && lr.top >= sr.top - 1, rows: s.querySelectorAll("article.item").length,
    };
  });
const scrollUp = async (p: Page): Promise<void> => {
  await p.evaluate(() => (document.querySelector<HTMLElement>("section.history")!.scrollTop = 200));
  await p.waitForTimeout(300);
};
const log = (label: string, m: M) => console.log(`PROBE ${label}: ${JSON.stringify(m)}`);
const settle = (p: Page) => p.waitForTimeout(400);

test.beforeEach(async ({ page }) => {
  await open(page);
  await expect(keys(page)).toHaveAttribute("data-fold-ready", "true");
  await rows(page, 25);
  await settle(page);
  log("0 keys up, after 25 rows", await measure(page));
});

test("A fold, no scroll, unfold by ⌃", async ({ page }) => {
  await swipe(page, LINE, 40); await isFolded(page, true); await settle(page);
  log("A1 folded", await measure(page));
  await page.locator(SLICE).tap(); await isFolded(page, false); await settle(page);
  log("A2 unfolded by ⌃", await measure(page));
});

test("B fold, scroll up, unfold by ⌃", async ({ page }) => {
  await swipe(page, LINE, 40); await isFolded(page, true); await settle(page);
  await scrollUp(page); log("B1 folded, scrolled up", await measure(page));
  await page.locator(SLICE).tap(); await isFolded(page, false); await settle(page);
  log("B2 unfolded by ⌃", await measure(page));
  await tap(page, ["d5"]); await settle(page); log("B3 then a digit key", await measure(page));
  await tap(page, ["enter"]); await doneRows(page, 26); await settle(page);
  log("B4 then Enter", await measure(page));
});

test("C fold, scroll up, unfold by swipe up on the line", async ({ page }) => {
  await swipe(page, LINE, 40); await isFolded(page, true); await settle(page);
  await scrollUp(page);
  await swipe(page, LINE, -40); await isFolded(page, false); await settle(page);
  log("C2 unfolded by swipe up", await measure(page));
});

test("D fold, scroll up, unfold by Esc", async ({ page }) => {
  await swipe(page, LINE, 40); await isFolded(page, true); await settle(page);
  await scrollUp(page);
  await page.keyboard.press("Escape"); await isFolded(page, false); await settle(page);
  log("D2 unfolded by Esc", await measure(page));
});

test("E fold, scroll up, pick a row, unfold by ⌃", async ({ page }) => {
  await swipe(page, LINE, 40); await isFolded(page, true); await settle(page);
  await scrollUp(page);
  const visible = page.locator("article.item").nth(3);
  await visible.locator(".in").tap(); await settle(page);
  log("E1 folded, row picked", await measure(page));
  await page.locator(SLICE).tap(); await isFolded(page, false); await settle(page);
  log("E2 unfolded by ⌃, row still picked?", { ...(await measure(page)), rows: await page.locator('[data-selected="true"]').count() });
});

test("F keys up, scroll up, digit key, then Enter", async ({ page }) => {
  await scrollUp(page); log("F1 keys up, scrolled", await measure(page));
  await tap(page, ["d5"]); await settle(page); log("F2 a digit key", await measure(page));
  await tap(page, ["enter"]); await doneRows(page, 26); await settle(page);
  log("F3 Enter", await measure(page));
});
