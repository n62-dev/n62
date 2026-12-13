// SPDX-License-Identifier: GPL-3.0-or-later
// R1009: way 1 in Units (decisions.md "Owner answers 2026-12-11", Units; docs/05 3.7). Type the formula with the maths keys; Enter
// lays out the boxes (the caret in the first empty one, the pad up), Enter walks them and calculates on the last, Shift + Enter
// calculates at once; Esc in a box or a tap on the formula goes back to the formula with the boxes kept, Esc on the formula clears
// it (Undo brings both back). The boxes follow their numbers across edits (a token diff, units/boxMap.ts), a new number gets an
// empty one. Expected values derived: 1200 kg × 2.5 m/s² = 3000 N; 1300 × 2.5 = 3250 N; 1200 × 2.6 = 3120 N.
import { expect, test, type Page } from "@playwright/test";
import { open, tap, unitsKey, flick } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const view = (page: Page): Promise<boolean> => page.evaluate(() => window.n62.unitView !== undefined);
const activeId = (page: Page): Promise<string | undefined> => page.evaluate(() => window.n62.unitView?.view.activeId);
const line = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.value);
const rows = (page: Page) => page.locator('.history [data-status="done"]');
/** Every slot's unit, left to right as drawn (the walk order), "" for an empty box; a denominator's units after "/". */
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
const up = (page: Page): Promise<void> => expect.poll(() => view(page)).toBe(true);
const down = (page: Page): Promise<void> => expect.poll(() => view(page)).toBe(false);
const settled = async (page: Page): Promise<void> => {
  await up(page);
  await expect(page.locator(".ML__prompt").first()).toBeAttached();
};

const N1200 = ["d1", "d2", "d0", "d0"];
const N2_5 = ["d2", "dot", "d5"];
const KGU = ["d4", "d6"];
const MS2 = ["d9", "div", "d3", "sq"];
const FORCE = [...N1200, "mul", ...N2_5];

/** 1200 × 2.5 in Units, the boxes filled kg and m/s², Esc back to the formula. */
async function filled(page: Page): Promise<void> {
  await tap(page, [...FORCE, "enter"]);
  await settled(page);
  await tap(page, [...KGU, "enter", ...MS2, "esc"]);
  await down(page);
}

/** The line's caret `n` steps from its start. */
async function caretAt(page: Page, n: number): Promise<void> {
  await tap(page, ["shift", "undo"]); // ⇤, the start of the line
  await tap(page, Array<string>(n).fill("right"));
}

test.describe("Units, way 1 (R1009)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.view)).toBe("units");
  });

  test("1200 × 2.5, Enter: two boxes, the caret in the first, the pad up; kg, Enter, m/s², Enter: 3000 N, a row in Units", async ({ page }) => {
    await tap(page, [...FORCE, "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["", ""]);
    expect(await activeId(page)).toBe("u1");
    await expect(page.locator('[data-key="d4"]')).toHaveAttribute("data-pad", "prefix");
    await tap(page, [...KGU, "enter"]);
    expect(await activeId(page)).toBe("u2");
    await tap(page, [...MS2, "enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "3000");
    await expect(result(page)).toHaveAttribute("data-unit", "N");
    await expect(rows(page)).toHaveCount(1);
  });

  test("Shift + Enter on the formula calculates at once, an empty box adding no unit; in a box too", async ({ page }) => {
    await tap(page, [...FORCE, "shift", "enter"]);
    await settled(page);
    await expect(result(page)).toHaveAttribute("data-text", "3000");
    await tap(page, ["esc"]);
    await down(page);
    await tap(page, ["esc"]);
    await tap(page, [...FORCE, "enter"]);
    await settled(page);
    await tap(page, [...KGU]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "3000");
    await expect(result(page)).toHaveAttribute("data-unit", "kg");
  });

  test("Enter's Shift label in Units reads Eval, in Home ≈", async ({ page }) => {
    const label = page.locator('[data-key="enter"] .shiftlegend');
    await expect(label).toHaveText("Eval");
    await tap(page, ["@home"]);
    await expect(label).toHaveText("≈");
  });

  test("the boxes are walked left to right as drawn: a name's box in its place, not last", async ({ page }) => {
    await tap(page, ["alpha", "vars", "mul", "d2", "enter"]); // A × 2
    await settled(page);
    const order = await page.evaluate(() => window.n62.unitView?.view.ids);
    expect(order?.[0], "the name's slot is first").toBe("u2");
    expect(await activeId(page)).toBe("u2");
    await tap(page, ["enter"]);
    expect(await activeId(page)).toBe("u1");
  });

  test("Esc in a box: the formula with the maths keys, the boxes kept; Enter shows them again", async ({ page }) => {
    await filled(page);
    await expect(page.locator('[data-key="d4"]')).not.toHaveAttribute("data-pad", /./);
    expect(await line(page)).toBe("1200\\times2.5");
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
  });

  test("edit 2.5 to 2.6 and Enter: both boxes still filled", async ({ page }) => {
    await filled(page);
    await tap(page, ["bksp", "d6", "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "3120");
  });

  test("add × 3: its box is empty and Enter goes to it first", async ({ page }) => {
    await filled(page);
    await tap(page, ["mul", "d3", "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2", ""]);
    expect(await activeId(page)).toBe("u3");
  });

  test("insert 3 × in front: kg stays on 1200 and m/s² on 2.5, 3's box empty and first", async ({ page }) => {
    await filled(page);
    await caretAt(page, 0);
    await tap(page, ["d3", "mul", "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["", "kg", "m / s^2"]);
    expect(await activeId(page)).toBe("u1");
  });

  test("delete the middle number: its box goes, the others stay", async ({ page }) => {
    await tap(page, ["d2", "mul", "d3", "mul", "d4", "enter"]);
    await settled(page);
    await tap(page, ["d9", "enter", "d3", "enter", ...KGU, "esc"]); // m, s, kg
    await down(page);
    await caretAt(page, 3); // after "2×3"
    await tap(page, ["bksp", "bksp"]); // the 3, then its ×
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["m", "kg"]);
  });

  test("change 1200 to 1300: its box is kept", async ({ page }) => {
    await filled(page);
    await caretAt(page, 2);
    await tap(page, ["bksp", "d3", "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "3250");
  });

  test("Undo: in a box the slot's edit (R896), on the formula the line's own (R898)", async ({ page }) => {
    await tap(page, [...FORCE, "enter"]);
    await settled(page);
    await tap(page, [...KGU, "undo"]);
    expect((await boxes(page))[0]).not.toBe("kg");
    await tap(page, ["redo"]);
    expect((await boxes(page))[0]).toBe("kg");
    await tap(page, ["esc"]);
    await down(page);
    await tap(page, ["mul", "d3", "undo", "undo"]);
    expect(await line(page)).toBe("1200\\times2.5");
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", ""]);
  });

  test("Esc on the formula clears the line and its boxes; Undo brings both back", async ({ page }) => {
    await filled(page);
    await tap(page, ["esc"]);
    expect(await line(page)).toBe("");
    await tap(page, ["undo"]);
    expect(await line(page)).toBe("1200\\times2.5");
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
  });

  test("Esc on the formula clears it: the same formula typed again has empty boxes", async ({ page }) => {
    await filled(page);
    await tap(page, ["esc"]);
    await tap(page, [...FORCE, "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["", ""]);
  });

  test("a line emptied with ⌫ drops its units: 5 × 3 typed then has empty boxes", async ({ page }) => {
    await filled(page);
    await tap(page, Array<string>(8).fill("bksp")); // 1200×2.5
    expect(await line(page)).toBe("");
    await tap(page, ["d5", "mul", "d3", "enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["", ""]);
  });

  test("a formula edited, cleared with Esc and brought back with Undo keeps its boxes", async ({ page }) => {
    await filled(page);
    await tap(page, ["bksp", "d6", "esc"]); // 2.6
    expect(await line(page)).toBe("");
    await tap(page, ["undo"]);
    expect(await line(page)).toBe("1200\\times2.6");
    await tap(page, ["enter"]);
    await settled(page);
    expect(await boxes(page)).toEqual(["kg", "m / s^2"]);
  });

  test("a tap on a box goes there, a tap on the formula goes back with the boxes kept", async ({ page }) => {
    await tap(page, [...FORCE, "enter"]);
    await settled(page);
    await tap(page, [...KGU]);
    const at = async (i: number): Promise<{ x: number; y: number; right: number }> =>
      page.evaluate((n) => {
        const r = window.n62.unitView?.field.shadowRoot?.querySelectorAll(".ML__prompt")[n]?.getBoundingClientRect();
        return { x: (r?.x ?? 0) + (r?.width ?? 0) / 2, y: (r?.y ?? 0) + (r?.height ?? 0) / 2, right: r?.right ?? 0 };
      }, i);
    const second = await at(1);
    await page.touchscreen.tap(second.x, second.y);
    await expect.poll(() => activeId(page)).toBe("u2");
    const first = await at(0);
    await page.touchscreen.tap(first.x, first.y);
    await expect.poll(() => activeId(page)).toBe("u1");
    const box = await page.getByTestId("unit-field").boundingBox();
    if (!box) throw new Error("no unit field");
    const far = [box.x + 10, box.x + box.width - 10].sort((a, b) => Math.min(Math.abs(b - first.x), Math.abs(b - second.x)) - Math.min(Math.abs(a - first.x), Math.abs(a - second.x)))[0] as number;
    await page.touchscreen.tap(far, box.y + box.height / 2);
    await down(page);
    expect(await line(page)).toBe("1200\\times2.5");
    await tap(page, ["enter"]);
    await settled(page);
    expect((await boxes(page))[0]).toBe("kg");
  });

  test("the units key enters the boxes too", async ({ page }) => {
    await tap(page, FORCE);
    await unitsKey(page);
    expect(await boxes(page)).toEqual(["", ""]);
    expect(await activeId(page)).toBe("u1");
  });
});
