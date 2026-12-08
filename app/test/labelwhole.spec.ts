// SPDX-License-Identifier: GPL-3.0-or-later
// R909: a setting's label is never cut (owner-style hunt 2026-11-23, h1 #10). At 360 × 740 and 412 × 915 every Settings level and
// Mode: no label's text is wider than its box ("U." for Uncertainty, "Number f…" for Mode, "Counted on this dev…" for Counters);
// a row whose options or value leave the label less than its own width puts them on a second line under it (twoLines).
import { expect, test } from "@playwright/test";
import { open, sheet, tap, closeSheet } from "./helpers.ts";

/** Each level: the keys that open it from Settings, the rows tapped after them (by data-id, in order), and its title. */
type Level = { keys: string[]; rows?: string[]; title: string | RegExp };
const LEVELS: Level[] = [
  { keys: ["help"], title: "Settings" },
  { keys: ["@mode"], title: "Settings › Mode" },
  { keys: ["help", "d2"], title: "Settings › Appearance" },
  { keys: ["help", "d2", "enter"], title: "Settings › Appearance › Theme" },
  { keys: ["help", "d3"], title: "Settings › Numbers" },
  { keys: ["help", "d3"], rows: ["fmtCycle"], title: "Settings › Numbers › Fmt key cycle" }, // the cycle's ticks and Say the format
  { keys: ["help", "d3"], rows: ["word"], title: /Numbers › Word$/i }, // the word: size buttons, Signed
  { keys: ["help", "d4"], title: "Settings › Key vibration" },
  { keys: ["help", "d4"], rows: ["haptics"], title: "Settings › Key vibration" }, // haptics on: the ◀ value ▶ step rows come in
  { keys: ["help", "d6"], title: "Settings › Data" },
  { keys: ["help", "d7"], title: "Settings › Counters" },
  { keys: ["help", "d7"], rows: ["uses"], title: /Counters › Removal tests$/ }, // Removal tests
  { keys: ["help", "d7"], rows: ["uses", "results"], title: /Removal tests › Results mode$/ }, // Results mode: "Counted on this device since"
  { keys: ["help", "d7"], rows: ["uses", "bar"], title: /Removal tests › Angle chip$/ }, // Angle chip
];

for (const [w, h] of [[360, 740], [372, 767], [412, 915]] as const)
  test(`no label is cut at ${w} × ${h}: every Settings level and Mode`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const cuts: string[] = [];
    for (const { keys, rows: taps = [], title } of LEVELS) {
      await tap(page, keys);
      for (const id of taps) await sheet(page).locator(`[role^="menuitem"][data-id="${id}"]`).tap();
      const path = await page.getByTestId("sheet-title").innerText();
      await expect(page.getByTestId("sheet-title")).toHaveText(title);
      const rows = sheet(page).locator('[role^="menuitem"]');
      const n = await rows.count();
      for (let i = 0; i < n; i++) {
        await rows.nth(i).scrollIntoViewIfNeeded();
        const cut = await rows.nth(i).evaluate((el) => {
          const l = el.querySelector<HTMLElement>(".label");
          return l && l.scrollWidth > l.clientWidth ? `${l.textContent}: ${l.scrollWidth} > ${l.clientWidth}` : "";
        });
        if (cut) cuts.push(`${path}${taps.length ? ` (${taps.join(" › ")})` : ""}, row ${i}, ${cut}`);
      }
      await closeSheet(page);
      await expect(sheet(page)).toHaveCount(0);
    }
    expect(cuts).toEqual([]);
  });
