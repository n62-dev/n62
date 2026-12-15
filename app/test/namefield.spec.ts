// SPDX-License-Identifier: GPL-3.0-or-later
// R357 (docs/archive/name-rules.md section 1): a name field takes any defined name. In the store sheet, and in Vars, Shift + 9 opens
// the symbols palette as a level over the sheet: a Greek pick types its letter into the name (in any place), any other pick types
// nothing and the palette's line names the grammar. Enter stores (or, in Vars, inserts on the row "Insert ‹name›") the name as one
// token through the registry. A digit first, π and the letters that are no name are refused in the field; an ASCII DeltaT beside ΔT is
// its own name (G393); Giac's own words stay refused (R356). The controls: the Latin path, Shift + 9 on the line, Esc. The real engine.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { finger } from "./core-lib.ts";
import { deadTap, entryValue, KEYSTORE, lastResult, open, tap, waitStored } from "./helpers.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
const store = (page: Page) => page.getByTestId("store");
const find = (page: Page) => page.getByTestId("find");
const done = (page: Page) => page.locator('[data-status="done"]');
const names = (page: Page) => page.evaluate(() => window.n62.session.userNames.map((u) => u.name).sort());
const lastRow = (page: Page) =>
  page.evaluate(() => {
    const r = window.n62.session.items.at(-1);
    return r && { status: r.status, text: r.text, latex: r.latex };
  });
/** The line `before` and ΔT as one name token, as MathLive writes it back or not. */
const DELTA_T = (before: string): RegExp => new RegExp(`^${before.replace(/\\/g, "\\\\")}\\\\operatorname\\{(\\\\mathrm\\{)?\\\\Delta T\\}(\\})?$`);
/** The palette over the open name field (Shift + 9): its grid in `sheet`. */
const palette = (sheet: Locator) => sheet.locator('[data-grid] [role="menuitem"]');
const cell = (sheet: Locator, id: string) => sheet.locator(`[data-grid] [data-id="${id}"]`);
/** Shift + 9 in the name field of `sheet`, then a tap on the palette's cell `id`. */
async function greek(page: Page, sheet: Locator, id: string): Promise<void> {
  await tap(page, ["shift", "d9"]);
  await expect(palette(sheet).first()).toBeVisible();
  await cell(sheet, id).tap();
}
/** Hardware letters into the open sheet (the field keeps focus while a sheet is open). A letter outside the US layout (π, ο) is a
 *  keydown of its own, as a Greek layout sends it (Playwright's `type` sends such a letter as text only, and `press` knows no key for it). */
async function typeHw(page: Page, text: string): Promise<void> {
  await page.evaluate(() => window.n62.entry.focus());
  for (const ch of text)
    if (ch <= "~") await page.keyboard.press(ch);
    else await page.evaluate((key) => document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, composed: true })), ch);
}
/** The line `latex`, Enter. */
async function enter(page: Page, latex: string): Promise<void> {
  await page.evaluate((l) => window.n62.entry.set(l), latex);
  await tap(page, ["enter"]);
}
/** Vars shows the stored `engine` drawn `display` with `= value`. */
async function varsShows(page: Page, engine: string, display: string, value: string): Promise<void> {
  await tap(page, ["vars"]);
  const row = find(page).locator(`[role="menuitem"][data-id="var:${engine}"]`);
  await expect(row).toContainText(display);
  await expect(row).toContainText(`= ${value}`);
  await tap(page, ["esc"]);
  await expect(find(page)).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await ready(page);
});

test("(a) 5, Store ▶, Shift + 9, Δ, T, Enter by keys: the row is 5▶ΔT, Vars shows ΔT = 5, and Vars' insert reads 5", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE]);
  await expect(store(page)).toBeVisible();
  await tap(page, ["shift", "d9"]); // the symbols palette as a level over the store sheet
  await expect(store(page).locator('[data-grid="store"]')).toBeVisible();
  await tap(page, ["down", "d4"]); // ▼ to the row of α, its fourth cell Δ (a digit picks a cell of the focused row, R972)
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("Δ");
  await tap(page, ["div"]); // T
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("ΔT");
  await tap(page, ["enter"]);
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(1);
  expect((await lastRow(page))?.latex).toMatch(DELTA_T("5\\blacktriangleright")); // (MathLive writes the atom back as \operatorname{\mathrm{…}})
  expect(await names(page)).toEqual(["DeltaT"]);
  await varsShows(page, "DeltaT", "ΔT", "5");
  await tap(page, ["vars"]);
  await find(page).locator('[role="menuitem"][data-id="var:DeltaT"]').tap();
  expect(await entryValue(page)).toBe("\\operatorname{\\Delta T}");
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5");
});

test("(b) σmax, Tα, ΔT2 and the subscript ΔT_1 (Shift + ␣ as on the line) by touch are stored and read back", async ({ page }) => {
  test.setTimeout(120_000);
  await tap(page, ["d7", ...KEYSTORE]);
  await greek(page, store(page), "sigma");
  await typeHw(page, "max");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("σmax");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(1);

  await tap(page, ["d8", ...KEYSTORE, "div"]); // T, then α after it
  await greek(page, store(page), "alpha");
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("Tα");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(2);

  await tap(page, ["d9", ...KEYSTORE]);
  await greek(page, store(page), "Delta");
  await tap(page, ["div", "d2"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("ΔT2");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(3);

  await tap(page, ["d4", ...KEYSTORE]);
  await greek(page, store(page), "Delta");
  await tap(page, ["div", "shift", "space"]); // the subscript goes on the line, the name before it as one token
  await expect(store(page)).toBeHidden();
  await tap(page, ["d1", "enter"]);
  await expect(done(page)).toHaveCount(4);

  expect(await names(page)).toEqual(["DeltaT2", "DeltaT_1", "Talpha", "sigmamax"].sort());
  for (const [latex, value] of [["\\operatorname{\\sigma max}", "7"], ["\\operatorname{T\\alpha}", "8"], ["\\operatorname{\\Delta T2}", "9"], ["\\operatorname{\\Delta T}_{1}", "4"]]) {
    await enter(page, `${latex}\\cdot1`);
    await expect(lastResult(page)).toHaveAttribute("data-text", value as string);
  }
  await varsShows(page, "sigmamax", "σmax", "7");
  await varsShows(page, "DeltaT_1", "ΔT", "4");
});

test("(c) a free name: Vars, Shift + 9 Δ, T, Enter on 'Insert ΔT' puts it on the line; in CAS 2· gives 2*DeltaT, drawn 2·ΔT", async ({ page }) => {
  await tap(page, ["vars"]);
  await greek(page, find(page), "Delta");
  await tap(page, ["div"]);
  await expect(find(page).getByTestId("sheet-filter")).toHaveText("ΔT");
  const row = find(page).locator('[role="menuitem"][data-id="typed"]');
  await expect(row).toHaveText(/Insert ΔT/);
  await expect(row).toHaveAttribute("data-active", "true");
  await tap(page, ["enter"]);
  await expect(find(page)).toBeHidden();
  expect(await entryValue(page)).toBe("\\operatorname{\\Delta T}");

  await page.evaluate(() => window.n62.entry.clear());
  await page.evaluate(() => window.n62.session.setView("cas"));
  await page.evaluate(() => window.n62.entry.set("2\\cdot"));
  await tap(page, ["vars"]);
  await greek(page, find(page), "Delta");
  await typeHw(page, "T"); // (a key's letter is lower case in CAS: the capital by the hardware keyboard)
  await tap(page, ["enter"]);
  expect(await entryValue(page)).toMatch(DELTA_T("2\\cdot"));
  await tap(page, ["enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "done", text: "2*DeltaT" });
  await expect(lastResult(page)).toContainText("Δ");
  await expect(lastResult(page)).not.toContainText("Delta");
});

test("(d) refused in a name field: a digit first, π, ο and ς, and the palette's ! and °: nothing typed, the line names the rule", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE]);
  const line = store(page).getByTestId("find-preview");
  const filter = store(page).getByTestId("sheet-filter");
  await deadTap(page, "d5"); // (drawn dead there: a digit first types nothing)
  await expect(line).toHaveText("5 is not a name: a letter first, then letters and digits, one subscript at the end");
  await expect(filter).toHaveCount(0);
  for (const ch of ["π", "ο", "ς"]) {
    await typeHw(page, ch);
    await expect(line).toHaveText(`${ch} is not a name: a letter first, then letters and digits, one subscript at the end`);
    await expect(filter).toHaveCount(0);
  }
  await tap(page, ["shift", "d9"]);
  const hint = store(page).getByTestId("sheet-hint");
  await cell(store(page), "fact").tap();
  await expect(hint).toHaveText("! is not a name: a letter first, then letters and digits, one subscript at the end");
  await cell(store(page), "deg").tap();
  await expect(hint).toHaveText("° is not a name: a letter first, then letters and digits, one subscript at the end");
  await expect(palette(store(page)).first()).toBeVisible(); // the palette stays: a refused pick types nothing
  await tap(page, ["esc"]); // back to the name
  await expect(store(page).locator('[data-grid="store"]')).toBeHidden();
  await expect(store(page)).toBeVisible();
  await expect(filter).toHaveCount(0);
  // Vars' name field refuses π too
  await tap(page, ["esc"]);
  await tap(page, ["vars"]);
  await expect(find(page)).toBeVisible();
  await typeHw(page, "π");
  await expect(find(page).getByTestId("find-preview")).toHaveText(/^π is not a name/);
  await expect(find(page).getByTestId("sheet-filter")).toHaveCount(0);
});

test("(e) a typed ASCII DeltaT after ΔT is stored is its own name: DeltaT_, and Vars shows both with their own values", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE]);
  await greek(page, store(page), "Delta");
  await tap(page, ["div", "enter"]);
  await expect(done(page)).toHaveCount(1);
  await tap(page, ["d6", ...KEYSTORE]);
  await typeHw(page, "DeltaT");
  await expect(store(page).getByTestId("find-preview")).not.toContainText("holds");
  await tap(page, ["enter"]);
  await expect(done(page)).toHaveCount(2);
  expect(await names(page)).toEqual(["DeltaT", "DeltaT_"]);
  await varsShows(page, "DeltaT", "ΔT", "5");
  await varsShows(page, "DeltaT_", "DeltaT", "6");
});

test("(f) Giac's own words: PI typed in the store sheet is refused with PI is Giac's own name", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE]);
  await typeHw(page, "PI");
  await tap(page, ["enter"]);
  await expect.poll(() => lastRow(page)).toMatchObject({ status: "error", text: "PI is Giac's own name" });
  expect(await names(page)).toEqual([]);
});

test("(g) controls: the Latin path stores A; Shift + 9 on the line opens the palette as before; Esc leaves 5▶ on the line", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE, "alpha", "vars", "enter"]);
  await expect(done(page)).toHaveCount(1);
  expect(await names(page)).toEqual(["A"]);
  await tap(page, ["shift", "d9"]);
  await expect(page.getByTestId("menu").locator('[data-grid="sym"]')).toBeVisible();
  await page.getByTestId("menu").locator('[data-id="Delta"]').tap();
  expect(await entryValue(page)).toBe("\\Delta");
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["d5", ...KEYSTORE]);
  await expect(store(page)).toBeVisible();
  await tap(page, ["esc"]);
  await expect(store(page)).toBeHidden();
  expect(await entryValue(page)).toBe("5\\blacktriangleright");
});

test("Shift + 9's palette in the store sheet: Esc goes back to the name, a second Esc leaves 5▶ on the line", async ({ page }) => {
  await tap(page, ["d5", ...KEYSTORE, "div", "shift", "d9"]);
  await expect(palette(store(page)).first()).toBeVisible();
  await tap(page, ["esc"]);
  await expect(store(page).locator('[data-grid="store"]')).toBeHidden();
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("T");
  await tap(page, ["bksp", "esc"]);
  await expect(store(page)).toBeHidden();
  expect(await entryValue(page)).toBe("5\\blacktriangleright");
});

test("the round trip by keys: ΔT stored, Vars, its input copies ΔT, a relaunch: Vars shows ΔT = 5 each time", async ({ page }) => {
  test.setTimeout(90_000);
  await expect(page.locator('[data-key="d5"]')).toBeEnabled();
  await tap(page, ["d5", ...KEYSTORE, "shift", "d9"]);
  await expect(store(page).locator('[data-grid="store"]')).toBeVisible(); // a key sent before the palette is up is not the palette's
  await tap(page, ["down", "d4"]);
  await expect(store(page).getByTestId("sheet-filter")).toHaveText("Δ");
  await tap(page, ["div", "enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5");
  await varsShows(page, "DeltaT", "ΔT", "5");
  await tap(page, ["vars"]);
  await find(page).locator('[role="menuitem"][data-id="var:DeltaT"]').tap();
  await tap(page, ["enter"]);
  await expect(lastResult(page)).toHaveAttribute("data-text", "5");
  await finger(page, "input:last", { ms: 700 }); // a hold on the input copies it as text
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("ΔT");
  // the history write is debounced: both rows are in the store before the reload
  await waitStored<{ home: { status: string }[] }>(page, "history", (h) => h.home.map((r) => r.status), ["done", "done"]);
  await page.reload();
  await ready(page);
  await varsShows(page, "DeltaT", "ΔT", "5");
});
