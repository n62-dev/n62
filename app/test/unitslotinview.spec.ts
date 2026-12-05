// SPDX-License-Identifier: GPL-3.0-or-later
// R577 (F355): the unit view's line scrolls to the active slot. A lab formula fills the line's width; the field is locked, so
// MathLive moves no caret between the prompts and never scrolls the shadow `[part=content]` to the active one (the end slot
// "→ □" sat past the field's right edge). The view scrolls the least that brings the active prompt inside the field, by one
// prompt width of margin (field.ts scrollLine, the one writer of that part). Pixel 7 (412 wide) and 360 wide.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, tap } from "./helpers.ts";

const FORMULA = "4\\pi^{2}\\times\\left(2\\pm0.01\\right)\\div\\left(2.84\\pm0.02\\right)^{2}";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const activeId = (page: Page): Promise<string | undefined> => page.evaluate(() => window.n62.unitView?.view.activeId);
/** The slot's prompt box and the field's box (the content part's), as the viewport draws them. */
const rects = (page: Page, id: string) =>
  page.evaluate((id) => {
    const u = window.n62.unitView;
    const root = u?.field.shadowRoot;
    const range = u?.field.getPromptRange(id);
    const boxes = [...(root?.querySelectorAll(".ML__prompt") ?? [])].map((b) => b.getBoundingClientRect());
    const at = u?.view.ids.indexOf(id) ?? -1;
    const f = u?.field.getBoundingClientRect();
    const b = boxes[at];
    return { range, ids: u?.view.ids.length, boxes: boxes.length, prompt: b && { left: b.left, right: b.right }, field: f && { left: f.left, right: f.right } };
  }, id);
const scroll = (page: Page): Promise<number> =>
  page.evaluate(() => window.n62.unitView?.field.shadowRoot?.querySelector<HTMLElement>("[part=content]")?.scrollLeft ?? -1);
const inside = async (page: Page, id: string): Promise<void> => {
  await expect
    .poll(async () => {
      const r = await rects(page, id);
      return !!r.prompt && !!r.field && r.prompt.left >= r.field.left - 0.5 && r.prompt.right <= r.field.right + 0.5;
    }, { message: `slot ${id}'s prompt inside the field`, timeout: 3000 })
    .toBe(true);
};
const unit = (page: Page, id: string): Promise<void> => page.evaluate((id) => void window.n62.unitView?.view.apply({ do: "unit", id }), id);

for (const [w, h] of [[412, 915], [360, 740]] as const) {
  test.describe(`R577: the unit view's line follows the active slot, ${w} × ${h}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await open(page, "");
      await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    });

    test("the end slot is in the field after the last Enter, the first slot after ◀ back, and a tap on a visible slot keeps the line", async ({ page }) => {
      await page.evaluate((l) => window.n62.entry.set(l, {}), FORMULA);
      await flick(page, "tmpl", "up");
      await up(page);
      const ids = await page.evaluate(() => window.n62.unitView?.view.ids ?? []);
      expect(ids.length).toBeGreaterThanOrEqual(2);
      await tap(page, ["enter"]); // (the 4 has no unit here)
      await unit(page, "m");
      await tap(page, ["enter"]);
      await unit(page, "s");
      await tap(page, ["enter"]); // (the last slot: the result)
      await page.getByTestId("unit-check").tap(); // → Check: the end slot
      await expect.poll(() => activeId(page)).toBe("end");
      await page.evaluate(() => {
        const v = window.n62.unitView?.view;
        v?.apply({ do: "unit", id: "m" });
        v?.apply({ do: "per" });
        v?.apply({ do: "unit", id: "s" });
      });
      await inside(page, "end");
      // back to the first slot
      for (let i = 0; i < 20 && (await activeId(page)) !== ids[0]; i++) await tap(page, ["left"]);
      await expect.poll(() => activeId(page)).toBe(ids[0]);
      await inside(page, ids[0] as string);
      // a tap on another slot that is in view (the second) makes it active and keeps the line where it is
      const before = await scroll(page);
      const second = await page.evaluate((id) => {
        const r = [...(window.n62.unitView?.field.shadowRoot?.querySelectorAll(".ML__prompt") ?? [])][(window.n62.unitView?.view.ids.indexOf(id) ?? 0)]?.getBoundingClientRect();
        const f = window.n62.unitView?.field.getBoundingClientRect();
        return r && f && { x: r.x + r.width / 2, y: r.y + r.height / 2, in: r.left >= f.left && r.right <= f.right };
      }, ids[1] as string);
      expect(second?.in, "the second slot is in view").toBe(true);
      await page.touchscreen.tap(second?.x ?? 0, second?.y ?? 0);
      await expect.poll(() => activeId(page)).toBe(ids[1]);
      await page.waitForTimeout(300);
      expect(Math.abs((await scroll(page)) - before), "no jump").toBeLessThan(1);
      await inside(page, ids[1] as string);
    });

    test("control: `100 km/h → m/s` does not scroll, the end slot active or filled included", async ({ page }) => {
      await page.evaluate(() => window.n62.entry.set("100", {}));
      await flick(page, "tmpl", "up");
      await up(page);
      const step = async (label: string): Promise<void> => {
        await page.waitForTimeout(200);
        expect(await scroll(page), label).toBe(0);
      };
      await page.evaluate(() => {
        const v = window.n62.unitView?.view;
        v?.apply({ do: "pair", prefix: "k", id: "m" });
        v?.apply({ do: "per" });
        v?.apply({ do: "unit", id: "h" });
      });
      await step("km/h typed");
      await tap(page, ["enter"]); // (the last slot: the result)
      await step("after Enter");
      await page.getByTestId("unit-check").tap(); // → Check: the end slot
      await expect.poll(() => activeId(page)).toBe("end");
      await step("the end slot active");
      await page.evaluate(() => {
        const v = window.n62.unitView?.view;
        v?.apply({ do: "unit", id: "m" });
        v?.apply({ do: "per" });
        v?.apply({ do: "unit", id: "s" });
      });
      await step("m ÷ s in the end slot");
    });
  });
}
