// SPDX-License-Identifier: GPL-3.0-or-later
// R849 (docs/05 3.4 "Your keys"; the owner's yes 2026-11-22, slot 2 added 2026-11-23): Settings › Your keys is one window. Six cells U1 to
// U6 in their keypad places (two columns, three rows), each with its face and Shift legend, a set key with the set edge, an empty one a +;
// U1 picked (a ring) with its slot rows under the grid. A tap on a cell, its digit or the real key on the keypad picks another and refills
// the rows; the window stays open. A slot row opens Find (R847), a pick comes back to the window with the same key picked; Clear U3 empties
// every slot of the key (it is drawn + again); the bar's slot 2 is a cell above the keys. The fake engine. 412 × 915 and 360 × 740.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

const menu = (page: Page) => page.getByTestId("menu");
const find = (page: Page) => page.getByTestId("find");
const title = (page: Page) => page.getByTestId("sheet-title");
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const frow = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const cells = (page: Page) => menu(page).locator('[data-testid="sheet-cells"] > [data-id^="key:"]'); // (the bar's slot 2 is a cell too: its own test)
const slotRows = (page: Page) => menu(page).locator('[role^="menuitem"][data-id*=":"]:not([data-id^="key:"])');
const picked = (page: Page) => menu(page).locator('[data-testid="sheet-cells"] [data-picked="true"]');
const labelOf = (page: Page, id: string, layer: "primary" | "shift" | "alpha") => page.evaluate(([i, l]) => window.n62.userKeys.labelOf(i as string, l as "primary"), [id, layer]);

for (const [w, h] of [[412, 915], [360, 740]] as const)
  test.describe(`at ${w} × ${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page);
      await tap(page, ["help", "d5"]); // Settings, Your keys
      await expect(title(page)).toHaveText("Settings › Your keys");
    });

    test("opens on six cells in the keypad's order with U1 ringed and its rows under them (three with the Alpha switch on)", async ({ page }) => {
      await expect(cells(page)).toHaveCount(6);
      await expect(cells(page).locator('[data-testid="cell-face"]')).toHaveText(["+", "+", "+", "+", "+", "+"]);
      for (const [i, c] of (await cells(page).all()).entries()) await expect(c).toHaveAttribute("aria-label", `U${i + 1}, empty`);
      expect(await cells(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["id"]))).toEqual(["key:u1", "key:u2", "key:u3", "key:u4", "key:u5", "key:u6"]);
      // two columns, three rows: the cluster's left two columns (rows 0 to 2) as on the keypad
      const boxes = await cells(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.top)]));
      expect(boxes[0]?.[0]).toBe(boxes[2]?.[0]);
      expect(boxes[1]?.[0]).toBeGreaterThan(boxes[0]?.[0] ?? 0);
      expect(boxes[2]?.[1]).toBeGreaterThan(boxes[0]?.[1] ?? 0);
      expect(boxes[0]?.[1]).toBe(boxes[1]?.[1]);
      await expect(picked(page)).toHaveCount(1);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u1");
      await expect(slotRows(page)).toHaveCount(2);
      await expect(mrow(page, "u1:primary")).toContainText("Empty");
      await expect(mrow(page, "u1:shift")).toContainText("Shift ⇧");
      await page.evaluate(() => window.n62.userKeys.setAlphaLayer(true));
      await expect(slotRows(page)).toHaveCount(3);
      await expect(mrow(page, "u1:alpha")).toContainText("Alpha α");
    });

    test("a tap on U3 moves the ring and refills the rows, the sheet stays; the real U5 and the digit 2 pick too", async ({ page }) => {
      await page.evaluate(() => window.n62.userKeys.set("u3", "shift", { label: "nPr", action: { insert: "\\operatorname{nPr}\\left(#0\\right)" } }));
      await expect(cells(page).nth(2)).toHaveAttribute("aria-label", "U3, Shift nPr");
      await cells(page).nth(2).tap();
      await expect(title(page)).toHaveText("Settings › Your keys");
      await expect(picked(page)).toHaveAttribute("data-id", "key:u3");
      await expect(mrow(page, "u3:shift")).toContainText("nPr");
      await expect(mrow(page, "u1:primary")).toHaveCount(0);
      await tap(page, ["u5"]); // the real key on the keypad
      await expect(picked(page)).toHaveAttribute("data-id", "key:u5");
      await expect(mrow(page, "u5:primary")).toBeVisible();
      await tap(page, ["d2"]);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u2");
      await expect(title(page)).toHaveText("Settings › Your keys");
      expect(await entryValue(page)).toBe("");
    });

    test("U3's Shift row opens Find titled U3 ⇧; a pick comes back to the window with U3 picked and the row reading sin; Back comes back too", async ({ page }) => {
      await cells(page).nth(2).tap();
      await mrow(page, "u3:shift").tap();
      await expect(find(page)).toBeVisible();
      await expect(title(page)).toHaveText("U3 ⇧");
      await find(page).getByRole("button", { name: "Back", exact: true }).tap();
      await expect(find(page)).toHaveCount(0);
      await expect(picked(page)).toHaveAttribute("data-id", "key:u3");
      await mrow(page, "u3:shift").tap();
      await frow(page, "cat:trig").tap();
      await frow(page, "fn:sin").tap();
      await expect(find(page)).toHaveCount(0);
      await expect(title(page)).toHaveText("Settings › Your keys");
      await expect(picked(page)).toHaveAttribute("data-id", "key:u3");
      await expect(mrow(page, "u3:shift")).toContainText("sin");
      expect(await labelOf(page, "u3", "shift")).toBe("sin");
      await expect(cells(page).nth(2)).toHaveAttribute("aria-label", "U3, Shift sin");
    });

    test("Clear U3 asks once, empties every slot of the key (Alpha too), draws it + again and a tap on it opens its small sheet", async ({ page }) => {
      await page.evaluate(() => {
        window.n62.userKeys.set("u3", "primary", { label: "nCr", action: { insert: "\\operatorname{nCr}\\left(#0\\right)" } });
        window.n62.userKeys.set("u3", "alpha", { label: "x₀", action: { type: "x0" } });
        window.n62.userKeys.set("u4", "primary", { label: "Home", action: { special: "home" } });
      });
      await mrow(page, "u1:primary").waitFor();
      await expect(mrow(page, "u1:clear")).toHaveCount(0); // an empty key has none
      await cells(page).nth(2).tap();
      await expect(mrow(page, "u3:clear")).toBeVisible();
      await mrow(page, "u3:clear").tap();
      await expect(mrow(page, "u3:clear")).toHaveAttribute("data-armed", "true");
      await expect(mrow(page, "u3:clear")).toContainText("Clear U3: nCr, x₀?");
      expect(await labelOf(page, "u3", "primary")).toBe("nCr");
      await mrow(page, "u3:clear").tap();
      expect(await page.evaluate(() => window.n62.userKeys.slots("u3"))).toEqual({});
      await expect(mrow(page, "u3:clear")).toHaveCount(0);
      await expect(mrow(page, "u3:primary")).toContainText("Empty");
      await expect(mrow(page, "u3:shift")).toContainText("Empty");
      await expect(cells(page).nth(2).locator('[data-testid="cell-face"]')).toHaveText("+");
      expect(await labelOf(page, "u4", "primary")).toBe("Home"); // another key is not touched
      await expect(page.locator('[data-key="u3"]')).toHaveAttribute("data-user", "empty");
      await tap(page, ["esc", "esc"]); // Settings closed
      await tap(page, ["u3"]);
      await expect(title(page)).toHaveText("U3"); // R848's small sheet
    });

    test("the bar's slot 2 is a cell above the keys: a tap opens its sheet, a pick of Solve sets the slot and Settings stays open", async ({ page }) => {
      const slot2 = menu(page).locator('[data-id="slot2"]');
      await expect(slot2).toContainText("Slot 2");
      await expect(slot2).toContainText("CAS");
      const [a, b] = await Promise.all([slot2.boundingBox(), cells(page).nth(1).boundingBox()]);
      expect((a?.y ?? 0) + (a?.height ?? 0)).toBeLessThanOrEqual((b?.y ?? 0) + 1);
      await slot2.tap();
      await expect(title(page)).toHaveText("Slot 2");
      await page.getByTestId("apps").locator('[role^="menuitem"][data-id="solve"]').tap();
      await expect(title(page)).toHaveText("Settings › Your keys");
      expect(await page.evaluate(() => window.n62.session.settings.barSlot)).toBe("solve");
      await expect(page.getByTestId("tab-slot")).toHaveAttribute("data-place", "solve");
      await expect(slot2).toContainText("Solve");
    });
  });
