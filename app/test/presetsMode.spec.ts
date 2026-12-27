// SPDX-License-Identifier: GPL-3.0-or-later
// R89 (docs/05 3.4, docs/archive/mockups/settings.html section 4): presets in Mode. Row 1 is Preset (R927; the active one's name, what
// it holds on a second line; ◀ ▶ apply the previous or next one with the sheet open; a tap, a digit or Enter lists them);
// Mode has no Settings row (it is Settings' row 1). `Mode › Presets`: the presets as radio rows, a pick applies and closes, then Save and Edit ›. A
// preset's page: five ticks, Update, Rename or delete ›. A name is typed in the entry line under the label "Preset name":
// Enter saves, Esc cancels, an empty or taken name is refused with a notice. A switch shows the notice naming what it
// set; the free keys' faces follow; a later change to a held setting puts a dot after the name. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, sheet, sheetKey, tap } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const rowIds = (page: Page) => sheet(page).locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
const notice = (page: Page) => page.getByTestId("notice");
const label = (page: Page) => page.getByTestId("entry-label");
const face = (page: Page, id: string) => page.locator(`[data-key="${id}"] .main`);
const historyRows = (page: Page) => page.evaluate(() => window.n62.session.items.length);
const angle = (page: Page) => page.evaluate(() => window.n62.session.settings.angle);

/** A free key's tap layer holds `label` (typing it). */
const setKey = (page: Page, id: string, label: string) =>
  page.evaluate(([id, label]) => window.n62.userKeys.set(id as string, "primary", { label: label as string, action: { type: label as string } }), [id, label]);

/** Mode › Presets › Save, the name typed on a hardware keyboard, Enter. */
async function saveAs(page: Page, name: string): Promise<void> {
  await tap(page, ["@mode", "d1"]);
  await expect(title(page)).toHaveText("Settings › Mode › Presets");
  await row(page, "save").tap();
  await expect(label(page)).toHaveText("Preset name");
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveText(`Saved ${name}`);
  await expect(label(page)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
});

test.describe("by keys", () => {
  test("Mode's rows: Preset is 1, no Settings row (R927); 1 lists the presets; Save names one in the entry line with Alpha letters, Enter saves, the line comes back", async ({ page }) => {
    await tap(page, ["d1", "d2", "@mode"]);
    expect(await rowIds(page)).toEqual(["preset", "angle", "format", "digits", "entry", "chipSplit"]);
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("None");
    await tap(page, ["d1"]);
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    await expect.poll(() => rowIds(page)).toEqual(["save", "edit"]); // the presets are read: until then the list holds a loading row
    await expect(row(page, "edit")).toHaveAttribute("aria-disabled", "true"); // nothing to edit yet
    await tap(page, ["d1"]);
    await expect(sheet(page)).toHaveCount(0);
    await expect(label(page)).toHaveText("Preset name");
    expect(await entryValue(page)).toBe("");
    await tap(page, ["vars", "math"]); // Alpha is locked in lower case from the prompt's start (R776)
    expect(await entryValue(page)).toBe("ab");
    await tap(page, ["enter"]);
    await expect(notice(page)).toHaveText("Saved ab");
    await expect(label(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("12"); // the line as it was before the name
    expect(await historyRows(page)).toBe(0);
    await tap(page, ["@mode"]);
    await sheetKey(page, ["up"]);
    await expect(active(page)).toHaveAttribute("data-id", "preset");
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("ab");
    await expect(row(page, "preset").getByTestId("row-hint")).toHaveText("RAD · STD 12 · point · no keys");
    await tap(page, ["enter"]); // Enter on the row lists the presets
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    expect(await rowIds(page)).toEqual(["p1", "save", "edit"]);
    await expect(row(page, "p1")).toHaveAttribute("data-selected", "true");
  });

  test("a hardware Enter on the name saves and nothing reaches the history; an empty or taken name is refused with a notice; Esc cancels", async ({ page }) => {
    await tap(page, ["d1", "d2"]);
    await tap(page, ["@mode", "d1"]);
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    await expect(row(page, "save")).toBeVisible();
    await tap(page, ["d1"]);
    await expect(label(page)).toHaveText("Preset name");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("A preset needs a name");
    await expect(label(page)).toHaveText("Preset name"); // still naming
    await page.keyboard.type("Lab");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("Saved Lab");
    expect(await historyRows(page)).toBe(0);
    expect(await entryValue(page)).toBe("12");
    await tap(page, ["@mode", "d1", "d2"]); // Save is row 2 now
    await expect(label(page)).toHaveText("Preset name");
    await page.keyboard.type("lab");
    await page.keyboard.press("Enter");
    await expect(notice(page)).toHaveText("There is already a preset named lab");
    await expect(label(page)).toHaveText("Preset name");
    await page.keyboard.press("Escape");
    await expect(label(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("12");
    expect(await historyRows(page)).toBe(0);
    expect(await page.evaluate(() => window.n62.session.settings.angle)).toBe("rad");
  });

  test("◀ ▶ on the row apply the previous or next preset with the sheet open; the notice names it; the free keys' faces switch; Counters shows the switches", async ({ page }) => {
    await setKey(page, "u1", "sinh");
    await page.getByTestId("chip-angle").tap(); // DEG
    await saveAs(page, "Lab");
    await page.evaluate(() => {
      const { session, userKeys } = window.n62;
      userKeys.reset();
      session.setAngle("rad");
      session.setFormat("sci");
      session.setDigits(4);
    });
    await setKey(page, "u1", "mol");
    await setKey(page, "u2", "pH");
    await saveAs(page, "Chemistry");
    await expect(face(page, "u1")).toHaveText("mol");
    await tap(page, ["@mode"]);
    await sheetKey(page, ["up", "left"]);
    await expect(notice(page)).toHaveText("Lab: DEG · STD 12 · point · 1 key");
    await expect(title(page)).toHaveText("Settings › Mode"); // the sheet stays open
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("Lab");
    await expect(row(page, "preset").getByTestId("row-hint")).toHaveText("DEG · STD 12 · point · 1 key");
    expect(await angle(page)).toBe("deg");
    await expect(face(page, "u1")).toHaveText("sinh");
    await sheetKey(page, ["right"]);
    await expect(notice(page)).toHaveText("Chemistry: RAD · SCI 4 · point · 2 keys");
    await expect(face(page, "u1")).toHaveText("mol");
    await expect(face(page, "u2")).toHaveText("pH");
    await sheetKey(page, ["right"]); // round the end
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("Lab");
    await sheet(page).getByRole("button", { name: "Back", exact: true }).tap(); // up to Settings (R927; R704: Esc would close), its Counters
    await tap(page, ["d7"]);
    await expect(title(page)).toHaveText("Settings › Counters");
    await expect(row(page, "presets").getByTestId("sheet-value")).toHaveText("3");
  });

  test("a later change to a held setting puts a dot after the name; Update on the preset's page takes it away", async ({ page }) => {
    await saveAs(page, "Lab");
    await page.getByTestId("chip-angle").tap(); // DEG: held by Lab's Mode group
    await tap(page, ["@mode"]);
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("Lab •");
    await tap(page, ["d1", "d3"]);
    await expect(title(page)).toHaveText("Mode › Presets › Edit");
    expect(await rowIds(page)).toEqual(["p1"]);
    await tap(page, ["d1"]);
    await expect(title(page)).toHaveText("Presets › Edit › Lab");
    expect(await rowIds(page)).toEqual(["mode", "numbers", "look", "vibration", "keys", "update", "manage"]);
    for (const g of ["mode", "numbers", "look", "vibration", "keys"]) await expect(row(page, g)).toHaveAttribute("data-selected", "true");
    await expect(row(page, "mode").getByTestId("row-hint")).toHaveText("RAD · STD 12 · textbook");
    await expect(row(page, "numbers").getByTestId("row-hint")).toHaveText("Point · Std Sci Eng");
    await expect(row(page, "vibration").getByTestId("row-hint")).toHaveText("Off");
    await expect(row(page, "keys").getByTestId("row-hint")).toHaveText("None set");
    await tap(page, ["d6"]); // Update: the sheet stays
    await expect(notice(page)).toHaveText("Lab updated");
    await expect(row(page, "mode").getByTestId("row-hint")).toHaveText("DEG · STD 12 · textbook");
    await tap(page, ["d3"]); // a tick: Appearance no longer held
    await expect(row(page, "look")).toHaveAttribute("data-selected", "false");
    await expect(row(page, "look").getByTestId("row-hint")).toHaveText("Not held: stays as it is");
    await tap(page, ["esc", "esc", "esc"]);
    await expect(title(page)).toHaveText("Settings › Mode");
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("Lab");
  });

  test("Rename or delete: Rename puts the name on the line under its label; Delete removes the preset", async ({ page }) => {
    await saveAs(page, "Lab");
    await tap(page, ["@mode", "d1", "d3", "d1", "d7"]);
    await expect(title(page)).toHaveText("Edit › Lab › Rename or delete");
    expect(await rowIds(page)).toEqual(["rename", "delete"]);
    await tap(page, ["d1"]);
    await expect(sheet(page)).toHaveCount(0);
    await expect(label(page)).toHaveText("Preset name");
    expect(await entryValue(page)).toBe("Lab");
    await tap(page, ["bksp", "bksp", "bksp"]);
    await page.keyboard.type("Bench");
    await tap(page, ["enter"]);
    await expect(notice(page)).toHaveText("Renamed to Bench");
    await tap(page, ["@mode"]);
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("Bench");
    await tap(page, ["d1", "d3", "d1", "d7", "d2", "d1"]); // Delete, then the ask's Delete (R1090)
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).toHaveText("Bench deleted");
    await tap(page, ["@mode"]);
    await expect(row(page, "preset").getByTestId("sheet-value")).toHaveText("None");
    expect(await historyRows(page)).toBe(0);
  });
});

// R1090 (F635): Delete asks first; only the ask's Delete removes the preset.
test.describe("deleting a preset asks first", () => {
  const ask = "Delete preset Lab?";
  const question = (page: Page) => sheet(page).getByTestId("find-preview");
  /** Settings › Mode › Presets › Edit › Lab › Rename or delete › Delete. */
  async function askDelete(page: Page): Promise<void> {
    await saveAs(page, "Lab");
    await tap(page, ["@mode", "d1", "d3", "d1", "d7"]);
    await row(page, "delete").tap();
    await expect(question(page)).toHaveText(ask);
    expect(await rowIds(page)).toEqual(["confirm", "cancel"]);
    await expect(row(page, "confirm").locator(".label")).toHaveText("Delete");
    await expect(row(page, "cancel").locator(".label")).toHaveText("Cancel");
  }
  async function kept(page: Page): Promise<void> {
    await tap(page, ["@mode", "d1"]);
    await expect.poll(() => rowIds(page)).toEqual(["p1", "save", "edit"]);
  }

  test("Cancel keeps it", async ({ page }) => {
    await askDelete(page);
    await row(page, "cancel").tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).not.toHaveText("Lab deleted");
    await kept(page);
  });

  test("Android back closes the ask and keeps it, as Esc does", async ({ page }) => {
    await askDelete(page);
    await page.goBack();
    await expect(title(page)).toHaveText("Edit › Lab › Rename or delete");
    await row(page, "delete").tap();
    await expect(question(page)).toHaveText(ask);
    await tap(page, ["esc"]);
    await expect(title(page)).toHaveText("Edit › Lab › Rename or delete");
    await tap(page, ["esc", "esc", "esc", "esc", "esc"]);
    await expect(sheet(page)).toHaveCount(0);
    await kept(page);
  });

  test("Delete removes it", async ({ page }) => {
    await askDelete(page);
    await row(page, "confirm").tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).toHaveText("Lab deleted");
    await tap(page, ["@mode", "d1"]);
    await expect.poll(() => rowIds(page)).toEqual(["save", "edit"]);
  });
});

test.describe("by touch", () => {
  test("a tap on the row lists the presets; a pick applies one and closes the sheet; the ▶ key applies the next (R876: no ◀ ▶ buttons)", async ({ page }) => {
    await saveAs(page, "Lab");
    await page.getByTestId("chip-angle").tap(); // DEG
    await saveAs(page, "Survey");
    await page.getByTestId("chip-format").tap();
    await row(page, "preset").locator(".label").tap();
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    expect(await rowIds(page)).toEqual(["p1", "p2", "save", "edit"]);
    await expect(row(page, "p2")).toHaveAttribute("data-selected", "true");
    await expect(row(page, "p1").getByTestId("row-hint")).toHaveText("RAD · STD 12 · point · no keys");
    await row(page, "p1").tap();
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).toHaveText("Lab: RAD · STD 12 · point · no keys");
    expect(await angle(page)).toBe("rad");
    await page.getByTestId("chip-format").tap();
    await expect(row(page, "preset").getByTestId("step-up")).toHaveCount(0); // R876: a go-to row; the ▶ key steps it
    const from = { preset: 0, angle: 1, format: 2 }[(await active(page).getAttribute("data-id")) ?? ""] ?? 0; // the chip opens Mode on a row below Preset
    await sheetKey(page, [...Array<string>(from).fill("up"), "right"]);
    await expect(notice(page)).toHaveText("Survey: DEG · STD 12 · point · no keys");
    await expect(title(page)).toHaveText("Settings › Mode");
    expect(await angle(page)).toBe("deg");
  });

  test("a tap elsewhere ends the naming: the format chip, then Save again, then Esc gives the line back; the place name too", async ({ page }) => {
    await tap(page, ["d1", "d2", "@mode", "d1"]);
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    await expect(row(page, "save")).toBeVisible();
    await tap(page, ["d1"]);
    await expect(label(page)).toHaveText("Preset name");
    await page.keyboard.type("La");
    expect(await entryValue(page)).toBe("La");
    await page.getByTestId("chip-format").tap(); // a sheet opens: the half-typed name goes, the line comes back
    await expect(label(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("12");
    await tap(page, ["d1", "d1"]); // Save again
    await expect(label(page)).toHaveText("Preset name");
    await tap(page, ["esc"]);
    await expect(label(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("12"); // never "La"
    await tap(page, ["@mode", "d1"]);
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    await expect(row(page, "save")).toBeVisible();
    await tap(page, ["d1"]);
    await expect(label(page)).toHaveText("Preset name");
    await page.keyboard.type("La");
    await tap(page, ["@place"]);
    await expect(page.getByTestId("apps")).toBeVisible();
    await expect(label(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe("12");
    await tap(page, ["esc"]);
    await expect(page.getByTestId("apps")).toHaveCount(0);
    expect(await entryValue(page)).toBe("12");
    expect(await historyRows(page)).toBe(0);
  });

  test("past seven rows the list scrolls with its count", async ({ page }) => {
    await page.evaluate(async (path) => {
      const { session, userKeys } = window.n62;
      const m = (await import(/* @vite-ignore */ path)) as typeof import("../src/views/modeSheet.ts");
      const presets = await m.presetsFor(session, userKeys);
      for (let i = 1; i <= 8; i++) presets.capture(`Job ${i}`);
    }, "/src/views/modeSheet.ts");
    await page.setViewportSize({ width: 360, height: 740 });
    await tap(page, ["@mode", "d1"]);
    await expect(title(page)).toHaveText("Settings › Mode › Presets");
    await expect(page.getByTestId("sheet-count")).toHaveText("10 items");
  });
});

for (const [w, h] of [[360, 740], [372, 767]] as const)
  test(`fit at ${w} × ${h}: Mode with DEG, PFX 30, one line and a long preset name has all five rows, none off the screen`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(() => {
      const s = window.n62.session;
      s.setAngle("deg");
      s.setFormat("pfx");
      s.setDigits(30);
      s.setEntry("line");
    });
    await saveAs(page, "Lab bench: strain-gauge calibration");
    await tap(page, ["@mode"]);
    expect(await rowIds(page)).toEqual(["preset", "angle", "format", "digits", "entry", "chipSplit"]);
    // R770: the sheet is in the viewport (about 250 px): the five rows scroll inside its box, the last scrolls into view
    const last = sheet(page).locator('[role^="menuitem"]').last();
    await last.scrollIntoViewIfNeeded();
    const [list, end] = await Promise.all([sheet(page).locator(".list").boundingBox(), last.boundingBox()]);
    expect(end && list && end.y + end.height <= list.y + list.height + 0.5 && end.y >= list.y - 0.5).toBe(true);
    const box = await row(page, "preset").boundingBox();
    expect(box && box.x + box.width).toBeLessThanOrEqual(w); // no row runs off the screen
  });
