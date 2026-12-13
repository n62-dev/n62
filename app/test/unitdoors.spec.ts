// SPDX-License-Identifier: GPL-3.0-or-later
// R1010: the doors between Home/CAS and Units (decisions.md "Owner answers 2026-12-11", Units; docs/05 3.7). Shift + Tmpl in
// Home or CAS opens Units with a picked row's result, else Ans on an empty line, else a copy of the typed line (the line left
// stays); Ans in Units is its last result with unit and σ, Home's Ans is Home's; a unit picked from Find in Home opens Units
// as `1 ‹unit›`; the number goes home by ☰ › The number into Home. Expected values derived: 72 typed with k m is 72 km;
// 5 × 2 = 10; 1200 kg × 2.5 m/s² = 3000 N; 3000 N ÷ 0.5 m² = 6000 Pa; 3 m × 3 = 9 m.
import { expect, test, type Page } from "@playwright/test";
import { flick, open, savedText, savePicker, tap, unitsKey, unitsRow } from "./helpers.ts";

const result = (page: Page) => page.getByTestId("unit-result");
const rows = (page: Page) => page.locator('.history [data-status="done"]');
const line = (page: Page): Promise<string> => page.evaluate(() => window.n62.entry.value);
const place = (page: Page): Promise<string> => page.evaluate(() => window.n62.session.view);
const counts = (page: Page) => page.evaluate(() => ({ home: window.n62.session.home.length, cas: window.n62.session.cas.length, units: window.n62.session.units.length }));
const viewLine = (page: Page): Promise<string | undefined> => page.evaluate(() => window.n62.unitView?.view.line);
const activeId = (page: Page): Promise<string | undefined> => page.evaluate(() => window.n62.unitView?.view.activeId);
/** Every box's unit, left to right as drawn, "" for an empty one; a denominator's units after "/". */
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
const closed = (page: Page) => page.waitForFunction(() => window.n62.unitView === undefined);
const leave = async (page: Page): Promise<void> => {
  await tap(page, ["esc"]);
  await closed(page);
};
const done = async (page: Page, n: number): Promise<void> => expect(rows(page)).toHaveCount(n);
const resChip = (shown: string): RegExp => new RegExp(`^\\\\res\\{\\d+\\}\\{${shown}\\}$`);

const KG = ["d4", "d6"];
const MS2 = ["d9", "div", "d3", "sq"];

/** In Units: 1200 × 2.5 with kg and m/s², calculated: 3000 N; then out of the boxes and the line cleared. */
async function threeKiloNewton(page: Page): Promise<void> {
  await tap(page, ["@place", "d5"]);
  await expect.poll(() => place(page)).toBe("units");
  await tap(page, ["d1", "d2", "d0", "d0", "mul", "d2", "dot", "d5", "enter"]);
  await expect.poll(() => viewLine(page)).toBeDefined();
  await tap(page, [...KG, "enter", ...MS2, "enter"]);
  await expect(result(page)).toHaveAttribute("data-text", "3000");
  await expect(result(page)).toHaveAttribute("data-unit", "N");
  await leave(page);
  await tap(page, ["esc"]);
}

/** Units' line `3`, m in its box, calculated, then back to Home. */
async function unitsThreeMetres(page: Page): Promise<void> {
  await tap(page, ["@place", "d5"]);
  await expect.poll(() => place(page)).toBe("units");
  await tap(page, ["d3", "enter"]);
  await expect.poll(() => viewLine(page)).toBe("3");
  await tap(page, ["d9", "enter"]);
  await expect(result(page)).toHaveAttribute("data-unit", "m");
  await leave(page);
  await tap(page, ["@home"]);
}

test.describe("the doors into and out of Units (R1010)", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 915 });
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
  });

  test("Home 72, Enter, ▲, Shift + Tmpl: Units with the chip 72 and its box active; Home's line and row as they were", async ({ page }) => {
    await tap(page, ["d7", "d2", "enter"]);
    await done(page, 1);
    await tap(page, ["up"]);
    await expect(page.locator('[data-selected="true"]')).toHaveCount(1);
    await unitsKey(page);
    expect(await place(page)).toBe("units");
    expect(await viewLine(page)).toMatch(resChip("72"));
    expect(await activeId(page)).toBe("u1");
    expect(await boxes(page)).toEqual([""]);
    await tap(page, ["d4", "d9", "enter"]); // k, m
    await expect(result(page)).toHaveAttribute("data-text", "72");
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    expect(await counts(page)).toEqual({ home: 1, cas: 0, units: 1 });
    await leave(page);
    await tap(page, ["@home"]);
    expect(await line(page)).toBe("");
  });

  // a CAS text over 2 kB has no chip (R44): there is nothing to carry, and neither Ans (3) nor the typed line may go in
  // its place
  const long = async (page: Page): Promise<void> => {
    await tap(page, ["@cas"]);
    await page.evaluate(() => window.n62.session.submit("\\operatorname{expand}\\left(\\left(x+1\\right)^{90}\\right)"));
    await done(page, 1);
    expect(await page.evaluate(() => window.n62.session.chipFor(window.n62.session.cas[0]!) === undefined), "no chip").toBe(true);
  };
  // (a pick needs an empty line, and typing drops it: no typed line can stand beside a picked row)
  test("a picked row with no value to carry: dead, with the reason", async ({ page }) => {
    await long(page);
    await tap(page, ["d3", "enter"]);
    await done(page, 2);
    await tap(page, ["up", "up"]);
    await expect(page.locator('[data-selected="true"]')).toContainText("expand");
    await flick(page, "tmpl", "up");
    await expect(page.getByTestId("notice")).toHaveText("This result cannot go to Units");
    expect(await place(page)).toBe("cas");
    expect(await line(page)).toBe("");
    expect(await viewLine(page)).toBeUndefined();
    expect(await counts(page)).toEqual({ home: 0, cas: 2, units: 0 });
  });

  test("a copied Ans × 2 whose Ans has no value: dead, so Units' Ans never takes its place", async ({ page }) => {
    await unitsRow(page); // Units' list holds 5
    await long(page);
    await tap(page, ["mul", "d2"]);
    await flick(page, "tmpl", "up");
    await expect(page.getByTestId("notice")).toHaveText("This result cannot go to Units");
    expect(await place(page)).toBe("cas");
    expect(await line(page)).toBe("\\ans\\times2");
  });

  test("a copied Ans × 2 with no result at all: the view says there is none, never Units' Ans", async ({ page }) => {
    await unitsRow(page); // Units' list holds 5
    await tap(page, ["@cas"]);
    await page.evaluate(() => window.n62.entry.run({ kind: "insert", latex: "\\ans\\times2" })); // (CAS has no result: × starts no Ans)
    await expect.poll(() => line(page)).toBe("\\ans\\times2");
    await unitsKey(page);
    expect(await place(page)).toBe("units");
    await tap(page, ["d9", "enter", "enter"]);
    await expect(page.getByTestId("unit-message")).toHaveText("Ans: no result to use in this view yet");
    await expect(result(page)).toHaveCount(0);
  });

  test("Home's empty line after a result, Shift + Tmpl: Ans as a chip, no row picked", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await done(page, 1);
    await unitsKey(page);
    expect(await viewLine(page)).toMatch(resChip("7"));
    expect(await boxes(page)).toEqual([""]);
    expect(await counts(page)).toEqual({ home: 1, cas: 0, units: 0 });
  });

  test("from CAS (Home holds 7): CAS's Ans as a chip, CAS untouched", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await done(page, 1);
    await tap(page, ["@cas", "d5", "enter"]);
    await done(page, 1);
    await unitsKey(page);
    expect(await viewLine(page)).toMatch(resChip("5"));
    await leave(page);
    await tap(page, ["@cas"]);
    expect(await line(page)).toBe("");
    await done(page, 1);
    expect(await counts(page)).toEqual({ home: 1, cas: 1, units: 0 });
  });

  test("Home 5, Units 3 m, Home Ans × 2, Shift + Tmpl: Home's Ans as a chip, its box empty: 10, not 6 m", async ({ page }) => {
    await tap(page, ["d5", "enter"]);
    await done(page, 1);
    await unitsThreeMetres(page);
    await tap(page, ["mul", "d2"]); // Ans × 2 on the empty line
    await expect.poll(() => line(page)).toBe("\\ans\\times2");
    await unitsKey(page);
    expect(await viewLine(page)).toMatch(/^\\res\{\d+\}\{5\}\\times2$/);
    expect(await boxes(page)).toEqual(["", ""]);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "10");
    await expect(result(page)).toHaveAttribute("data-unit", "");
    await leave(page);
    await tap(page, ["@home"]);
    expect(await line(page), "Home's line unchanged").toBe("\\ans\\times2");
  });

  // R963, through the units key's own path: the chip on Units' line reads in Copy as Python as the value it held
  test("Ans × 2 carried to Units with m: ☰ › Export › Python writes the row, derived: 5 × 2 m = 10 m", async ({ page }) => {
    await savePicker(page, "fake");
    await open(page, "");
    await page.waitForFunction(() => window.n62.session.engineState === "ready", undefined, { timeout: 20_000 });
    await tap(page, ["d5", "enter"]);
    await done(page, 1);
    await tap(page, ["mul", "d2"]);
    await unitsKey(page);
    await expect.poll(() => viewLine(page)).toMatch(/^\\res\{\d+\}\{5\}\\times2$/);
    await tap(page, ["enter", "d9", "enter"]); // the first box stays empty, m in the second
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await leave(page);
    await tap(page, ["@menu", "d4"]); // Units' Export: its own rows
    await page.getByRole("menuitem", { name: /^\d Python$/ }).click();
    await expect(page.getByTestId("notice")).toHaveText("Python saved");
    expect((await savedText(page))?.text).toContain("_1 = 5*(2*ureg.m)  # an earlier result  # n62: = 10 m");
  });

  test("a copied 2Ans stays a product: the chip goes in brackets beside the number", async ({ page }) => {
    await tap(page, ["d5", "enter"]);
    await done(page, 1);
    await tap(page, ["d2"]);
    await page.evaluate(() => window.n62.entry.run({ kind: "insert", latex: "\\ans" }));
    await expect.poll(() => line(page)).toBe("2\\ans");
    await unitsKey(page);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "10");
  });

  test("no picked row, an empty line, no Ans: Units opens as it was left", async ({ page }) => {
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => place(page)).toBe("units");
    await tap(page, ["d3", "@home"]);
    await unitsKey(page);
    expect(await viewLine(page)).toBe("3");
  });

  test("nothing carried and Ans typed on Units' line: it is Units' Ans (5 × 2 = 10)", async ({ page }) => {
    await unitsRow(page); // Units' list holds 5
    await tap(page, ["mul", "d2", "@home"]);
    await unitsKey(page);
    expect(await viewLine(page)).toMatch(/^\\res\{\d+\}\{5\}\\times2$/);
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "10");
  });

  test("a carry replaces the formula typed in Units, and Undo brings it back", async ({ page }) => {
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => place(page)).toBe("units");
    await tap(page, ["d1", "add", "d2", "@home", "d7", "d2"]);
    await unitsKey(page);
    expect(await viewLine(page)).toBe("72");
    await leave(page);
    expect(await line(page)).toBe("72");
    await tap(page, ["undo"]);
    await expect.poll(() => line(page)).toBe("1+2");
    // control: what is typed after a carry is a step of its own
    await tap(page, ["redo"]);
    await expect.poll(() => line(page)).toBe("72");
    await tap(page, ["d5"]);
    await tap(page, ["undo"]);
    await expect.poll(() => line(page)).toBe("72");
  });

  test("a second carry and a unit from Find replace Units' formula too, each with Undo", async ({ page }) => {
    await tap(page, ["d7", "d2"]);
    await unitsKey(page);
    await leave(page);
    await tap(page, ["@home", "esc", "d8"]);
    await unitsKey(page);
    expect(await viewLine(page)).toBe("8");
    await leave(page);
    await tap(page, ["undo"]);
    await expect.poll(() => line(page)).toBe("72");
    await tap(page, ["@home", "esc", "math"]);
    await expect(page.getByTestId("find")).toBeVisible();
    for (const key of ["log", "neg", "cos"]) await flick(page, key, "down");
    await tap(page, ["enter"]);
    await expect.poll(() => viewLine(page)).toBe("");
    await leave(page);
    await tap(page, ["undo"]);
    await expect.poll(() => line(page)).toBe("72");
  });

  test("in Units after 3000 N: ÷ 0.5, Enter, m x², Enter is 6000 Pa, shown 6 kPa (Ans with its unit); Home's Ans stays Home's", async ({ page }) => {
    await tap(page, ["d7", "enter"]);
    await done(page, 1);
    await threeKiloNewton(page);
    await tap(page, ["div", "d0", "dot", "d5", "enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    expect(await viewLine(page)).not.toContain("\\ans");
    expect(await boxes(page)).toEqual(["N", ""]);
    expect(await activeId(page)).toBe("u2");
    await tap(page, ["d9", "sq", "enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "6"); // 6000 Pa
    await expect(result(page)).toHaveAttribute("data-unit", "kPa");
    // a second calculation of the same line reads the same Ans: the 3000 N, not its own 6000 Pa
    await leave(page);
    await tap(page, ["enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    await flick(page, "enter", "up");
    await expect(result(page)).toHaveAttribute("data-text", "6");
    await expect(result(page)).toHaveAttribute("data-unit", "kPa");
    await leave(page);
    await tap(page, ["@home", "add", "d1", "enter"]); // Home's Ans + 1
    await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", "8");
  });

  test("the carried unit result is kept: Units' line with Ans's chip comes back after a kill", async ({ page }) => {
    await threeKiloNewton(page);
    await tap(page, ["div", "d0", "dot", "d5", "enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    await leave(page);
    const before = await line(page);
    expect(before).toContain("\\res{");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const kept = (): Promise<string> =>
      page.evaluate(async () => {
        const url = "/src/state/storage.ts";
        const { kvGet } = (await import(/* @vite-ignore */ url)) as typeof import("../src/state/storage.ts");
        const r = await kvGet<{ units?: { latex?: string } } | null>("entry");
        return r.kind === "value" ? (r.value?.units?.latex ?? "") : "";
      });
    await expect.poll(kept, "the stored record").toBe(before);
    await page.evaluate(() => window.n62.yieldWriter()); // a fresh start on the same store, as after a kill
    const next = await page.context().newPage();
    await open(next, "engine=fake");
    await next.evaluate(() => window.n62.entry.ready);
    await expect.poll(() => place(next)).toBe("units");
    await expect.poll(() => line(next)).toBe(before);
  });

  test("Ans in Units carries its σ too: 5 ± 0.1 m, then × 2 is 10 ± 0.2 m", async ({ page }) => {
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => place(page)).toBe("units");
    await tap(page, ["d5", "shift", "comma", "d0", "dot", "d1", "enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    await tap(page, ["d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await leave(page);
    await tap(page, ["esc", "mul", "d2"]);
    await unitsKey(page);
    expect(await boxes(page)).toEqual(["m", ""]);
    await flick(page, "enter", "up");
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).last().locator(".result")).toHaveAttribute("data-text", /^10(\.0+)? ± 0\.20* m$/);
  });

  test("a row stored with Ans on its line and reopened: its unit stays with the number, not the Ans", async ({ page }) => {
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => place(page)).toBe("units");
    await tap(page, ["d3", "enter"]);
    await expect.poll(() => viewLine(page)).toBe("3");
    await tap(page, ["d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "m");
    await leave(page);
    // (a row as stored before R1010: Ans on its line has no box, the 3 is u1)
    await page.evaluate(() => {
      const row = window.n62.session.units[0]!;
      window.n62.session.units[0] = { ...row, latex: "\\ans\\times3" };
    });
    await tap(page, ["esc"]);
    await tap(page, ["up"]);
    await unitsKey(page);
    expect(await boxes(page)).toEqual(["m", "m"]); // Ans (3 m) with its own, the 3 with the row's
  });

  test("a unit picked from Find in Home opens Units as 1 ‹unit›; Home's line stays", async ({ page }) => {
    await tap(page, ["d3", "math"]);
    await expect(page.getByTestId("find")).toBeVisible();
    for (const key of ["log", "neg", "cos"]) await flick(page, key, "down"); // k, m, h: km/h is the first hit
    await tap(page, ["enter"]);
    await expect.poll(() => place(page)).toBe("units");
    await expect.poll(() => viewLine(page)).toBe("");
    expect(await boxes(page)).toEqual(["km/h"]);
    await tap(page, ["enter"]);
    await expect(result(page)).toHaveAttribute("data-text", "1");
    await leave(page);
    await tap(page, ["@home"]);
    expect(await line(page)).toBe("3");
  });

  test("☰ › The number into Home: the number on Home's line, \"unit dropped\" on its row, and Home", async ({ page }) => {
    await tap(page, ["d7", "d2", "enter"]);
    await expect(rows(page)).toHaveCount(1);
    await unitsKey(page); // the empty line: Ans is carried, Home's line stays empty
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    await tap(page, ["@menu"]);
    await tap(page, ["d4"]);
    await expect.poll(() => place(page)).toBe("home");
    await expect.poll(() => line(page)).toMatch(/^\\res\{\d+\}\{72/);
    await tap(page, ["enter"]);
    await expect.poll(() => counts(page)).toMatchObject({ home: 2 });
    await expect(page.locator('[data-status="done"]').last().getByTestId("unit-dropped")).toBeVisible();
  });

  test("Store ▶ in Units keeps the unit and σ and clears Units' formula", async ({ page }) => {
    await tap(page, ["@place", "d5"]);
    await expect.poll(() => place(page)).toBe("units");
    await tap(page, ["d5", "shift", "comma", "d0", "dot", "d1", "enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    await tap(page, ["shift", "emark"]);
    const store = page.getByTestId("store");
    await expect(store.getByTestId("sheet-title")).toContainText("km in");
    expect(await line(page), "the formula is off the line: the chip and ▶ alone").toMatch(/^\\res\{\d+\}\{5.*\\blacktriangleright$/);
    await store.locator('[data-id="name:X"]').tap();
    await expect(store).toBeHidden();
    const x = () => page.evaluate(() => window.n62.session.userNames.find((n) => n.name === "X"));
    await expect.poll(async () => (await x())?.unit).toMatchObject({ text: "km" });
    expect(Number((await x())?.facts?.uncSigma)).toBe(0.1);
    expect(await place(page)).toBe("units");
    expect(await line(page)).toBe("");
  });

  test("a name with a unit picked in Vars on Units' line comes with its box filled", async ({ page }) => {
    await tap(page, ["d5"]);
    await unitsKey(page);
    await tap(page, ["d4", "d9", "enter"]);
    await expect(result(page)).toHaveAttribute("data-unit", "km");
    await tap(page, ["shift", "emark"]);
    const store = page.getByTestId("store");
    await store.locator('[data-id="name:X"]').tap();
    await expect(store).toBeHidden();
    await expect.poll(() => page.evaluate(() => window.n62.session.userNames.some((n) => n.name === "X" && n.unit !== undefined))).toBe(true);
    expect(await place(page)).toBe("units");
    await tap(page, ["vars"]);
    await expect(page.getByTestId("find")).toBeVisible();
    await tap(page, ["enter"]);
    await expect(page.getByTestId("find")).toBeHidden();
    await expect.poll(() => line(page)).toContain("X");
    await tap(page, ["enter"]);
    await expect.poll(() => viewLine(page)).toBeDefined();
    expect(await boxes(page)).toEqual(["km"]);
  });
});
