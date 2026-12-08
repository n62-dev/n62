// SPDX-License-Identifier: GPL-3.0-or-later
// R760: the slots a line keeps (docs/04 4.3 "The way back": the units key on the unchanged line shows them again) belong to
// that line while it stands. A cleared line (Esc, Shift + Esc) or an entered one (Enter on Home) forgets them, so the same
// number typed again opens the view with an empty slot, not the old m (S57's probe: 9.81 m² from a typed 9.81). Control: Esc
// from the view, then the units key on the unchanged line, shows m. The real engine. Expected: 9.81 m is 9.81 in m.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const slot = (page: Page, id: string) => page.evaluate((i) => window.n62.unitView?.view.model(i)?.slot, id);
const NUMBER = ["d9", "dot", "d8", "d1"];
const M = { tokens: [{ unit: "m" }] };

/** 9.81, the units key, m, Eval, Esc: the view left with m kept on the line 9.81. */
async function visit(page: Page): Promise<void> {
  await page.setViewportSize({ width: 412, height: 915 });
  await open(page, "");
  await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  await tap(page, NUMBER);
  await flick(page, "tmpl", "up");
  await up(page);
  await tap(page, ["d9"]);
  await flick(page, "enter", "up");
  await expect(page.getByTestId("unit-result")).toHaveAttribute("data-text", "9.81");
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
}

test.describe("the kept slots belong to the line the view left (R760)", () => {
  test("control: Esc from the view, then the units key on the unchanged line: m is still there", async ({ page }) => {
    await visit(page);
    await flick(page, "tmpl", "up");
    await up(page);
    expect(await slot(page, "u1")).toEqual(M);
  });

  for (const [how, keys] of [["Esc on the line", ["esc"]], ["Shift + Esc (Clear)", ["shift", "esc"]], ["Enter on Home", ["enter"]]] as const)
    test(`the same number again after ${how}: an empty slot; m then gives 9.81 m`, async ({ page }) => {
      await visit(page);
      await tap(page, [...keys]);
      await expect.poll(() => page.evaluate(() => window.n62.entry.value)).toBe("");
      await tap(page, NUMBER);
      await flick(page, "tmpl", "up");
      await up(page);
      expect(await slot(page, "u1")).toEqual({ tokens: [] });
      await tap(page, ["d9"]);
      await flick(page, "enter", "up");
      await expect(page.getByTestId("unit-result")).toHaveAttribute("data-text", "9.81");
      await expect(page.getByTestId("unit-unit")).toHaveText("m");
    });

  test("an edit of the line (a digit typed and taken back) forgets them too", async ({ page }) => {
    await visit(page);
    await tap(page, ["d2", "bksp"]);
    expect(await page.evaluate(() => window.n62.entry.value)).toBe("9.81");
    await flick(page, "tmpl", "up");
    await up(page);
    expect(await slot(page, "u1")).toEqual({ tokens: [] });
  });
});
