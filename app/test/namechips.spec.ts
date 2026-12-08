// SPDX-License-Identifier: GPL-3.0-or-later
// R819: filter chips under the title of Vars and Memory (All, then a chip per kind a stored name has, R818's shape): a tap shows only
// that kind, a second tap or All everything, typed letters search within it; no row with one kind; one line at 360 × 740. The fake engine:
// the names are put into the session as the engine's log would give them.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap } from "./helpers.ts";

type Seed = { name: string; kind: "var" | "fn"; preview: string; shape?: string; mark?: string };
const MIXED: Seed[] = [
  { name: "A", kind: "var", preview: "5", mark: "=" },
  { name: "L", kind: "var", preview: "{1,2}", shape: "list" },
  { name: "M", kind: "var", preview: "[[1,2],[3,4]]", shape: "matrix" },
];
async function seed(page: Page, names: Seed[]): Promise<void> {
  await page.evaluate((ns) => {
    window.n62.session.userNames = ns.map((n, i) => ({ ...n, view: "home", time: i + 1 })) as never;
  }, names);
}
const sheets = { vars: ["vars"], memory: ["shift", "math"] } as const;
const find = (page: Page) => page.getByTestId("find");
const chips = (page: Page) => find(page).getByTestId("sheet-chips");
const chip = (page: Page, id: string) => chips(page).locator(`[data-chip="${id}"]`);
/** The names the sheet shows (Vars' free cells and Memory's Clear all are not names). */
const shown = (page: Page) => find(page).locator('[role="menuitem"]:not([data-id^="name:"]):not([data-id="clearall"]):not([data-id="undo"])');

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

for (const [which, keys] of Object.entries(sheets))
  test.describe(which, () => {
    test("chips All, Lists, Matrices; Lists leaves L; All and the chip again bring everything back; letters search within the chip", async ({ page }) => {
      await seed(page, MIXED);
      await tap(page, [...keys]);
      await expect(chips(page).getByRole("button")).toHaveText(["All", "Lists", "Matrices"]);
      await expect(chip(page, "all")).toHaveAttribute("aria-pressed", "true");
      await expect(shown(page)).toHaveCount(3);
      await chip(page, "list").tap();
      await expect(shown(page)).toHaveCount(1);
      await expect(shown(page).first()).toHaveAttribute("data-id", "var:L");
      await expect(chip(page, "list")).toHaveAttribute("aria-pressed", "true");
      await expect(chip(page, "list")).toHaveAccessibleName("Lists, filter");
      await chip(page, "all").tap();
      await expect(shown(page)).toHaveCount(3);
    });

    test("a second tap on the chosen chip shows everything; a search in the chip keeps its names", async ({ page }) => {
      await seed(page, MIXED);
      await tap(page, [...keys]);
      await chip(page, "matrix").tap();
      await expect(shown(page)).toHaveCount(1);
      await chip(page, "matrix").tap();
      await expect(shown(page)).toHaveCount(3);
      await chip(page, "list").tap();
      await page.keyboard.press("l");
      await expect(page.getByTestId("sheet-filter")).toHaveText("l");
      await expect(shown(page)).toHaveCount(1);
      await expect(shown(page).first()).toHaveAttribute("data-id", "var:L");
      await page.keyboard.press("Backspace");
      await page.keyboard.press("m"); // M is a matrix: nothing in Lists
      await expect(shown(page)).toHaveCount(0);
    });

    test("control: only plain numbers, or only one kind, or the sheet opened again: no row, All", async ({ page }) => {
      await seed(page, [{ name: "A", kind: "var", preview: "5", mark: "=" }, { name: "B", kind: "var", preview: "6", mark: "=" }]);
      await tap(page, [...keys]);
      await expect(chips(page)).toHaveCount(0);
      await tap(page, ["esc"]);
      await seed(page, MIXED);
      await tap(page, [...keys]);
      await chip(page, "list").tap();
      await tap(page, ["esc"]);
      await tap(page, [...keys]);
      await expect(chip(page, "all")).toHaveAttribute("aria-pressed", "true"); // All on each open
      await expect(shown(page)).toHaveCount(3);
    });

    test("at 360 × 740 the chip row is one line (it scrolls sideways if wider) and does not wrap the title", async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await seed(page, [...MIXED, { name: "z", kind: "var", preview: "3+4i", shape: "complex" }, { name: "f", kind: "fn", preview: "done", shape: "function" }, { name: "u", kind: "var", preview: "5 m", shape: "unit" }]);
      await tap(page, [...keys]);
      await expect(chips(page).getByRole("button")).toHaveCount(6);
      const [row, title, buttons] = await Promise.all([
        chips(page).boundingBox(),
        page.getByTestId("sheet-title").boundingBox(),
        chips(page).getByRole("button").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top)),
      ]);
      expect(new Set(buttons.map((y) => Math.round(y))).size).toBe(1); // one line
      expect(title && row && title.y + title.height <= row.y + 1).toBe(true);
      expect(title?.height).toBeLessThan(40); // the title is one line
      const m = await chips(page).evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
      expect(m.scroll >= m.client).toBe(true);
    });
  });

test("control: Vars' grid keeps its 26 cells under All and shows only the chosen kind's cells under a chip; a tap on a cell still inserts", async ({ page }) => {
  await seed(page, MIXED);
  await tap(page, ["vars"]);
  await expect(find(page).locator('[data-id^="name:"], [data-id="var:A"], [data-id="var:L"], [data-id="var:M"]')).toHaveCount(26);
  await chip(page, "list").tap();
  await expect(find(page).locator('[role="menuitem"]')).toHaveCount(1);
  await find(page).locator('[data-id="var:L"]').tap();
  await expect(find(page)).toHaveCount(0);
  expect(await entryValue(page)).toBe("L");
});

test("control: Memory's copy and swipe rows and the store sheet (no chips there)", async ({ page }) => {
  await seed(page, MIXED);
  await tap(page, ["shift", "math"]);
  await expect(find(page).locator('[data-id="var:L"]')).toHaveAttribute("data-swipe", "");
  await tap(page, ["esc"]);
  await tap(page, ["d7", "shift", "emark"]);
  await expect(page.getByTestId("store")).toBeVisible();
  await expect(page.getByTestId("sheet-chips")).toHaveCount(0);
});
