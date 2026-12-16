// SPDX-License-Identifier: GPL-3.0-or-later
// F561 (R1035, S99's probe tools/probes/units-boxes-app.spec.ts): the unit boxes filled on Units' line (kg, m/s²) come back with
// the line after a visit to another place: Home (the control), Function or Solve. The real engine. Expected: kg and m / s^2 each time.
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "./helpers.ts";

const view = (page: Page): Promise<boolean> => page.evaluate(() => window.n62.unitView !== undefined);
const boxes = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const v = window.n62.unitView?.view;
    return (v?.ids ?? []).map((id) => {
      const s = v?.model(id)?.slot;
      const all = (s?.tokens ?? []).map((t) => `${t.prefix ?? ""}${t.unit}${t.power === undefined || t.power === "1" ? "" : `^${t.power}`}`);
      if (s?.per !== undefined) all.splice(s.per, 0, "/");
      return all.join(" ");
    });
  });
const settled = async (page: Page): Promise<void> => {
  await expect.poll(() => view(page)).toBe(true);
  await expect(page.locator(".ML__prompt").first()).toBeAttached();
};

// the Apps sheet's rows: 1 Home, 3 Function, 4 Solve, 5 Units
for (const [name, row] of [["Home", "d1"], ["Function", "d3"], ["Solve", "d4"]] as const) {
  test(`the boxes of Units' line are there after a visit to ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await tap(page, ["@place", "d5"]);
    await tap(page, ["d1", "d2", "d0", "d0", "mul", "d2", "dot", "d5", "enter"]);
    await settled(page);
    await tap(page, ["d4", "d6", "enter", "d9", "div", "d3", "sq", "esc"]); // kg, m/s², back to the line
    await expect.poll(() => view(page)).toBe(false);
    await tap(page, ["@place", row]);
    await page.waitForTimeout(1500);
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => page.evaluate(() => window.n62.entry.value)).toContain("1200");
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
  });
}
