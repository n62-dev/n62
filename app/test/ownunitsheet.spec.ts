// SPDX-License-Identifier: GPL-3.0-or-later
// R201: Settings › Your keys › Your units: a sheet to make your own unit (G233's model, G234's store). New opens a form
// (Name, Factor, Made of, Save): each of the three is typed in the entry line under its label, as a preset's name is, and
// the form comes back with the value. Save checks the definition (G233: validateDef) and says why not in the Save row; a
// good one is stored, listed by its name with `factor unit`, and found by the unit view's Find. A unit's row opens the same
// form to change it (Delete asks once: a first tap arms it, a second removes). `furlong` is Find's, so the example's name
// is myfurlong (G233 refuses the other). The real engine, for the unit view the new unit is found in (ownunits.spec.ts evaluates with it).
import { expect, test, type Page } from "@playwright/test";
import { open, sheet, tap, unitsKey } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const rowIds = (page: Page) => sheet(page).getByRole("menuitem").evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
const label = (page: Page) => page.getByTestId("entry-label");
const notice = (page: Page) => page.getByTestId("notice");

/** Settings › Your keys › Your units. */
async function yourUnits(page: Page): Promise<void> {
  await tap(page, ["help", "d5"]);
  await expect(title(page)).toHaveText("Settings › Your keys");
  await row(page, "units").tap();
  await expect(title(page)).toHaveText("Settings › Your keys › Your units");
}

/** A form row is tapped, `erase` characters of its value taken off, the new one typed on the keyboard under the label, Enter: the form is back. */
async function fill(page: Page, id: string, entryLabel: string, text: string, formTitle: string, erase = 0): Promise<void> {
  await row(page, id).tap();
  await expect(label(page)).toHaveText(entryLabel);
  for (let i = 0; i < erase; i++) await page.keyboard.press("Backspace"); // (a value to change starts on the line)
  await page.keyboard.type(text);
  await page.keyboard.press("Enter");
  await expect(label(page)).toHaveCount(0);
  await expect(title(page)).toHaveText(formTitle);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, ""); // the real engine: the unit view below needs it
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 30_000 });
});

test("Your units: New makes myfurlong (201.168 m), a name Find has is refused with its reason, the unit view's Find lists it, an edit changes the factor, Delete asks once", async ({ page }) => {
  test.setTimeout(120_000);
  await yourUnits(page);
  await expect.poll(() => rowIds(page)).toEqual(["new"]);
  await row(page, "new").tap();
  await expect(title(page)).toHaveText("New unit");
  expect(await rowIds(page)).toEqual(["name", "factor", "of", "save"]);

  // a name Find has: Save says so, in the Save row, and stores nothing
  await fill(page, "name", "Unit name", "furlong", "New unit");
  await expect(row(page, "name").getByTestId("sheet-value")).toHaveText("furlong");
  await fill(page, "factor", "Factor", "201.168", "New unit");
  await fill(page, "of", "Made of", "m", "New unit");
  await row(page, "save").tap();
  await expect(row(page, "save").getByTestId("row-hint")).toContainText("Find already has furlong");
  await expect(title(page)).toHaveText("New unit"); // the form stays

  // the name of its own: stored, and the list says what it is
  await fill(page, "name", "Unit name", "myfurlong", "New unit", "furlong".length);
  await row(page, "save").tap();
  await expect(notice(page)).toHaveText("Saved myfurlong");
  await expect(sheet(page)).toHaveCount(0);
  await yourUnits(page);
  expect(await rowIds(page)).toEqual(["new", "u:myfurlong"]);
  await expect(row(page, "u:myfurlong").getByTestId("sheet-value")).toHaveText("201.168 m");

  // it is in the unit view's Find (the pad's pick list)
  await tap(page, ["esc", "esc", "esc", "esc"]);
  await expect(sheet(page)).toHaveCount(0);
  await tap(page, ["d5"]);
  await unitsKey(page);
  await tap(page, ["math"]);
  await expect(page.getByTestId("find")).toBeVisible();
  await page.keyboard.type("myfurlong");
  await expect(page.getByTestId("find").locator('[data-id="unit:@myfurlong"]')).toHaveCount(1);
  await tap(page, ["esc", "esc"]);

  // an edit: the factor changes (and a factor that is no number is refused in words)
  await tap(page, ["help", "d5"]);
  await row(page, "units").tap();
  await row(page, "u:myfurlong").tap();
  await expect(title(page)).toHaveText("myfurlong");
  expect(await rowIds(page)).toEqual(["name", "factor", "of", "save", "delete"]);
  await expect(row(page, "factor").getByTestId("sheet-value")).toHaveText("201.168");
  await fill(page, "factor", "Factor", "1,5", "myfurlong", "201.168".length);
  await row(page, "save").tap();
  await expect(row(page, "save").getByTestId("row-hint")).toContainText("is not a number");
  await fill(page, "factor", "Factor", "200", "myfurlong", "1,5".length);
  await row(page, "save").tap();
  await expect(sheet(page)).toHaveCount(0); // (the notice of the first save may still be up)
  await expect(notice(page)).toHaveText("Saved myfurlong");
  await yourUnits(page);
  await expect(row(page, "u:myfurlong").getByTestId("sheet-value")).toHaveText("200 m");

  // Delete asks once: the first tap arms it and the unit stays, the second removes it
  await row(page, "u:myfurlong").tap();
  await row(page, "delete").tap();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("find-preview")).toHaveText("Tap Delete again to remove myfurlong");
  await row(page, "delete").tap();
  await expect(notice(page)).toHaveText("Deleted myfurlong");
  await yourUnits(page);
  expect(await rowIds(page)).toEqual(["new"]);
  await expect(label(page)).toHaveCount(0); // no name is still being typed
});

test("Your units: New and a stored unit's row each end in one › mark, and a tap still opens the form", async ({ page }) => {
  test.setTimeout(120_000);
  await yourUnits(page);
  const more = (id: string) => row(page, id).locator(".more");
  await expect(more("new")).toHaveCount(1);
  await row(page, "new").tap();
  await expect(title(page)).toHaveText("New unit");
  await fill(page, "name", "Unit name", "mypace", "New unit");
  await fill(page, "factor", "Factor", "0.75", "New unit");
  await fill(page, "of", "Made of", "m", "New unit");
  await row(page, "save").tap();
  await expect(notice(page)).toHaveText("Saved mypace");
  await yourUnits(page);
  await expect(more("new")).toHaveCount(1);
  await expect(more("u:mypace")).toHaveCount(1);
  await expect(more("u:mypace")).toHaveAttribute("aria-hidden", "true");
  await row(page, "u:mypace").tap();
  await expect(title(page)).toHaveText("mypace");
});

test("Your units: the keypad's ᴇ, a fraction, a function key and a negative factor are read as typed (R1085, F627)", async ({ page }) => {
  test.setTimeout(120_000);
  await yourUnits(page);
  await row(page, "new").tap();
  const value = (id: string) => row(page, id).getByTestId("sheet-value");
  const hint = () => row(page, "save").getByTestId("row-hint");
  /** A field typed on the keypad: the row, its keys, Enter. */
  const keys = async (id: string, entryLabel: string, taps: Parameters<typeof tap>[1], form = "New unit"): Promise<void> => {
    await row(page, id).tap();
    await expect(label(page)).toHaveText(entryLabel);
    await tap(page, ["shift", "esc", ...taps, "enter"]); // (Shift + Esc: Clear)
    await expect(title(page)).toHaveText(form);
  };

  // a name with a function key: shown as written, refused with the name rule's line
  await keys("name", "Unit name", ["d7", "d8", "sin", "cos"]);
  await expect(value("name")).toHaveText("78sin(cos())");
  await fill(page, "of", "Made of", "m", "New unit");
  await keys("factor", "Factor", ["d2", "emark", "d3"]);
  await expect(value("factor")).toHaveText("2ᴇ3");
  await row(page, "save").tap();
  await expect(hint()).toContainText("A name is letters");

  // a negative factor says why; a fraction is refused with its reason
  await fill(page, "name", "Unit name", "zz", "New unit", 40);
  await keys("factor", "Factor", ["neg", "d1"]);
  await row(page, "save").tap();
  await expect(hint()).toHaveText("The factor must be above 0");
  await keys("factor", "Factor", ["frac", "d1", "down", "d3"]);
  await expect(value("factor")).toHaveText("1/3");
  await row(page, "save").tap();
  await expect(hint()).toContainText("1/3 is a fraction");

  // ᴇ: stored, listed with ᴇ, and read back unchanged from the line
  await keys("factor", "Factor", ["d2", "emark", "d3"]);
  await row(page, "save").tap();
  await expect(notice(page)).toHaveText("Saved zz");
  await yourUnits(page);
  await expect(value("u:zz")).toHaveText("2ᴇ3 m");
  await row(page, "u:zz").tap();
  await row(page, "factor").tap();
  await tap(page, ["enter"]);
  await expect(value("factor")).toHaveText("2ᴇ3");
  await keys("factor", "Factor", ["d1", "dot", "d6", "d0", "d2", "d1", "d7", "d6", "d6", "d3", "d4", "emark", "neg", "d1", "d9"], "zz");
  await row(page, "save").tap();
  await expect(notice(page)).toHaveText("Saved zz");
  await yourUnits(page);
  await expect(value("u:zz")).toContainText("1.602176634ᴇ-19 m");
});

test("Your units: °C and °F in Made of are refused in the words oC gets, never read as degree × coulomb (F676)", async ({ page }) => {
  test.setTimeout(120_000);
  await yourUnits(page);
  await row(page, "new").tap();
  await fill(page, "name", "Unit name", "zz", "New unit");
  await fill(page, "factor", "Factor", "1", "New unit");
  const hint = () => row(page, "save").getByTestId("row-hint");
  const made = async (text: string): Promise<void> => {
    await row(page, "of").tap();
    await expect(label(page)).toHaveText("Made of");
    await tap(page, ["shift", "esc"]); // (Shift + Esc: Clear)
    await page.keyboard.type(text); // (° is the key's own \degree)
    await page.keyboard.press("Enter");
    await expect(title(page)).toHaveText("New unit");
  };
  for (const [typed, plain] of [["°C", "oC"], ["°F", "oF"], ["W/°C", "W/oC"], ["°C^2", "oC^2"]] as const) {
    await made(plain);
    await row(page, "save").tap();
    await expect(hint()).toContainText("has rules of its own");
    const words = (await hint().textContent()) ?? "";
    await made(typed);
    await expect(row(page, "of").getByTestId("sheet-value")).toHaveText(plain);
    await row(page, "save").tap();
    await expect(hint()).toHaveText(words);
    await expect(title(page)).toHaveText("New unit"); // the form stays
  }
  await tap(page, ["esc"]);
  await yourUnits(page);
  expect(await rowIds(page)).toEqual(["new"]); // nothing stored
});

test("Your units: Esc in a field, on the keypad or the keyboard, returns to the form with the draft; Esc on the form closes it (R1085)", async ({ page }) => {
  await yourUnits(page);
  await row(page, "new").tap();
  await fill(page, "factor", "Factor", "3", "New unit");
  for (const esc of [() => tap(page, ["esc"]), () => page.keyboard.press("Escape")]) {
    await row(page, "of").tap();
    await expect(label(page)).toHaveText("Made of");
    await esc();
    await expect(title(page)).toHaveText("New unit");
    await expect(label(page)).toHaveCount(0);
    await expect(row(page, "factor").getByTestId("sheet-value")).toHaveText("3");
  }
  await tap(page, ["esc"]);
  await expect(sheet(page)).toHaveCount(0);
});
