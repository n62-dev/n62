// SPDX-License-Identifier: GPL-3.0-or-later
// R63: the way back from the unit view (docs/04 4.3 "The way back", 2.8; docs/archive/r17-unit-result.md sections 2
// and 4), on the engine. A unit-view result is a Home history row that keeps its request (the line, its slots and end
// slot) and its Quantity summary, saved with the history; ▲ or a tap picks it as any row and puts R61's chip on the line:
// the number in the unit shown, the unit set apart, worth the chip's own value (σ too); Home has no units, so the row
// computed from it says the unit was dropped. The units key on a line with such a chip fills the slot after it with the
// chip's unit. Expected values: oracle (mpmath, tasks.yaml t04: 2π·0.025 = 0.1570796326794896619…, so 4π·0.025 =
// 0.3141592653589793238…) and derived (t10: 12.34·3.2 = 39.488, σ² = 1.548381 by G41, decisions.md R61).
import { expect, test, type Page } from "@playwright/test";
import { COPY, PASTE, entryValue, flick, open, openCopyAs, savePicker, savedText, tap, tapCounts, unitsKey } from "./helpers.ts";
import { DATA_VERSION } from "../src/state/storage.ts";

const result = (page: Page) => page.getByTestId("unit-result");
/** R349: → Check / ✕ Check, and whether the end slot is on. */
const check = (page: Page) => page.getByTestId("unit-check");
const checking = (page: Page) => page.evaluate(() => window.n62.unitView?.view.checking);
const chip = (page: Page, text: string) => page.getByTestId("unit-alt").filter({ hasText: new RegExp(`^${text}$`) });
const lastRow = (page: Page) => page.locator("article.item").last();
/** The view's slot as text: `m`, `m:m`, `m^2`, `` (empty). */
const slotText = (page: Page, id: string): Promise<string> =>
  page.evaluate((id) => {
    const s = window.n62.unitView?.view.model(id)?.slot;
    return (s?.tokens ?? []).map((t, i) => `${i === s?.per ? "/ " : ""}${t.prefix ? `${t.prefix}:` : ""}${t.unit}${t.power ? `^${t.power}` : ""}`).join(" ");
  }, id);
/** The chip table of the entry line, and the one result chip on it. */
const lineChip = (page: Page) =>
  page.evaluate(() => {
    const table = window.n62.entry.chips;
    const keys = Object.keys(table).filter((k) => k.startsWith("res:"));
    return keys.length === 1 ? table[keys[0] as string] : undefined;
  });
const leaveView = async (page: Page): Promise<void> => {
  await tap(page, ["esc"]);
  await page.waitForFunction(() => window.n62.unitView === undefined);
};

/** 2 × π × 2 5 in mm, evaluated, then the m alternative (t04 with the view). */
async function t04(page: Page): Promise<void> {
  await tap(page, ["d2", "mul"]);
  await flick(page, "d3", "up");
  await tap(page, ["mul", "d2", "d5"]);
  await unitsKey(page);
  await tap(page, ["enter", "d1", "d9"]);
  await flick(page, "enter", "up");
  await expect(page.getByTestId("unit-unit")).toHaveText("mm");
  // under load a tap can land while the row is still being drawn and do nothing: tap again until the result is in m
  await expect(async () => {
    if ((await result(page).getAttribute("data-unit")) !== "m") await chip(page, "m").tap({ timeout: 1000 });
    await expect(result(page)).toHaveAttribute("data-text", "0.157079632679", { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(page.getByTestId("unit-unit")).toHaveText("m");
}

/** (12.34 ± 0.05) m × (3.2 ± 0.1) m, ± on Shift + `,` (R71), evaluated: ≈ 39.5 ± 1.2 m². */
async function t10(page: Page): Promise<void> {
  await tap(page, ["d1", "d2", "dot", "d3", "d4", "shift", "comma", "d0", "dot", "d0", "d5"]);
  await tap(page, ["mul", "d3", "dot", "d2", "shift", "comma", "d0", "dot", "d1"]);
  await unitsKey(page);
  await tap(page, ["d9", "enter", "d9"]);
  await flick(page, "enter", "up");
  await expect(result(page).locator(".value")).toHaveText("39.5 ± 1.2");
}

/** The note of a dropped unit on a Home row (R1008f1). */
const HOME_NOTE = "unit dropped: Home has no units";
/** R1008f1: from Units, the last row's number into Home (▲ picks it, ☰ › 6), onto an empty line: Home's still holds the
 *  formula typed there before the units key (R1008), so it is cleared first. */
async function toHome(page: Page): Promise<void> {
  await tap(page, ["@home"]);
  await page.waitForFunction(() => window.n62.session.view === "home");
  await page.evaluate(() => window.n62.entry.clear());
  await page.evaluate(() => window.n62.session.setView("units"));
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["up", "@menu", "d6"]);
  await page.waitForFunction(() => window.n62.session.view === "home");
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{\d+\}/);
}

/** Pick the last history row with ▲ on an empty line and put its result on the line (Enter). */
async function pickLast(page: Page): Promise<void> {
  await page.evaluate(() => window.n62.entry.clear());
  await tap(page, ["up", "enter"]);
  await expect.poll(() => entryValue(page)).toMatch(/^\\res\{\d+\}/);
}

// R512: a dead hardware key in the unit view is a press (docs/04 5.2), as on the entry line (tasks.spec.ts, R107f1); a held key counts once
test.describe("a dead hardware key in the unit view counts (R512)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });
  /** The press count once the counter's lazy chunk is in (R320: until then `counts` reads 0 and the presses wait in the front; under load the
   *  first read came before the chunk and $ on Home's line read 0, run 2126); tapCounts waits for it. */
  const pressed = (page: Page): Promise<number> => tapCounts(page).then((c) => c.presses);
  /** A hardware key on the open view; `repeat`: a second keydown before the keyup, an auto-repeat. */
  const press = async (page: Page, key: string, repeat = false): Promise<void> => {
    await page.keyboard.down(key);
    if (repeat) await page.keyboard.down(key);
    await page.keyboard.up(key);
  };

  /** The unit view open on a 5, and the counter's value then. */
  const inView = async (page: Page): Promise<number> => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    return pressed(page);
  };

  test("$ (no keypad key) counts 1 and its repeat 0", async ({ page }) => {
    const base = await inView(page);
    await press(page, "$");
    expect(await pressed(page), "$ in the unit view").toBe(base + 1);
    await press(page, "$", true);
    expect(await pressed(page), "$ held: the first down counts 1, the repeat 0").toBe(base + 2);
  });

  test("Ctrl+Q (a chord the table does not hold) counts 1", async ({ page }) => {
    const base = await inView(page);
    await page.keyboard.down("Control");
    await press(page, "q");
    await page.keyboard.up("Control");
    expect(await pressed(page), "Ctrl+Q in the unit view").toBe(base + 1);
  });

  test("controls: a digit counts 1 in the unit view, and $ on Home's line counts 1", async ({ page }) => {
    await page.locator("math-field").focus();
    const home = await pressed(page);
    await press(page, "$");
    expect(await pressed(page), "$ on Home's line").toBe(home + 1);
    await page.evaluate(() => window.n62.entry.clear());
    const base = await inView(page);
    await press(page, "4");
    expect(await pressed(page), "a digit in the unit view").toBe(base + 1);
  });
});

test.describe("the way back from the unit view (R63)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("2π·25 mm, tap m, pick the row: the row reads 0.157079632679 m, the chip 0.157079632679 with m set apart, and chip × 2 is ≈ 0.314159265359, unit dropped, in Units and in Home", async ({ page }) => {
    await t04(page);
    // one row for this visit of the view, holding its last result (the m alternative), its line, slots and summary
    const row = await page.evaluate(() => {
      const r = window.n62.session.units.at(-1);
      return r && { latex: r.latex, status: r.status, unit: r.units?.unit, dim: r.units?.dim, slots: Object.keys(r.units?.slots ?? {}).sort() };
    });
    expect(row).toEqual({ latex: "2\\times\\pi\\times25", status: "done", unit: "m", dim: "m1", slots: ["end", "u2"] });
    await expect(page.locator("article.item")).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "0.157079632679 m");
    await expect(lastRow(page).getByTestId("mark")).toHaveText("≈");
    expect(await lastRow(page).locator(".out .math").getAttribute("data-latex")).toContain("\\text{m}");
    await leaveView(page);
    await pickLast(page);
    const line = await entryValue(page);
    // the chip is drawn as the number shown, the unit after it smaller, muted and upright (set apart)
    expect(line).toMatch(/^\\res\{\d+\}\{0\.157079632679\\htmlStyle\{color:var\(--muted\);font-size:smaller\}\{\\,\\text\{m\}\}\}$/);
    // its value: R61's quantityChip, the exact number in the unit shown with its unit as label and slot
    expect(await lineChip(page)).toEqual({ value: "1/20*pi", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } });
    await tap(page, ["mul", "d2", "enter", "enter"]); // R1009: the boxes (the chip's holds its m), then on the last it calculates
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "0.314159265359 m");
    await expect(lastRow(page).getByTestId("mark")).toHaveText("≈");
    // Ans after a unit result is the same chip
    await page.evaluate(() => window.n62.session.units.splice(-1, 1));
    const ans = await page.evaluate(() => window.n62.session.lastChip("units")); // (R1008: both rows are Units')
    expect(ans).toEqual({ value: "1/20*pi", exact: true, unit: { text: "m", dim: "m1", slot: { tokens: [{ unit: "m" }] } } });
    // the number into Home: the same chip on Home's line, and Home's row says its own words
    await toHome(page);
    expect(await lineChip(page)).toEqual(ans);
    await tap(page, ["mul", "d2", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.home.length)).toBe(1);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "0.314159265359");
    await expect(lastRow(page).getByTestId("mark")).toHaveText("≈");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
  });

  test("after a unit result, 1 + 1 in Home gets no unit-dropped note, nor does Home's own Ans × 2; in Units, Ans × 2 keeps the m (R1010)", async ({ page }) => {
    await t04(page);
    await leaveView(page);
    // the unit row is Units' last result: × on an empty line starts with Ans (docs/04 2.8), which is its chip
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["mul", "d2", "enter", "enter"]); // (R1009: the 2's box, then Eval; R1010: Ans's box holds its m)
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "0.314159265359 m");
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await tap(page, ["@home"]);
    await page.waitForFunction(() => window.n62.session.view === "home");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["d1", "add", "d1", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "2");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["mul", "d2", "enter"]); // Home's Ans is Home's own 2 (R1008)
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "4");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
  });

  // G782 (G369): a chip in one ratio unit is its pure number in Home (derived: 0.0042 = 0.42 %, 0.42 % × 100 = 0.42)
  test("0.0042 ▶ % is 0.42 %; its chip × 100 in Home is 0.42 with no unit-dropped note; Ans × 100 in Units is 42 % (R1010)", async ({ page }) => {
    const find = page.getByTestId("find");
    await tap(page, ["d0", "dot", "d0", "d0", "d4", "d2"]);
    await unitsKey(page);
    await page.getByTestId("unit-check").tap(); // → Check: the end slot (R349)
    await expect.poll(() => page.evaluate(() => window.n62.unitView?.view.checking)).toBe(true);
    await tap(page, ["math"]); // Find on units
    await expect(find).toBeVisible();
    await find.locator('[role^="menuitem"][data-id="ucat:Ratio"]').tap();
    await find.locator('[role^="menuitem"][data-id="unit:percent"]').tap();
    await expect(find).toBeHidden();
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "0.42");
    await expect(result(page)).toHaveAttribute("data-unit", "%");
    await leaveView(page);
    // in Units, × on an empty line starts with Ans, the row's chip, its % in its box (R1010): 0.42 % × 100 = 42 %
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["mul", "d1", "d0", "d0", "enter", "enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "42");
    await expect(result(page)).toHaveAttribute("data-unit", "%");
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await leaveView(page);
    await page.evaluate(() => window.n62.session.units.splice(-1, 1)); // (the % row is the one the number into Home takes)
    await toHome(page);
    // the chip shows 0.42 with % set apart, and keeps its unit (its value as shown, R61)
    expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{0\.42\\htmlStyle\{[^}]*\}\{\\,\\text\{\\%\}\}\}$/);
    expect(await lineChip(page)).toEqual({ value: "21/50", exact: true, unit: { text: "%", dim: "", slot: { tokens: [{ unit: "percent" }] } } });
    await tap(page, ["mul", "d1", "d0", "d0", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.home.length)).toBe(1);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "0.42");
    await expect(lastRow(page).getByTestId("mark")).toHaveText("=");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
  });

  // G782f1: in the unit view the slot after the % chip starts with %, so G369 drops it beside m (derived: 0.42 % × 200 m =
  // 0.0042 × 200 m = 0.84 m; with the slot empty, as before, the chip went in as 0.42 and gave 84 m)
  test("0.0042 ▶ %, its chip × 200 with m in the unit view is 0.84 m: the chip's slot starts with %", async ({ page }) => {
    const find = page.getByTestId("find");
    await tap(page, ["d0", "dot", "d0", "d0", "d4", "d2"]);
    await unitsKey(page);
    await check(page).tap();
    await expect.poll(() => checking(page)).toBe(true);
    await tap(page, ["math"]);
    await expect(find).toBeVisible();
    await find.locator('[role^="menuitem"][data-id="ucat:Ratio"]').tap();
    await find.locator('[role^="menuitem"][data-id="unit:percent"]').tap();
    await expect(find).toBeHidden();
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-unit", "%");
    await leaveView(page);
    await pickLast(page);
    await tap(page, ["mul", "d2", "d0", "d0"]);
    await unitsKey(page);
    expect(await checking(page)).toBe(false);
    expect(await slotText(page, "u1")).toBe("percent");
    expect(await slotText(page, "u2")).toBe("");
    await tap(page, ["enter", "d9"]); // the 200's slot: m
    expect(await slotText(page, "u2")).toBe("m");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "0.84");
    await expect(page.getByTestId("unit-unit")).toHaveText("m");
  });

  test("R121: 4700 ▶ R, then R × 2 with A shows = 9400 A with the note R has no unit, in the view and in its Home row (derived)", async ({ page }) => {
    await tap(page, ["d4", "d7", "d0", "d0", "shift", "emark", "alpha", "d8", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["alpha", "d8", "mul", "d2"]);
    await unitsKey(page);
    await tap(page, ["enter", "sin"]); // (R346: past R's own slot, left empty, A in the 2's)
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "9400");
    await expect(page.getByTestId("unit-unit")).toHaveText("A");
    const note = page.getByTestId("unit-view").getByTestId("unit-names");
    await expect(note).toHaveText("R has no unit: a Home value");
    await expect(note).toHaveClass("note");
    await leaveView(page);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "9400 A");
    await expect(lastRow(page).getByTestId("unit-names")).toHaveText("R has no unit: a Home value");
    // the stored row of a line without a name (t04) has none
    await page.evaluate(() => window.n62.entry.clear());
    await t04(page);
    await leaveView(page);
    await expect(lastRow(page).getByTestId("unit-names")).toHaveCount(0);
  });

  // R349 (owner, 2026-11-16): no end slot until → Check is tapped; Enter in the last slot evaluates in the result's own
  // unit. c67's keys (→ Check, lb), derived 5/0.45359237 = 11.0231131092; 72 km/h = 20 m/s (1 km/h = 5/18 m/s, derived)
  test("5 kg: Enter in the last slot evaluates, = 5 kg; → Check brings the end slot with its reading, lb gives c67's ≈ 11.0231131092 lb", async ({ page }) => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    await expect(check(page)).toHaveText("→ Check");
    expect(await page.evaluate(() => window.n62.unitView?.view.ids)).toEqual(["u1"]);
    expect(await page.evaluate(() => window.n62.unitView?.field.value)).not.toContain("\\to");
    await tap(page, ["d4", "d6"]);
    await expect(page.getByTestId("unit-reading")).toHaveText("kilogram");
    await tap(page, ["enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "5");
    await expect(page.getByTestId("unit-unit")).toHaveText("kg");
    await expect(page.getByTestId("unit-mark")).toHaveText("=");
    await check(page).tap();
    expect(await checking(page)).toBe(true);
    expect(await page.evaluate(() => window.n62.unitView?.view.activeId)).toBe("end");
    expect(await page.evaluate(() => window.n62.unitView?.field.getPromptValue("u1"))).toContain("\\mathrm{kg}"); // drawn again
    await expect(check(page)).toHaveText("✕ Check");
    await expect(page.getByTestId("unit-reading")).toHaveText("Check against a unit: the result is converted to it, or refused if it does not fit");
    await flick(page, "d6", "up");
    await expect(page.getByTestId("unit-reading")).toHaveText("pound");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "11.0231131092");
    await expect(page.getByTestId("unit-unit")).toHaveText("lb");
  });

  test("✕ Check takes the end slot off, and so does ⌫ in it once empty; the slots before keep their units", async ({ page }) => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    await tap(page, ["d4", "d6"]);
    await check(page).tap();
    await flick(page, "d6", "up");
    await check(page).tap();
    expect(await checking(page)).toBe(false);
    await expect(check(page)).toHaveText("→ Check");
    expect(await page.evaluate(() => window.n62.unitView?.view.activeId)).toBe("u1");
    expect(await slotText(page, "u1")).toBe("k:g");
    await check(page).tap();
    expect(await slotText(page, "end")).toBe(""); // on again: empty
    await tap(page, ["bksp"]);
    expect(await checking(page)).toBe(false);
    expect(await page.evaluate(() => window.n62.unitView?.view.ids)).toEqual(["u1"]);
    expect(await page.evaluate(() => window.n62.unitView?.field.value)).not.toContain("\\to");
  });

  test("72 km/h: Eval gives 72 km/h; → Check, m/s, Eval gives = 20 m/s", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "div"]);
    await flick(page, "d3", "up");
    await tap(page, ["enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "72");
    await expect(result(page)).toHaveAttribute("data-unit", "km/h");
    await check(page).tap();
    await tap(page, ["d9", "div", "d3"]);
    await tap(page, ["enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "20");
    await expect(result(page)).toHaveAttribute("data-unit", "m/s");
    await expect(page.getByTestId("unit-mark")).toHaveText("=");
  });

  test("a row saved with an end slot (lb) opens with it on and filled; a relaunch keeps it in Units' list; one without, off", async ({ page }) => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    await tap(page, ["d4", "d6"]);
    await check(page).tap();
    await flick(page, "d6", "up");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-unit", "lb");
    await leaveView(page);
    const reopen = async (): Promise<void> => {
      await page.evaluate(() => window.n62.entry.clear());
      await tap(page, ["up"]);
      await unitsKey(page);
      expect(await checking(page)).toBe(true);
      await expect(check(page)).toHaveText("✕ Check");
      expect(await slotText(page, "u1")).toBe("k:g");
      expect(await slotText(page, "end")).toBe("lb");
      expect(await page.evaluate(() => window.n62.unitView?.field.getPromptValue("end"))).toContain("lb");
    };
    await reopen();
    await leaveView(page);
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous
    await page.reload();
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    // R1007: the row is in Units' list now, its slots kept; R1008: the relaunch comes back to Units, which draws it
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    const slots = await page.evaluate(() => window.n62.session.units.map((r) => JSON.stringify(r.units?.slots)));
    expect(slots).toHaveLength(1);
    expect(slots[0]).toMatch(/"end":.*"lb"/);
    await page.evaluate(() => window.n62.entry.ready);
    // a row without one (7 kg, Enter) opens without it (a new line: "5" keeps its slots, lb too)
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["d7"]);
    await unitsKey(page);
    await tap(page, ["d4", "d6", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "kg");
    await leaveView(page);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["up"]);
    await unitsKey(page);
    expect(await checking(page)).toBe(false);
    expect(await slotText(page, "u1")).toBe("k:g");
  });

  test("the units key on chip × 2 fills the slot after the chip with m; the 2 keeps its own empty slot", async ({ page }) => {
    await t04(page);
    await leaveView(page);
    await pickLast(page);
    await tap(page, ["mul", "d2"]);
    await unitsKey(page);
    expect(await slotText(page, "u1")).toBe("m");
    expect(await slotText(page, "u2")).toBe("");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "0.314159265359");
    await expect(page.getByTestId("unit-unit")).toHaveText("m");
  });

  // Fix round 2 (run 466): a unit row whose chip is missing (σ with no chip text, or a stored chip that fails its check)
  // goes on the line as Home's number alone, never with its ± σ or unit LaTeX
  test("t10's row with no chip: ▲ Enter puts 39.488 alone on the line", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await page.evaluate(() => {
      const u = window.n62.session.units.at(-1)?.units;
      if (u) delete u.chip;
    });
    expect(await page.evaluate(() => window.n62.session.chipFor(window.n62.session.units.at(-1)!))).toBeUndefined();
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["up", "enter"]);
    await expect.poll(() => entryValue(page)).toBe("39.488");
  });

  test("t10's row: chip × 2 is never = and carries uncDigits; the chip keeps σ in m²", async ({ page }) => {
    await t10(page);
    await expect(lastRow(page).getByTestId("mark")).toHaveText("≈");
    await leaveView(page);
    await pickLast(page);
    expect(await lineChip(page)).toEqual({
      value: "4936/125",
      exact: false,
      reliableDigits: null,
      unc: "sqrt(1548381)/1000",
      unit: { text: "m²", dim: "m2", slot: { tokens: [{ unit: "m", power: "2" }] } },
    });
    await page.evaluate(() => window.n62.entry.clear());
    await toHome(page); // (R1009: Units' Enter keeps the unit; Home computes the number)
    await tap(page, ["mul", "d2", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "78.976");
    await expect(lastRow(page).getByTestId("mark")).not.toHaveText("=");
    const facts = await page.evaluate(() => window.n62.session.home.at(-1)?.facts);
    expect(facts?.exact).toBe(false);
    // σ = 2·1.244339583875… = 2.48867916775…, its first digit at 10⁰: one digit of 78.976 lies before it (constUnc.ts
    // uncDigitsOf, derived: exp 1 − exp 0)
    expect(facts?.uncDigits).toBe(1);
  });

  test("G371: t10's row, its chip ▶ F: the definitions log's F holds the chip's unit and its σ, stamped with the store's version", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await pickLast(page);
    const unit = (await lineChip(page))?.unit;
    expect(unit).toEqual({ text: "m²", dim: "m2", slot: { tokens: [{ unit: "m", power: "2" }] } });
    await tap(page, ["shift", "emark", "alpha", "pow", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    // the definitions log as stored (state/storage.ts): `{ "@n62": version, value: DefEntry[] }`
    const stored = async () =>
      page.evaluate(
        () =>
          new Promise<{ v: number; F?: { unit?: unknown; facts?: { uncSigma?: string; uncDigits?: number } } }>((resolve, reject) => {
            const req = indexedDB.open("n62", 1);
            req.onerror = () => reject(req.error);
            req.onsuccess = () => {
              const get = req.result.transaction("kv", "readonly").objectStore("kv").get("defs");
              get.onerror = () => reject(get.error);
              get.onsuccess = () => {
                const rec = get.result as { "@n62": number; value: { name: string; unit?: unknown; facts?: { uncSigma?: string; uncDigits?: number } }[] } | undefined;
                resolve({ v: rec?.["@n62"] ?? -1, F: rec?.value.find((e) => e.name === "F") });
              };
            };
          }),
      );
    await expect.poll(async () => (await stored()).F?.unit, { timeout: 5000 }).toEqual(unit);
    const { v, F } = await stored();
    expect(v).toBe(DATA_VERSION); // today's stamp, not a literal (G371 stepped it)
    // σ = sqrt(1548381)/1000 m² = 1.24433958… (the chip's, derived: tasks.yaml t10, G41), its first digit at 10⁰: one digit
    // of 39.488 lies before it (constUnc.ts uncDigitsOf, derived: exp 1 − exp 0)
    expect(Number(F?.facts?.uncSigma).toPrecision(6)).toBe("1.24434");
    expect(F?.facts?.uncDigits).toBe(1);
  });

  test("a relaunch keeps the row in Units' list (R1007), with its slots and its chip's facts", async ({ page }) => {
    await t04(page);
    await leaveView(page);
    const before = await page.evaluate(() => window.n62.session.chipFor(window.n62.session.units.at(-1)!));
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous
    await page.reload();
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    // R1007: Home holds no unit row; Units' list does, with its chip as before; R1008: the relaunch comes back to Units, which draws it
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    const back = await page.evaluate(() => {
      const s = window.n62.session;
      const row = s.units.at(-1)!;
      return { n: s.units.length, text: s.display(row).text, chip: s.chipFor(row), slots: Object.keys(row.units?.slots ?? {}).sort() };
    });
    expect(back).toEqual({ n: 1, text: "0.157079632679 m", chip: before, slots: ["end", "u2"] });
  });

  // Fix round 1 (run 459): only the picked row seeds the slots. The same line typed again after a relaunch is a new
  // request: its slots start empty, so k m ÷ h gives 72 km/h, not km/h written after the stored km/h (1/s², unitresult.spec).
  test("after a relaunch, the units key on the same line typed again starts with empty slots", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "div"]);
    await flick(page, "d3", "up");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-unit", "km/h");
    await leaveView(page);
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous
    await page.reload();
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.waitForFunction(() => window.n62.session.units.length === 1); // the stored unit row is back (in Units' list, R1007) before the key
    await page.evaluate(() => window.n62.entry.ready);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    expect(await slotText(page, "u1")).toBe("");
    expect(await slotText(page, "end")).toBe("");
    await tap(page, ["d4", "d9", "div"]);
    await flick(page, "d3", "up");
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "72");
    await expect(result(page)).toHaveAttribute("data-unit", "km/h");
  });
});

// G392: a Home row that reads a name stored with a unit (G371) says the unit was dropped, as a row with the chip does.
// Expected values derived: F holds t10's 39.488 (m²), so F × 2 is 78.976; A:=5 gives A + 3 = 8.
test.describe("a Home row that reads a name stored with a unit (G392)", () => {
  test.beforeEach(async ({ page }) => {
    await savePicker(page, "fake");
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });
  const ready = async (page: Page): Promise<void> => {
    await page.waitForFunction(() => window.n62?.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.entry.ready);
    await page.evaluate(() => window.n62.entry.clear());
  };
  /** t10's row, its number into Home, its chip ▶ F there (G371's path): Home's store row has the chip on its line, so the note. */
  async function storeF(page: Page): Promise<void> {
    await t10(page);
    await leaveView(page);
    await toHome(page);
    await tap(page, ["shift", "emark", "alpha", "pow", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.home.length)).toBe(1);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
  }
  const timesTwo = async (page: Page, done: number): Promise<void> => {
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["alpha", "pow", "mul", "d2", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.home.length)).toBe(done);
    await expect(page.locator('[data-status="done"]')).toHaveCount(done);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "78.976");
  };

  test("chip ▶ F, then F × 2: 78.976 with the note, and the work report carries it", async ({ page }) => {
    await storeF(page);
    await timesTwo(page, 2);
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
    await tap(page, ["@menu", "d4"]);
    await expect(page.getByTestId("sheet-title")).toHaveText(/› Export$/);
    await tap(page, ["d1"]);
    await expect(page.getByTestId("notice")).toHaveText("Work report saved");
    const text = (await savedText(page))?.text ?? "";
    const step2 = text.slice(text.lastIndexOf("\n## Step 2\n"));
    expect(step2).toContain("- Value: `78.976`");
    expect(step2).toContain(`- Note: ${HOME_NOTE}`);
  });

  test("after a relaunch: the F × 2 row keeps its note, and F × 2 typed again gets it", async ({ page }) => {
    await storeF(page);
    await timesTwo(page, 2);
    await page.waitForTimeout(800); // the store write is debounced (400 ms) and asynchronous
    await page.reload();
    await ready(page);
    await expect(page.locator('[data-status="done"]')).toHaveCount(2); // (R1008: the relaunch comes back to Home; t10's row is Units')
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
    await timesTwo(page, 3);
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
  });

  test("a CAS row that reads F (G874): F × 2 is 78.976 with the note", async ({ page }) => {
    await storeF(page);
    await tap(page, ["@cas"]);
    await page.waitForFunction(() => window.n62.session.view === "cas");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["shift", "alpha", "pow", "mul", "d2", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.cas.length)).toBe(1);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "78.976");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveText(HOME_NOTE);
  });

  test("control: a name stored from a plain number (A:=5), A + 3 is 8 with no note", async ({ page }) => {
    await tap(page, ["d5", "shift", "emark", "alpha", "vars", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["alpha", "vars", "add", "d3", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(2);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "8");
    await expect(lastRow(page).getByTestId("unit-dropped")).toHaveCount(0);
  });
});

// R63f1: Copy as shown (and R269 Copy) gives the row as drawn, ± σ and the unit too (the clipboard is one for the whole browser)
test.describe("Copy as shown on a unit row (R63f1)", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.describe.configure({ mode: "serial" });
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("t10's row reads 39.488 ± 1.2 m², and Menu → Copy › As shown copies that", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "39.488 ± 1.2 m²");
    await lastRow(page).locator(".result").tap(); // a first tap picks the row: its bar, Copy › (R830: ☰ has no Copy row)
    await openCopyAs(page);
    await expect(page.getByTestId("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: /^\d As shown$/ }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("39.488 ± 1.2 m²");
  });

  // R269: ☰ → Copy gives the value, ± σ and the unit (docs/04 2.6), never the number alone (R278: the Copy key is gone)
  test("☰ → Copy on t10's row copies 39.488 ± 1.2 m², as Copy as shown", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await tap(page, COPY);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("39.488 ± 1.2 m²");
  });

  // R325 (docs/04 2.6, P5): Paste reads that text back as R61's chip, σ and unit with it, its unit matched to Find ids, so
  // the units key fills the slot after it as a picked row's chip does. Expected: the copied text itself, and cm² derived
  // (×10⁴: 39.488 m² = 394880 cm², σ 1.2 m² = 12000 cm²)
  test("☰ → Copy on t10's row, then ☰ → Paste: one chip 39.488 ± 1.2 m²; Enter gives 39.488 with σ 1.2; the units key fills m², → cm² is 394880, σ 12000", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await tap(page, COPY);
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("39.488 ± 1.2 m²");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, PASTE);
    await expect.poll(() => lineChip(page)).toEqual({
      value: "39.488",
      exact: false,
      reliableDigits: null,
      unc: "1.2",
      unit: { text: "m²", dim: "m2", slot: { tokens: [{ unit: "m", power: "2" }] } },
    });
    // the line holds the one chip, drawn as a picked unit row's: the number, ± σ, the unit set apart
    expect(await entryValue(page)).toMatch(/^\\res\{\d+\}\{39\.488\\pm1\.2\\htmlStyle\{color:var\(--muted\);font-size:smaller\}\{\\,\\text\{m²\}\}\}$/);
    // the units key: the slot after the chip starts with its unit; the end slot c m x² gives the value in cm²
    await unitsKey(page);
    expect(await slotText(page, "u1")).toBe("m^2");
    await check(page).tap(); // R349: → Check brings the end slot
    await tap(page, ["d5", "d9", "sq"]);
    expect(await slotText(page, "end")).toBe("c:m^2");
    await flick(page, "enter", "up");
    await expect(page.getByTestId("unit-unit")).toHaveText("cm²");
    await expect(result(page)).toHaveAttribute("data-text", "394880");
    // (drawn to σ's digits, as t10's 39.5 ± 1.2: 394880 at the thousands of σ 12000)
    await expect(result(page).locator(".value")).toHaveText("395 000 ± 12 000");
    await leaveView(page);
    // Enter on the pasted chip alone (Home: the unit dropped): 39.488, never =, with the chip's σ 1.2
    await tap(page, ["@home"]);
    await page.waitForFunction(() => window.n62.session.view === "home");
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, PASTE);
    await expect.poll(() => lineChip(page)).toBeDefined();
    await tap(page, ["enter"]);
    await expect(lastRow(page).locator(".result")).toHaveAttribute("data-text", "39.488");
    await expect(lastRow(page).getByTestId("mark")).not.toHaveText("=");
    const facts = await page.evaluate(() => window.n62.session.home.at(-1)?.facts);
    expect(facts?.exact).toBe(false);
    expect(Number(facts?.uncSigma)).toBe(1.2);
  });

  // R325: a unit the catalogue lacks is refused, named; a value with σ and no unit stays "not a number"
  test("☰ → Paste of 20 m/zz says the unit is not found; 1.5 ± 0.2 is not a number; the line stays empty", async ({ page }) => {
    await page.evaluate(() => navigator.clipboard.writeText("20 m/zz"));
    await tap(page, PASTE);
    await expect(page.getByTestId("notice")).toHaveText("Paste: unit m/zz not found");
    await page.evaluate(() => navigator.clipboard.writeText("1.5 ± 0.2"));
    await tap(page, PASTE);
    await expect(page.getByTestId("notice")).toHaveText("Paste: not a number");
    expect(await entryValue(page)).toBe("");
  });

  // R63f2: Share session writes the request with its units and the value with σ and unit, never the plain line with
  // the number in the result's unit (2×π×25 ≈ 0.157…, a silent wrong statement)
  test("Menu → Share session on t10's row: the request with its units, the value ending ± 1.2 m²", async ({ page }) => {
    await t10(page);
    await leaveView(page);
    await tap(page, ["@menu"]);
    await expect(page.getByTestId("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: /^\d Share session$/ }).click();
    await expect(page.getByTestId("notice")).toHaveText("This device cannot share: copied instead");
    const text = await page.evaluate(() => navigator.clipboard.readText());
    expect(text).toBe("12.34±0.05 m×3.2±0.1 m ≈ 39.488 ± 1.2 m²");
  });
});
