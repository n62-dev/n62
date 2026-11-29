// SPDX-License-Identifier: GPL-3.0-or-later
// R909: a setting's label is never cut (owner-style hunt 2026-11-23, h1 #10). At 360 × 740 and 412 × 915 every Settings level and
// Mode: no label's text is wider than its box ("U." for Uncertainty, "Number f…" for Mode, "Counted on this dev…" for Counters);
// a row whose options or value leave the label less than its own width puts them on a second line under it (twoLines).
import { expect, test } from "@playwright/test";
import { open, sheet, tap, closeSheet } from "./helpers.ts";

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

for (const [w, h] of [[360, 740], [412, 915]] as const)
  test(`no label is cut at ${w} × ${h}: every Settings level and Mode`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const cuts: string[] = [];
    for (const [path, keys] of Object.entries(LEVELS)) {
      await tap(page, keys);
      await expect(page.getByTestId("sheet-title")).toHaveText(path);
      const rows = sheet(page).getByRole("menuitem");
      const n = await rows.count();
      for (let i = 0; i < n; i++) {
        await rows.nth(i).scrollIntoViewIfNeeded();
        const cut = await rows.nth(i).evaluate((el) => {
          const l = el.querySelector<HTMLElement>(".label");
          return l && l.scrollWidth > l.clientWidth ? `${l.textContent}: ${l.scrollWidth} > ${l.clientWidth}` : "";
        });
        if (cut) cuts.push(`${path}, row ${i}, ${cut}`);
      }
      await closeSheet(page);
      await expect(sheet(page)).toHaveCount(0);
    }
    expect(cuts).toEqual([]);
  });
