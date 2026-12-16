// SPDX-License-Identifier: GPL-3.0-or-later
// R15c2: the top cluster R3 (docs/archive/mockups/top-cluster-r15c.html; decisions.md "R15c"), one test per path of its press
// table, by touch and by keys; the place name and its hit area; the free keys U1–U6. The editing wing's own jobs are in
// editwing.spec.ts. Fake engine.
import { expect, test, type Page } from "@playwright/test";
import { PASTE, entryValue, flick, open, recordVibrations, setClipboard, sheet, sheetKey, tap, tapCounts, touch, vibrations } from "./helpers.ts";

const place = (page: Page) => page.getByTestId("place");
const view = (page: Page) => page.evaluate(() => window.n62.session.view);
const app = (page: Page) => page.evaluate(() => window.n62.shell.app);
const appsSheet = (page: Page) => page.getByTestId("apps");
const angle = (page: Page) => page.evaluate(() => window.n62.session.settings.angle);
const sinh = { label: "sinh", action: { insert: "\\sinh\\left(#0\\right)" } };

test.beforeEach(async ({ page }) => {
  await recordVibrations(page);
  await open(page);
});

test("the cluster is R3: U1-U6 empty in columns 1-2, the round pad, ⚙ | Esc, Undo | Redo, Select | Deselect; Help, Copy | Paste on Shift (R146, R723, R863)", async ({ page }) => {
  const ids = ["u1", "u2", "up", "help", "esc", "u3", "u4", "left", "right", "undo", "redo", "u5", "u6", "down", "select", "deselect"];
  const boxes = await page.evaluate(
    (ids) =>
      Object.fromEntries(
        ids.map((id) => {
          const r = document.querySelector(`[data-key="${id}"]`)?.getBoundingClientRect();
          return [id, r ? { x: Math.round(r.x), y: Math.round(r.y) } : null];
        }),
      ),
    ids,
  );
  const rowOf = (ids: string[]) => new Set(ids.map((id) => boxes[id]?.y)).size;
  const colOf = (ids: string[]) => new Set(ids.map((id) => boxes[id]?.x)).size;
  expect(rowOf(["u1", "u2", "up", "help", "esc"])).toBe(1);
  expect(rowOf(["u3", "u4", "left", "right", "undo", "redo"])).toBe(1);
  expect(rowOf(["u5", "u6", "down", "select", "deselect"])).toBe(1);
  expect(colOf(["u1", "u3", "u5"])).toBe(1);
  expect(colOf(["u2", "u4", "u6"])).toBe(1);
  expect(colOf(["help", "undo", "select"])).toBe(1);
  expect(colOf(["esc", "redo", "deselect"])).toBe(1);
  for (const u of ["u1", "u2", "u3", "u4", "u5", "u6"]) await expect(page.locator(`[data-key="${u}"]`)).toHaveAttribute("data-user", "empty");
  for (const id of ["help", "select", "deselect"]) await expect(page.locator(`[data-key="${id}"]`)).not.toHaveAttribute("data-dead", "true"); // (the taps are live)
  const faces = { help: "⚙\uFE0E", esc: "Esc", undo: "Undo", redo: "Redo", select: "Select", deselect: "Deselect" };
  for (const [id, l] of Object.entries(faces)) await expect(page.locator(`[data-key="${id}"] .main`), id).toHaveText(l);
  await expect(page.locator('[data-key="help"] .main')).toHaveAttribute("data-opens", "true"); // ⚙ ▾ (Settings)
  const legends = { help: "Help", esc: "Clear", undo: "⇤", redo: "⇥", select: "Copy", deselect: "Paste" };
  for (const [id, l] of Object.entries(legends)) await expect(page.locator(`[data-key="${id}"] .shiftlegend`), id).toHaveText(l);
  await expect(page.locator('[data-key="help"] .shiftlegend')).toHaveAttribute("data-opens", "true"); // Help ▾
  for (const id of ["select", "deselect"]) await expect(page.locator(`[data-key="${id}"] .shiftlegend`), id).not.toHaveAttribute("data-opens", "true");
  // no letter line in the cluster (vertical space)
  await expect(page.locator('[data-key="esc"] .alphalegend, [data-key="u1"] .alphalegend')).toHaveCount(0);
  const gone = ["menu", "apps", "symb", "plot", "num", "cancel", "app", "cas", "view", "lstart", "lend", "copy", "paste", "mode"];
  await expect(page.locator(gone.map((id) => `[data-key="${id}"]`).join(", "))).toHaveCount(0);
  // Shift on: Help, Copy and Paste are live; no cell of the cluster is reserved
  await tap(page, ["shift"]);
  for (const id of ["help", "select", "deselect"]) await expect(page.locator(`[data-key="${id}"]`), id).not.toHaveAttribute("data-dead", "true");
});

for (const width of [412, 360])
  test(`R146, R863: one press for Redo; the ⚙ key's tap opens Settings, Shift + it Help, and so does a flick up on it (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 });
    await tap(page, ["d7", "mul", "d8", "undo"]);
    expect(await entryValue(page)).toBe("7\\times");
    await tap(page, ["redo"]);
    expect(await entryValue(page)).toBe("7\\times8");
    await tap(page, ["help"]);
    await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
    await tap(page, ["esc"]); // the Settings root: one Esc closes it (R927)
    await expect(sheet(page)).toBeHidden();
    await tap(page, ["esc", "shift", "help"]);
    await expect(page.getByTestId("find")).toBeVisible(); // nothing at the cursor: Help is Find (R197)
    await tap(page, ["esc"]);
    await expect(page.getByTestId("find")).toBeHidden();
    await flick(page, "help", "up");
    await expect(page.getByTestId("find")).toBeVisible();
    await tap(page, ["esc"]);
    // the function at the cursor: sin, 1, then Shift + the key shows sin's sheet (R197); a flick up does the same
    await tap(page, ["sin", "d1", "shift", "help"]);
    await expect(page.getByTestId("menu").locator('[role="menuitem"]').first()).toBeVisible();
    await expect(page.getByTestId("sheet-title")).toHaveText("Help: Sine");
    await tap(page, ["esc"]);
    await expect(sheet(page)).toBeHidden();
    await flick(page, "help", "up");
    await expect(page.getByTestId("sheet-title")).toHaveText("Help: Sine");
  });

test("R723, R785: Mode opens from the STD 12 ▾ chip and from a free key that holds it; Shift + Deselect does not open it", async ({ page }) => {
  await page.getByTestId("chip-format").tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await tap(page, ["esc", "esc"]); // (R927: up to Settings, then closed)
  await expect(sheet(page)).toBeHidden();
  await page.evaluate(() => window.n62.userKeys.set("u1", "primary", { label: "Mode", action: { special: "mode" } }));
  await tap(page, ["u1"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await tap(page, ["esc", "esc"]);
  await tap(page, ["shift", "deselect"]);
  await page.waitForTimeout(300);
  await expect(sheet(page)).toBeHidden();
});

test("R725: Shift + Vars is Chars (R723 had reserved it): the legend Chars, live in the Shift layer, the press counted under its layer, the sheet opens", async ({ page }) => {
  const vars = page.locator('[data-key="vars"]');
  await expect(vars.locator(".shiftlegend")).toHaveText("Chars");
  const keys = (): Promise<Record<string, number>> => tapCounts(page).then((c) => c.keys);
  await tap(page, ["shift"]);
  await expect(vars).not.toHaveAttribute("data-dead", "true");
  await tap(page, ["vars"]);
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId("sheet-title")).toHaveText("Characters");
  expect((await keys())["vars:shift"]).toBe(1);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  await expect(vars).toHaveAttribute("aria-label", "Variables"); // (the names chunk is in)
  await expect(vars).toHaveAttribute("aria-description", "Shift: Characters. Alpha: A");
});

test.describe("R278, R830: Shift + Deselect (Paste) is how a number comes in from another app", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test("Shift + Deselect puts the clipboard's number on the line", async ({ page }) => {
    await setClipboard(page, "42");
    await tap(page, PASTE);
    await expect.poll(() => entryValue(page)).toBe("42");
  });
});

test("the bar's ☰ opens each view's menu: Home's five rows, CAS, and each view of Function and Solve", async ({ page }) => {
  const title = async (): Promise<string> => {
    await tap(page, ["@menu"]);
    await expect(sheet(page)).toBeVisible();
    const t = (await page.getByTestId("sheet-title").textContent()) ?? "";
    await tap(page, ["esc"]);
    await expect(sheet(page)).toBeHidden();
    return t;
  };
  await tap(page, ["@menu"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("History");
  await expect(sheet(page).locator('[role^="menuitem"]')).toHaveCount(5);
  await tap(page, ["@menu"]); // a second tap closes it
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["@cas"]);
  expect(await title()).toBe("History");
  await tap(page, ["@place", "d4"]); // Solve
  for (const v of ["@symb", "@num"]) {
    await tap(page, [v]);
    expect(await title(), v).toMatch(/\S/);
  }
  await tap(page, ["@place", "d3"]); // Function
  for (const v of ["@symb", "@plot", "@num"]) {
    await tap(page, [v]);
    expect(await title(), v).toMatch(/\S/);
  }
});

test("Home ↔ CAS: the place name and its sheet, by touch and by keys (the sheet's rows 1 and 2)", async ({ page }) => {
  await place(page).tap();
  await appsSheet(page).locator('[role^="menuitem"]').nth(1).tap();
  expect(await view(page)).toBe("cas");
  await place(page).tap();
  await appsSheet(page).locator('[role^="menuitem"]').first().tap();
  expect(await view(page)).toBe("home");
  await place(page).tap(); // R15c1: the name opens the sheet, it does not switch
  await expect(appsSheet(page)).toBeVisible();
  await tap(page, ["esc"]);
  await expect(appsSheet(page)).toHaveCount(0);
  // the Apps sheet lists Home and CAS first (S2 point 4), Units last (R1008)
  await place(page).tap();
  await expect(appsSheet(page).locator('[role^="menuitem"]')).toHaveText([/^1\s*Home$/, /^2\s*∫\s*CAS$/, /^3\s*ƒ\s*Function$/, /^4\s*x=\?\s*Solve$/, /^5\s*Units$/]); // Home's house and Units' ruler are drawn, so no glyph text (R856, R1040)
  await tap(page, ["d2"]);
  expect(await view(page)).toBe("cas");
  await tap(page, ["@place", "d1"]);
  expect(await view(page)).toBe("home");
});

test("R877: the Apps sheet's rows are plain menu items; the Slot 2 sheet's are radios, the current place checked", async ({ page }) => {
  await place(page).tap();
  await expect(appsSheet(page).getByRole("menuitem")).toHaveCount(5); // (no ✓ in this list: not a radio; R1008: Units at 5)
  await expect(appsSheet(page).getByRole("menuitemradio")).toHaveCount(0);
  await tap(page, ["esc", "@cas"]);
  await page.getByTestId("tab-slot").tap(); // a second tap on slot 2 while it is the place
  await expect(page.getByTestId("sheet-title")).toHaveText("Slot 2");
  const radios = appsSheet(page).getByRole("menuitemradio");
  await expect(radios).toHaveCount(5);
  await expect(radios.nth(1)).toHaveAttribute("aria-checked", "true"); // CAS
  await expect(radios.nth(2)).toHaveAttribute("aria-checked", "false");
});

test("from an app: the place name opens Apps, whose rows 1 and 2 go to Home and CAS", async ({ page }) => {
  await tap(page, ["@cas", "@plot"]);
  await expect(place(page)).toHaveAttribute("data-view", "plot");
  await place(page).tap();
  await expect(appsSheet(page)).toBeVisible();
  await appsSheet(page).locator('[role^="menuitem"]').nth(1).tap();
  await expect(place(page)).toHaveAccessibleName(/^Place: CAS\./);
  expect(await app(page)).toBeNull();
  await tap(page, ["@place", "d4"]);
  await expect(page.locator('[data-app="solve"]')).toBeVisible();
  await tap(page, ["@place", "d1"]);
  await expect(place(page)).toHaveAccessibleName(/^Place: Home\./);
  expect(await app(page)).toBeNull();
});

test("Symb, Plot and Num: one tab each inside the app", async ({ page }) => {
  await tap(page, ["@place", "d3"]);
  for (const v of ["symb", "plot", "num"] as const) {
    await page.getByTestId(`tab-${v}`).tap();
    await expect(place(page)).toHaveAttribute("data-view", v);
  }
});

test("the angle: one tap on its chip; Mode from the format chip, then the hardware ▲ to Angle, ▶, Enter (R144)", async ({ page }) => {
  await page.getByTestId("chip-angle").tap();
  expect(await angle(page)).toBe("deg");
  await page.getByTestId("chip-format").tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await sheetKey(page, ["up", "right", "enter"]);
  expect(await angle(page)).toBe("rad");
  await expect(sheet(page)).toBeHidden();
});

test("Settings: one tap on ⚙ (R863), Mode its row 1; the chip's Mode goes back to it by Esc (R927)", async ({ page }) => {
  await tap(page, ["help"]);
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
  await sheet(page).locator('[data-id="mode"]').tap();
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  await tap(page, ["esc", "esc"]);
  await page.getByTestId("chip-format").tap();
  await sheet(page).getByRole("button", { name: "Back", exact: true }).tap(); // ‹ (R704: Esc closes at the level the chip opened)
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings");
});

test("Esc closes ☰'s menu, and clears the line; Undo brings it back", async ({ page }) => {
  await tap(page, ["d1", "add", "d2", "enter", "@menu"]);
  await expect(sheet(page)).toBeVisible();
  await tap(page, ["esc"]);
  await expect(sheet(page)).toBeHidden();
  await tap(page, ["d7", "esc"]);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["undo"]);
  expect(await entryValue(page)).toBe("7");
});

test("your own function: one press on a free key, one flick for its Shift slot; it survives a reload", async ({ page }) => {
  await page.evaluate((b) => {
    window.n62.userKeys.set("u1", "primary", b);
    window.n62.userKeys.set("u1", "shift", { label: "π", action: { insert: "\\pi" } });
  }, sinh);
  await expect(page.locator('[data-key="u1"] .main')).toHaveText("sinh");
  await expect(page.locator('[data-key="u1"]')).toHaveAttribute("data-user", "set");
  await expect(page.locator('[data-key="u1"] .shiftlegend')).toHaveText("π");
  await tap(page, ["u1", "d2"]);
  expect(await entryValue(page)).toBe("\\sinh\\left(2\\right)");
  await page.evaluate(() => window.n62.entry.clear());
  await flick(page, "u1", "up");
  expect(await entryValue(page)).toBe("\\pi");
  // stored with the stamp: back after a relaunch
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined && customElements.get("math-field") !== undefined);
  await page.evaluate(() => window.n62.entry.ready);
  await expect(page.locator('[data-key="u1"] .main')).toHaveText("sinh");
  await tap(page, ["u1"]);
  expect(await entryValue(page)).toBe("\\sinh\\left(\\placeholder{}\\right)");
  // reset gives every slot its default back: empty
  await page.evaluate(() => window.n62.userKeys.reset());
  await expect(page.locator('[data-key="u1"]')).toHaveAttribute("data-user", "empty");
});

// R15c3: the third slot, behind R821's switch (set here: userkeyalpha.spec.ts has it off). The letter line shows the Alpha binding
// bottom left, the bubble names it while a flick down is armed; an empty Alpha slot is the tap.
test("a free key's Alpha slot: a flick down and Alpha + tap fire it, the bubble shows it; it survives a reload", async ({ page }) => {
  const cosh = { label: "cosh", action: { insert: "\\cosh\\left(#0\\right)" } };
  const wanted = "\\cosh\\left(\\placeholder{}\\right)";
  await page.evaluate(([a, b]) => {
    window.n62.userKeys.setAlphaLayer(true);
    window.n62.userKeys.set("u1", "primary", a!);
    window.n62.userKeys.set("u1", "alpha", b!);
    window.n62.userKeys.set("u2", "primary", a!); // no Alpha slot: its Alpha is the tap
  }, [sinh, cosh] as const);
  const main = page.locator('[data-key="u1"] .main');
  await expect(main).toHaveText("sinh");
  await expect(page.locator('[data-key="u1"] .alphalegend')).toHaveText("cosh"); // the letter line, bottom left (R821)
  // Alpha + the key. R729: the face stays the tap; Alpha changes u1, so its face dims, not u2's
  await tap(page, ["alpha"]);
  await expect(main).toHaveText("sinh");
  await expect(page.locator('[data-key="u1"]')).not.toHaveAttribute("data-fallback", "true");
  await expect(page.locator('[data-key="u2"]')).toHaveAttribute("data-fallback", "true");
  await expect(page.locator('[data-key="u2"] .main')).toHaveText("sinh");
  await tap(page, ["u1"]);
  expect(await entryValue(page)).toBe(wanted);
  await expect(main).toHaveText("sinh");
  await page.evaluate(() => window.n62.entry.clear());
  // a flick down: the bubble names the binding while armed, the lift fires it
  const f = await touch(page, "u1");
  await f.move(0, 35);
  await expect(page.getByTestId("flick-bubble")).toHaveText("cosh");
  await f.end();
  expect(await entryValue(page)).toBe(wanted);
  await page.evaluate(() => window.n62.entry.clear());
  // the empty slot falls back to the tap, by Alpha and by flick
  await tap(page, ["alpha", "u2"]);
  expect(await entryValue(page)).toBe("\\sinh\\left(\\placeholder{}\\right)");
  await page.evaluate(() => window.n62.entry.clear());
  await flick(page, "u2", "down");
  expect(await entryValue(page)).toBe("\\sinh\\left(\\placeholder{}\\right)");
  await page.evaluate(() => window.n62.entry.clear());
  // stored with the stamp: back after a relaunch
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.n62 !== undefined && customElements.get("math-field") !== undefined);
  await page.evaluate(() => window.n62.entry.ready);
  await flick(page, "u1", "down");
  expect(await entryValue(page)).toBe(wanted);
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["alpha", "u1"]);
  expect(await entryValue(page)).toBe(wanted);
});

test("an empty free key is no dead press (R705, R848): the key-down pulse, its own sheet on its row, nothing typed", async ({ page }) => {
  await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
  const active = sheet(page).locator('[role^="menuitem"][data-active="true"]');
  for (const id of ["u1", "u6"]) {
    const before = (await vibrations(page)).length;
    await tap(page, [id]);
    await expect(active).toHaveAttribute("data-id", `${id}:primary`);
    await expect.poll(async () => (await vibrations(page)).length - before, id).toBe(1); // drawn live: one pulse, never the dead double (R777)
    await tap(page, ["esc"]); // the key's sheet is the root: Esc closes it (R848)
    await expect(sheet(page)).toHaveCount(0);
  }
  await flick(page, "u2", "up"); // U2's Shift slot ships empty: its Shift row
  await expect(active).toHaveAttribute("data-id", "u2:shift");
  expect(await entryValue(page)).toBe("");
  expect(await view(page)).toBe("home");
});

// R722, R786: the place (Apps ▾) follows ⌄'s 28 px cell at the bar's left end, on the keys: its target is the bar's full height,
// and it reaches neither into the entry line above it nor into the keys below it.
test("the place's target is the bar's full height after ⌄'s cell; the entry line above and the keys below keep their taps", async ({ page }) => {
  const box = (await place(page).boundingBox())!;
  const bar = (await page.getByTestId("bar").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(bar.x + 28); // ⌄'s 28 px cell, then the bar's 2 px gap
  expect(box.x).toBeLessThanOrEqual(bar.x + 30);
  expect(box.width).toBeGreaterThanOrEqual(28); // R782: APP▾ is 36 px
  expect(box.height).toBe(28);
  expect(box.y).toBe(bar.y);
  await page.touchscreen.tap(box.x + box.width - 3, box.y + 14);
  await expect(appsSheet(page)).toBeVisible();
  await page.touchscreen.tap(box.x + box.width - 3, box.y + 14);
  await expect(appsSheet(page)).toHaveCount(0);
  const at = (y: number) => page.evaluate(([x, y]) => {
    const el = document.elementFromPoint(x, y);
    return el?.closest("[data-testid='place']") ? "place" : el?.closest("[data-key]") ? "key" : el?.closest("[data-testid='entry']") ? "entry" : "other";
  }, [box.x + 20, y] as const);
  expect(await at(box.y - 3)).toBe("entry");
  expect(await at(box.y + box.height + 6)).toBe("key");
  expect(await view(page)).toBe("home");
});

test("a status tap while an app's code loads runs at once (decisions.md R8)", async ({ page }) => {
  let release = (): void => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\/src\/apps\/function\/index\.ts/, async (route) => {
    await gate;
    await route.continue();
  });
  await place(page).tap();
  await appsSheet(page).locator('[data-id="function"]').tap();
  expect(await page.evaluate(() => window.n62.shell.loading)).toBe("function");
  await place(page).tap(); // the Apps sheet opens at once, and Home is its first row
  await appsSheet(page).locator('[role^="menuitem"]').first().tap();
  expect(await app(page)).toBeNull();
  await expect(place(page)).toHaveAccessibleName(/^Place: Home\./);
  await page.getByTestId("chip-format").tap(); // a chip opens Mode at once too
  await expect(page.getByTestId("sheet-title")).toHaveText("Settings › Mode");
  release();
  await page.waitForTimeout(500);
  expect(await app(page)).toBeNull(); // the late load does not take the place back
  await expect(place(page)).toHaveAccessibleName(/^Place: Home\./);
});

test("over an open sheet: the place name, and a free key that holds CAS or Home, close it and go there; a free key that holds no place does nothing", async ({ page }) => {
  await page.evaluate(() => {
    window.n62.userKeys.set("u3", "primary", { label: "CAS", action: { special: "cas" } });
    window.n62.userKeys.set("u2", "primary", { label: "Home", action: { special: "home" } });
  });
  await tap(page, ["tmpl"]);
  await expect(sheet(page)).toBeVisible();
  await place(page).tap();
  await expect(sheet(page)).toBeHidden();
  await expect(appsSheet(page)).toBeVisible();
  // (the key path: an on-screen free key closes the sheet and does nothing else, R144)
  await tap(page, ["esc", "tmpl"]);
  await sheetKey(page, ["u3"]);
  await tap(page, ["tmpl"]);
  await sheetKey(page, ["u2"]);
  await expect(sheet(page)).toBeHidden();
  expect(await view(page)).toBe("home");
  await page.evaluate((b) => window.n62.userKeys.set("u1", "primary", b), sinh);
  await tap(page, ["tmpl"]);
  await sheetKey(page, ["u1"]);
  await expect(sheet(page)).toBeVisible();
  await expect(page.locator('[data-key="u1"]')).toHaveAttribute("data-dead", "true");
  expect(await entryValue(page)).toBe("");
});
