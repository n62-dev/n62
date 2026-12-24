// SPDX-License-Identifier: GPL-3.0-or-later
// R49 (docs/05 3.4, decisions.md "Settings in the Mode sheet, and presets", "Settings over Mode"): Settings is a pick sheet over the
// keypad's maths rows, its root opened by the ⚙ key (R927: Mode is its row 1) and a level of the sheet by the Settings › button in every ☰ menu's
// title row (R145), with its path in the title.
// By touch, by keys and by Android back (`history.back()`); the history never grows. The fake engine.
import { expect, test, type Page } from "@playwright/test";
import { deadTap, entryValue, open, recordVibrations, sheet, sheetKey, tap, vibrations, tapHistory, closeSheet } from "./helpers.ts";

const title = (page: Page) => page.getByTestId("sheet-title");
const row = (page: Page, id: string) => sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const active = (page: Page) => sheet(page).locator('[data-active="true"]');
const rowIds = (page: Page) => sheet(page).locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-id")));
const historyLength = (page: Page) => page.evaluate(() => history.length);
const back = (page: Page) => page.evaluate(() => history.back());
/** Settings' rows: Mode (R927), then the sections in the fixed order (Appearance is R50e, Your keys R4b, Data R38a). */
const SECTIONS = ["mode", "appearance", "numbers", "vibration", "keys", "data", "counters", "help"];

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await recordVibrations(page);
  await open(page);
});

test.describe("by keys", () => {
  test("⚙: Settings, with its path; digits pick, ▶ or Enter opens, ◀ or Esc goes back onto the same row", async ({ page }) => {
    await tap(page, ["help"]);
    await expect(title(page)).toHaveText("Settings");
    await expect(page.getByTestId("settings")).toHaveCount(0); // no page over everything
    expect(await rowIds(page)).toEqual(SECTIONS);
    await expect(active(page)).toHaveAttribute("data-id", "mode");
    await tap(page, ["d4"]);
    await expect(title(page)).toHaveText("Settings › Key vibration");
    await tap(page, ["esc"]);
    await expect(title(page)).toHaveText("Settings");
    await expect(active(page)).toHaveAttribute("data-id", "vibration");
    await sheetKey(page, ["right"]);
    await expect(title(page)).toHaveText("Settings › Key vibration");
    await sheetKey(page, ["left"]);
    await expect(title(page)).toHaveText("Settings");
    await expect(active(page)).toHaveAttribute("data-id", "vibration");
    await sheetKey(page, ["down", "enter"]);
    await expect(title(page)).toHaveText("Settings › Your keys");
    await tap(page, ["esc"]);
    await expect(title(page)).toHaveText("Settings");
    await expect(active(page)).toHaveAttribute("data-id", "keys");
    await tap(page, ["esc"]);
    await expect(sheet(page)).toHaveCount(0);
    expect(await entryValue(page)).toBe(""); // no key reached the line
  });

  test("⚙, 3: Numbers holds the Decimal mark, the Fmt key cycle ›, Decimals in Fixed and Uncertainty (R40); 2 opens the cycle's five ticks, the hint a second line under Standard, and Say the format last (R871)", async ({ page }) => {
    await tap(page, ["help", "d3"]);
    await expect(title(page)).toHaveText("Settings › Numbers");
    expect(await rowIds(page)).toEqual(["mark", "fmtCycle", "decimals", "uncertainty", "marks", "groups", "word"]); // R124: Marks, R125: Digit groups, R194: Word
    await expect(row(page, "fmtCycle").getByTestId("sheet-value")).toHaveText("STD SCI ENG");
    await tap(page, ["d2"]);
    await expect(title(page)).toHaveText("Settings › Numbers › Fmt key cycle");
    expect(await rowIds(page)).toEqual(["std", "sci", "eng", "pfx", "fix", "fmtSay"]);
    await expect(row(page, "std").getByTestId("row-hint")).toBeVisible();
    await expect(sheet(page).getByTestId("row-hint")).toHaveCount(1);
    await expect(row(page, "pfx")).toHaveAttribute("data-selected", "false");
    await tap(page, ["d4"]); // a tick toggles and the sheet stays
    await expect(row(page, "pfx")).toHaveAttribute("data-selected", "true");
    expect(await page.evaluate(() => window.n62.session.settings.fmtCycle)).toContain("pfx");
    await tap(page, ["enter"]); // Enter on a tick toggles it too, and stays
    await expect(row(page, "pfx")).toHaveAttribute("data-selected", "false");
    await tap(page, ["esc"]); // back one level, onto the same row
    await expect(title(page)).toHaveText("Settings › Numbers");
    await expect(active(page)).toHaveAttribute("data-id", "fmtCycle");
    // the arrows move the highlight (a hardware keyboard's, R144): ▲ to the Decimal mark, a value row (R57); ▶ ◀ step it
    await sheetKey(page, ["up"]);
    await expect(active(page)).toHaveAttribute("data-id", "mark");
    await expect(row(page, "mark").locator('[data-option="point"]')).toHaveAttribute("aria-pressed", "true"); // R876: a button per value
    await sheetKey(page, ["right"]);
    await expect(row(page, "mark").locator('[data-option="comma"]')).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.n62.session.settings.decimalMark)).toBe("comma");
    await sheetKey(page, ["left", "down", "down"]);
    expect(await page.evaluate(() => window.n62.session.settings.decimalMark)).toBe("point");
    await expect(active(page)).toHaveAttribute("data-id", "decimals");
    await sheetKey(page, ["right", "right", "left"]);
    expect(await page.evaluate(() => window.n62.session.settings.fixDecimals)).toBe(5);
    await expect(row(page, "decimals").getByTestId("sheet-value")).toHaveText("5");
    await sheetKey(page, ["down"]);
    await expect(row(page, "uncertainty").locator('[data-option="sigma"]')).toHaveAttribute("aria-pressed", "true"); // Muted digits, σ on tap
    await expect(title(page)).toHaveText("Settings › Numbers");
  });

  test("a hardware keyboard: digits pick, arrows move, Escape goes back one level", async ({ page }) => {
    await tap(page, ["help"]);
    await expect(title(page)).toHaveText("Settings");
    await page.keyboard.press("7");
    await expect(title(page)).toHaveText("Settings › Counters");
    await page.keyboard.press("ArrowDown");
    await expect(active(page)).toHaveAttribute("data-id", "taps"); // the key presses (R70) come first, then Shift / Alpha (R53: one row)
    await page.keyboard.press("Escape");
    await expect(title(page)).toHaveText("Settings");
    await expect(active(page)).toHaveAttribute("data-id", "counters");
    expect(await entryValue(page)).toBe("");
  });

  // R887: the ⚙ key over an open sheet does what the head's Settings › button does: Settings as the next level of that sheet, and Esc goes back to it
  // (Mode is Settings' row 1 since R927, so ⚙ over it adds nothing: modeorder.spec.ts)
  for (const [name, open] of [["Find", ["math"]], ["Vars", ["vars"]], ["☰", ["@menu"]]] as const) {
    test(`the ⚙ key over ${name}: Settings as the sheet's next level, Esc back to the sheet (R887)`, async ({ page }) => {
      const any = page.getByTestId("menu").or(page.getByTestId("find")); // Find and Vars draw as `find`
      await tap(page, [...open]);
      await expect(any).toHaveCount(1);
      const before = (await title(page).textContent())?.trim() ?? "";
      expect(before).not.toContain("Settings");
      await tap(page, ["help"]);
      await expect(title(page)).toHaveText(`${before} › Settings`);
      expect(await any.locator('[role^="menuitem"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-id")))).toEqual(SECTIONS);
      await tap(page, ["esc"]);
      await expect(title(page)).toHaveText(before);
      await tap(page, ["esc"]);
      await expect(any).toHaveCount(0);
      expect(await entryValue(page)).toBe(""); // no key reached the line
    });
  }
  test("Shift + the ⚙ key (Help, R863) over ☰ stays a dead press: no Settings, the menu stays (R887)", async ({ page }) => {
    await tap(page, ["@menu"]);
    await expect(title(page)).toHaveText("History");
    await tap(page, ["shift"]);
    await deadTap(page, "help");
    await expect(title(page)).toHaveText("History");
    await expect(page.locator('[data-key="help"]')).toHaveAttribute("data-dead", "true"); // drawn dead under Shift (a sheet keeps Shift)
  });
  test("the ⚙ key with Settings open in the sheet adds no second Settings level (R887)", async ({ page }) => {
    await tap(page, ["help"]);
    await expect(title(page)).toHaveText("Settings");
    await tap(page, ["help", "d3"]);
    await expect(title(page)).toHaveText("Settings › Numbers");
    await tap(page, ["help"]);
    await expect(title(page)).toHaveText("Settings › Numbers");
  });
});

test.describe("by touch", () => {
  test("Settings' Mode row shows ›; a tap opens it, a section's tap opens it, ‹ goes back, a tap above the sheet closes it", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 }); // a sheet that leaves room above it (at 360 × 740 it fills the view)
    await tap(page, ["help"]);
    await expect(row(page, "mode").locator(".more")).toHaveText("›");
    await row(page, "mode").tap();
    await expect(title(page)).toHaveText("Settings › Mode");
    await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
    await expect(title(page)).toHaveText("Settings");
    await row(page, "counters").tap();
    await expect(title(page)).toHaveText("Settings › Counters");
    await sheet(page).getByRole("button", { name: "Back", exact: true }).tap();
    await expect(title(page)).toHaveText("Settings");
    await tapHistory(page);
    await expect(sheet(page)).toHaveCount(0);
  });

  test("the Settings › button in every ☰ menu's title row opens the same level, with that menu in the path; ◀ goes back to the menu", async ({ page }) => {
    await tap(page, ["@menu"]);
    expect(await rowIds(page)).not.toContain("settings");
    await page.getByTestId("sheet-gear").tap();
    await expect(title(page)).toHaveText("History › Settings");
    expect(await rowIds(page)).toEqual(SECTIONS);
    await sheetKey(page, ["left"]);
    await expect(title(page)).toHaveText("History");
    await expect(page.getByTestId("sheet-gear")).toBeVisible();
    await tap(page, ["esc"]);
    await tap(page, ["@plot"]);
    await page.waitForFunction(() => window.n62.shell.app === "function" && window.n62.shell.loading === null);
    await tap(page, ["@menu"]);
    await page.getByTestId("sheet-gear").tap();
    await expect(title(page)).toHaveText("Plot menu › Settings");
    await row(page, "numbers").tap();
    await expect(title(page)).toHaveText("Plot menu › Settings › Numbers");
  });

  test("Key vibration: the switch, Strength, Length and Try it; switches keep the sheet open; Try it gives one pulse", async ({ page }) => {
    await tap(page, ["help", "d4"]);
    expect(await rowIds(page)).toEqual(["haptics", "strength", "ms", "try", "click"]); // (the Key click: A66, keyclick.spec.ts)
    await expect(row(page, "try")).toHaveAttribute("aria-disabled", "true"); // off: nothing to try
    await row(page, "haptics").tap();
    await expect(row(page, "haptics")).toHaveAttribute("data-selected", "true");
    expect(await page.evaluate(() => window.n62.session.settings.haptics.on)).toBe(true);
    await expect(row(page, "strength")).toHaveAttribute("aria-disabled", "true"); // the web build cannot set it, and says why
    await expect(row(page, "strength").locator(".reason")).toHaveText("The Android app only");
    await row(page, "ms").getByTestId("step-up").tap();
    expect(await page.evaluate(() => window.n62.session.settings.haptics.ms)).toBe(20);
    const before = (await vibrations(page)).length;
    await row(page, "try").tap();
    await expect.poll(async () => (await vibrations(page)).slice(before)).toEqual([20]);
    await expect(title(page)).toHaveText("Settings › Key vibration");
  });

  test("Counters: the Shift and Alpha counts, the presets switched (R89), since when, and Reset, which keeps the sheet open", async ({ page }) => {
    await tap(page, ["shift", "shift", "alpha", "alpha"]);
    await tap(page, ["help", "d7"]);
    expect(await rowIds(page)).toEqual(["presses", "taps", "presets", "uses", "since", "export", "reset"]);
    await expect(row(page, "presses").getByTestId("sheet-value")).toHaveText("6"); // R70: Shift Shift Alpha Alpha, ⚙, 7
    await expect(row(page, "taps").getByTestId("sheet-value")).toHaveText("2 / 2"); // Shift / Alpha (R53: one row)
    await expect(row(page, "presets").getByTestId("sheet-value")).toHaveText("0");
    await expect(row(page, "since").getByTestId("sheet-value")).toHaveText(/^\d{4}-\d\d-\d\d$/);
    await row(page, "reset").tap(); // R857: the first tap arms, the second clears
    await row(page, "reset").tap();
    await expect(row(page, "taps").getByTestId("sheet-value")).toHaveText("0 / 0");
    await expect(title(page)).toHaveText("Settings › Counters");
  });
});

test("Settings › Data › Sync folder (R128): its own level, opened from Data; in a browser with no folder picker it says so and holds nothing else", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "showDirectoryPicker", { value: undefined })); // Safari, Firefox
  await open(page);
  await tap(page, ["help", "d6"]);
  await expect(title(page)).toHaveText("Settings › Data");
  expect(await rowIds(page)).toEqual(["backup", "restore", "library", "sync", "store"]);
  await row(page, "sync").tap();
  await expect(title(page)).toHaveText(/Settings › Data › Sync folder$/);
  expect(await rowIds(page)).toEqual(["web"]);
  await expect(row(page, "web")).toHaveText(/Android, Chrome and Edge only/);
  await tap(page, ["esc"]);
  await expect(title(page)).toHaveText("Settings › Data");
  await expect(active(page)).toHaveAttribute("data-id", "sync");
});

test("Settings › Data › Sync folder (R183): on Android it lists the device name and a status row, and the folder's hint", async ({ page }) => {
  await page.addInitScript(() => {
    // (@capacitor/core fills this object in when it loads: its own isNativePlatform write is ignored)
    const cap = {};
    Object.defineProperty(cap, "isNativePlatform", { get: () => () => true, set: () => {} });
    (window as unknown as { Capacitor: unknown }).Capacitor = cap;
  });
  await open(page);
  await tap(page, ["help", "d6"]);
  await row(page, "sync").tap();
  await expect(title(page)).toHaveText(/Settings › Data › Sync folder$/);
  expect(await rowIds(page)).toEqual(["choose", "status", "device", "mode", "now", "stop"]);
  await expect(row(page, "device")).toHaveText(/Device name/);
  await expect(row(page, "status").getByTestId("sheet-value")).toHaveText("ok");
  await expect(row(page, "choose")).toHaveText(/a sub-folder of Download works/);
});

test("Settings › Data › Sync folder (A231): in Chromium a picked folder gets the files, and is kept over a reload", async ({ page }) => {
  // the picker answers with a directory of the origin's private file system: the browser's own handles and writables
  await page.addInitScript(() => {
    const pick = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Desk", { create: true });
    Object.defineProperty(window, "showDirectoryPicker", { value: pick });
  });
  /** The folder's files: name to text. */
  const files = (): Promise<Record<string, string>> =>
    page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Desk", { create: true });
      const out: Record<string, string> = {};
      for await (const e of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
        if (e.kind === "file") out[e.name] = await (await (e as FileSystemFileHandle).getFile()).text();
      }
      return out;
    });
  const lines = async (): Promise<number> =>
    Object.entries(await files())
      .filter(([name]) => name.endsWith(".jsonl"))
      .reduce((n, [, text]) => n + text.split("\n").filter(Boolean).length, 0);
  await open(page);
  await tap(page, ["help", "d6"]);
  await row(page, "sync").tap();
  expect(await rowIds(page)).toEqual(["choose", "status", "device", "mode", "now", "stop"]);
  await expect(row(page, "choose").getByTestId("sheet-value")).toHaveText("None");
  await row(page, "choose").tap();
  await expect.poll(() =>
    page.evaluate(
      () =>
        new Promise<string | undefined>((resolve) => {
          const req = indexedDB.open("n62");
          req.onsuccess = () => {
            const r = req.result.transaction("kv").objectStore("kv").get("folder.web");
            r.onsuccess = () => {
              req.result.close();
              resolve((r.result as { value?: { name?: string } } | undefined)?.value?.name);
            };
          };
        }),
    ),
  ).toBe("Desk");
  await open(page);
  await tap(page, ["help", "d6"]);
  await row(page, "sync").tap();
  await expect(row(page, "choose").getByTestId("sheet-value")).toHaveText("Desk");
  await tap(page, ["esc", "esc", "esc", "d1", "add", "d2", "enter"]);
  await expect.poll(lines, { timeout: 15_000 }).toBe(1);
  await open(page);
  await tap(page, ["d3", "add", "d4", "enter"]);
  await expect.poll(lines, { timeout: 15_000 }).toBe(2);
  expect(Object.keys(await files()).filter((name) => name.endsWith(".crswap"))).toEqual([]);
});

test.describe("Android back (history.back())", () => {
  test("back goes back one level, then closes; the next key works as before", async ({ page }) => {
    await tap(page, ["help", "d3"]);
    await expect(title(page)).toHaveText("Settings › Numbers");
    await back(page);
    await expect(title(page)).toHaveText("Settings");
    await expect(active(page)).toHaveAttribute("data-id", "numbers");
    await back(page);
    await expect(sheet(page)).toHaveCount(0);
    await tap(page, ["d4", "d2"]);
    expect(await entryValue(page)).toBe("42");
  });

  test("back closes an open pick sheet, and the next key works as before", async ({ page }) => {
    await tap(page, ["@place"]);
    await expect(page.getByTestId("apps")).toBeVisible();
    await back(page);
    await expect(page.getByTestId("apps")).toHaveCount(0);
    await tap(page, ["d7"]);
    expect(await entryValue(page)).toBe("7");
  });

  test("opening Settings and closing it five ways leaves the history as it was", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 }); // room above the sheet for the tap on the history
    const before = await historyLength(page);
    const closes = [
      () => tap(page, ["esc", "esc"]),
      () => tapHistory(page), // Mode leaves history above it at 412 × 915 (Numbers does not)
      () => back(page), // R704: opened at Mode by the chip, Back closes from there (deepback.spec.ts)
      () => sheet(page).getByRole("button", { name: "Close" }).tap(),
      () => page.keyboard.press("Escape").then(() => page.keyboard.press("Escape")),
    ];
    for (const close of closes) {
      await page.getByTestId("chip-format").tap(); // R927: Settings › Mode, two levels
      await expect(title(page)).toHaveText("Settings › Mode");
      await close();
      await expect(sheet(page)).toHaveCount(0);
    }
    await expect.poll(() => page.evaluate(() => history.state?.n62Layer)).toBeUndefined();
    await page.waitForTimeout(100);
    expect(await historyLength(page)).toBeLessThanOrEqual(before + 1);
    expect(await page.evaluate(() => history.state)).toBeNull();
  });
});

// at 360 × 740, 372 × 767 (the Fairphone 6: 380 px over the maths rows) and 412 × 915 no level cuts a row
const LEVELS: Record<string, string[]> = {
  Settings: ["help"],
  "Settings › Mode": ["@mode"],
  "Settings › Appearance": ["help", "d2"],
  "Settings › Appearance › Theme": ["help", "d2", "enter"],
  "Settings › Numbers": ["help", "d3"],
  "Settings › Key vibration": ["help", "d4"],
  "Settings › Data": ["help", "d6"],
  "Settings › Counters": ["help", "d7"],
};
for (const [w, h] of [[360, 740], [372, 767], [412, 915]] as const)
  test(`fit at ${w} × ${h}: every Settings level reaches all its rows, the keys uncovered`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    for (const [path, keys] of Object.entries(LEVELS)) {
      await tap(page, keys);
      await expect(title(page)).toHaveText(path);
      if (path.endsWith("Key vibration")) await row(page, "haptics").tap(); // on: no reason line, but ◀ ▶ rows
      const m = await sheet(page).locator(".list").evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
      if (m.scroll > m.client) {
        // R770: the sheet is in the viewport (about 250 px), so a level taller than its box scrolls and its last row scrolls into view
        await sheet(page).locator('[role^="menuitem"]').last().scrollIntoViewIfNeeded();
        const [list, last] = await Promise.all([sheet(page).locator(".list").boundingBox(), sheet(page).locator('[role^="menuitem"]').last().boundingBox()]);
        expect(last && list && last.y + last.height <= list.y + list.height + 0.5 && last.y >= list.y - 0.5, `${path}: its last row scrolls into view`).toBe(true);
      }
      const hits = await page.evaluate((ids) =>
        ids.map((id) => {
          const r = document.querySelector(`[data-key="${id}"]`)?.getBoundingClientRect();
          return r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest<HTMLElement>("[data-key]")?.dataset["key"] : undefined;
        }), ["up", "down", "left", "right", "esc"]);
      expect(hits).toEqual(["up", "down", "left", "right", "esc"]);
      await closeSheet(page); // a tap on the history where the level leaves room, else its × (docs/05 3.1)
      await expect(sheet(page)).toHaveCount(0);
    }
  });
