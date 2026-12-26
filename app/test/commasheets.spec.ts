// SPDX-License-Identifier: GPL-3.0-or-later
// R1066 (F600): Vars, Memory and Store in draw a stored value in the decimal mark the setting holds, the comma with `;`
// between elements, the point as before. The real engine. Expected values: √2 = 1.41421356237… (oracle, 12 digits);
// the matrix is the one typed.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

const find = (page: Page) => page.getByTestId("find");
const store = (page: Page) => page.getByTestId("store");
const row = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);

async function start(page: Page, mark: "comma" | "point"): Promise<void> {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate((m) => window.n62.session.setDecimalMark(m), mark);
  await page.evaluate(() => window.n62.session.submit("\\sqrt{2}\\blacktriangleright A"));
  await page.evaluate(() => window.n62.session.submit("\\begin{bmatrix}2.25&2\\\\0&1.5\\end{bmatrix}\\blacktriangleright B"));
  await expect.poll(() => page.evaluate(() => window.n62.session.userNames.map((u) => u.name).sort())).toEqual(["A", "B"]);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const [mark, root, matrix] of [
  ["comma", "1,41421356237", /\[\[2,25;2\];\[0;1,5\]\]/],
  ["point", "1.41421356237", /\[\[2\.25,2\],\[0,1\.5\]\]/],
] as const) {
  test(`${mark}: Vars draws the stored values, in the cell and the line under the grid`, async ({ page }) => {
    await start(page, mark);
    await tap(page, ["vars"]);
    await expect(row(page, "var:A")).toContainText(`≈ ${root}`);
    await expect(row(page, "var:B")).toContainText(matrix);
    await expect(find(page).getByTestId("find-preview")).toContainText(matrix); // B is the newest name: highlighted
  });

  test(`${mark}: Memory draws the stored values`, async ({ page }) => {
    await start(page, mark);
    await tap(page, ["shift", "math"]);
    await expect(row(page, "var:A")).toContainText(`≈ ${root}`);
    await expect(row(page, "var:B")).toContainText(matrix);
  });

  test(`${mark}: Store in draws the stored values, in the cell and in the question before a replace`, async ({ page }) => {
    await start(page, mark);
    await tap(page, ["shift", "emark"]);
    const cell = store(page).locator('[data-id="name:A"]');
    await expect(cell).toContainText(`≈ ${root}`);
    await expect(store(page).locator('[data-id="name:B"]')).toContainText(matrix);
    await cell.click();
    await expect(store(page).getByTestId("find-preview")).toContainText(`A ≈ ${root}`);
  });
}
