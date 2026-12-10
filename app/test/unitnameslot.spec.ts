// SPDX-License-Identifier: GPL-3.0-or-later
// R315: in the unit view a name stored with a unit (G371, through R353's Store ▶) reads as a result chip: a slot after its
// first appearance, filled with its unit, and its σ carried as one input (R115); the slot's id comes after every number's
// (a row keeps its slots by id). The real engine. Expected values: derived ((9.81 ± 0.01) × 70 = 686.70 ± 0.70, so
// F ÷ 0.002 m² = 343350 ± 350 Pa = 343.35 ± 0.35 kPa; F + F = 1373.4 ± 1.4, one input, not √2 × 0.7).
import { expect, test, type Page } from "@playwright/test";
import { flick, lastResult, open, tap } from "./helpers.ts";

const up = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.n62.unitView !== undefined && document.activeElement === window.n62.unitView.element && document.querySelector('[data-pad="unit"]') !== null);
const unitsKey = async (page: Page): Promise<void> => {
  await flick(page, "tmpl", "up");
  await up(page);
};
const leave = async (page: Page): Promise<void> => {
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
};
const result = (page: Page) => page.getByTestId("unit-result");
const store = (page: Page) => page.getByTestId("store");
const done = (page: Page) => page.locator('[data-status="done"]');
const F = ["alpha", "pow"];

interface Slot {
  tokens: { prefix?: string; unit: string; power?: string }[];
  per?: number;
}
const text = (s: Slot | undefined): string =>
  (s?.tokens ?? []).map((t, i) => `${i === s?.per ? "/ " : ""}${t.prefix ? `${t.prefix}:` : ""}${t.unit}${t.power ? `^${t.power}` : ""}`).join(" ");
/** A slot of the open view, as text (unitback.spec.ts's form). */
const slotText = (page: Page, id: string): Promise<string> =>
  page.evaluate((id) => JSON.stringify(window.n62.unitView?.view.model(id)?.slot ?? null), id).then((j) => text(JSON.parse(j) as Slot | undefined));
const ids = (page: Page): Promise<readonly string[] | undefined> => page.evaluate(() => window.n62.unitView?.view.ids);

/** The slot of the unit F holds in the definitions log as stored (unitresultstore.spec.ts's read), undefined before. */
const storedSlot = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<Slot | undefined>((resolve, reject) => {
        const req = indexedDB.open("n62", 1);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const get = req.result.transaction("kv", "readonly").objectStore("kv").get("defs");
          get.onerror = () => reject(get.error);
          get.onsuccess = () => resolve((get.result as { value: { name: string; unit?: { slot: Slot } }[] } | undefined)?.value.find((e) => e.name === "F")?.unit?.slot);
        };
      }),
  );

/** The unit F holds, as text, once it is stored and the session's names have it. */
async function storedUnit(page: Page): Promise<string> {
  let slot: Slot | undefined;
  await expect.poll(async () => (slot = await storedSlot(page)), { timeout: 5000 }).toBeDefined();
  await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "F" && u.preview.startsWith("686.7")));
  return text(slot);
}

/** 9.81 ± 0.01 m/s² × 70 kg in the unit view, Store ▶ F (R353): F holds 686.7 ± 0.7 with its unit. `held`: F holds a
 *  value already, so its cell takes a second tap (storeSheet.svelte.ts: `· again?`). Returns the unit's text. */
async function storeF(page: Page, held = false): Promise<string> {
  const before = await done(page).count();
  await tap(page, ["d9", "dot", "d8", "d1", "shift", "comma", "d0", "dot", "d0", "d1", "mul", "d7", "d0"]);
  await unitsKey(page);
  await tap(page, ["d9", "div", "d3", "sq", "enter", "d4", "d6"]); // m ÷ s², the next slot, kg
  await flick(page, "enter", "up");
  await expect(result(page).locator(".value")).toHaveText("686.70 ± 0.70");
  await tap(page, ["shift", "emark"]);
  await store(page).locator('[data-id="name:F"]').tap();
  if (held) await store(page).locator('[data-id="name:F"]').tap();
  await expect(store(page)).toBeHidden();
  await expect(done(page)).toHaveCount(before + 2); // the unit row, then the store row
  return storedUnit(page);
}

test.describe("a stored name with a unit in the unit view (R315)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("F ÷ 0.002 m²: F's slot holds its unit; 343350 Pa with F's σ carried", async ({ page }) => {
    const unit = await storeF(page);
    await tap(page, [...F, "div", "d0", "dot", "d0", "d0", "d2"]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u2", "u1"]); // F's slot first on the line, its id after the number's
    expect(await slotText(page, "u2")).toBe(unit);
    await tap(page, ["enter", "d9", "sq"]); // the 0.002's slot: m²
    await flick(page, "enter", "up");
    // 343350 Pa, shown with the SI prefix that puts it from 1 to 999 (docs/04 4.3): 343.35 ± 0.35 kPa
    await expect(result(page)).toHaveAttribute("data-text", "343.35");
    await expect(result(page).locator(".value")).toHaveText("343.35 ± 0.35");
    await expect(page.getByTestId("unit-unit")).toHaveText("kPa");
  });

  test("F alone shows its unit in its slot; Eval gives F with its σ; Home's F × 2 is G371's number", async ({ page }) => {
    const unit = await storeF(page);
    await tap(page, F);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u1"]);
    expect(await slotText(page, "u1")).toBe(unit);
    await flick(page, "enter", "up");
    await expect(result(page).locator(".value")).toHaveText("686.70 ± 0.70");
    await leave(page);
    // the control: Home reads F as G371 does, its number
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, [...F, "mul", "d2", "enter"]);
    await expect(lastResult(page)).toHaveAttribute("data-text", "1373.4");
  });

  test("the ids: 2·F·3 has u1 after the 2, u2 after the 3, u3 after F; F + F has one slot and one input", async ({ page }) => {
    const unit = await storeF(page);
    await tap(page, ["d2", "mul", ...F, "mul", "d3"]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u1", "u3", "u2"]);
    expect(await slotText(page, "u3")).toBe(unit);
    expect(await slotText(page, "u1")).toBe("");
    expect(await slotText(page, "u2")).toBe("");
    await leave(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, [...F, "add", ...F]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u1"]);
    await flick(page, "enter", "up");
    await expect(result(page).locator(".value")).toHaveText("1373.4 ± 1.4"); // one input (R115): 2 × 0.7, not √2 × 0.7
  });

  test("a row from before: F·2 kept {u1: m} while F had no unit; once F has one, the row shows m on the 2 and F's unit in u2", async ({ page }) => {
    await tap(page, ["d5", "shift", "emark", ...F, "enter"]); // 5 ▶ F: no unit
    await expect(done(page)).toHaveCount(1);
    await tap(page, [...F, "mul", "d2"]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u2", "u1"]); // R346 (the control rewritten): a name with no unit gets an empty slot, its id after the 2's
    await tap(page, ["enter", "d9"]); // past F's empty slot, m in the 2's
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "10");
    await leave(page);
    expect(await page.evaluate(() => window.n62.session.home.at(-1)?.units?.slots)).toEqual({ u1: { tokens: [{ unit: "m" }] } });
    await page.evaluate(() => window.n62.entry.clear());
    const unit = await storeF(page, true);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["up", "up", "up"]); // the store row, the 686.7 row, the F·2 row
    await unitsKey(page);
    expect(await page.evaluate(() => window.n62.unitView?.view.line)).toBe("F\\times2");
    expect(await ids(page)).toEqual(["u2", "u1"]);
    expect(await slotText(page, "u1")).toBe("m");
    expect(await slotText(page, "u2")).toBe(unit);
  });

  test("R346 (was R315f1): 3 m ▶ F, then 2^F × F: F's slot goes after the F outside the power, which the F in it reads too", async ({ page }) => {
    await tap(page, ["d3"]);
    await unitsKey(page);
    await tap(page, ["d9"]); // m
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-unit")).toHaveText("m");
    await tap(page, ["shift", "emark"]);
    await store(page).locator('[data-id="name:F"]').tap();
    await expect(store(page)).toBeHidden();
    await page.waitForFunction(() => window.n62.session.userNames.some((u) => u.name === "F" && u.unit !== undefined));
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["d2", "pow", ...F, "right", "mul", ...F]);
    await unitsKey(page);
    expect(await ids(page)).toEqual(["u1", "u2"]); // the 2's, then F's after the second F
    expect(await slotText(page, "u2")).toBe("m");
    await flick(page, "enter", "up");
    // 2 to the power 3 m: an exponent with a unit is refused, never read as 2³
    await expect(page.getByTestId("unit-message")).toBeVisible();
    await expect(result(page)).toHaveCount(0);
  });
});
