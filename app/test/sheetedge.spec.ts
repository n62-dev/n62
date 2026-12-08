// SPDX-License-Identifier: GPL-3.0-or-later
// R840 (owner, 2026-11-20, P1: "windows that pop open better distinguished"; docs/05 3.1): every window that pops up (a sheet at
// every level, ☰, Copy ›, Find, the uncertainty sheet) has a 2 px edge in --sheet-edge, the theme's accent, as drawn (computed style);
// a full-screen window (R778) has none; a key's pop (a key, not a window) has none. The expected colour is the token's own value,
// read from the page. At 412 × 915, the real engine for the uncertainty sheet.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, openCopyAs, sheet, sheetKey, tap } from "./helpers.ts";

test.use({ viewport: { width: 412, height: 915 } });

/** [the token as the page computes it, the outer box's border width and colour as drawn] of the open window. */
const edge = (page: Page): Promise<{ token: string; width: string; style: string; color: string }> =>
  page.evaluate(() => {
    const el = document.querySelector('[role="menu"]') as HTMLElement;
    const probe = document.createElement("i");
    probe.style.color = "var(--sheet-edge)";
    document.body.append(probe);
    const token = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(el);
    return { token, width: s.borderTopWidth, style: s.borderTopStyle, color: s.borderTopColor };
  });
async function drawn2px(page: Page): Promise<void> {
  await expect(page.locator('[role="menu"]').first()).toBeVisible();
  const e = await edge(page);
  expect(e.token, "--sheet-edge is set").not.toBe("rgba(0, 0, 0, 0)");
  expect([e.width, e.style, e.color]).toEqual(["2px", "solid", e.token]);
}

test.beforeEach(async ({ page }) => {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
});

test("Mode has a 2 px edge in --sheet-edge", async ({ page }) => {
  await tap(page, ["@mode"]);
  await drawn2px(page);
});

test("a ☰ menu has a 2 px edge in --sheet-edge", async ({ page }) => {
  await tap(page, ["@menu"]);
  await drawn2px(page);
});

test("Find has a 2 px edge in --sheet-edge", async ({ page }) => {
  await tap(page, ["math"]);
  await expect(page.getByTestId("find")).toBeVisible();
  await drawn2px(page);
});

test("Copy › has a 2 px edge in --sheet-edge", async ({ page }) => {
  await tap(page, ["d1", "add", "d1", "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(1);
  await tap(page, ["up"]);
  await openCopyAs(page);
  await drawn2px(page);
});

test("the uncertainty sheet has a 2 px edge in --sheet-edge", async ({ page }) => {
  // (12.34 ± 0.05) m × (3.2 ± 0.1) m in the unit view, then out of it (uncsheet.spec.ts t10)
  await tap(page, ["d1", "d2", "dot", "d3", "d4", "shift", "comma", "d0", "dot", "d0", "d5"]);
  await tap(page, ["mul", "d3", "dot", "d2", "shift", "comma", "d0", "dot", "d1"]);
  await flick(page, "tmpl", "up");
  await page.waitForFunction(() => window.n62.unitView !== undefined && document.querySelector('[data-pad="unit"]') !== null);
  await tap(page, ["d9", "enter", "d9"]);
  await flick(page, "enter", "up");
  await expect(page.getByTestId("unit-result").locator(".value")).toHaveText("39.5 ± 1.2");
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
  await tap(page, ["shift", "d1"]);
  await expect(page.getByTestId("unc-head")).toBeVisible();
  await drawn2px(page);
});

test("the matrix grid's menu has a 2 px edge in --sheet-edge", async ({ page }) => {
  await page.evaluate(() => window.n62.session.submit("M:=[[1,2],[3,4]]", "M:=[[1,2],[3,4]]"));
  await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "M"), undefined, { timeout: 20_000 });
  await tap(page, ["shift", "d4"]);
  // (a key sent before the sheet has drawn its rows is not the sheet's: wait for M's row)
  await expect(sheet(page).locator('[data-id="matrix:M"]')).toBeVisible();
  await sheetKey(page, ["d0"]);
  await expect(page.getByTestId("matrix-grid").locator("td[data-cell]")).toHaveCount(4);
  await tap(page, ["@menu"]);
  const menu = page.getByTestId("matrix-menu");
  await expect(menu).toBeVisible();
  const e = await menu.evaluate((el) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--sheet-edge)";
    document.body.append(probe);
    const token = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(el);
    return { token, width: s.borderTopWidth, style: s.borderTopStyle, color: s.borderTopColor };
  });
  expect(e.token, "--sheet-edge is set").not.toBe("rgba(0, 0, 0, 0)");
  expect([e.width, e.style, e.color]).toEqual(["2px", "solid", e.token]);
});

test("a full-screen window has no edge, and the edge is back when it is small again", async ({ page }) => {
  await tap(page, ["math"]);
  await expect(page.getByTestId("find")).toBeVisible();
  await page.locator("[data-sheet-full]").tap();
  await expect(page.locator("[data-sheet-full][aria-pressed='true']")).toHaveCount(1);
  expect((await edge(page)).width).toBe("0px");
  await page.locator("[data-sheet-full]").tap();
  await expect(page.locator("[data-sheet-full][aria-pressed='true']")).toHaveCount(0);
  await drawn2px(page);
});

test("a key's pop has no 2 px edge in --sheet-edge (it is a key, not a window)", async ({ page }) => {
  const k = await page.locator('[data-key="d7"]').boundingBox();
  if (!k) throw new Error("no key");
  await page.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
  await page.mouse.down();
  const pop = page.getByTestId("key-pop");
  await expect(pop).toHaveCount(1);
  const r = await pop.evaluate((el) => {
    const probe = document.createElement("i");
    probe.style.color = "var(--sheet-edge)";
    document.body.append(probe);
    const token = getComputedStyle(probe).color;
    probe.remove();
    const s = getComputedStyle(el);
    return { token, width: s.borderTopWidth, color: s.borderTopColor };
  });
  await page.mouse.up();
  expect(r.width === "2px" && r.color === r.token).toBe(false);
});
