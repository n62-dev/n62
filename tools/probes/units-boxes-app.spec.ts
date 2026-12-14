// SPDX-License-Identifier: GPL-3.0-or-later
// F561 (sandra, S99, 2026-12-14): are the unit boxes filled on Units' line still there after a visit to another place? A probe,
// not a test: copy it into app/test/ and run it there
// (`PW_PORT=<free port> GIAC_OUT=<abs dir> npx playwright test units-boxes-app --project=chromium-phone --no-deps --reporter=line`);
// it prints. At 97d83db6b: home ["kg","m / s^2"] (kept), function and solve ["",""] (lost).
import { expect, test, type Page } from "@playwright/test";
import { open, tap } from "../../app/test/helpers.ts"; // (copied into app/test/, this is "./helpers.ts")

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
for (const [name, row] of [["home", "d1"], ["function", "d3"], ["solve", "d4"]] as const) {
  test(`units boxes after a visit to ${name}`, async ({ page }) => {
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
    await page.waitForTimeout(800);
    console.log(name, "line:", await page.evaluate(() => window.n62.entry.value));
    await tap(page, ["enter"]);
    await settled(page);
    console.log(name, "boxes:", JSON.stringify(await boxes(page)));
  });
}
