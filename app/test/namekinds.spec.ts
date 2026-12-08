// SPDX-License-Identifier: GPL-3.0-or-later
// R818 (the owner's walk point C7): a stored name's row in Vars and Memory, and the line under Vars' grid for a cell, says what
// the name holds: list, matrix, complex, function or unit (a short muted tag in the row's value colour); a plain number has none.
// The shape is recorded when the name is stored (engine/defs.ts NameShape), so it survives a reload. At 360 × 740 the tag never
// pushes the value off the row. The real engine.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, flick } from "./helpers.ts";

const find = (page: Page) => page.getByTestId("find");
const row = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const done = (page: Page) => page.locator('[data-status="done"]');

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);

/** `giac` run as Home's line (the one store path), once `count` rows are done. */
async function run(page: Page, giac: string, count: number): Promise<void> {
  await page.evaluate((g) => void window.n62.session.submit("x", g), giac);
  await expect(done(page)).toHaveCount(count);
}

/** 5 km in the unit view, Shift + ᴇ, a tap on X: X holds 5 km with its unit (R353). */
async function unitX(page: Page, count: number): Promise<void> {
  await tap(page, ["d5"]);
  await flick(page, "tmpl", "up");
  await up(page);
  await tap(page, ["d4", "d9"]); // k, m
  await flick(page, "enter", "up");
  await expect(page.getByTestId("unit-result")).toHaveAttribute("data-text", "5");
  await tap(page, ["shift", "emark"]);
  await page.getByTestId("store").locator('[data-id="name:X"]').tap();
  await expect(done(page)).toHaveCount(count);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function storeFive(page: Page): Promise<void> {
  await run(page, "L:=list[1,2]", 1);
  await run(page, "Mt:=[[1,2],[3,4]]", 2);
  await run(page, "zc:=3+4*i", 3);
  await run(page, "f(x):=x^2", 4);
  await run(page, "a:=5", 5);
  await unitX(page, 7); // the unit row, then the store row
}

test("Memory: each row carries its tag; a plain number has none; the value stays on the row at 360 × 740", async ({ page }) => {
  await storeFive(page);
  await tap(page, ["shift", "math"]);
  await expect(find(page).getByTestId("sheet-title")).toHaveText("Memory");
  const tag = (id: string) => row(page, id).getByTestId("sheet-value"); // its data-tag, drawn before the value
  await expect(tag("var:L")).toHaveAttribute("data-tag", "list");
  await expect(tag("var:Mt")).toHaveAttribute("data-tag", "matrix");
  await expect(tag("var:zc")).toHaveAttribute("data-tag", "complex");
  await expect(tag("var:X")).toHaveAttribute("data-tag", "unit");
  await expect(tag("var:a")).not.toHaveAttribute("data-tag", /.+/);
  await expect(row(page, "userfn:f").getByTestId("sheet-value")).toHaveText("function"); // a function's value says it already
  // the tag never pushes the value off the row (the label gives way)
  for (const id of ["var:L", "var:Mt", "var:zc", "var:X", "var:a", "userfn:f"]) {
    const r = await row(page, id).boundingBox();
    const v = await row(page, id).getByTestId("sheet-value").boundingBox();
    expect(r && v && v.x + v.width <= r.x + r.width + 0.5, id).toBe(true);
    expect(r && v && v.x >= r.x, id).toBe(true);
  }
});

test("Vars opens on the newest name: the line under the grid carries its tag (list, unit), a plain number's none; a longer name's row carries its own", async ({ page }) => {
  await run(page, "Mt:=[[1,2],[3,4]]", 1);
  await run(page, "L:=list[1,2]", 2);
  const preview = find(page).getByTestId("find-preview");
  await tap(page, ["vars"]);
  await expect(row(page, "var:L")).toHaveAttribute("data-active", "true");
  await expect(preview).toHaveText("L = {1,2}"); // the tag is not in the text (a pseudo-element after it)
  await expect(preview).toHaveAttribute("data-tag", "list");
  await expect(row(page, "var:Mt").getByTestId("sheet-value")).toHaveAttribute("data-tag", "matrix");
  await expect(row(page, "var:L").getByTestId("sheet-value")).toHaveCount(0); // a cell: its value is the small line, its tag the line under the grid
  await tap(page, ["esc"]);
  await run(page, "a:=5", 3);
  await tap(page, ["vars"]);
  await expect(row(page, "var:a")).toHaveAttribute("data-active", "true");
  await expect(preview).toHaveText("a = 5");
  await expect(preview).not.toHaveAttribute("data-tag", /.+/);
  await tap(page, ["esc"]);
  await unitX(page, 5); // the unit row, then the store row
  await tap(page, ["vars"]);
  await expect(row(page, "var:X")).toHaveAttribute("data-active", "true");
  await expect(preview).toHaveAttribute("data-tag", "unit");
});

test("the tags come back after a reload (the definitions log keeps the shape), and a name stored again as a number loses it", async ({ page }) => {
  await run(page, "L:=list[1,2]", 1);
  await run(page, "zc:=3+4*i", 2);
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, ["shift", "math"]);
  await expect(row(page, "var:L").getByTestId("sheet-value")).toHaveAttribute("data-tag", "list");
  await expect(row(page, "var:zc").getByTestId("sheet-value")).toHaveAttribute("data-tag", "complex");
  await tap(page, ["esc"]);
  await run(page, "L:=7", 3); // the two history rows came back after the reload
  await tap(page, ["shift", "math"]);
  await expect(row(page, "var:L").getByTestId("sheet-value")).not.toHaveAttribute("data-tag", /.+/);
});

test("controls: the store sheet's cells show their values as before, no tag in the cell", async ({ page }) => {
  await run(page, "L:=list[1,2]", 1);
  await tap(page, ["d5", "shift", "emark"]);
  const cell = page.getByTestId("store").locator('[data-id="name:L"]');
  await expect(cell).toBeVisible();
  await expect(cell.getByTestId("cell-value")).not.toHaveText("list");
});
