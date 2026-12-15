// SPDX-License-Identifier: GPL-3.0-or-later
// R62: the unit view's result drawn (docs/04 4.3 "Result", docs/archive/r17-unit-result.md 0.3, the mockup
// `docs/mockups/unit-result.html` at `b1c44ee4`), on the engine: the value line (mark, value, unit, dimension), σ with
// its ⚠ before σ and the why-line, a note under a value that stays, a refusal with no row, and the alternatives row
// picked by touch (a tap on a chip) and by keys (▼ ◀ ▶ Enter, Esc leaves). A pick writes the unit into the end slot and
// evaluates again.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { flick, open, openCopyAs, tap, tapCounts, tapTwice, unitsKey } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const mark = (page: Page) => page.getByTestId("unit-mark");
const chips = (page: Page) => page.getByTestId("unit-alt");
const chip = (page: Page, text: string) => chips(page).filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`) });
const texts = (page: Page): Promise<string[]> => chips(page).allTextContents();
const endSlot = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const s = window.n62.unitView?.view.model("end")?.slot;
    return (s?.tokens ?? []).map((t, i) => `${i === s?.per ? "/ " : ""}${t.prefix ?? ""}${t.unit}${t.power ? `^${t.power}` : ""}`).join(" ");
  });

/** R159: the result row is settled: the value drawn, the chips built and fitted to the width (`data-fit`, set once the panel
 *  has measured them; a later draw of the same result keeps these elements). A tap waits on this state, not on time. */
const settled = async (page: Page): Promise<void> => {
  await expect(result(page)).toBeVisible();
  await expect(page.getByTestId("unit-alts")).toHaveAttribute("data-fit", /^\d+$/);
};

/** R159: the press of a finger on `target` as the browser reports it, without the click it makes from it: what Chromium
 *  under load now and then handed the page and nothing more (pointerdown, touchstart, pointerup, touchend). */
const pressWithoutClick = (target: Locator): Promise<void> =>
  target.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: "touch", isPrimary: true, button: 0, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    b.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
    b.dispatchEvent(new PointerEvent("pointerup", { ...init, buttons: 0 }));
  });

/** A key plan step: a key id, or ↑id for a flick up. */
async function plan(page: Page, steps: string): Promise<void> {
  for (const s of steps.split(" ")) {
    if (s.startsWith("↑")) await flick(page, s.slice(1), "up");
    else await tap(page, [s]);
  }
}

test.describe("the unit result view (R62)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  /** 72 km/h, evaluated at once: the typed unit is kept (G25). */
  async function kmh(page: Page): Promise<void> {
    await plan(page, "d7 d2");
    await unitsKey(page);
    await plan(page, "d4 d9 div ↑d3 ↑enter");
    await settled(page);
  }

  test("72 km/h shows = 72 km/h and L·T⁻¹; the row has m/s and More…, not km/h; a tap on m/s shows = 20 m/s in the end slot", async ({ page }) => {
    await kmh(page);
    await expect(mark(page)).toHaveText("=");
    await expect(result(page).locator(".value")).toHaveText("72");
    await expect(page.getByTestId("unit-unit")).toHaveText("km/h");
    await expect(page.getByTestId("unit-dim")).toHaveText("L·T⁻¹");
    const row = await texts(page);
    expect(row).toContain("m/s");
    expect(row).not.toContain("km/h");
    await expect(page.getByTestId("unit-more")).toHaveText("More…");
    await chip(page, "m/s").tap();
    await expect(result(page)).toHaveAttribute("data-text", "20");
    await expect(result(page)).toHaveAttribute("data-unit", "m/s");
    await expect(mark(page)).toHaveText("=");
    expect(await endSlot(page)).toBe("m / s");
    expect(await page.evaluate(() => window.n62.unitView?.field.getPromptValue("end"))).toContain("\\mathrm{m}");
  });

  // R159: a tap that the browser reports as pointerdown and pointerup but never as a click (Chromium under load, about
  // once in 500 runs: a chip or More… unchanged, no request pending) still picks, since a pick is made on pointerup.
  test("a press of a chip or More… that makes no click still picks (R159)", async ({ page }) => {
    await kmh(page);
    await page.evaluate(() => {
      const w = window as unknown as { clicks: number };
      w.clicks = 0;
      document.addEventListener("click", () => void (w.clicks += 1), true);
    });
    await pressWithoutClick(chip(page, "m/s"));
    await expect(result(page)).toHaveAttribute("data-unit", "m/s");
    expect(await page.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(0);
    await settled(page);
    await pressWithoutClick(page.getByTestId("unit-more"));
    await expect(page.getByTestId("find")).toBeVisible();
  });

  // R159f1: the pick runs on pointerup, so the click the browser still makes would land on what the pick opened (Opus pass 101
  // logged a tap on More… sending its click to the Find sheet just drawn, 6 of 6); touchend's preventDefault stops it.
  test("a real tap on More… makes no click on the Find sheet, and Find stays open (R159f1)", async ({ page }) => {
    await kmh(page);
    await page.evaluate(() => {
      const w = window as unknown as { clicked: string[] };
      w.clicked = [];
      document.addEventListener("click", (e) => void w.clicked.push((e.target as HTMLElement).dataset["testid"] ?? (e.target as HTMLElement).tagName), true);
    });
    await page.getByTestId("unit-more").tap();
    await expect(page.getByTestId("find")).toBeVisible();
    await page.waitForTimeout(300); // (a click, if the browser makes one, comes within the tap's own task or the next frame)
    expect(await page.evaluate(() => (window as unknown as { clicked: string[] }).clicked)).toEqual([]);
    await expect(page.getByTestId("find")).toBeVisible();
  });

  // R159f2: a finger of radius 16 that lands 2 px beside the chip (the chip is 24 px high) reaches it as pointerdown and pointerup,
  // but the point is not on it, so the pick on pointerup does not run; the click the browser makes then picks (Opus pass 102:
  // the result stayed km/h and the press counter still added one). The press counter counts a touch once, from the click or from
  // a cancelled touchend, so it cannot see a second pick; the clicks of the page can: a click is the only way to a pick besides
  // pointerup. A centre tap: the pick on pointerup cancels the touchend, so no click, one pick. A tap 2 px below: no pick on
  // pointerup, so exactly one click, and that click picks.
  const countClicks = (page: Page): Promise<void> =>
    page.evaluate(() => {
      const w = window as unknown as { clicks: number };
      w.clicks = 0;
      document.addEventListener("click", () => void (w.clicks += 1), true);
    });
  const clicks = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { clicks: number }).clicks);
  const presses = (page: Page): Promise<number> => tapCounts(page).then((c) => c.presses);
  /** A finger of radius 16 down and up at `y(height)` below the chip's top and its centre's x, through CDP. The chip's box is read
   *  once it has stopped moving (the row's layout shifts a few px after it is drawn), so the point is where the chip is. */
  const touchAt = async (page: Page, target: Locator, y: (height: number) => number): Promise<void> => {
    let box = await target.boundingBox();
    for (let n = 0; n < 40; n++) {
      await page.waitForTimeout(50);
      const next = await target.boundingBox();
      const same = box !== null && next !== null && box.x === next.x && box.y === next.y && box.width === next.width && box.height === next.height;
      box = next;
      if (same && n >= 3) break;
    }
    if (!box) throw new Error("the chip is not visible");
    const at = [{ x: Math.round(box.x + box.width / 2), y: Math.round(box.y + y(box.height)), id: 1, radiusX: 16, radiusY: 16 }];
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
  };

  test("a real touch of radius 16 at the centre of the m/s chip picks it once and counts one press (R159f2)", async ({ page }) => {
    await kmh(page);
    const before = await presses(page);
    await countClicks(page);
    const target = chip(page, "m/s");
    await touchAt(page, target, (h) => h / 2);
    await expect(result(page)).toHaveAttribute("data-unit", "m/s");
    await page.waitForTimeout(300); // (a click, if the browser makes one, comes within the tap's own task or the next frame)
    expect(await clicks(page)).toBe(0);
    expect(await presses(page)).toBe(before + 1);
  });

  test("a real touch of radius 16 at 2 px below the m/s chip picks it and counts one press (R159f2)", async ({ page }) => {
    await kmh(page);
    const before = await presses(page);
    await countClicks(page);
    const target = chip(page, "m/s");
    await touchAt(page, target, (h) => h + 2);
    await expect(result(page)).toHaveAttribute("data-unit", "m/s");
    await page.waitForTimeout(300);
    expect(await clicks(page)).toBe(1);
    expect(await presses(page)).toBe(before + 1);
  });

  test("the row by keys (▼ ▶ Enter) picks what a tap on the same chip picks; Esc leaves the row, then the view", async ({ page }) => {
    await kmh(page);
    const row = await texts(page);
    const second = row[1] as string;
    await chips(page).nth(1).tap();
    await expect(result(page)).toHaveAttribute("data-unit", second);
    const byTap = [await result(page).getAttribute("data-text"), await result(page).getAttribute("data-unit")];
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await kmh(page);
    expect(await texts(page)).toEqual(row); // the same line, the same row
    await tap(page, ["down"]);
    await expect(page.locator('[data-testid="unit-alt"][data-focus]')).toHaveText(row[0] as string);
    await tap(page, ["right"]);
    await expect(page.locator('[data-testid="unit-alt"][data-focus]')).toHaveText(second);
    await tap(page, ["enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", second);
    expect([await result(page).getAttribute("data-text"), await result(page).getAttribute("data-unit")]).toEqual(byTap);
    // Esc leaves the row and keeps the view; ◀ stops at the first chip; the next Esc leaves the view
    await tap(page, ["down", "left"]);
    await expect(page.locator("[data-focus]")).toHaveCount(1);
    await tap(page, ["esc"]);
    await expect(page.locator("[data-focus]")).toHaveCount(0);
    await expect(page.getByTestId("unit-view")).toBeVisible();
    await tap(page, ["esc"]);
    await expect(page.getByTestId("unit-view")).toHaveCount(0);
  });

  test("a redraw of the same result (▼ ▲) keeps the row's chips, so a tap that lands during it still picks (G153 fix round 1)", async ({ page }) => {
    await kmh(page);
    const second = (await texts(page))[1] as string;
    await chips(page).nth(1).evaluate((b) => b.setAttribute("data-kept", ""));
    await tap(page, ["down"]);
    await expect(page.locator('[data-testid="unit-alt"][data-focus]')).toHaveCount(1);
    await tap(page, ["up"]);
    await expect(page.locator("[data-focus]")).toHaveCount(0);
    await expect(page.locator('[data-testid="unit-alt"][data-kept]')).toHaveText(second);
    await chips(page).nth(1).tap();
    await expect(result(page)).toHaveAttribute("data-unit", second);
  });

  test("2π·25 mm shows ≈ 157.079632679 mm and the m chip gives ≈ 0.157079632679 m (t04)", async ({ page }) => {
    await plan(page, "d2 mul ↑d3 mul d2 d5");
    await unitsKey(page);
    await plan(page, "enter d1 d9 ↑enter");
    await expect(mark(page)).toHaveText("≈");
    await expect(result(page).locator(".value")).toHaveText("157.079\u2009632\u2009679"); // R55's groups on screen (R120)
    await expect(result(page)).toHaveAttribute("data-text", "157.079632679"); // Copy's text: no groups
    await expect(page.getByTestId("unit-unit")).toHaveText("mm");
    await expect(page.getByTestId("unit-dim")).toHaveText("L");
    await expect(chips(page).first()).toHaveText("m");
    await settled(page);
    await chip(page, "m").tap();
    await expect(result(page)).toHaveAttribute("data-text", "0.157079632679");
    await expect(page.getByTestId("unit-unit")).toHaveText("m");
    await expect(mark(page)).toHaveText("≈");
  });

  test("a tap on the Wh chip of an energy result shows the unit Wh, never LaTeX or an id", async ({ page }) => {
    await plan(page, "d3 d6 d0 d0");
    await unitsKey(page);
    await plan(page, "neg ↑enter"); // 3600 J
    await expect(page.getByTestId("unit-unit")).toHaveText("J");
    await settled(page);
    await chip(page, "Wh").tap();
    await expect(result(page)).toHaveAttribute("data-unit", "Wh");
    await expect(page.getByTestId("unit-unit")).toHaveText("Wh");
    await expect(result(page)).toHaveAttribute("data-text", "1");
    expect(await endSlot(page)).toBe("Wh"); // the slot holds the unit, the result reads as the chip did
  });

  test("cos(0 ± 0.1) puts ⚠ just before σ, the why-line under it and the value and σ muted below; no dimension, no row", async ({ page }) => {
    await tap(page, ["cos", "d0", "shift", "comma", "d0", "dot", "d1"]);
    await unitsKey(page);
    await flick(page, "enter", "up");
    await expect(mark(page)).toHaveText("≈");
    await expect(result(page).locator(".value")).toHaveText(/ ± ⚠0\.0\d+$/);
    await expect(page.getByTestId("unit-warn")).toHaveText("⚠");
    await expect(page.getByTestId("unit-why")).toHaveText("first order does not hold here");
    await expect(page.getByTestId("unit-sub")).toHaveText(/· σ 0\.0071$/); // R885: σ at 2 significant digits
    await expect(page.getByTestId("unit-dim")).toHaveCount(0);
    await expect(page.getByTestId("unit-alts")).toHaveCount(0);
  });

  test("12.34 ± 0.05 m × 3.2 ± 0.1 m shows ≈ 39.5 ± 1.2 m² with the value and σ below", async ({ page }) => {
    await tap(page, ["d1", "d2", "dot", "d3", "d4", "shift", "comma", "d0", "dot", "d0", "d5"]);
    await tap(page, ["mul", "d3", "dot", "d2", "shift", "comma", "d0", "dot", "d1"]);
    await unitsKey(page);
    await plan(page, "d9 enter d9 ↑enter");
    await expect(mark(page)).toHaveText("≈");
    await expect(result(page).locator(".value")).toHaveText("39.5 ± 1.2");
    await expect(page.getByTestId("unit-unit")).toHaveText("m²");
    await expect(page.getByTestId("unit-sub")).toContainText("39.488 · σ 1.2"); // R885: σ at 2 significant digits
    await expect(page.getByTestId("unit-warn")).toHaveCount(0);
    expect(await texts(page)).toContain("ft²");
  });

  // R271: sem of 10.1, 10.3, 9.9, 10.0, 10.2 is 0.07071067811865475244… (source: oracle, mpmath); its chip after ± is σ
  test("mean and sem of a list, then 10.1 ± the sem chip in m: ≈ 10.100 ± 0.071 m with σ at 2 digits under it (R885)", async ({ page }) => {
    const list = "\\left(\\left\\{10.1,10.3,9.9,10.0,10.2\\right\\}\\right)";
    for (const [i, f] of ["mean", "sem"].entries()) {
      await page.evaluate((t) => window.n62.session.submit(t), `\\operatorname{${f}}${list}`);
      await expect(page.locator('[data-status="done"]')).toHaveCount(i + 1);
    }
    const rows = page.locator('[data-testid="result"]');
    await expect(rows.nth(0).locator(".result")).toHaveText("10.1");
    await expect(rows.nth(1).locator(".result")).toHaveText("0.0707106781187");
    await tap(page, ["d1", "d0", "dot", "d1", "shift", "comma"]);
    await tapTwice(rows.nth(1).locator(".result"));
    await expect.poll(() => page.evaluate(() => window.n62.entry.field?.value ?? "")).toMatch(/^10\.1\\pm\\res\{\d+\}/);
    await unitsKey(page);
    await plan(page, "d9 ↑enter");
    await expect(mark(page)).toHaveText("≈");
    await expect(result(page).locator(".value")).toHaveText("10.100 ± 0.071");
    await expect(page.getByTestId("unit-unit")).toHaveText("m");
    await expect(page.getByTestId("unit-warn")).toHaveCount(0);
    await expect.poll(async () => (await page.getByTestId("unit-sub").textContent())?.replaceAll("\u2009", "")).toBe("10.1 · σ 0.071");
  });

  test("3000 rpm × 0.1 m → m/s shows the rpm note under = 5 m/s, and the value stays", async ({ page }) => {
    await tap(page, ["d3", "d0", "d0", "d0", "mul", "d0", "dot", "d1"]);
    await unitsKey(page);
    await plan(page, "↑x enter d9");
    await page.getByTestId("unit-check").tap(); // R349: → Check brings the end slot
    await plan(page, "d9 div d3 ↑enter");
    await expect(mark(page)).toHaveText("=");
    await expect(result(page).locator(".value")).toHaveText("5");
    await expect(page.getByTestId("unit-unit")).toHaveText("m/s");
    await expect(page.getByTestId("unit-note")).toHaveText("rpm counts turns: the speed at radius r is 2π·r·n");
  });

  test("1 m + 1 s shows the refusal in the value's place: no mark, no row, no chip; the slots stay as typed", async ({ page }) => {
    await tap(page, ["d1", "add", "d1"]);
    await unitsKey(page);
    await plan(page, "d9 enter d3 ↑enter");
    await expect(page.getByTestId("unit-message")).toHaveText("Units don't match: L vs T");
    await expect(result(page)).toHaveCount(0);
    await expect(mark(page)).toHaveCount(0);
    await expect(page.getByTestId("unit-alts")).toHaveCount(0);
    await tap(page, ["down"]); // no row to enter: a dead key
    await expect(page.locator("[data-focus]")).toHaveCount(0);
    expect(await page.evaluate(() => window.n62.unitView?.view.model("u1")?.slot.tokens[0]?.unit)).toBe("m");
    expect(await page.evaluate(() => window.n62.unitView?.view.model("u2")?.slot.tokens[0]?.unit)).toBe("s");
  });

  test("More… opens Find and keeps the result; Esc there leaves the value line and the end slot as before More… (R118, vr-8)", async ({ page }) => {
    await kmh(page);
    const before = await endSlot(page); // (km/h was typed in the first slot and evaluated at once: the end slot is empty)
    const active = await page.evaluate(() => window.n62.unitView?.view.activeId);
    await page.getByTestId("unit-more").tap();
    await expect(page.getByTestId("find")).toBeVisible();
    await expect(page.getByTestId("unit-view")).toBeVisible();
    await tap(page, ["esc"]);
    await expect(page.getByTestId("find")).toBeHidden();
    await expect(page.getByTestId("unit-view")).toBeVisible();
    await expect(result(page)).toHaveAttribute("data-text", "72");
    await expect(result(page)).toHaveAttribute("data-unit", "km/h");
    await expect(mark(page)).toHaveText("=");
    expect(await endSlot(page)).toBe(before);
    expect(await page.evaluate(() => window.n62.unitView?.view.activeId)).toBe(active);
    expect(await page.evaluate(() => window.n62.unitView?.view.model("u1")?.slot.tokens.length)).toBe(2);
  });

  // R121 fix round 2: under the full suite's load More… showed no Find within 5 s, its module fetched only on the tap.
  test("Find on units is fetched while the view opens, so More… waits on no module (R121 fix round 2)", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => void asked.push(new URL(r.url()).pathname));
    await kmh(page);
    await expect.poll(() => asked.includes("/src/units/find.ts")).toBe(true);
    await page.getByTestId("unit-more").tap();
    await expect(page.getByTestId("find")).toBeVisible();
  });

  // R125 fix round 1: the sheet's view is fetched when the browser is idle (R46); under the full suite's load it was not
  // in when More… opened Find, which was then not drawn. Here no idle callback ever runs: the view's own load brings it.
  test("More… draws Find when the sheet's view was never fetched while idle (R125 fix round 1)", async ({ page }) => {
    await page.addInitScript(() => {
      window.requestIdleCallback = () => 0;
    });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await kmh(page);
    await page.getByTestId("unit-more").tap();
    await expect(page.getByTestId("find")).toBeVisible();
  });

  test("More…, then a pick in Find: the end slot holds the picked unit and the result is in it", async ({ page }) => {
    await kmh(page);
    await page.getByTestId("unit-more").tap();
    const find = page.getByTestId("find");
    await expect(find).toBeVisible();
    await find.getByRole("menuitem").first().tap();
    await expect(find).toBeHidden();
    await expect(result(page)).toBeVisible();
    const unit = await result(page).getAttribute("data-unit");
    expect(unit).not.toBe("km/h");
    expect(await endSlot(page)).not.toBe("");
    expect(await page.evaluate(() => window.n62.unitView?.view.activeId)).toBe("end");
  });
});

// R120: in comma mode the unit view draws its result with the comma (R57), as the Home row of the same visit does; the
// screen has R55's groups, the data-text and Copy as shown none. Expected: derived, commaResult of t10's values (above).
test.describe("t10 with the decimal comma (R120)", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });
  test.describe.configure({ mode: "serial" });
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await page.evaluate(() => window.n62.session.setDecimalMark("comma"));
  });

  test("12,34 ± 0,05 m × 3,2 ± 0,1 m shows ≈ 39,5 ± 1,2 m² and 39,488 · σ 1,2; the Home row and Copy as shown keep 39,488 ± 1,2 m²", async ({ page }) => {
    await tap(page, ["d1", "d2", "dot", "d3", "d4", "shift", "comma", "d0", "dot", "d0", "d5"]);
    await tap(page, ["mul", "d3", "dot", "d2", "shift", "comma", "d0", "dot", "d1"]);
    await unitsKey(page);
    await plan(page, "d9 enter d9 ↑enter");
    await expect(mark(page)).toHaveText("≈");
    await expect(result(page).locator(".value")).toHaveText("39,5 ± 1,2");
    await expect(page.getByTestId("unit-unit")).toHaveText("m²");
    await expect(page.getByTestId("unit-sub")).toContainText("39,488 · σ 1,2");
    await expect(page.getByTestId("unit-sub")).not.toContainText(".");
    await expect(result(page)).toHaveAttribute("data-text", "39,488");
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    const row = page.locator("article.item").last().locator(".result");
    await expect(row).toHaveAttribute("data-text", "39,488 ± 1,2 m²");
    await row.tap(); // a first tap picks the row: its bar, Copy › (R830: ☰ has no Copy row)
    await openCopyAs(page);
    await expect(page.getByTestId("menu")).toBeVisible();
    await page.getByRole("menuitem", { name: /^\d As shown$/ }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("39,488 ± 1,2 m²");
  });
});

test.describe("the row at phone widths", () => {
  for (const width of [320, 360, 412]) {
    test(`at ${width} px the row keeps More… on screen and, from 360 px, at least four chips`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await open(page, "");
      await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
      await plan(page, "d2 mul ↑d3 mul d2 d5");
      await unitsKey(page);
      await plan(page, "enter d1 d9 ↑enter");
      await settled(page);
      const shown = await page.locator('[data-testid="unit-alt"]:not([hidden])').count();
      expect(shown).toBeGreaterThanOrEqual(width >= 360 ? 4 : 1);
      await expect(page.getByTestId("unit-more")).toBeVisible();
      const box = await page.getByTestId("unit-more").boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      await chip(page, "m").tap(); // the chip is where it is drawn: a tap reaches it at every width
      await expect(result(page)).toHaveAttribute("data-unit", "m");
      test.info().annotations.push({ type: "chips", description: `${width}: ${shown}` });
    });
  }
});

// R259 (bu-7): × on an empty line starts with Ans (docs/04 2.8), and the unit view reads it: the view's last result (Home's
// or CAS's, as Enter there reads it), once, when the view opens: R1010: as its result chip on Units' line, so the chip takes
// the first box. Expected values derived: 7 × 2 = 14, 5 × 2 = 10, 3 m × 2 m = 6 m².
test.describe("Ans in the unit view (R259)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });
  const line = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.field?.value ?? "");
  /** `× 2` on the empty line (Ans × 2), the units key, m in the first slot, Enter (the last slot, R349: it evaluates), Enter again. */
  const ansTimes2InM = async (page: Page): Promise<void> => {
    await tap(page, ["mul", "d2"]);
    await expect.poll(() => line(page)).toMatch(/^\\ans\\times2$/);
    await unitsKey(page);
    await plan(page, "d9 enter enter");
  };

  test("Home 7, then Ans × 2 in m shows = 14 m; a second Enter in the view still 14 m (its own row is not Ans)", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await ansTimes2InM(page);
    await expect(result(page)).toHaveAttribute("data-text", "14");
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await expect(page.locator('[data-status="done"]')).toHaveCount(1); // the view's row (R1008: in Units' list, drawn under the view), now the last result
    await page.evaluate(() => window.n62.unitView?.view.evaluate()); // what the second Enter in the last slot does, awaited
    await tap(page, ["enter"]);
    await expect(page.getByTestId("unit-message")).toHaveCount(0);
    await expect(result(page)).toHaveAttribute("data-text", "14");
    await expect(result(page)).toHaveAttribute("data-unit", "m");
  });

  test("from CAS (Home holds 7): CAS 5, then Ans × 2 in m shows = 10 m, the line's view's Ans", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await page.evaluate(() => window.n62.session.setView("cas"));
    await tap(page, ["d5", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.cas.filter((i) => i.status === "done").length)).toBe(1);
    await ansTimes2InM(page);
    await expect(result(page)).toHaveAttribute("data-text", "10");
    await expect(result(page)).toHaveAttribute("data-unit", "m");
  });

  // R963 (bu-3): the view's row keeps the Ans it read (R1010: as its chip): a later result changes Ans, never the row's
  // drawing. Derived: Ans was 7 (Home) and 5 (CAS).
  const chipIn = (page: Page, k: number) => page.locator("article.item[data-status]").nth(k).locator('.in [style*="--chip-tint"]');
  const leaveAndEnter9 = async (page: Page, rows: number): Promise<void> => {
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await tap(page, ["esc", "d9", "enter", "enter"]); // a new line: its box, then it calculates (R1009)
    await expect(page.locator('[data-status="done"]')).toHaveCount(rows);
  };
  test("R963: Home 7, then Ans × 2 in m (14 m), Esc, 9: the unit row still draws 7, not 9 nor the word Ans", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await ansTimes2InM(page);
    await expect(result(page)).toHaveAttribute("data-text", "14");
    await leaveAndEnter9(page, 2); // (R1008: in Units' list, the view's row and the 9's)
    const kept = await page.evaluate(() => Object.values(window.n62.session.units[0]?.chips ?? {}).map((c) => c.value));
    expect(kept).toEqual(["7"]);
    await expect(chipIn(page, 0)).toHaveText("7");
  });

  test("R963: from CAS (Home holds 7): CAS 5, then Ans × 2 in m: the row keeps CAS's Ans (5, from the CAS row)", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await expect(page.locator('[data-status="done"]')).toHaveCount(1);
    await page.evaluate(() => window.n62.session.setView("cas"));
    await tap(page, ["d5", "enter"]);
    await expect.poll(() => page.evaluate(() => window.n62.session.cas.filter((i) => i.status === "done").length)).toBe(1);
    await ansTimes2InM(page);
    await expect(result(page)).toHaveAttribute("data-text", "10");
    await leaveAndEnter9(page, 2); // (R1008: in Units' list, the view's row and the 9's)
    const kept = await page.evaluate(() => Object.values(window.n62.session.units[0]?.chips ?? {}).map((c) => c.value));
    expect(kept).toEqual(["5"]);
    await expect(chipIn(page, 0)).toHaveText("5");
  });

  test("control: with no result yet, Ans in the view still says there is none", async ({ page }) => {
    await page.evaluate(() => window.n62.entry.run({ kind: "insert", latex: "\\ans\\times2" }));
    await expect.poll(() => line(page)).toMatch(/^\\ans\\times2$/);
    await unitsKey(page);
    await plan(page, "d9 enter enter");
    await expect(page.getByTestId("unit-message")).toHaveText("Ans: no result to use in this view yet");
    await expect(result(page)).toHaveCount(0);
  });

  test("a 3 m unit row as Ans: Ans × 2 in m reads its unit, = 6 m² (R1010; refused before, R259)", async ({ page }) => {
    await tap(page, ["d3"]);
    await unitsKey(page);
    await plan(page, "d9 enter enter");
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await tap(page, ["esc"]);
    await page.waitForFunction(() => window.n62.unitView === undefined);
    await page.evaluate(() => window.n62.entry.clear());
    await tap(page, ["mul", "d2"]);
    await expect.poll(() => line(page)).toMatch(/^\\ans\\times2$/);
    await unitsKey(page);
    await plan(page, "d9 enter"); // Ans's box holds m, the caret in the 2's: m, then Eval
    await expect(result(page)).toHaveAttribute("data-text", "6");
    await expect(result(page)).toHaveAttribute("data-unit", "m²");
  });
});
