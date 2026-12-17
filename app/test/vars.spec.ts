// SPDX-License-Identifier: GPL-3.0-or-later
// R4b (docs/04 3.4, 5.1; docs/05 3.4): Vars lists the user's stored names and inserts one; Shift + Math, Memory,
// copies one (R815; a swipe or Shift + ⌫ deletes it) and clears all; Settings › Your keys sets U1–U6 (tap, Shift, Alpha) from Find or from a place, and a slot
// fires after a reload. Every path by keys (digits, Enter, Esc) and by touch (taps on the rows). The real engine: the
// names come from its definitions log.
import { expect, test, type Page } from "@playwright/test";
import { finger, STILL_MS } from "./core-lib.ts";
import { entryValue, flick, lastResult, open, tap, touch } from "./helpers.ts";

const find = (page: Page) => page.getByTestId("find");
const menu = (page: Page) => page.getByTestId("menu");
const rows = (page: Page) => find(page).locator('[role^="menuitem"]');
/** Vars' stored names (R282: the grid also holds a free cell for every letter, `name:B`). */
const vrows = (page: Page) => find(page).locator('[role="menuitem"]:not([data-id^="name:"])');
/** Memory's names and Clear all (R314: its Undo row, `undo`, comes after a delete). */
const nrows = (page: Page) => find(page).locator('[role="menuitem"]:not([data-id="undo"])');
const row = (page: Page, id: string) => find(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const mrow = (page: Page, id: string) => menu(page).locator(`[role^="menuitem"][data-id="${id}"]`);
const active = (page: Page) => find(page).locator('[role^="menuitem"][data-active="true"]');
const mactive = (page: Page) => menu(page).locator('[role^="menuitem"][data-active="true"]');
const title = (page: Page) => page.getByTestId("sheet-title");
const names = (page: Page) => page.evaluate(() => window.n62.session.userNames.map((u) => u.name).sort());

async function start(page: Page): Promise<void> {
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
}
/** `value ▶ name` in Home: Shift + the exponent key is Sto▶, Alpha + Vars is A, Alpha + Math is B. */
async function store(page: Page, digit: string, letterKey: "vars" | "math", count: number): Promise<void> {
  await tap(page, [digit, "shift", "emark", "alpha", letterKey, "enter"]);
  await expect(page.locator('[data-status="done"]')).toHaveCount(count);
}
/** R813: a swipe left across 60 % of the name's row (slowly, lifted at rest: no fling) deletes it, once the gesture's chunk is in. */
async function swipeOut(page: Page, id: string): Promise<void> {
  const css = `[data-testid="find"] [role^="menuitem"][data-id="${id}"]`;
  const width = (await row(page, id).boundingBox())?.width ?? 0;
  await expect(row(page, id).locator('[data-testid="swipe-del"]')).toHaveCount(1, { timeout: 15_000 });
  await finger(page, css, { dx: -0.6 * width, steps: 12, still: STILL_MS });
}
/** The stored names are written asynchronously; a reload after this keeps them. */
async function reload(page: Page): Promise<void> {
  await page.waitForTimeout(900);
  await page.reload();
  await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
  await page.evaluate(() => window.n62.entry.ready);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test.describe("Vars", () => {
  test("by keys: Vars lists a stored name, also after a reload, and Enter inserts it", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await tap(page, ["vars"]);
    await expect(find(page)).toBeVisible();
    await expect(title(page)).toHaveText("Vars");
    await expect(rows(page)).toHaveCount(26); // R282: the store sheet's grid, A–Z, a filled A with its value and the rest free
    await expect(vrows(page)).toHaveCount(1);
    await expect(row(page, "var:A")).toContainText("= 5");
    await expect(row(page, "name:B")).toBeVisible();
    await expect(active(page)).toHaveAttribute("data-id", "var:A");
    await expect(active(page)).toContainText("5");
    await expect(page.getByTestId("find-preview")).toHaveText("A = 5");
    await tap(page, ["enter"]);
    await expect(find(page)).toBeHidden();
    expect(await entryValue(page)).toBe("A");
    // the names come from the stored definitions after a relaunch
    await tap(page, ["esc"]);
    await reload(page);
    await tap(page, ["vars"]);
    await expect(row(page, "var:A")).toBeVisible();
    await tap(page, ["esc"]);
    await expect(find(page)).toBeHidden();
  });

  test("by keys: a typed letter searches the names, a digit picks no row (the grid has no numbers), a function goes in as a call", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "alpha", "emark", "paren", "x", "right", "alpha", "sub", "shift", "dot", "x", "sq", "enter"]); // p(x):=x²
    await expect(page.locator('[data-status="done"]')).toHaveCount(3);
    await tap(page, ["vars"]);
    await expect(vrows(page)).toHaveCount(3);
    await expect(vrows(page).nth(2)).toHaveAttribute("data-id", "userfn:p"); // after the cells A and B: the rest, newest first (here the one name)
    await expect(active(page)).toHaveAttribute("data-id", "userfn:p"); // it opens on the newest
    await tap(page, ["vars"]); // inside Vars the key types its letter in the case the line types it (R357: a name field): A in Home
    await expect(find(page).getByTestId("sheet-filter")).toHaveText("A");
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toHaveAttribute("data-id", "var:A");
    await tap(page, ["bksp", "d1"]); // empty again: the grid has no numbers, 1 does nothing
    await expect(find(page)).toBeVisible();
    await expect(active(page)).toHaveAttribute("data-id", "var:A"); // the highlight went back to the first cell
    await row(page, "userfn:p").tap(); // a tap on the function inserts its call
    await expect(find(page)).toBeHidden();
    expect(await entryValue(page)).toBe("\\operatorname{\\mathrm{p}}\\left(\\placeholder{}\\right)"); // the call form (R117)
  });

  test("R260f1: a function typed as e is picked as e, not its stand-in e_, and the call gives its value", async ({ page }) => {
    await start(page);
    await tap(page, ["shift", "alpha", "frac", "paren", "x", "right", "alpha", "sub", "shift", "dot", "x", "add", "d1", "enter"]); // e(x):=x+1
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    expect(await names(page)).toEqual(["e_"]);
    await tap(page, ["vars"]);
    await expect(vrows(page).first()).toHaveAttribute("data-id", "userfn:e_");
    await expect(vrows(page).first()).toContainText("e");
    await expect(vrows(page).first()).not.toContainText("e_");
    await tap(page, ["enter"]);
    await expect(find(page)).toBeHidden();
    const line = await entryValue(page);
    expect(line).not.toContain("\\_");
    expect(line).toBe("\\operatorname{\\mathrm{e}}\\left(\\placeholder{}\\right)"); // the call form a one-letter p has (R117)
    await tap(page, ["d2", "enter"]); // e(2)
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await expect(lastResult(page)).toHaveAttribute("data-text", "3");
  });

  for (const [letter, key, digit, value] of [["e", "frac", "d5", "5"], ["i", "tan", "d7", "7"]] as const) {
    test(`R337: a variable typed as ${letter} is picked as ${letter}, not its stand-in ${letter}_, and gives its value`, async ({ page }) => {
      await start(page);
      await tap(page, ["shift", "alpha", key, "alpha", "sub", "shift", "dot", digit, "enter"]); // e:=5 (i:=7)
      await expect(page.locator('[data-status="done"]')).toHaveCount(1);
      expect(await names(page)).toEqual([`${letter}_`]);
      await tap(page, ["vars"]);
      await expect(active(page)).toHaveAttribute("data-id", `var:${letter}_`); // it opens on the newest
      await tap(page, ["enter"]);
      await expect(find(page)).toBeHidden();
      const line = await entryValue(page);
      expect(line).not.toContain("_");
      expect(line).toBe(letter); // the letter as the keys type it
      await tap(page, ["enter"]);
      await expect(page.locator('[data-status="done"]')).toHaveCount(2);
      await expect(lastResult(page)).toHaveAttribute("data-text", value);
    });
  }

  // R1041 (owner, 2026-12-15): a free letter has no line under the grid, but the line keeps its height: nothing under the finger moves.
  for (const [w, h] of [[412, 915], [360, 740]] as const)
    test(`R1041: a picked free letter says nothing under the grid, and cell A and the list stay put (${w} × ${h})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await start(page);
      await store(page, "d5", "vars", 1);
      await tap(page, ["vars"]);
      const preview = find(page).getByTestId("find-preview");
      const box = async () => ({ a: (await row(page, "var:A").boundingBox())?.y, list: await find(page).locator(".list").first().boundingBox(), sheet: await find(page).locator('[role="menu"]').boundingBox() });
      await tap(page, ["right", "left"]); // A picked (the newest name is the highlight when it opens)
      await expect(active(page)).toHaveAttribute("data-id", "var:A");
      await expect(preview).toHaveText("A = 5");
      const withA = await box();
      await tap(page, ["right"]);
      await expect(active(page)).toHaveAttribute("data-id", "name:B");
      await expect(preview).toHaveText("");
      await expect(find(page)).not.toContainText("is free");
      expect(await box()).toEqual(withA);
    });

  // R1041: only Vars' letter grid keeps a blank details line; Find and Memory draw a line only for a row that has details, never an empty one.
  test("R1041: Find and Memory keep their boxes between rows with details and draw no empty details line", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    const sheetBox = async (id: string) => (await page.getByTestId(id).locator('[role="menu"]').boundingBox());
    await tap(page, ["shift", "math"]); // Memory: B (newest) and A, each with a details line
    await expect(title(page)).toHaveText("Memory");
    await expect(page.getByTestId("find-preview")).toHaveText("B = 7");
    const memory = await sheetBox("find");
    await tap(page, ["down"]);
    await expect(active(page)).toHaveAttribute("data-id", "var:A");
    await expect(page.getByTestId("find-preview")).toHaveText("A = 5");
    expect(await sheetBox("find")).toEqual(memory);
    await expect(find(page).locator('[data-testid="find-preview"]:empty')).toHaveCount(0);
    await tap(page, ["esc"]);
    await tap(page, ["math", "tmpl"]); // Find: c, then the next row
    await expect(find(page).getByTestId("find-preview")).toContainText("299792458");
    const first = await sheetBox("find");
    await tap(page, ["down"]);
    await expect(find(page).getByTestId("find-preview")).not.toContainText("299792458");
    expect(await sheetBox("find")).toEqual(first);
    await expect(find(page).getByTestId("find-preview")).not.toHaveText("");
    await expect(find(page).locator('[data-testid="find-preview"]:empty')).toHaveCount(0);
  });

  test("by touch: a tap on a row inserts the name", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await tap(page, ["vars"]);
    await row(page, "var:A").tap();
    await expect(find(page)).toBeHidden();
    expect(await entryValue(page)).toBe("A");
  });
});

test.describe("Memory", () => {
  test("by keys: Shift + ⌫ deletes the highlighted name (R814), the last row clears all on the second Enter", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math"]);
    await expect(title(page)).toHaveText("Memory");
    await expect(nrows(page)).toHaveCount(3); // B, A and Clear all
    await expect(active(page)).toHaveAttribute("data-id", "var:B");
    await tap(page, ["shift", "bksp"]); // deletes B; the sheet stays
    await expect(find(page)).toBeVisible();
    await expect(nrows(page)).toHaveCount(2);
    await expect(row(page, "var:B")).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual(["A"]);
    await tap(page, ["down", "enter"]); // Clear all asks once
    await expect(row(page, "clearall")).toContainText("Enter again clears 1");
    await expect(row(page, "var:A")).toBeVisible();
    await tap(page, ["enter"]);
    await expect(nrows(page)).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual([]);
    await tap(page, ["esc"]);
    await expect(find(page)).toBeHidden();
    // the engine forgot them too: A is not 5 any more
    await tap(page, ["alpha", "vars", "enter"]);
    await expect(page.locator('[data-status="done"],[data-status="error"]')).toHaveCount(3);
    await expect(lastResult(page)).not.toHaveAttribute("data-text", "5");
  });

  test("R800: a digit only highlights a row, it never deletes a name or arms Clear all; Shift + ⌫ deletes", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math", "d1"]);
    await expect(nrows(page)).toHaveCount(3); // B, A and Clear all, nothing deleted
    await expect(active(page)).toHaveAttribute("data-id", "var:B");
    await tap(page, ["d3"]);
    await expect(active(page)).toHaveAttribute("data-id", "clearall");
    await tap(page, ["d3"]); // a second 3 does not clear
    await expect(row(page, "clearall")).not.toContainText("again");
    await expect(nrows(page)).toHaveCount(3);
    await expect.poll(() => names(page)).toEqual(["A", "B"]);
    await tap(page, ["d2"]);
    await expect(active(page)).toHaveAttribute("data-id", "var:A");
    await tap(page, ["shift", "bksp"]);
    await expect(row(page, "var:A")).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual(["B"]);
  });

  test("by keys: a deleted name stays deleted after a reload, and a search shows no deleted row", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math", "vars"]); // a: the search finds A only
    await expect(nrows(page)).toHaveCount(1);
    await tap(page, ["shift", "bksp"]);
    await expect(nrows(page)).toHaveCount(0); // A is gone from the hits at once
    await tap(page, ["bksp"]);
    await expect(nrows(page)).toHaveCount(2); // B and Clear all
    await reload(page);
    expect(await names(page)).toEqual(["B"]);
  });

  test("by touch: a tap on a name copies it and deletes nothing (R815), a swipe deletes it, two taps on Clear all clear the rest", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math"]);
    await row(page, "var:A").tap();
    await expect(row(page, "var:A")).toBeVisible();
    await expect.poll(() => names(page)).toEqual(["A", "B"]);
    await swipeOut(page, "var:A");
    await expect(row(page, "var:A")).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual(["B"]);
    await row(page, "clearall").tap();
    await expect(row(page, "clearall")).toContainText("again");
    await row(page, "clearall").tap();
    await expect(nrows(page)).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual([]);
  });
  test("R1044: a slow drag to 70 % of a name's row stands at most a third out, and the lift deletes it", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math"]);
    const css = '[data-testid="find"] [role^="menuitem"][data-id="var:A"]';
    const width = (await row(page, "var:A").boundingBox())?.width ?? 0;
    await expect(row(page, "var:A").locator('[data-testid="swipe-del"]')).toHaveCount(1, { timeout: 15_000 });
    const f = await touch(page, page.locator(css));
    await f.move(-0.7 * width, 0, 14);
    await page.waitForTimeout(600); // at rest: no fling at the lift; the offset is read with the finger still down
    const x = await page.locator(css).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41);
    expect(x).toBeLessThan(-width * 0.25); // it followed the finger
    expect(x).toBeGreaterThan(-width / 3 - 1); // and stands at most a third out
    await f.end();
    await expect(row(page, "var:A")).toHaveCount(0);
    await expect.poll(() => names(page)).toEqual(["B"]);
  });
  test("R314: a delete has a one-level Undo row; Undo brings the name back, the next Enter drops it", async ({ page }) => {
    await start(page);
    await store(page, "d5", "vars", 1);
    await store(page, "d7", "math", 2);
    await tap(page, ["shift", "math"]);
    await expect(row(page, "undo")).toHaveCount(0); // nothing deleted yet
    await swipeOut(page, "var:A"); // R813: the swipe (a tap copies since R815)
    await expect(row(page, "var:A")).toHaveCount(0);
    await expect(row(page, "undo")).toContainText("A deleted · Undo");
    await page.waitForTimeout(250); // (Chrome takes a touch right after a drag as the stop of its fling)
    await row(page, "undo").tap();
    await expect(row(page, "var:A")).toBeVisible();
    await expect(row(page, "undo")).toHaveCount(0); // one level: the copy went with the Undo
    await expect.poll(() => names(page)).toEqual(["A", "B"]);
    await tap(page, ["esc"]);
    await tap(page, ["alpha", "vars", "enter"]); // A is 5 again
    await expect(page.locator('[data-status="done"],[data-status="error"]')).toHaveCount(3);
    await expect(lastResult(page)).toHaveAttribute("data-text", "5");
    // Clear all, then an Enter on the line drops the copy
    await tap(page, ["shift", "math"]);
    await row(page, "clearall").tap();
    await row(page, "clearall").tap();
    await expect(row(page, "undo")).toContainText("2 names deleted · Undo");
    await expect.poll(() => names(page)).toEqual([]);
    await tap(page, ["esc", "d1", "enter"]);
    await expect(page.locator('[data-status="done"],[data-status="error"]')).toHaveCount(4);
    await tap(page, ["shift", "math"]);
    await expect(row(page, "undo")).toHaveCount(0);
  });
});

test.describe("Your keys", () => {
  test("by keys: Settings lists the section, U3 goes to its row, a flick up to its Shift row", async ({ page }) => {
    await open(page);
    await tap(page, ["help", "d5"]);
    await expect(title(page)).toHaveText("Settings › Your keys");
    await expect(menu(page).locator('[role^="menuitem"]')).toHaveCount(13); // R849: slot 2 and six key cells, U1's two rows (R821: tap and Shift), the Keys | Unit pad switch (R1042), Your units (R201), the Alpha switch and Reset all
    await expect(mrow(page, "u1:primary")).toContainText("Empty");
    await tap(page, ["u3"]); // R849: the key is picked, its rows come in
    await expect(mactive(page)).toHaveAttribute("data-id", "u3:primary");
    await flick(page, "u3", "up");
    await expect(mactive(page)).toHaveAttribute("data-id", "u3:shift");
    await flick(page, "u5", "down");
    await expect(mactive(page)).toHaveAttribute("data-id", "u5:primary"); // R821: the Alpha switch is off, a flick down is the tap
    await expect(menu(page)).toBeVisible(); // no key went through to its job
    expect(await entryValue(page)).toBe("");
  });

  test("by keys: a constant picked from Find sits on U1 and fires after a reload", async ({ page }) => {
    await start(page);
    await tap(page, ["help", "d5", "enter"]); // Settings, Your keys, U1's tap row, which has the highlight (R847: the row opens Find)
    await expect(find(page)).toBeVisible();
    await expect(title(page)).toHaveText("U1");
    await tap(page, ["tmpl"]); // c
    await expect(active(page)).toHaveAttribute("data-id", "const:c");
    await tap(page, ["enter"]);
    await expect(find(page)).toBeHidden();
    expect(await entryValue(page)).toBe(""); // the pick set the key, it did not insert
    await expect(page.locator('[data-key="u1"]')).toContainText("c");
    await reload(page);
    await expect(page.locator('[data-key="u1"]')).toContainText("c");
    await tap(page, ["u1"]);
    expect(await entryValue(page)).toBe("\\const{c}{c}");
    await tap(page, ["enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastResult(page)).toHaveAttribute("data-text", "299792458");
  });

  test("by keys: a place sits on a tap slot and opens; a function sits on a Shift slot and fires with Shift", async ({ page }) => {
    await start(page);
    await tap(page, ["help", "d5", "d2", "enter"]); // Your keys, the digit 2 picks U2 (R849), Enter opens Find for its tap (R847)
    await expect(title(page)).toHaveText("U2");
    await row(page, "cat:places").tap();
    await row(page, "place:cas").tap(); // a pick comes back to the window (R849)
    await expect(title(page)).toHaveText("Settings › Your keys");
    await expect(mrow(page, "u2:primary")).toContainText("CAS");
    await tap(page, ["esc", "esc"]); // the Settings root, closed (R927: no Mode level above it)
    await expect(menu(page)).toHaveCount(0);
    await tap(page, ["u2"]);
    await expect(page.getByTestId("place")).toHaveAttribute("data-view", "cas");
    // U2's Shift slot: abs by Find (a and b are the Vars and Math keys, s a flick down on 9)
    await tap(page, ["help", "d5", "d2", "down", "enter"]); // U2 ⇧: Find
    await expect(find(page)).toBeVisible();
    await expect(title(page)).toHaveText("U2 ⇧");
    await tap(page, ["vars", "math"]);
    await flick(page, "d9", "down");
    await expect(find(page).getByTestId("sheet-filter")).toHaveText("abs");
    await expect(active(page)).toHaveAttribute("data-id", "fn:abs");
    await tap(page, ["enter"]);
    await expect(find(page)).toBeHidden();
    await tap(page, ["esc", "esc"]); // the pick came back to the window (R849); Settings closed, the key fires
    await tap(page, ["shift", "u2"]);
    expect(await entryValue(page)).toMatch(/abs/);
  });

  test("by keys: a slot's Empty button and Reset all give the slots back", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      window.n62.userKeys.set("u1", "primary", { label: "Apps", action: { special: "apps" } });
      window.n62.userKeys.set("u1", "shift", { label: "Home", action: { special: "home" } });
    });
    await tap(page, ["help", "d5"]);
    await expect(mrow(page, "u1:primary")).toContainText("Apps");
    await mrow(page, "u1:primary").locator('[data-option="empty"]').tap(); // R847: Empty is a button on the slot's row
    await expect(mrow(page, "u1:primary")).toContainText("Empty");
    await expect(mrow(page, "u1:shift")).toContainText("Home");
    await mrow(page, "reset").tap(); // R857: the first tap arms, the second clears
    await mrow(page, "reset").tap();
    await expect(mrow(page, "u1:shift")).toContainText("Empty");
  });

  test("by touch: rows set a place and a constant, and the key fires", async ({ page }) => {
    await start(page);
    await tap(page, ["help"]); // the Settings root (R927)
    await mrow(page, "keys").tap();
    await mrow(page, "key:u3").tap(); // R849: U3 picked
    await mrow(page, "u3:primary").tap(); // R847: Find for U3, its Places category
    await row(page, "cat:places").tap();
    await row(page, "place:cas").tap();
    await expect(title(page)).toHaveText("Settings › Your keys"); // the pick came back to the window
    await expect(mrow(page, "u3:primary")).toContainText("CAS");
    // U1: Find, then the constant by touch
    await mrow(page, "key:u1").tap();
    await mrow(page, "u1:primary").tap();
    await expect(find(page)).toBeVisible();
    await tap(page, ["tmpl"]); // c
    await row(page, "const:c").tap();
    await expect(find(page)).toBeHidden();
    await expect(page.locator('[data-key="u1"]')).toContainText("c");
    await reload(page);
    await page.locator('[data-key="u3"]').tap();
    await expect(page.getByTestId("place")).toHaveAttribute("data-view", "cas");
    await page.locator('[data-key="u1"]').tap();
    expect(await entryValue(page)).toBe("\\const{c}{c}");
  });
});
