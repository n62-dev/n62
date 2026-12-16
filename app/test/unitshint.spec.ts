// SPDX-License-Identifier: GPL-3.0-or-later
// R1011 (owner, 2026-12-11), R1043 (owner, 2026-12-15): the first open of Units, by Apps › Units (row 5) or the units key (Shift +
// Tmpl), shows one tip card ringing Units' line, once per device (`hintsSeen`, R882's hints). It has no timer: it stays until the
// first key or touch, and that press does its job (it is not eaten); a tap on the card, Esc and Back only close it; it stands
// above the line, never over the keys. Settings › Help and about › "Show tips and hints again" brings it back. `?tips=off`
// turns hints off, `&hints=on` back on. The words are the owner's (decisions.md "Owner answers 2026-12-11").
import { expect, test, type Page } from "@playwright/test";
import { entryValue, open, tap, unitsKey } from "./helpers.ts";

const ON = "engine=fake&tips=off&hints=on";
const hint = (p: Page) => p.locator('[data-testid="hint"][data-hint="units.first"]');
const TEXT = "Units: a calculator that keeps units. Type the formula, then Enter gives each number a unit box.";
const SUB = "Store ▶ keeps a result; ☰ › Number into Home sends it home.";
const view = (p: Page) => p.evaluate(() => window.n62.session.view);

/** The Fold chunk is in and has read the seen list (hints.spec.ts `ready`). */
async function start(p: Page): Promise<void> {
  await open(p, ON);
  await expect(p.getByTestId("keys")).toHaveAttribute("data-fold-ready", "true");
}

/** The card, its two lines, and the ring on Units' line (the entry's box, 4 px round it). */
async function shown(p: Page): Promise<void> {
  await expect(hint(p)).toBeVisible();
  await expect(hint(p).locator("b")).toHaveText(TEXT);
  await expect(hint(p).locator("small")).toHaveText(SUB);
  expect(await view(p)).toBe("units");
  const hole = (await hint(p).locator(".hole").boundingBox())!;
  const line = (await p.getByTestId("entry").boundingBox())!;
  for (const [got, want] of [[hole.x, line.x - 4], [hole.y, line.y - 4], [hole.width, line.width + 8], [hole.height, line.height + 8]] as const)
    expect(Math.abs(got - want)).toBeLessThanOrEqual(1);
}

/** Back in Home, then into Units again: no card. */
async function noneOnSecondOpen(p: Page): Promise<void> {
  await tap(p, ["@home"]);
  await tap(p, ["@place", "d5"]);
  await expect.poll(() => view(p)).toBe("units");
  await p.waitForTimeout(600);
  await expect(p.getByTestId("hint")).toHaveCount(0);
}

const SIZES = [
  { width: 412, height: 915 },
  { width: 360, height: 740 },
] as const;

for (const size of SIZES) {
  test.describe(`at ${size.width} × ${size.height}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize(size);
    });

    test("(a) Apps › Units shows the card once; a touch tap on 7 ends it and types 7; a second open and a reload show none", async ({ page }) => {
      await start(page);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      const k7 = (await page.locator('[data-key="d7"]').boundingBox())!;
      await page.touchscreen.tap(k7.x + k7.width / 2, k7.y + k7.height / 2);
      await expect(hint(page)).toHaveCount(0);
      await expect.poll(() => entryValue(page)).toBe("7");
      await noneOnSecondOpen(page);
      await start(page);
      await noneOnSecondOpen(page); // stored
    });

    test("(b) Shift + Tmpl shows it, the ring on the line; Esc (not a hardware key) ends it and does nothing else", async ({ page }) => {
      await start(page);
      await tap(page, ["d7", "d2"]);
      await unitsKey(page);
      await shown(page);
      await page.keyboard.press("Escape"); // (Escape would leave the unit view, were it not used up)
      await expect(hint(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      await expect(page.getByTestId("unit-field")).toBeVisible();
      await noneOnSecondOpen(page);
    });

    test("(b2) Android back (the page's popstate path, as the layer specs) ends the card and the unit view stays", async ({ page }) => {
      await start(page);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      await page.goBack();
      await expect(hint(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await view(page)).toBe("units");
    });

    test("(c) it has no timer: still there after 5 s; Settings › Help and about › Show tips and hints again brings it back", async ({ page }) => {
      await start(page);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      await page.waitForTimeout(5000);
      await expect(hint(page)).toBeVisible();
      await tap(page, ["d7"]); // the first key ends it and types
      await expect(hint(page)).toHaveCount(0);
      await tap(page, ["help", "d8"]);
      await page.getByTestId("menu").locator('[data-id="tips"]').tap();
      await expect(page.getByTestId("tips")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("tips")).toHaveCount(0);
      await tap(page, ["@home"]);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      await page.waitForTimeout(3000);
      await expect(hint(page)).toBeVisible();
    });

    test("(d) a tap on the card ends it, types nothing and presses no key under it", async ({ page }) => {
      await start(page);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      const c = (await hint(page).locator(".card").boundingBox())!;
      await page.touchscreen.tap(c.x + c.width / 2, c.y + c.height / 2);
      await expect(hint(page)).toHaveCount(0);
      await page.waitForTimeout(300);
      expect(await entryValue(page)).toBe("");
      expect(await view(page)).toBe("units");
    });

    test("(e) the card's box does not meet the keypad's, and its text is whole", async ({ page }) => {
      await start(page);
      await tap(page, ["@place", "d5"]);
      await shown(page);
      const card = (await hint(page).locator(".card").boundingBox())!;
      const keys = (await page.getByTestId("keys").boundingBox())!;
      expect(card.y + card.height, "the card ends above the keypad").toBeLessThanOrEqual(keys.y + 0.5);
      expect(card.y, "the card is on the screen").toBeGreaterThanOrEqual(0);
      const cut = await hint(page).locator(".card").evaluate((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
      expect(cut, "the text is not clipped").toBe(false);
      console.log(`R1043 card at ${size.width} × ${size.height}: y ${Math.round(card.y)}, height ${Math.round(card.height)}, keypad top ${Math.round(keys.y)}`);
    });
  });
}
