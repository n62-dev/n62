// SPDX-License-Identifier: GPL-3.0-or-later
// R1011 (owner, 2026-12-11): the first open of Units, by Apps › Units (row 5) or the units key (Shift + Tmpl), shows one tip
// card ringing Units' line, once per device (`hintsSeen`, R882's hints). Any key or touch ends it and is used up; Settings ›
// Help and about › "Show tips and hints again" brings it back. `?tips=off` turns hints off, `&hints=on` back on. The words
// are the owner's (decisions.md "Owner answers 2026-12-11").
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

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
});

test("(a) Apps › Units shows the card once; a tap on a key ends it and types nothing; a second open and a reload show none", async ({ page }) => {
  await start(page);
  await tap(page, ["@place", "d5"]);
  await shown(page);
  const k7 = (await page.locator('[data-key="d7"]').boundingBox())!;
  await page.touchscreen.tap(k7.x + k7.width / 2, k7.y + k7.height / 2);
  await expect(hint(page)).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(await entryValue(page)).toBe("");
  await tap(page, ["d7"]); // then keys press
  expect(await entryValue(page)).toBe("7");
  await noneOnSecondOpen(page);
  await start(page);
  await noneOnSecondOpen(page); // stored
});

test("(b) Shift + Tmpl shows it, the ring on the line with its boxes; a hardware key ends it and does nothing else", async ({ page }) => {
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

test("(c) it ends by itself within 2 s; Settings › Help and about › Show tips and hints again brings it back", async ({ page }) => {
  await start(page);
  await tap(page, ["@place", "d5"]);
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).toHaveCount(0, { timeout: 4000 });
  await tap(page, ["help", "d8"]);
  await page.getByTestId("menu").locator('[data-id="tips"]').tap();
  await expect(page.getByTestId("tips")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tips")).toHaveCount(0);
  await tap(page, ["@home"]);
  await tap(page, ["@place", "d5"]);
  await shown(page);
});
