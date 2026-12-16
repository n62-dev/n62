// SPDX-License-Identifier: GPL-3.0-or-later
// R1008: Units is a place (decisions.md "Owner answers 2026-12-11", Units; docs/05 3.2): Apps' row 5 opens it, slot 2 as it was
// (R1029, owner 2026-12-13); the Slot 2 sheet puts it in the bar's second tab (the ruler, R1040). Its stage is its own history above its own line. Home's line and history never change in Units or after;
// a unit result is a row in Units only; Shift + Tmpl in Home or CAS opens Units with a copy of the typed line, the boxes laid out.
// Replaces R707's segment (the bar names the place in slot 2 now) and R894's jump to Home (unitcas.spec.ts). Expected values
// derived: 72 typed with k m in the slot is 72 km.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, unitsKey, unitsRow } from "./helpers.ts";

const slot = (page: Page) => page.getByTestId("tab-slot");
const rows = (page: Page) => page.locator('.history [data-status="done"]');
const result = (page: Page) => page.getByTestId("unit-result");
const line = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.value);
const counts = (page: Page) => page.evaluate(() => ({ home: window.n62.session.home.length, cas: window.n62.session.cas.length, units: window.n62.session.units.length }));

/** Units is the current place: in the bar's second tab when it holds Units (the Slot 2 sheet), else (Apps or the units key, slot 2
 *  as it was) on APP▾ with its glyph, as an app not in slot 2; Home's tab is not current. */
async function inPlace(page: Page, inSlot = false): Promise<void> {
  if (inSlot) {
    await expect(slot(page)).toHaveAttribute("data-place", "units");
    await expect(slot(page)).toHaveAttribute("aria-selected", "true");
    await expect(slot(page).locator(".tile svg")).toHaveCount(1); // R1040: the ruler
    await expect(slot(page).locator(".tile")).toHaveText("");
  } else {
    await expect(slot(page)).toHaveAttribute("aria-selected", "false");
    await expect(page.getByTestId("place")).toHaveAttribute("data-cur", "true");
    await expect(page.getByTestId("place").locator(".tile svg")).toHaveCount(1); // R1040: the ruler
    await expect(page.getByTestId("place").locator(".tile:not(.grid)")).toHaveText("");
  }
  await expect(page.getByTestId("tab-home")).toHaveAttribute("aria-selected", "false");
  expect(await page.evaluate(() => window.n62.session.view)).toBe("units");
  expect(await page.evaluate(() => window.n62.shell.app)).toBeNull();
}
/** R1029: Units into slot 2, the only door but Your keys: CAS, then a second tap on slot 2 and row 5 of the "Slot 2" sheet. */
async function unitsInSlot(page: Page): Promise<void> {
  await tap(page, ["@cas"]);
  await slot(page).tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Slot 2");
  await tap(page, ["d5"]);
  await inPlace(page, true);
}
const closed = (page: Page) => page.waitForFunction(() => window.n62.unitView === undefined);

/** R34 in both places: a hide (the store's write; a kill fires no pagehide), then until the kept record holds Home's line and
 *  Units' (entry/keep.ts: Units' beside Home's, R1008). */
async function hide(page: Page, home: string, units: string): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForFunction(
    async ([h, u]) => {
      const url = "/src/state/storage.ts";
      const { kvGet } = (await import(/* @vite-ignore */ url)) as typeof import("../src/state/storage.ts");
      const r = await kvGet<{ latex?: string; units?: { latex?: string } } | null>("entry");
      const v = r.kind === "value" ? r.value : null;
      return (v?.latex ?? "") === h && (v?.units?.latex ?? "") === u;
    },
    [home, units] as const,
    { timeout: 8000, polling: 100 },
  );
}
/** A fresh start on the same store, as after a kill (persist.spec.ts relaunch: the old page lets go of the writer lock). */
async function relaunch(page: Page): Promise<Page> {
  await page.evaluate(() => window.n62.yieldWriter());
  const next = await page.context().newPage();
  await open(next, "engine=fake");
  await next.evaluate(() => window.n62.entry.ready);
  return next;
}

test.describe("Units, the place (R1008)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("R1029: Apps opens Units as an app: slot 2 stays CAS; the Slot 2 sheet puts Units in it, and its CAS row puts CAS back", async ({ page }) => {
    await expect(slot(page)).toHaveAttribute("data-place", "cas");
    await tap(page, ["@place", "d5"]);
    await inPlace(page);
    await expect(slot(page)).toHaveAttribute("data-place", "cas");
    await tap(page, ["@home"]);
    await expect(slot(page)).toHaveAttribute("data-place", "cas");
    await unitsInSlot(page);
    await tap(page, ["@home"]);
    await expect(slot(page)).toHaveAttribute("data-place", "units");
    await slot(page).tap();
    await inPlace(page, true);
    await slot(page).tap(); // a second tap on slot 2 while it is the place: its sheet again, the CAS row puts CAS back
    await expect(page.getByTestId("sheet-title")).toHaveText("Slot 2");
    await tap(page, ["d2"]);
    await expect(slot(page)).toHaveAttribute("data-place", "cas");
    await expect(slot(page)).toHaveAttribute("aria-selected", "true");
  });

  test("Apps lists Units at 5; picked, it has its own empty history and line; Home's stay as they were", async ({ page }) => {
    await tap(page, ["d7", "d2", "enter", "d1", "d2"]);
    await expect(rows(page)).toHaveCount(1);
    await tap(page, ["@place"]);
    const row = page.getByTestId("apps").locator('[role^="menuitem"][data-id="units"]');
    await expect(row).toBeVisible();
    await expect(row).toContainText("Units");
    await expect(row).toContainText("5");
    await tap(page, ["d5"]);
    await inPlace(page);
    await expect(rows(page)).toHaveCount(0);
    expect(await line(page), "Units' own line").toBe("");
    // the bar's modes as in Home: the format and digits, a divider, the angle
    await expect(page.getByTestId("chip-format")).toBeVisible();
    await expect(page.getByTestId("chip-angle")).toBeVisible();
    await tap(page, ["d3"]);
    await tap(page, ["@home"]);
    await expect(page.getByTestId("tab-home")).toHaveAttribute("aria-selected", "true");
    expect(await line(page), "Home's line as it was left").toBe("12");
    await expect(rows(page)).toHaveCount(1);
    await tap(page, ["@place", "d5"]);
    await inPlace(page);
    expect(await line(page), "Units' line as it was left").toBe("3");
    await expect(rows(page)).toHaveCount(0);
  });

  test("Shift + Tmpl in Home opens Units on a copy of the line, the boxes up; the result is Units' row only; Home is untouched", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await inPlace(page, false);
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "72");
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).last()).toContainText("km");
    expect(await counts(page)).toEqual({ home: 0, cas: 0, units: 1 });
    await tap(page, ["esc"]);
    await closed(page);
    await inPlace(page, false);
    await expect(rows(page)).toHaveCount(1);
    await tap(page, ["@home"]);
    expect(await line(page), "Home's line unchanged").toBe("72");
    await expect(rows(page)).toHaveCount(0);
    // back through Apps (row 5); a relaunch in Units comes back to Units, its row with it
    await tap(page, ["@place", "d5"]);
    await inPlace(page);
    await expect(rows(page)).toHaveCount(1);
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous (as unitangle.spec's reload)
    await page.reload();
    await page.waitForFunction(() => window.n62 !== undefined && window.n62.session.historyRead);
    await inPlace(page);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).last()).toContainText("km");
  });

  test("from CAS: Units opens on a copy of CAS's line; CAS gets no row and keeps its line", async ({ page }) => {
    await tap(page, ["@cas"]);
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await inPlace(page, false);
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    expect(await counts(page)).toEqual({ home: 0, cas: 0, units: 1 });
    await tap(page, ["esc"]);
    await closed(page);
    await tap(page, ["@cas"]);
    expect(await page.evaluate(() => window.n62.session.view)).toBe("cas");
    expect(await line(page), "CAS's line unchanged").toBe("72");
  });

  test("a tap on a Units row lights it and the next puts it on Units' line; while the boxes are up it is the dead press", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    const row = rows(page).last();
    await row.locator(".result").tap();
    await expect(page.locator('[data-selected="true"]'), "no pick under the boxes").toHaveCount(0);
    await tap(page, ["esc"]);
    await closed(page);
    await tap(page, ["esc"]); // the line left with its slots: Esc on the formula clears it
    await row.locator(".result").tap();
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await row.locator(".result").tap();
    await expect.poll(() => line(page)).not.toBe("");
    await tap(page, ["@home"]);
    expect(await line(page), "Home's line untouched").toBe("72");
  });

  test("☰ on a picked Units row: Home's row menu, then 6 The number into Home: Home, its line holding the result", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    await tap(page, ["esc"]);
    await closed(page);
    await tap(page, ["esc"]); // Units' line cleared
    await rows(page).last().locator(".result").tap();
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await tap(page, ["@menu"]);
    const items = page.getByTestId("menu").locator('[role^="menuitem"]');
    await expect(items).toHaveCount(6);
    await expect(items.nth(5)).toHaveAttribute("data-id", "tohome");
    await tap(page, ["d6"]);
    await expect(page.getByTestId("tab-home")).toHaveAttribute("aria-selected", "true");
    await expect.poll(() => line(page), "the result put after Home's 72").not.toBe("72");
    expect(await counts(page)).toEqual({ home: 0, cas: 0, units: 1 });
  });

  test("a kill in Units or in Home keeps both lines (R34): each comes back in its own place", async ({ page }) => {
    await tap(page, ["d1", "d2", "@place", "d5"]);
    await inPlace(page);
    await tap(page, ["d3"]);
    await hide(page, "12", "3");
    const units = await relaunch(page);
    await inPlace(units);
    expect(await line(units), "Units' line after a kill in Units").toBe("3");
    await tap(units, ["@home"]);
    expect(await line(units), "Home's line after a kill in Units").toBe("12");
    await hide(units, "12", "3");
    const home = await relaunch(units);
    expect(await home.evaluate(() => window.n62.session.view)).toBe("home");
    expect(await line(home), "Home's line after a kill in Home").toBe("12");
    await tap(home, ["@place", "d5"]);
    await inPlace(home);
    expect(await line(home), "Units' line after a kill in Home").toBe("3");
  });

  test("Undo stops at the switch into and out of Units: neither place gets the other's line (R1008f1)", async ({ page }) => {
    const back = async (to: string, what: string): Promise<void> => {
      for (let i = 0; i < 3; i++) await tap(page, ["undo"]);
      expect(await line(page), what).toBe(to);
    };
    await tap(page, ["d1", "add", "d2"]);
    // What each fresh start of Undo begins from. The Undo presses alone do not tell: MathLive merges a set into the set
    // before it, so a fresh start taken before the swap looks the same until that changes.
    await page.evaluate(() => {
      const { entry } = window.n62;
      const fresh = entry.freshUndo;
      const starts: string[] = [];
      entry.freshUndo = () => {
        starts.push(entry.value);
        fresh();
      };
      Object.assign(window, { starts });
    });
    const starts = () => page.evaluate(() => (window as unknown as { starts: string[] }).starts);
    await tap(page, ["@place", "d5"]);
    await inPlace(page);
    await back("", "Units' line as it was opened");
    await tap(page, ["d3"]);
    await back("", "Units' typing taken back, never Home's line");
    await tap(page, ["redo"]);
    expect(await line(page)).toBe("3");
    await tap(page, ["@home", "d4"]);
    await back("1+2", "Home's typing taken back, never Units' line");
    await tap(page, ["@place", "d5"]);
    await inPlace(page);
    await tap(page, ["d5"]);
    await back("3", "Units' kept line, never Home's");
    expect(await starts(), "Undo starts from the line of the place entered").toEqual(["", "1+2", "3"]);
  });

  test("Android back in Units: an open layer first (the picked row, then the boxes), and the place stays Units", async ({ page }) => {
    await unitsRow(page);
    await expect(rows(page)).toHaveCount(1);
    await rows(page).last().locator(".result").tap();
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await page.goBack();
    await expect(page.locator('[data-selected="true"]')).toHaveCount(0);
    await inPlace(page);
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await page.goBack();
    await closed(page);
    await inPlace(page);
    expect(await line(page), "Units' line keeps what the boxes were laid on").toBe("72");
  });
});
