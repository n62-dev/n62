// SPDX-License-Identifier: GPL-3.0-or-later
// R1040 (owner, 2026-12-15): Units' glyph is a small ruler drawn as inline SVG, as Home's house, on the bar's slot 2, on APP▾ and in the
// Apps sheet's row; the text `m/s` (R707) is a glyph nowhere. The stroke is the tile's currentColor, so the current look colours it.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

interface Drawn {
  text: string;
  svg: string | null;
  stroke: string;
  color: string;
}
const drawn = (page: Page, sel: string): Promise<Drawn> =>
  page.evaluate((s) => {
    const host = document.querySelector<HTMLElement>(s);
    if (!host) throw new Error(`no ${s}`);
    const svg = host.querySelector("svg");
    const shape = svg?.querySelector("path, rect, line");
    return { text: (host.textContent ?? "").trim(), svg: svg?.innerHTML ?? null, stroke: shape ? getComputedStyle(shape).stroke : "", color: getComputedStyle(host).color };
  }, sel);

const HOME = '[data-testid="tab-home"] .tile';
const SLOT = '[data-testid="tab-slot"] .tile';
const PLACE = '[data-testid="place"] .tile';
const rowGlyph = (id: string): string => `[data-testid="apps"] [role^="menuitem"][data-id="${id}"] [data-testid="row-glyph"]`;

async function setLook(page: Page, brightness: "dark" | "light"): Promise<void> {
  await page.evaluate((b) => {
    const s = window.n62.session;
    s.settings.look = { ...s.settings.look, family: "n62", brightness: b };
    s.onLook?.({ ...s.settings.look });
  }, brightness);
  await page.waitForFunction((b) => document.documentElement.dataset["family"] === "n62" && document.documentElement.dataset["brightness"] === b, brightness);
}

for (const brightness of ["dark", "light"] as const)
  test(`Units' glyph is the ruler on APP▾, in the Apps sheet and on slot 2, n62 ${brightness} (R1040)`, async ({ page }) => {
    await open(page);
    await setLook(page, brightness);
    const house = await drawn(page, HOME);
    expect(house.svg).not.toBeNull();

    await page.getByTestId("place").tap();
    const home = await drawn(page, rowGlyph("home"));
    const row = await drawn(page, rowGlyph("units"));
    expect(row.text, "no m/s in the Apps row").toBe("");
    expect(row.svg, "the Apps row's ruler").not.toBeNull();
    expect(home.svg).toBe(house.svg);
    expect(row.svg, "not the house").not.toBe(house.svg);
    expect(row.stroke, "currentColor").toBe(row.color);
    expect(await page.getByTestId("apps").getByTestId("row-glyph").allTextContents()).not.toContain("m/s");

    // Units current outside the slots: APP▾ holds the ruler, in the current look's colour
    await tap(page, ["d5"]);
    await expect(page.getByTestId("place")).toHaveAttribute("data-cur", "true");
    const app = await drawn(page, PLACE);
    expect(app.text, "no m/s on APP▾").toBe("");
    expect(app.svg, "APP▾'s ruler").toBe(row.svg);
    expect(app.stroke).toBe(app.color);
    expect((await drawn(page, HOME)).svg, "Home keeps the house").toBe(house.svg);
    expect(await page.getByTestId("bar").textContent()).not.toContain("m/s");

    // Units in slot 2, current: the segment holds the same ruler
    await tap(page, ["@cas"]);
    await page.getByTestId("tab-slot").tap();
    await expect(page.getByTestId("sheet-title")).toHaveText("Slot 2");
    expect((await drawn(page, rowGlyph("units"))).svg).toBe(row.svg);
    await tap(page, ["d5"]);
    await expect(page.getByTestId("tab-slot")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("tab-slot")).toHaveAttribute("data-place", "units");
    const slot = await drawn(page, SLOT);
    expect(slot.text, "no m/s on slot 2").toBe("");
    expect(slot.svg, "slot 2's ruler").toBe(row.svg);
    expect(slot.stroke, "the picked look's colour").toBe(slot.color);
    expect((await drawn(page, HOME)).svg, "Home keeps the house").toBe(house.svg);
    expect(await page.getByTestId("bar").textContent()).not.toContain("m/s");
  });
