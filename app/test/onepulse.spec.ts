// SPDX-License-Identifier: GPL-3.0-or-later
// R112: key vibration is one pulse per touch, at finger-down. Pad steps and armed flicks are silent; a dead key's
// double pulse (docs/05 3.7) is the only second pulse. Counts are navigator.vibrate calls (recordVibrations).
import { expect, test } from "@playwright/test";
import { deadTap, drag, entryValue, flick, KEYSTORE, open, recordVibrations, tap, touch, unitsKey, vibrations } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await recordVibrations(page);
  await open(page);
  await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
});

const since = async (page: import("@playwright/test").Page, run: () => Promise<void>): Promise<number> => {
  const before = (await vibrations(page)).length;
  await run();
  await page.waitForTimeout(300); // a dead key's second pulse comes ~80 ms after the first
  return (await vibrations(page)).length - before;
};

test("a drag on the arrow pad over five steps is one pulse, and the cursor still moves", async ({ page }) => {
  await tap(page, ["d1", "add", "d2", "add", "d3", "add", "d4"]); // (R867: a drag step goes over a whole number)
  expect(await since(page, () => drag(page, "left", -64, 0))).toBe(1); // five steps (12 px each)
  await tap(page, ["d9"]);
  expect(await entryValue(page)).toBe("1+92+3+4"); // five steps left of the end: after the first +
});

test("a flick up or down is one pulse and still fires; a tap is one pulse", async ({ page }) => {
  expect(await since(page, () => flick(page, "dot", "up"))).toBe(1);
  expect(await entryValue(page)).toBe("=");
  expect(await since(page, () => flick(page, "d5", "down"))).toBe(1);
  expect(await entryValue(page)).toBe("=V");
  expect(await since(page, () => tap(page, ["d7"]))).toBe(1);
  expect(await entryValue(page)).toBe("=V7");
});

test("a dead key keeps its double pulse after the touch", async ({ page }) => {
  await tap(page, ["@symb"]);
  // Fmt is dead only once the app is in (it opens async; before that Fmt cycles the format)
  await page.waitForFunction(() => window.n62.shell.app !== null && window.n62.shell.current !== undefined);
  expect(await since(page, () => tap(page, ["fmt"]))).toBe(2); // the double alone (R777)
});

test("a flick armed, slid back and lifted is one pulse and fires nothing", async ({ page }) => {
  const n = await since(page, async () => {
    const f = await touch(page, "dot");
    await f.move(0, -35, 3);
    await expect(page.getByTestId("flick-bubble")).toBeVisible();
    await f.move(0, 2, 4); // back to the middle: cancelled
    await f.end();
  });
  expect(n).toBe(1);
  expect(await entryValue(page)).toBe("");
});

// R1047 (docs/05 3.7, 5 rule 4): a digit on a disabled sheet row is a dead press, as a refused letter in a name field is. The
// real engine (the fake one has no unit results). The refused letter's count is measured here, not assumed.
test.describe("a digit on a disabled sheet row (R1047)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
  });
  const menu = (page: import("@playwright/test").Page) => page.getByTestId("menu");

  /** The pulses a refused first digit in the store sheet's name gives (the key's own touch pulse and the dead double). */
  const refusedLetter = async (page: import("@playwright/test").Page): Promise<number> => {
    await tap(page, ["d5", ...KEYSTORE]); // Store ▶ on the line opens the name sheet
    await expect(page.getByTestId("store")).toBeVisible();
    return since(page, () => deadTap(page, "d1"));
  };

  test("unit view with no result: ☰ then 4 (the number into Home) gives the dead press (a refused letter plus its finger-down pulse); the sheet stays", async ({ page }) => {
    const letter = await refusedLetter(page);
    expect(letter).toBe(2); // measured: the letter's key is drawn dead, so the double alone (R777)
    await page.reload();
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.session.setHaptics({ on: true, ms: 10 }));
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9"]);
    await tap(page, ["@menu"]);
    await expect(menu(page).locator('[role^="menuitem"][data-id="utool:number"]')).toHaveAttribute("aria-disabled", "true");
    // measured 3: the digit key is not drawn dead (the row is), so its finger-down pulse comes first and the dead press's double
    // after it, R112's three for a press only the route's later steps find dead (decisions.md R777's question)
    expect(await since(page, () => tap(page, ["d4"]))).toBe(letter + 1);
    await expect(menu(page)).toBeVisible();
    // Enter on a disabled highlighted row (▲ ▲ from the first row: Constants ›, then Store in a name) is the same press
    await tap(page, ["up", "up"]);
    expect(await since(page, () => tap(page, ["enter"]))).toBe(letter + 1);
    await expect(menu(page)).toBeVisible();
    expect(await page.evaluate(() => window.n62.unitView !== undefined)).toBe(true);
  });

  test("with a result the same press runs the row and gives the normal single pulse", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "div"]);
    await flick(page, "d3", "up"); // h
    await tap(page, ["enter"]);
    await expect(page.getByTestId("unit-result")).toHaveAttribute("data-text", "72");
    await tap(page, ["@menu"]);
    await expect(menu(page)).toBeVisible();
    expect(await since(page, () => tap(page, ["d4"]))).toBe(1);
    await page.waitForFunction(() => window.n62.unitView === undefined);
  });
});
