// SPDX-License-Identifier: GPL-3.0-or-later
// R848 (docs/05 3.4 "Your keys", docs/04 5.1; the owner's Y1, part 2; it reworks R705): a tap on an empty free key (U1–U6) is no dead
// press: it opens that key's own sheet, titled "U3", with the key's slots as rows (Tap, Shift ⇧, and Alpha α while R821's switch is
// on), the row of the layer pressed lit; a row opens R847's Find for that slot, ‹ returns to the sheet, a pick lands on the keypad.
// A set key keeps typing (a tap, a flick, a hold). The press is counted under its key and layer (R127). Inside Your keys a free
// key still goes to its row.
import { expect, test, type Page } from "@playwright/test";
import { deadTap, entryValue, flick, open, tap, touch } from "./helpers.ts";

const menu = (page: Page) => page.getByTestId("menu");
const find = (page: Page) => page.getByTestId("find");
const title = (page: Page) => page.getByTestId("sheet-title");
const rows = (page: Page) => menu(page).locator('[role^="menuitem"]');
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const frow = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const mactive = (page: Page) => menu(page).locator('[role^="menuitem"][data-active="true"]');
const count = (page: Page, name: string) => page.evaluate((n) => window.n62.session.taps.counts.keys[n] ?? 0, name);
const legendOf = (page: Page, id: string, layer: "primary" | "shift" | "alpha") => page.evaluate(([i, l]) => window.n62.userKeys.labelOf(i as string, l as "primary"), [id, layer]);

test.beforeEach(async ({ page }) => {
  await open(page); // a fresh profile: every free key is empty
});

test("(a) a tap on an empty U3 opens U3's sheet: two rows, Tap lit; with the Alpha switch on, three", async ({ page }) => {
  await expect(page.locator('[data-key="u3"]')).toHaveAttribute("data-user", "empty");
  await expect(page.locator('[data-key="u3"]')).not.toHaveAttribute("data-dead", "true"); // drawn live: a tap does something
  await tap(page, ["u3"]);
  await expect(title(page)).toHaveText("U3");
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(0)).toContainText("Tap");
  await expect(rows(page).nth(0)).toContainText("Empty");
  await expect(rows(page).nth(1)).toContainText("Shift ⇧");
  await expect(mactive(page)).toHaveAttribute("data-id", "u3:primary");
  expect(await entryValue(page)).toBe("");
  await tap(page, ["esc"]);
  await expect(menu(page)).toHaveCount(0);
  await page.evaluate(() => window.n62.userKeys.setAlphaLayer(true));
  await tap(page, ["u3"]);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(2)).toContainText("Alpha α");
});

test("(b) Shift + an empty U5 opens its sheet on the Shift row; so does a flick up on U6; Alpha + U4 is the tap row (switch off), the Alpha row (on)", async ({ page }) => {
  await tap(page, ["shift", "u5"]);
  await expect(title(page)).toHaveText("U5");
  await expect(mactive(page)).toHaveAttribute("data-id", "u5:shift");
  await expect(page.locator('[data-key="shift"]')).not.toHaveAttribute("aria-pressed", "true"); // the one-shot Shift is used up
  await tap(page, ["esc"]);
  await flick(page, "u6", "up");
  await expect(title(page)).toHaveText("U6");
  await expect(mactive(page)).toHaveAttribute("data-id", "u6:shift");
  await tap(page, ["esc"]);
  await tap(page, ["alpha", "u4"]);
  await expect(title(page)).toHaveText("U4");
  await expect(mactive(page)).toHaveAttribute("data-id", "u4:primary");
  await tap(page, ["esc"]);
  await page.evaluate(() => window.n62.userKeys.setAlphaLayer(true));
  await tap(page, ["alpha", "u4"]);
  await expect(mactive(page)).toHaveAttribute("data-id", "u4:alpha");
});

test("(c) a row opens Find titled with the slot; ‹ comes back to the sheet on that row; Esc closes; a pick lands on the keypad and sets the slot", async ({ page }) => {
  await tap(page, ["u3"]);
  await mrow(page, "u3:shift").tap();
  await expect(find(page)).toBeVisible();
  await expect(title(page)).toHaveText("U3 ⇧");
  await find(page).getByRole("button", { name: "Back", exact: true }).tap();
  await expect(find(page)).toHaveCount(0);
  await expect(title(page)).toHaveText("U3");
  await expect(mactive(page)).toHaveAttribute("data-id", "u3:shift");
  await tap(page, ["esc"]);
  await expect(menu(page)).toHaveCount(0);
  await tap(page, ["u3"]);
  await mrow(page, "u3:shift").tap();
  await frow(page, "cat:trig").tap();
  await frow(page, "fn:sin").tap();
  await expect(menu(page)).toHaveCount(0);
  await expect(find(page)).toHaveCount(0);
  expect(await legendOf(page, "u3", "shift")).toBe("sin");
  await expect(page.locator('[data-key="u3"] .shiftlegend')).toHaveText("sin");
});

test("(c2) Enter on the highlighted row, and its digit, open Find for the slot", async ({ page }) => {
  await tap(page, ["u2"]);
  await tap(page, ["enter"]);
  await expect(find(page)).toBeVisible();
  await expect(title(page)).toHaveText("U2");
  await tap(page, ["esc"]);
  await expect(title(page)).toHaveText("U2");
  await tap(page, ["d2"]);
  await expect(find(page)).toBeVisible();
  await expect(title(page)).toHaveText("U2 ⇧");
});

test("(d) a set key keeps typing: U1 set to sin types sin( on a tap and on a 700 ms hold; Shift + U1 (no Shift slot) opens U1's sheet on row 2", async ({ page }) => {
  await tap(page, ["u1"]);
  await mrow(page, "u1:primary").tap();
  await frow(page, "cat:trig").tap();
  await frow(page, "fn:sin").tap();
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('[data-key="u1"]')).toHaveAttribute("data-user", "set");
  await tap(page, ["u1"]);
  await expect(menu(page)).toHaveCount(0);
  expect(await entryValue(page)).toMatch(/^\\sin\\left\(/);
  await tap(page, ["esc"]); // (Esc clears the line)
  const f = await touch(page, "u1");
  await page.waitForTimeout(700);
  await f.end();
  await expect(menu(page)).toHaveCount(0);
  expect(await entryValue(page)).toMatch(/^\\sin\\left\(/);
  await tap(page, ["esc"]);
  await tap(page, ["alpha", "u1"]); // docs/04 5.1: an empty Alpha slot is the tap
  await expect(menu(page)).toHaveCount(0);
  expect(await entryValue(page)).toMatch(/^\\sin\\left\(/);
  await tap(page, ["esc"]);
  await tap(page, ["shift", "u1"]);
  await expect(title(page)).toHaveText("U1");
  await expect(mactive(page)).toHaveAttribute("data-id", "u1:shift");
  await expect(mrow(page, "u1:primary")).toContainText("sin");
  await expect(mrow(page, "u1:primary").locator('[data-option="empty"]')).toHaveCount(1); // R847's Empty button
});

test("(e) the press is counted under its key and layer, as before (R127)", async ({ page }) => {
  // (a fresh profile: no press counted yet; the counter's chunk names each press once it is in, R320)
  await tap(page, ["u3"]);
  await expect.poll(() => count(page, "u3:primary")).toBe(1);
  await tap(page, ["esc"]);
  await tap(page, ["shift", "u5"]);
  await expect.poll(() => count(page, "u5:shift")).toBe(1);
  await expect.poll(() => count(page, "u3:primary")).toBe(1); // the Esc presses are not U3's
});

test("(f) the sheet's own keys: a free key pressed over it goes to its row in that sheet's key", async ({ page }) => {
  await tap(page, ["u3"]);
  await tap(page, ["shift"]);
  await deadTap(page, "u3"); // drawn dead in the sheet, which still takes it for its row
  await expect(title(page)).toHaveText("U3");
  await expect(mactive(page)).toHaveAttribute("data-id", "u3:shift");
});

test("the TalkBack name of an empty key says how to set it", async ({ page }) => {
  await expect(page.locator('[data-key="u3"]')).toHaveAttribute("aria-label", /U3, empty: double-tap to set it/);
});

test.describe("controls", () => {
  test("inside Your keys a free key still goes to its own row (set or empty)", async ({ page }) => {
    await page.evaluate(() => window.n62.userKeys.set("u1", "primary", { label: "Home", action: { special: "home" } }));
    await tap(page, ["help", "d5"]); // ⚙: Settings, Your keys
    await expect(title(page)).toHaveText("Settings › Your keys");
    await deadTap(page, "u3"); // (drawn dead here; the sheet takes it for its row)
    await expect(mactive(page)).toHaveAttribute("data-id", "u3:primary");
    await deadTap(page, "u1");
    await expect(mactive(page)).toHaveAttribute("data-id", "u1:primary");
    await deadTap(page, "u2"); // R705's control
    await expect(mactive(page)).toHaveAttribute("data-id", "u2:primary");
    await tap(page, ["shift"]);
    await deadTap(page, "u4");
    await expect(mactive(page)).toHaveAttribute("data-id", "u4:shift");
    await expect(title(page)).toHaveText("Settings › Your keys"); // no level pushed, nothing reached the line
    expect(await entryValue(page)).toBe("");
  });

  test("a set key that holds Settings opens Settings on its first row", async ({ page }) => {
    await page.evaluate(() => window.n62.userKeys.set("u2", "primary", { label: "Settings", action: { special: "settings" } }));
    await tap(page, ["u2"]);
    await expect(title(page)).toHaveText("Settings");
    await expect(mactive(page)).toHaveAttribute("data-id", "mode"); // R927: Mode is row 1
  });
});
