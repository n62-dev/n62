// SPDX-License-Identifier: GPL-3.0-or-later
// R8, R722: the bar on the keypad (docs/05 3.2; the status line before R722), the Mode sheet (the chips since R15c2) and Settings (its root, Mode its row 1 since R927) (3.4). The
// real engine for the angle test (GIAC_OUT); the fake one for the rest.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, hwOn, open, sheet, sheetKey, tap, tapHw } from "./helpers.ts";

const lastText = (page: Page) => page.locator('[data-testid="result"] .result').last();
const ready = (page: Page) => page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
const angle = (page: Page) => page.evaluate(() => window.n62.session.settings.angle);
const active = (page: Page) => sheet(page).locator('[role^="menuitem"][data-active="true"]');

/** The share of the window the calculation viewport (history or view, and the entry line) gets, docs/03 rule 9. */
/** Measured after R8 (Pixel 7, 412 × 915): 0.3540 with the 28 px status line. A package may not go below it (R722: the bar is
 *  on the keys, the screen the rest). */
const FLOOR = 0.35;

// R148 (S25, docs/archive/r19-results-and-keys.md §3): the floor holds at the three sizes the room was measured at
for (const [width, height] of [[412, 915], [412, 839], [360, 740]] as const)
  test(`the bar is 28 px and holds the Home and CAS tabs, and the viewport keeps its share of the screen (the floor of docs/03 rule 9) at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const m = await page.evaluate(() => {
      const h = document.querySelector('[data-testid="bar"]')?.getBoundingClientRect();
      const v = document.querySelector(".screen")?.getBoundingClientRect();
      const tabs = [...document.querySelectorAll<HTMLElement>('[data-testid="bar"] [role="tab"]')].map((e) => e.dataset["testid"]);
      return { header: h?.height ?? 0, screen: v?.height ?? 0, window: window.innerHeight, tabs };
    });
    expect(m.tabs).toEqual(["tab-home", "tab-slot"]);
    expect(m.header).toBe(28);
    const share = m.screen / m.window;
    console.log(`viewport share at ${width} × ${height}: ${share.toFixed(4)} (screen ${m.screen} of ${m.window} px, bar ${m.header} px)`);
    expect(share).toBeGreaterThanOrEqual(FLOOR);
  });

// R148 R2: the keypad's gaps and padding are 4 px; R1, R722: the short rows apply under 1000 px tall (a digit key 43 px), not above (48 px)
for (const [width, height, key] of [[360, 740, 43], [412, 839, 43], [800, 1148, 48]] as const)
  test(`the keypad has 4 px gaps and padding, and digit keys ${key} px tall, at ${width} × ${height} (R148)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page);
    const m = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector(".pad") as HTMLElement);
      const d = (document.querySelector('[data-key="d5"]') as HTMLElement).getBoundingClientRect();
      return { rowGap: cs.rowGap, columnGap: cs.columnGap, padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft], key: d.height };
    });
    expect(m.rowGap).toBe("4px");
    expect(m.columnGap).toBe("4px");
    expect(m.padding).toEqual(["4px", "4px", "4px", "4px"]);
    expect(m.key).toBe(key);
  });

test("the bar shows the place, the angle unit, the format and digits", async ({ page }) => {
  await open(page);
  await expect(page.getByTestId("place")).toHaveAccessibleName(/^Place: Home\./);
  await expect(page.getByTestId("chip-angle")).toHaveText("RAD"); // R856: the word
  await expect(page.getByTestId("chip-format")).toHaveText("STD 12 ▾"); // R785, R856: one target, the format and the digits
  await tap(page, ["@cas"]);
  await expect(page.getByTestId("place")).toHaveAccessibleName(/^Place: CAS\./);
  await tap(page, ["@plot"]);
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "plot");
  await expect(page.getByTestId("place")).toHaveAttribute("data-app", "function");
  await expect(page.getByTestId("place")).toHaveAccessibleName(/^Place: Function\./);
  await page.getByTestId("place").tap(); // the place name opens Apps (R15c1); Home and CAS are its first rows
  await page.getByTestId("apps").locator('[role^="menuitem"]').nth(1).tap();
  await expect(page.getByTestId("place")).toHaveAccessibleName(/^Place: CAS\./);
});

test("a tap on the place name opens the Apps sheet; Home and CAS are its first rows (R15c1)", async ({ page }) => {
  await open(page);
  await page.getByTestId("place").tap();
  await expect(page.getByTestId("apps")).toBeVisible();
  await page.getByTestId("apps").locator('[role^="menuitem"]').nth(1).tap();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "cas");
  await page.getByTestId("place").tap();
  await tap(page, ["d1"]); // by keys: the first row, Home
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "home");
  await expect(page.getByTestId("apps")).toHaveCount(0);
  await page.getByTestId("place").tap(); // a second tap closes it
  await page.getByTestId("place").tap();
  await expect(page.getByTestId("apps")).toHaveCount(0);
});

test("the tabs switch the views of Function and Solve, the current one marked; Home has none (R15c1)", async ({ page }) => {
  await open(page);
  const views = page.getByRole("tablist", { name: "Views" }).getByRole("tab");
  await expect(views).toHaveCount(0);
  await tap(page, ["@symb"]);
  const tab = (v: string) => page.getByTestId(`tab-${v}`);
  await expect(tab("symb")).toHaveAttribute("aria-selected", "true");
  await tab("plot").tap();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "plot");
  await expect(tab("plot")).toHaveAttribute("aria-selected", "true");
  await expect(tab("symb")).toHaveAttribute("aria-selected", "false");
  await tab("num").tap();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "num");
  await page.getByTestId("place").tap();
  await tap(page, ["d4"]);
  await page.waitForFunction(() => window.n62.shell.app === "solve" && window.n62.shell.loading === null);
  await expect(page.getByTestId("tab-plot")).toHaveCount(0); // Solve has Symb and Num only
  await expect(views).toHaveCount(2);
  await tab("symb").tap();
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "symb");
  await expect(page.getByTestId("place")).toHaveAccessibleName(/^Place: Solve\./);
});

test("☰ opens the view's menu and Settings is the Settings › button in its title row (R145); Home's key 4, Export ›, is off with no result", async ({ page }) => {
  await open(page);
  const rows = sheet(page).locator('[role^="menuitem"]');
  const gear = page.getByTestId("sheet-gear");
  await page.getByTestId("menu-button").tap();
  await expect(rows).toHaveCount(5); // R830, R939: Home's five rows, item 4 is Export ›, item 5 Copy as ›
  await expect(sheet(page).locator('[data-id="settings"]')).toHaveCount(0);
  await expect(gear).toHaveAccessibleName("Settings");
  await page.getByTestId("menu-button").tap(); // closes again
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["@menu", "d4"]); // the Menu key still works; 4 is Export ›, off with nothing to export: a dead press
  await expect(page.getByTestId("sheet-title")).toHaveText("History");
  await gear.tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("History › Settings");
  await tap(page, ["esc", "esc"]);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
  await page.getByTestId("menu-button").tap();
  await expect(sheet(page).locator('[data-id="settings"]')).toHaveCount(0);
  await gear.tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Plot menu › Settings");
});

test("☰ on a picked history row opens the row's menu (R15c1)", async ({ page }) => {
  await open(page);
  await tap(page, ["d1", "add", "d2", "enter"]);
  await expect(page.locator('[data-testid="result"]')).toHaveCount(1);
  await tap(page, ["up"]);
  await page.getByTestId("menu-button").tap();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).locator('[role^="menuitem"]').first()).toContainText("Delete"); // R830: Delete is the first row; Store ▶ is on the picked row's bar
});

test("the bar fits at 360 px in an app with the chips and ☰, and the targets keep their size (R15c1, R722)", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
  const m = await page.evaluate(() => {
    const h = document.querySelector('[data-testid="bar"]') as HTMLElement;
    const r = (id: string) => document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect();
    return { over: h.scrollWidth - h.clientWidth, header: h.getBoundingClientRect().height, menu: r("menu-button"), place: r("place"), num: r("tab-num") };
  });
  expect(m.over).toBeLessThanOrEqual(0);
  expect(m.header).toBeLessThanOrEqual(28);
  expect(m.menu?.width ?? 0).toBeGreaterThanOrEqual(28); // R722: at least 28 × 28 (docs/05 3.2)
  expect(m.menu?.height ?? 0).toBeGreaterThanOrEqual(28);
  expect(m.place?.width ?? 0).toBeGreaterThanOrEqual(28); // R782: APP▾, the glyph tile and ▾ (36 px); a target of at least 28 × 28
  expect((m.num?.right ?? 999) <= (m.menu?.left ?? 0)).toBe(true); // R785: the view icons are the bay, no chip in an app
});

test("with a hardware keyboard in use Shift and Alpha show on the bar: one tap each, twice for the lock, a third ends it (R783)", async ({ page }) => {
  await open(page);
  await hwOn(page);
  await expect(page.getByTestId("mod-shift")).toHaveCount(0);
  await tapHw(page, ["shift"]);
  await expect(page.getByTestId("mod-shift")).toHaveText("⇧");
  await expect(page.getByTestId("mod-shift")).toHaveAttribute("data-lock", "false");
  await tapHw(page, ["shift"]); // R726: a second tap locks Shift, as Alpha's does
  await expect(page.getByTestId("mod-shift")).toHaveAttribute("data-lock", "true");
  await tapHw(page, ["shift"]);
  await expect(page.getByTestId("mod-shift")).toHaveCount(0);
  await tapHw(page, ["alpha"]);
  await expect(page.getByTestId("mod-shift")).toHaveCount(0); // one slot (R82f2): α once
  await expect(page.getByTestId("mod-alpha")).toHaveText("α");
  await expect(page.getByTestId("mod-alpha")).toHaveAttribute("data-lock", "false");
  await tapHw(page, ["alpha"]);
  await expect(page.getByTestId("mod-alpha")).toHaveText("α");
  await expect(page.getByTestId("mod-alpha")).toHaveAttribute("data-lock", "true");
  await tapHw(page, ["alpha"]);
  await expect(page.getByTestId("mod-alpha")).toHaveCount(0);
  await tapHw(page, ["shift", "alpha", "alpha"]); // Shift, Alpha, Alpha: the lower-case lock
  await expect(page.getByTestId("mod-alpha")).toHaveText("a");
  await expect(page.getByTestId("mod-alpha")).toHaveAttribute("data-lock", "true");
});

test("in CAS the slot shows what Alpha types: a for lower case (Alpha alone), α for capitals (Shift + Alpha), the locks likewise (R101)", async ({ page }) => {
  await open(page);
  await tapHw(page, ["@cas"]);
  const slot = page.getByTestId("mod-alpha");
  const typed = async (): Promise<string> => { // the letter the sin key (Alpha: G) types now: the line's last character
    await tapHw(page, ["sin"]);
    return (await entryValue(page)).slice(-1);
  };
  await tapHw(page, ["alpha"]); // Alpha alone: lower case
  await expect(slot).toHaveText("a");
  await expect(slot).toHaveAttribute("data-lock", "false");
  expect(await typed()).toBe("g");
  await tapHw(page, ["shift", "alpha"]); // Shift + Alpha: capitals
  await expect(slot).toHaveText("α");
  expect(await typed()).toBe("G");
  await tapHw(page, ["alpha", "alpha"]); // the lock that keeps Alpha alone: lower case
  await expect(slot).toHaveText("a");
  await expect(slot).toHaveAttribute("data-lock", "true");
  expect(await typed()).toBe("g");
  await tapHw(page, ["alpha"]);
  await tapHw(page, ["shift", "alpha", "alpha"]); // the lock with Shift: capitals
  await expect(slot).toHaveText("α");
  await expect(slot).toHaveAttribute("data-lock", "true");
  expect(await typed()).toBe("G");
});

test("tap RAD → DEG changes the next result; sin 90 is 1 in degrees", async ({ page }) => {
  await open(page, "");
  await ready(page);
  await tapHw(page, ["sin", "d9", "d0", "enter"]);
  await expect(lastText(page)).toHaveAttribute("data-text", "0.893996663601"); // oracle: sin(90 rad) = 0.8939966636005579 (12 digits round up)
  await page.getByTestId("chip-angle").tap();
  await expect(page.getByTestId("chip-angle")).toHaveAttribute("data-angle", "deg");
  await expect(page.getByTestId("chip-angle")).toHaveText("DEG");
  expect(await angle(page)).toBe("deg");
  await tapHw(page, ["sin", "d9", "d0", "enter"]);
  await expect(lastText(page)).toHaveAttribute("data-text", "1");
  await page.getByTestId("chip-angle").tap();
  await expect(page.getByTestId("chip-angle")).toHaveAttribute("data-angle", "rad");
  await expect(page.getByTestId("chip-angle")).toHaveText("RAD");
});

/** R15c: Mode has no key of its own; a user key may hold it (the keys-only path, decisions.md "R15c" costs). */
const modeOnU1 = (page: Page) => page.evaluate(() => window.n62.userKeys.set("u1", "primary", { label: "Mode", action: { special: "mode" } }));

test("DEG → RAD by keys: a user key that holds Mode, ▶, Enter; the sheet opens on Angle every time", async ({ page }) => {
  await open(page);
  await modeOnU1(page);
  await page.getByTestId("chip-angle").tap(); // DEG
  await tap(page, ["u1"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await expect(active(page)).toHaveAttribute("data-id", "angle");
  await expect(active(page).locator('[aria-pressed="true"]')).toHaveText("DEG");
  await sheetKey(page, ["right"]);
  await expect(active(page).locator('[aria-pressed="true"]')).toHaveText("RAD");
  await sheetKey(page, ["enter"]);
  await expect(sheet(page)).toBeHidden();
  expect(await angle(page)).toBe("rad");
  // the pick before this one (Digits) does not move the start
  await tap(page, ["u1", "d3", "esc", "esc", "u1"]);
  await expect(active(page)).toHaveAttribute("data-id", "angle");
});

test("keys typed while the Mode sheet's code loads wait for it, and are not typed into the line (R35)", async ({ page }) => {
  let release = (): void => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\/src\/views\/modeSheet\.ts/, async (route) => {
    await gate;
    await route.continue();
  });
  await open(page);
  await modeOnU1(page);
  expect(await angle(page)).toBe("rad");
  await tap(page, ["d1", "u1", "right", "enter"]); // (typed before the sheet opens: R8, the keys act as they would after it)
  expect(await entryValue(page)).toBe("1"); // nothing evaluated yet, nothing typed
  release();
  await expect.poll(() => angle(page)).toBe("deg"); // the sheet opened, ▶ stepped Angle, Enter closed it
  await expect(sheet(page)).toBeHidden();
  expect(await entryValue(page)).toBe("1");
  await expect(page.locator('[data-testid="result"]')).toHaveCount(0);
});

test("digits to 20: Mode, 4, 7", async ({ page }) => {
  await open(page);
  await tap(page, ["@mode", "d4"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode › Significant digits");
  await expect(active(page)).toHaveAttribute("data-id", "12"); // the current value is highlighted and marked
  await expect(sheet(page).locator('[data-id="12"]')).toHaveAttribute("data-selected", "true");
  await tap(page, ["d7"]);
  await expect(sheet(page)).toBeHidden();
  await expect(page.getByTestId("chip-format")).toHaveText("STD 20 ▾");
  expect(await page.evaluate(() => window.n62.session.settings.digits)).toBe(20);
});

test("the format and digits chip opens the Mode sheet on Format; ◀ ▶ change a value in place, a tap on a row steps it", async ({ page }) => {
  await open(page);
  await page.getByTestId("chip-format").tap();
  await expect(active(page)).toHaveAttribute("data-id", "format");
  await sheetKey(page, ["right"]);
  await expect(page.getByTestId("chip-format")).toHaveText("SCI 12 ▾");
  await sheetKey(page, ["left"]);
  await expect(page.getByTestId("chip-format")).toHaveText("STD 12 ▾");
  await expect(sheet(page)).toBeVisible(); // ◀ on a setting steps it, it does not go back
  await tap(page, ["esc"]);
  await page.getByTestId("chip-format").tap(); // R785: Format is active, Significant digits the next row
  await sheetKey(page, ["down"]);
  await expect(active(page)).toHaveAttribute("data-id", "digits");
  await sheetKey(page, ["right", "right"]);
  await expect(page.getByTestId("chip-format")).toHaveText("STD 14 ▾");
  await sheet(page).locator('[data-id="entry"]').tap(); // a tap steps the row forward and the sheet stays
  expect(await page.evaluate(() => window.n62.session.settings.entry)).toBe("line");
  await expect(sheet(page)).toBeVisible();
  await sheet(page).locator('[data-id="entry"]').tap();
  expect(await page.evaluate(() => window.n62.session.settings.entry)).toBe("textbook");
});

test("Shift and Alpha do nothing while the Mode sheet is open, and Esc goes back one level each, then closes", async ({ page }) => {
  await open(page);
  await tap(page, ["@mode", "shift"]);
  await expect(active(page)).toHaveAttribute("data-id", "angle");
  await tap(page, ["d4", "esc"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await tap(page, ["esc"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings"); // R927: Mode is Settings' row 1
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
});

test("the chip's Mode is a level of Settings (R927): Esc goes up to Settings, on its row 1; a section's tap opens it; ☰ closes it", async ({ page }) => {
  await open(page);
  await tap(page, ["help"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  await page.getByTestId("chip-format").tap(); // by touch: a chip, then up to Settings
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
  await expect(sheet(page).locator('[data-active="true"]')).toHaveAttribute("data-id", "mode");
  await sheet(page).locator('[data-id="numbers"]').tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Numbers");
  // the bar's ☰ stays uncovered: it closes the sheet it did not open (as on Mode)
  await page.getByTestId("menu-button").tap();
  await expect(sheet(page)).toBeHidden();
});

test("the sheets work inside an app, and the angle unit set there is the one the app uses", async ({ page }) => {
  await open(page);
  await tap(page, ["@plot"]);
  await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null); // keys pressed while an app loads wait; a place key does not
  await tap(page, ["@mode"]);
  await sheetKey(page, ["right", "enter"]);
  expect(await angle(page)).toBe("deg");
  await expect(page.getByTestId("place")).toHaveAttribute("data-view", "plot");
  await expect(page.getByTestId("chip-angle")).toHaveAttribute("data-angle", "deg");
});
